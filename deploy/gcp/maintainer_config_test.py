import importlib.util
import json
from pathlib import Path
import stat
import sys
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('maintainer_config', Path(__file__).with_name('maintainer_config.py'))
m = importlib.util.module_from_spec(spec); sys.modules[spec.name] = m; spec.loader.exec_module(m)

SOURCE = b'''# retain comments
services:
  app:
    image: ${CIPHEX_IMAGE:?required}
    environment:
      NODE_OPTIONS: ${CIPHEX_NODE_OPTIONS:---max-old-space-size=512}
    volumes:
      - /var/lib/ciphex/matches:/matches
  preview:
    environment:
      NODE_OPTIONS: --max-old-space-size=64
'''
LINE = ("      CIPHEX_MAINTAINERS: '" + m.APPROVED_ADMIN + "'\n").encode()


class MaintainerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.config = m.MaintainerConfig(self.root)
        self.config.path.parent.mkdir(parents=True)
        self.config.path.write_bytes(SOURCE)
        self.undo = self.root / 'maintainer-undo.json'

    def tearDown(self):
        self.tmp.cleanup()

    def test_exact_minimal_insertion_and_read_only_plan(self):
        plan = self.config.plan()
        self.assertEqual(self.config.path.read_bytes(), SOURCE)
        self.assertFalse(self.undo.exists())
        self.assertEqual(plan.after.replace(LINE, b'', 1), SOURCE)
        self.assertEqual(plan.after.count(LINE), 1)
        self.assertEqual(plan.summary()['administrator'], m.APPROVED_ADMIN)
        self.assertNotIn('NODE_OPTIONS', json.dumps(plan.summary()))

    def test_apply_is_idempotent_and_exact_rollback(self):
        plan = self.config.plan()
        self.config.apply(plan, self.undo)
        saved = self.undo.read_bytes()
        self.config.apply(plan, self.undo)
        self.assertEqual(saved, self.undo.read_bytes())
        self.assertEqual(self.config.path.read_bytes(), plan.after)
        if sys.platform != 'win32':
            self.assertEqual(stat.S_IMODE(self.undo.stat().st_mode), 0o600)
        self.config.rollback(self.undo)
        self.assertEqual(self.config.path.read_bytes(), SOURCE)
        self.assertTrue(self.config.rollback(self.undo)['alreadyRestored'])

    def test_original_durable_before_replace_and_retry_after_failed_replace(self):
        plan = self.config.plan()
        def fail(*args):
            self.assertTrue(self.undo.exists())
            self.assertEqual(self.config.path.read_bytes(), SOURCE)
            raise OSError('simulated replacement failure')
        with patch.object(m, '_replace', fail):
            with self.assertRaises(OSError): self.config.apply(plan, self.undo)
        self.config.apply(plan, self.undo)
        self.config.rollback(self.undo)
        self.assertEqual(self.config.path.read_bytes(), SOURCE)

    def test_concurrent_edit_not_overwritten_apply_or_rollback(self):
        plan = self.config.plan()
        self.config.path.write_bytes(SOURCE + b'# another operator\n')
        with self.assertRaises(m.MaintainerError): self.config.apply(plan, self.undo)
        self.assertFalse(self.undo.exists())
        self.config.path.write_bytes(SOURCE)
        self.config.apply(plan, self.undo)
        changed = plan.after + b'# another operator\n'
        self.config.path.write_bytes(changed)
        with self.assertRaises(m.MaintainerError): self.config.rollback(self.undo)
        self.assertEqual(self.config.path.read_bytes(), changed)

    def test_recovery_hash_and_identity_cannot_be_substituted(self):
        self.config.apply(self.config.plan(), self.undo)
        record = json.loads(self.undo.read_text())
        for field in ('beforeSha256', 'afterSha256', 'target', 'administrator'):
            bad = {**record, field: 'corrupted'}
            self.undo.write_text(json.dumps(bad))
            with self.assertRaises(m.MaintainerError): self.config.rollback(self.undo)
        self.undo.write_text(json.dumps(record))
        self.config.rollback(self.undo)

    def test_conflicting_ambiguous_yaml_rejected(self):
        cases = [SOURCE.replace(b'    environment:', b'    environment: {}'),
                 SOURCE.replace(b'      NODE_OPTIONS:', b'      <<:'),
                 SOURCE.replace(b'      NODE_OPTIONS:', b'      - NODE_OPTIONS='),
                 SOURCE.replace(b'  app:', b'  app: &shared'),
                 SOURCE.replace(b'    image:', b'    <<: *other\n    image:'),
                 SOURCE.replace(b'    environment:', b'    environment:\n    environment:'),
                 SOURCE.replace(b'    environment:', b'    environment:\n      CIPHEX_MAINTAINERS: ${UNREVIEWED}'),
                 SOURCE.replace(b'  app:', b'  app:\n  app:'),
                 SOURCE.replace(b'    image:', b'\timage:')]
        for case in cases:
            with self.subTest(case=cases.index(case)):
                with self.assertRaises(m.MaintainerError): m.render(case)
        with self.assertRaises(m.MaintainerError): m.render(SOURCE, '0x' + '1' * 40)

    def test_line_endings_missing_environment_and_existing_approved(self):
        crlf = SOURCE.replace(b'\n', b'\r\n')
        after = m.render(crlf)
        self.assertEqual(after.replace(LINE.replace(b'\n', b'\r\n'), b'', 1), crlf)
        self.assertEqual(m.render(after), after)
        self.assertIn(LINE, m.render(b'services:\n  app:'))
        duplicate = SOURCE.replace(b'    environment:\n', b'    environment:\n' + LINE + LINE)
        with self.assertRaises(m.MaintainerError): m.render(duplicate)

    def test_tracked_overlay_supported_without_rewriting_unrelated_bytes(self):
        source = Path(__file__).with_name('compose.gcp.yaml').read_bytes()
        after = m.render(source)
        line = LINE.replace(b'\n', b'\r\n') if b'\r\n' in source else LINE
        self.assertEqual(after.replace(line, b'', 1), source)


if __name__ == '__main__': unittest.main()
