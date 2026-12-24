"""Isolated packaging/service preparation; never starts or touches real runit."""
from pathlib import Path
import json
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from prepare import prepare


class PreparationTests(unittest.TestCase):
    def test_prepared_service_is_disabled_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            home, prefix = root / 'home', root / 'usr'
            (home / '.local/state/pockethost').mkdir(parents=True)
            (prefix / 'var/service').mkdir(parents=True)
            result = prepare(home, prefix, 'a' * 40)
            state = home / '.local/state/pockethost/local-agent'
            service = prefix / 'var/service/pockethost-local-agent'
            self.assertEqual(result['status'], 'prepared-disabled')
            self.assertTrue(service.is_symlink())
            self.assertTrue((service / 'down').is_file())
            self.assertFalse((state / 'config.json').exists())
            receipt = json.loads((state / 'prepared.json').read_text())
            self.assertEqual(receipt['retention'], {
                'host_result_compaction_enabled': True, 'host_result_retention': 50,
                'host_git_retention_enabled': True})
            self.assertTrue((state / 'bundle/manifest.json').is_file())
            self.assertTrue((state / 'bundle/LICENSE').is_file())
            self.assertIn('test -f', (service / 'run').read_text())
            with self.assertRaises(ValueError):
                prepare(home, prefix, 'b' * 40)
            self.assertEqual(json.loads((state / 'prepared.json').read_text()), receipt)


if __name__ == '__main__':
    unittest.main()
