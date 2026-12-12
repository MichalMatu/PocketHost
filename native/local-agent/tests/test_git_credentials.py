"""Private Git authentication contract; synthetic credential only."""
from pathlib import Path
import base64
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from linux_agent.git_credentials import git_environment


class GitCredentialTests(unittest.TestCase):
    def test_scoped_environment_without_global_mutation(self):
        with tempfile.TemporaryDirectory() as temp:
            state = Path(temp)
            token = "github_pat_" + "fixture_" * 4
            file = state / "github-token"
            file.write_text(token + "\n")
            file.chmod(0o600)
            config = {"pockethost_https_auth": True,
                      "repository": "https://github.com/example-owner/private.git"}
            with patch.dict(os.environ, {"GIT_TRACE": "1", "GIT_CONFIG_COUNT": "99"}):
                result = git_environment(config, state)
                self.assertNotIn("GIT_TRACE", result)
                self.assertEqual(os.environ["GIT_CONFIG_COUNT"], "99")
                self.assertEqual(result["GIT_CONFIG_COUNT"], "3")
                self.assertEqual(result["GIT_CONFIG_KEY_0"], "http.https://github.com/.extraheader")
                self.assertEqual(base64.b64decode(result["GIT_CONFIG_VALUE_0"].split()[-1]),
                                 ("x-access-token:" + token).encode())
                self.assertEqual(result["GIT_CONFIG_VALUE_1"], "false")
                self.assertEqual(result["GIT_CONFIG_VALUE_2"], "")
            file.chmod(0o644)
            with self.assertRaises(ValueError):
                git_environment(config, state)
            file.chmod(0o600)
            with self.assertRaises(ValueError):
                git_environment({**config, "repository": "https://example.invalid/repo.git"}, state)

    def test_existing_unconfigured_transport_is_unchanged(self):
        env = git_environment({"ssh_command": "ssh -F example"}, Path("/not-used"))
        self.assertEqual(env["GIT_SSH_COMMAND"], "ssh -F example")
        self.assertEqual(env["GIT_TERMINAL_PROMPT"], "0")


if __name__ == "__main__":
    unittest.main()
