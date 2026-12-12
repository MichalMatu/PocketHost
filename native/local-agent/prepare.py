"""Prepare the bundled agent with an inactive runit service. No network or intake."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shlex
import stat

from package import package

SERVICE_NAME = 'pockethost-local-agent'
UPSTREAM_SHA = '5575f66ecf001450b099a0b5df0577a8a0e55169'
UPSTREAM_VERSION = '4.20.16'
RETENTION = {'host_result_compaction_enabled': True, 'host_result_retention': 50,
             'host_git_retention_enabled': True}


def owned_directory(folder: Path) -> None:
    info = folder.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
        raise ValueError('unsafe owned directory')


def absent(file: Path) -> None:
    if os.path.lexists(file):
        raise ValueError('existing agent state or service; no overwrite')


def private_file(file: Path, text: str, mode: int = 0o600) -> None:
    fd = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, 'w', encoding='utf-8') as handle:
        handle.write(text)


def prepare(home: Path, prefix: Path, source_sha: str) -> dict:
    """Stage fresh state only, register the completed down service last."""
    if not home.is_absolute() or not prefix.is_absolute():
        raise ValueError('absolute private paths required')
    if home.resolve() != home or prefix.resolve() != prefix:
        raise ValueError('unsafe private paths')
    for folder in (home, prefix, prefix / 'var', prefix / 'var/service',
                   home / '.local', home / '.local/state', home / '.local/state/pockethost'):
        owned_directory(folder)
    state = home / '.local/state/pockethost/local-agent'
    registered = prefix / 'var/service' / SERVICE_NAME
    absent(state)
    absent(registered)
    state.mkdir(mode=0o700)
    bundle = state / 'bundle'
    package(bundle, source_sha)
    service = state / 'runit/services/termux-agent'
    service.mkdir(mode=0o700, parents=True)
    (service / 'log').mkdir(mode=0o700)
    logs = state / 'runit/logs/agent'
    logs.mkdir(mode=0o700, parents=True)
    for name in ('claims', 'results'):
        (state / name).mkdir(mode=0o700)
    q = lambda value: shlex.quote(str(value))
    config = state / 'config.json'
    private_file(service / 'down', '')
    private_file(service / 'run',
                 '#!' + str(prefix / 'bin/sh') + '\n'
                 'set -eu\n'
                 'test -f ' + q(config) + '\n'
                 'cd ' + q(bundle) + '\n'
                 'exec 2>&1\n'
                 'exec ' + q(prefix / 'bin/python3') + ' -B -m termux_agent --config '
                 + q(config) + ' --state ' + q(state) + ' serve\n', 0o700)
    private_file(service / 'log/run',
                 '#!' + str(prefix / 'bin/sh') + '\n'
                 'exec ' + q(prefix / 'bin/svlogd') + ' -tt ' + q(logs) + '\n', 0o700)
    receipt = {'version': 1, 'source_sha': source_sha, 'upstream_sha': UPSTREAM_SHA,
               'upstream_version': UPSTREAM_VERSION, 'service': SERVICE_NAME,
               'capabilities': ['pause', 'result_compaction', 'remote_retention'], 'retention': RETENTION}
    private_file(state / 'prepared.json', json.dumps(receipt, sort_keys=True) + '\n')
    registered.symlink_to(service, target_is_directory=True)
    return {'status': 'prepared-disabled', 'source_sha': source_sha, 'service': SERVICE_NAME}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--source-sha', required=True)
    args = parser.parse_args()
    home = Path(os.environ['HOME'])
    prefix = Path(os.environ['PREFIX'])
    if (str(home) != '/data/data/com.termux/files/home'
            or str(prefix) != '/data/data/com.termux/files/usr' or os.getuid() == 0):
        raise ValueError('official Termux required')
    print(json.dumps(prepare(home, prefix, args.source_sha), sort_keys=True))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
