"""Synthetic initial pairing contract, with no network or native services."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from prepare import prepare
from pair import pair, prepare_remote


class PairTests(unittest.TestCase):
    def setUp(self):
        self.temp = self.enterContext(tempfile.TemporaryDirectory())
        root = Path(self.temp).resolve()
        self.home, self.prefix = root / 'home', root / 'usr'
        (self.home / '.local/state/pockethost').mkdir(parents=True)
        (self.prefix / 'var/service').mkdir(parents=True)
        prepare(self.home, self.prefix, 'a' * 40)
        self.state = self.home / '.local/state/pockethost/local-agent'
        self.service = self.state / 'runit/services/termux-agent'
        self.request = {'repository': 'fixture/private', 'token': 'github_pat_' + 'fixture_' * 4}
        self.running = False

    def fake_checked(self, program, args, **kwargs):
        if Path(program).name == 'sv':
            if args[0] == 'status':
                return ('run: ' if self.running else 'down: ') + str(self.service) + ': 10s'
            if args[2] == 'up':
                self.running = True
                self.assertTrue((self.state / 'INTAKE_PAUSED').exists())
            elif args[2] == 'down':
                self.running = False
        return ''

    def test_pair_commits_binding_with_retention_only_after_verified_remote(self):
        with patch('pair.checked', side_effect=self.fake_checked), patch('pair.prepare_remote') as remote:
            result = pair(self.home, self.prefix, self.request)
        self.assertEqual(result['status'], 'started')
        config = json.loads((self.state / 'config.json').read_text())
        self.assertEqual(config['host_result_retention'], 50)
        self.assertTrue(config['host_result_compaction_enabled'])
        self.assertTrue(config['host_git_retention_enabled'])
        self.assertEqual(config['repository'], 'https://github.com/fixture/private.git')
        self.assertNotIn(self.request['token'], json.dumps(config))
        self.assertEqual((self.state / 'github-token').stat().st_mode & 0o777, 0o600)
        self.assertTrue((self.state / 'paired.json').is_file())
        self.assertFalse((self.state / 'INTAKE_PAUSED').exists())
        self.assertFalse((self.service / 'down').exists())
        remote.assert_called_once()
        with self.assertRaises(ValueError):
            pair(self.home, self.prefix, self.request)

    def test_failed_write_does_not_activate_agent(self):
        with patch('pair.checked', side_effect=self.fake_checked), patch(
                'pair.prepare_remote', side_effect=ValueError('write failed')):
            with self.assertRaises(ValueError):
                pair(self.home, self.prefix, self.request)
        self.assertTrue((self.service / 'down').exists())
        self.assertFalse((self.state / 'INTAKE_PAUSED').exists())
        self.assertFalse((self.state / 'github-token').exists())
        self.assertFalse((self.state / 'config.json').exists())
        self.assertFalse(self.running)
        with patch('pair.checked', side_effect=self.fake_checked), patch('pair.prepare_remote'):
            self.assertEqual(pair(self.home, self.prefix, self.request)['status'], 'started')

    def test_nonempty_remote_refused_before_any_write(self):
        with patch('pair.git_environment', return_value={}), patch(
                'pair.checked', return_value='a' * 40 + '\trefs/heads/main') as checked:
            with self.assertRaisesRegex(ValueError, 'nonempty'):
                prepare_remote(self.state, {'repository': 'https://github.com/fixture/private.git'},
                               self.prefix / 'bin/git')
        checked.assert_called_once()


if __name__ == '__main__':
    unittest.main()
