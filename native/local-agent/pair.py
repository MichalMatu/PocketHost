"""First pairing of a prepared PocketHost Agent, with no adoption of old state."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import uuid

from linux_agent.git_credentials import git_environment
from termux_agent.diagnostics import _bundle_state
from prepare import RETENTION, SERVICE_NAME, owned_directory, private_file

REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}")
TOKEN = re.compile(r"github_pat_[A-Za-z0-9_]{20,240}")


def checked(program, args, *, cwd=None, env=None, timeout=30):
    try:
        result = subprocess.run([str(program), *map(str, args)], cwd=cwd, env=env,
                                stdin=subprocess.DEVNULL, capture_output=True,
                                text=True, timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise ValueError('operation-unconfirmed') from None
    if result.returncode or len(result.stdout) > 1024 * 1024:
        raise ValueError('operation-refused')
    return result.stdout.strip()


def private_json(file):
    fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 8192):
            raise ValueError('invalid-private-marker')
        return json.loads(stream.read(8193))


def prepare_remote(state, config, git):
    env = git_environment(config, state)
    def run(*args, cwd=None):
        return checked(git, args, cwd=cwd, env=env, timeout=90)
    remote = config['repository']
    refs = run('ls-remote', '--refs', remote)
    # A new dedicated, empty private repository is sufficient for MVP.
    # Never adopt an existing repository's task history or unrelated branches.
    if refs:
        raise ValueError('nonempty-repository-refused')
    with tempfile.TemporaryDirectory(prefix='pair-', dir=state) as folder:
        run('init', '-b', 'agent-control', cwd=folder)
        run('remote', 'add', 'origin', remote, cwd=folder)
        marker = Path(folder) / '.agent'
        marker.mkdir()
        (marker / 'pockethost.json').write_text(json.dumps({
            'version': 1, 'host_id': config['host_id'],
            'installation_id': config['installation_id'],
        }, sort_keys=True) + '\n')
        run('add', '--', '.agent/pockethost.json', cwd=folder)
        run('-c', 'user.name=PocketHost Agent', '-c', 'user.email=pockethost@local.invalid',
            '-c', 'commit.gpgsign=false', 'commit', '-m', 'Initialize PocketHost private transport',
            cwd=folder)
        expected = run('rev-parse', 'HEAD', cwd=folder)
        # Normal push, not force: a concurrent branch creation must not be overwritten.
        run('push', 'origin', 'HEAD:refs/heads/agent-control', cwd=folder)
        actual = run('ls-remote', '--heads', 'origin', 'refs/heads/agent-control', cwd=folder)
        if actual != expected + '\trefs/heads/agent-control':
            raise ValueError('branch-publication-unconfirmed')


def pair(home, prefix, request):
    state = home / '.local/state/pockethost/local-agent'
    service = state / 'runit/services/termux-agent'
    registration = prefix / 'var/service' / SERVICE_NAME
    for folder in (home, home / '.local', home / '.local/state',
                   state.parent, state, state / 'runit', state / 'runit/services',
                   service, prefix / 'var/service'):
        owned_directory(folder)
    if state.lstat().st_mode & 0o077:
        raise ValueError('unsafe-agent-state')
    if not registration.is_symlink() or registration.resolve() != service:
        raise ValueError('unowned-agent-service')
    prepared = private_json(state / 'prepared.json')
    if (prepared.get('service') != SERVICE_NAME or prepared.get('retention') != RETENTION
            or _bundle_state(state / 'bundle') != ('verified', prepared.get('source_sha'))):
        raise ValueError('bundle-unverified')
    if not (service / 'down').is_file() or (service / 'down').is_symlink():
        raise ValueError('service-not-disabled')
    for name in ('config.json', 'github-token', 'INTAKE_PAUSED', 'EMERGENCY_STOP', 'transport'):
        if os.path.lexists(state / name):
            raise ValueError('existing-binding-refused')
    for name in ('claims', 'results'):
        owned_directory(state / name)
        if any((state / name).iterdir()):
            raise ValueError('existing-ledger-refused')
    if not isinstance(request, dict) or set(request) != {'repository', 'token'}:
        raise ValueError('invalid-request')
    repo, token = request['repository'], request['token']
    if (not isinstance(repo, str) or not REPO.fullmatch(repo)
            or repo.split('/')[1] in ('.', '..')
            or not isinstance(token, str) or not TOKEN.fullmatch(token)):
        raise ValueError('invalid-repository-or-credential')
    sv = prefix / 'bin/sv'
    status = checked(sv, ['status', service])
    if not status.startswith('down: ' + str(service) + ': '):
        raise ValueError('service-not-confirmed-down')
    config = {'version': 1, 'host_id': 'pockethost-' + uuid.uuid4().hex[:12],
              'installation_id': str(uuid.uuid4()),
              'repository': 'https://github.com/' + repo + '.git',
              'branch': 'agent-control', 'enabled': True,
              'host_intake': {'enabled': True, 'authorization': 'github_writers'},
              'pockethost_https_auth': True, **RETENTION}
    # Reject ordinary credentials/nonempty repositories without leaving a
    # permanent local fence. The temporary token is private and removed even
    # when Git refuses; any uncertain remote push still forbids adoption of
    # that repository on a later attempt (nonempty repository check).
    with tempfile.TemporaryDirectory(prefix='auth-', dir=state) as staging:
        auth = Path(staging)
        private_file(auth / 'github-token', token + '\n')
        prepare_remote(auth, config, prefix / 'bin/git')
    # After verified publication, preserve partial binding evidence on error.
    # No intake can occur until local configuration and service verification.
    private_file(state / 'INTAKE_PAUSED', 'pairing\n')
    private_file(state / 'github-token', token + '\n')
    private_file(state / 'config.json', json.dumps(config, sort_keys=True) + '\n')
    checked(prefix / 'bin/python3',
            ['-B', '-m', 'termux_agent', '--config', state / 'config.json',
             '--state', state, 'preflight'], cwd=state / 'bundle')
    try:
        checked(sv, ['-w', '7', 'up', service], timeout=12)
        active = checked(sv, ['status', service])
        if not active.startswith('run: ' + str(service) + ': '):
            raise ValueError('service-start-unconfirmed')
        (service / 'down').unlink()
        (state / 'INTAKE_PAUSED').unlink()
        # The receipt is the last transition: only now may the panel select it.
        private_file(state / 'paired.json', json.dumps({
            'version': 1, 'repository': repo, 'host_id': config['host_id'],
            'installation_id': config['installation_id'], 'branch': 'agent-control',
        }, sort_keys=True) + '\n')
    except Exception:
        # Preserve evidence and fence intake. Never remove a potentially used binding.
        if not (state / 'INTAKE_PAUSED').exists():
            private_file(state / 'INTAKE_PAUSED', 'pairing-unconfirmed\n')
        if not (service / 'down').exists():
            private_file(service / 'down', '')
        try:
            checked(sv, ['-w', '7', 'down', service], timeout=12)
        except ValueError:
            pass
        raise
    return {'status': 'started', 'repository': repo, 'branch': 'agent-control',
            'hostId': config['host_id'], 'installationId': config['installation_id'],
            'retention': RETENTION['host_result_retention']}


def main():
    home, prefix = Path(os.environ['HOME']), Path(os.environ['PREFIX'])
    if (str(home) != '/data/data/com.termux/files/home'
            or str(prefix) != '/data/data/com.termux/files/usr' or os.getuid() == 0):
        raise ValueError('official Termux required')
    data = sys.stdin.buffer.read(4097)
    if len(data) > 4096:
        raise ValueError('request-too-large')
    try:
        print(json.dumps(pair(home, prefix, json.loads(data)), sort_keys=True))
    except Exception:
        print('Agent setup failed or could not be confirmed', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
