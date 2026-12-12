"""Private PocketHost Git authentication. Credentials are scoped to Git subprocesses."""
from __future__ import annotations

import base64
import os
from pathlib import Path
import re
import stat
from typing import Any

_TOKEN = re.compile(r"github_pat_[A-Za-z0-9_]{20,240}")
_REMOTE = re.compile(r"https://github\.com/[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}\.git")


def git_environment(config: dict[str, Any], state: Path) -> dict[str, str]:
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    if not config.get("pockethost_https_auth"):
        if config.get("ssh_command"):
            env["GIT_SSH_COMMAND"] = config["ssh_command"]
        return env
    if (config["pockethost_https_auth"] is not True
            or not isinstance(config.get("repository"), str)
            or not _REMOTE.fullmatch(config["repository"])
            or config.get("ssh_command")):
        raise ValueError("invalid PocketHost Git authentication binding")
    directory = state.lstat()
    if (not stat.S_ISDIR(directory.st_mode) or directory.st_uid != os.getuid()
            or directory.st_mode & 0o077):
        raise ValueError("unsafe PocketHost Git authentication state")
    fd = os.open(state / "github-token", os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as handle:
        info = os.fstat(handle.fileno())
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or info.st_nlink != 1 or info.st_mode & 0o077 or info.st_size > 256):
            raise ValueError("unsafe PocketHost Git credential")
        raw = handle.read(257)
    try:
        token = raw.decode("ascii").strip()
    except UnicodeError:
        raise ValueError("invalid PocketHost Git credential") from None
    if not _TOKEN.fullmatch(token):
        raise ValueError("invalid PocketHost Git credential")
    # Keep credentials out of argv, URLs, source, task environments and logs.
    # Refuse HTTP redirects and do not inherit Git tracing or credential helpers.
    for name in tuple(env):
        if (name.startswith(("GIT_TRACE", "GIT_CONFIG_", "GIT_CURL_"))
                or name in {"GIT_ASKPASS", "SSH_ASKPASS", "GIT_SSH_COMMAND",
                            "GIT_SSL_NO_VERIFY", "GIT_DIR", "GIT_WORK_TREE",
                            "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY",
                            "GIT_ALTERNATE_OBJECT_DIRECTORIES"}):
            env.pop(name, None)
    value = base64.b64encode(("x-access-token:" + token).encode("ascii")).decode("ascii")
    settings = (
        ("http.https://github.com/.extraheader", "Authorization: Basic " + value),
        ("http.followRedirects", "false"),
        ("credential.helper", ""),
    )
    env["GIT_CONFIG_COUNT"] = str(len(settings))
    for index, (key, setting) in enumerate(settings):
        env[f"GIT_CONFIG_KEY_{index}"] = key
        env[f"GIT_CONFIG_VALUE_{index}"] = setting
    return env
