import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('release', Path(__file__).with_name('release.py'))
release = importlib.util.module_from_spec(spec); spec.loader.exec_module(release)
OLD = 'us-central1-docker.pkg.dev/test-project/ciphex/app@sha256:' + 'a' * 64
NEW = 'us-central1-docker.pkg.dev/test-project/ciphex/app@sha256:' + 'b' * 64
CADDY = 'us-central1-docker.pkg.dev/test-project/ciphex/caddy@sha256:' + 'c' * 64
ADMIN = '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
OVERLAY = b'services:\n  app:\n    environment:\n      NODE_OPTIONS: --max-old-space-size=512\n  preview:\n    image: ${CIPHEX_IMAGE}\n'

class FakeCommands:
    def __init__(self, root):
        self.root = root; self.calls = []; self.running = True; self.preview_running=True; self.image = OLD
        self.inject_pending = False; self.upload_fail = False; self.health_fail = False; self.fail_switch = False
        self.fail_stop = False
        self.fail_config = False
        self.metadata_fail_status = set()
        self.objects = {}; self.download_fail = False; self.corrupt_download = False
    @property
    def image(self): return self.images['app']
    @image.setter
    def image(self, value): self.images={'app':value,'preview':value,'caddy':CADDY}
    def run(self, args, output_file=None):
        self.calls.append(args)
        if args[:2] == ['docker', 'compose']:
            tail = args[args.index(str(self.root / 'opt/ciphex/deploy/gcp/compose.gcp.yaml')) + 1:]
            if tail[:1] == ['ps']: return tail[-1] + '-id'
            if tail[:1] == ['stop']:
                self.running = False
                if self.fail_stop: raise release.ReleaseError('Simulated partial stop failure')
                if self.inject_pending:
                    (self.root / 'var/lib/ciphex/matches/treasury/transactions.json').write_text(json.dumps({'receipts': [], 'pending': None, 'queued': [{'signed': 'persisted'}]}))
                return ''
            if tail[:1] == ['start']: self.running = True; return ''
            if tail[:1] == ['config']:
                if self.fail_config: raise release.ReleaseError('Simulated Compose validation failure')
                return ''
            if tail[:1] == ['up']:
                if self.fail_switch: raise release.ReleaseError('Simulated start failure')
                self.image = release.read_env(self.root / 'etc/ciphex/.env')['CIPHEX_IMAGE']; self.running = True; self.preview_running=True; return ''
        if args[:2] == ['docker', 'inspect']:
            if args[3] == '{{json .Mounts}}':
                return json.dumps([{'Destination': d, 'Source': str(self.root / s)} for d, s in [('/matches','var/lib/ciphex/matches'),('/secrets','var/lib/ciphex/secrets')]])
            service = args[-1].split('-')[0]
            running = self.running if service == 'app' else self.preview_running if service == 'preview' else True
            health = 'unhealthy' if self.health_fail and self.image == NEW else 'healthy'
            return self.images[service] + '|' + str(running).lower() + '|' + health
        if args[:3] == ['docker', 'image', 'inspect']: return json.dumps([args[-1]])
        if args[:2] == ['docker', 'pull']: return ''
        if args[:3] == ['gcloud','secrets','versions']:
            output_file.write(b'test-only-password'); return ''
        if args[:3] == ['gcloud','storage','cp']:
            if args[3].startswith('gs://'):
                if self.download_fail: raise release.ReleaseError('Simulated download failure')
                Path(args[4]).write_bytes(b'corrupted' if self.corrupt_download else self.objects[args[3]])
                return ''
            if self.upload_fail: raise release.ReleaseError('Simulated upload failure')
            if args[4].endswith('.enc.json') and json.loads(Path(args[3]).read_text()).get('status') in self.metadata_fail_status:
                raise release.ReleaseError('Simulated public metadata upload failure')
            self.objects[args[4]] = Path(args[3]).read_bytes()
            return ''
        if args[:2] == ['openssl','enc']:
            data = Path(args[args.index('-in')+1]).read_bytes()
            transformed = data[4:][::-1] if '-d' in args else b'FAKE' + data[::-1]
            Path(args[args.index('-out')+1]).write_bytes(transformed); return ''
        raise AssertionError(args)

class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        for f, data in {
            'etc/ciphex/.env': 'CIPHEX_IMAGE='+OLD+'\nCADDY_IMAGE='+CADDY+'\nGCP_PROJECT_ID=test-project\nCIPHEX_BACKUP_BUCKET=test-backups\nSOLO_RPC=https://rpc.invalid/private-token\nCIPHEX_MAINTAINERS=0xoperator\n',
            'etc/ciphex/Caddyfile': 'test config',
            'opt/ciphex/compose.yaml': 'services: {}',
            'opt/ciphex/compose.sepolia.yaml': 'services: {}',
            'opt/ciphex/deploy/gcp/compose.gcp.yaml': 'services: {}',
            'etc/systemd/system/ciphex.service': 'test unit',
            'var/lib/ciphex/matches/treasury/transactions.json': json.dumps({'receipts': [], 'pending': None}),
            'var/lib/ciphex/matches/game.json': '{"step":40}',
            'var/lib/ciphex/secrets/private.json': '{"private":"test-only"}'
        }.items():
            p = self.root / f; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(data)
        self.commands = FakeCommands(self.root)
        self.instance = release.Release(self.root, self.commands, sleep=lambda _:None)
    def test_preflight_has_no_mutations_or_secret_values(self):
        result = self.instance.preflight(NEW)
        self.assertNotIn('private-token', json.dumps(result))
        self.assertEqual(result['mode'], 'read-only-preflight')
        self.assertFalse(any(x[0] != 'docker' or 'stop' in x or 'up' in x for x in self.commands.calls))
        self.assertFalse((self.root / 'var/lib/ciphex/releases').exists())
    def test_backup_only_restores_original_service_and_never_switches(self):
        before=self.instance.env_path.read_bytes()
        result=self.instance.backup()
        self.assertEqual(result['status'],'backup-complete-original-healthy')
        self.assertTrue(result['backup']['remoteDownloadRestoreVerified'])
        self.assertEqual(self.instance.env_path.read_bytes(),before)
        self.assertTrue(self.commands.running)
        self.assertFalse(any('up' in c or 'pull' in c for c in self.commands.calls))
    def test_backup_only_failure_resumes_original(self):
        self.commands.download_fail=True
        with self.assertRaisesRegex(release.ReleaseError,'download'): self.instance.backup()
        self.assertTrue(self.commands.running)
        self.assertEqual(self.commands.image,OLD)
    def test_backup_only_pending_refused_and_original_resumed(self):
        self.commands.inject_pending=True
        with self.assertRaisesRegex(release.ReleaseError,'pending/queued'): self.instance.backup()
        self.assertTrue(self.commands.running)
        self.assertFalse(self.instance.releases.exists())
    def test_upgrade_roundtrip_preserves_config_state_and_pins_baseline(self):
        before = (self.root / 'etc/ciphex/.env').read_text()
        result = self.instance.apply(NEW, True)
        self.assertEqual(result['status'], 'healthy')
        self.assertEqual(result['previous']['app']['digest'], OLD)
        self.assertEqual(result['previous']['caddy']['digest'], CADDY)
        self.assertTrue(result['backup']['localRestoreVerified'])
        self.assertTrue(result['backup']['remoteDownloadRestoreVerified'])
        self.assertEqual((self.root / 'etc/ciphex/.env').read_text(), before.replace(OLD, NEW))
        self.assertEqual((self.root / 'var/lib/ciphex/matches/game.json').read_text(), '{"step":40}')
        self.assertEqual(list((self.root / 'run').iterdir()), [])
        self.assertTrue(Path(result['backup']['local']).is_file())
        self.assertEqual([x for x in self.commands.calls if 'stop' in x][0][-1], 'app')
    def test_queued_race_after_stop_restarts_old_without_switch_or_backup(self):
        self.commands.inject_pending = True
        with self.assertRaisesRegex(release.ReleaseError, 'pending/queued'): self.instance.apply(NEW, True)
        self.assertTrue(self.commands.running)
        self.assertEqual(self.commands.image, OLD)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], OLD)
        self.assertFalse(self.instance.releases.exists())
    def test_pending_refused_and_malformed_schema_fails_closed(self):
        for journal in [{'receipts':[], 'pending':{'hash':'x'}}, {'receipts':[], 'pending':None, 'queued':[{}]}]:
            self.instance.journal.write_text(json.dumps(journal)); self.commands.running=False
            with self.assertRaisesRegex(release.ReleaseError,'pending/queued'): self.instance.stopped()
        self.instance.journal.write_text('{}')
        with self.assertRaisesRegex(release.ReleaseError,'schema'): self.instance.preflight(NEW)
    def test_backup_upload_failure_restarts_unchanged_worker(self):
        self.commands.upload_fail = True
        with self.assertRaisesRegex(release.ReleaseError,'upload'): self.instance.apply(NEW,True)
        self.assertTrue(self.commands.running); self.assertEqual(self.commands.image,OLD)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], OLD)
    def test_partial_stop_failure_restarts_the_unchanged_container(self):
        self.commands.fail_stop=True
        with self.assertRaisesRegex(release.ReleaseError,'partial stop'): self.instance.apply(NEW,True)
        self.assertTrue(self.commands.running)
        self.assertEqual(self.commands.image,OLD)
    def test_denied_backup_download_resumes_old_worker_without_switch(self):
        self.commands.download_fail=True
        with self.assertRaisesRegex(release.ReleaseError,'download'): self.instance.apply(NEW,True)
        self.assertTrue(self.commands.running); self.assertEqual(self.commands.image,OLD)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'],OLD)
        self.assertFalse(any('up' in call for call in self.commands.calls))
    def test_corrupted_remote_backup_resumes_old_worker_without_switch(self):
        self.commands.corrupt_download=True
        with self.assertRaisesRegex(release.ReleaseError,'checksum'): self.instance.apply(NEW,True)
        self.assertTrue(self.commands.running); self.assertEqual(self.commands.image,OLD)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'],OLD)
        self.assertFalse(any('up' in call for call in self.commands.calls))
    def test_after_switch_failure_does_not_restore_stale_state_or_restart_old(self):
        self.commands.fail_switch=True
        with self.assertRaisesRegex(release.ReleaseError,'start failure'): self.instance.apply(NEW,True)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], NEW)
        self.assertFalse(any('start' in x for x in self.commands.calls))
        self.assertEqual((self.root/'var/lib/ciphex/matches/game.json').read_text(),'{"step":40}')
    def test_mutable_tag_and_missing_compatibility_refused(self):
        with self.assertRaisesRegex(release.ReleaseError,'immutable'): self.instance.preflight('repo:latest')
        with self.assertRaisesRegex(release.ReleaseError,'compatibility'): self.instance.apply(NEW)
        self.assertFalse(self.commands.calls)
    def test_code_rollback_can_recover_an_unhealthy_stopped_candidate_without_rewinding_data(self):
        self.commands.image=NEW; self.commands.health_fail=True; self.commands.running=False
        self.instance.set_image(NEW)
        (self.root/'var/lib/ciphex/matches/game.json').write_text('{"step":41}')
        result=self.instance.apply(OLD,True,rollback=True)
        self.assertEqual(result['status'],'healthy')
        self.assertEqual(self.commands.image,OLD)
        self.assertEqual((self.root/'var/lib/ciphex/matches/game.json').read_text(),'{"step":41}')
    def test_rollback_recovers_partial_app_preview_replace(self):
        self.instance.set_image(NEW)
        self.commands.images['app']=NEW
        self.commands.images['preview']=OLD
        with self.assertRaisesRegex(release.ReleaseError,'differ'): self.instance.preflight(OLD)
        self.assertEqual(self.instance.apply(OLD,True,rollback=True)['status'],'healthy')
        self.assertEqual(self.commands.images['app'],OLD)
        self.assertEqual(self.commands.images['preview'],OLD)
    def test_rollback_recovers_env_switch_before_container_creation_failure(self):
        self.instance.set_image(NEW)
        self.commands.running=False
        self.assertEqual(self.commands.image,OLD)
        self.assertEqual(self.instance.apply(OLD,True,rollback=True)['status'],'healthy')
        self.assertTrue(self.commands.running)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'],OLD)
    def test_rollback_recovers_stopped_app_and_preview(self):
        self.commands.image=NEW; self.instance.set_image(NEW)
        self.commands.running=False; self.commands.preview_running=False
        result=self.instance.apply(OLD,True,rollback=True)
        self.assertEqual(result['status'],'healthy')
        self.assertTrue(self.commands.running and self.commands.preview_running)
    def test_real_openssl_encryption_and_isolated_restore_when_available(self):
        import shutil
        openssl=shutil.which('openssl') or (str(Path('C:/Program Files/Git/usr/bin/openssl.exe')) if Path('C:/Program Files/Git/usr/bin/openssl.exe').exists() else None)
        if not openssl: self.skipTest('OpenSSL not installed')
        original=self.commands.run
        def commands(args,output_file=None):
            if args[:2]==['openssl','enc']:
                self.commands.calls.append(args)
                return release.Commands().run([openssl]+args[1:],output_file)
            return original(args,output_file)
        self.commands.run=commands
        result=self.instance.apply(NEW,True)
        encrypted=Path(result['backup']['local']).read_bytes()
        self.assertTrue(encrypted.startswith(b'Salted__'))
        self.assertNotIn(b'test-only-password',encrypted)
        self.assertTrue(result['backup']['localRestoreVerified'])
    def test_restore_rejects_traversal_and_changed_bytes(self):
        import tarfile, io
        archive=self.root/'bad.tar.gz'
        with tarfile.open(archive,'w:gz') as tar:
            entry=tarfile.TarInfo('../escape');entry.size=1;tar.addfile(entry,io.BytesIO(b'x'))
        with self.assertRaisesRegex(release.ReleaseError,'Unsafe'): release.Release.verify_restore(archive,self.root/'restore',{})
        with tarfile.open(archive,'w:gz') as tar:
            entry=tarfile.TarInfo('file');entry.size=1;tar.addfile(entry,io.BytesIO(b'x'))
        with self.assertRaisesRegex(release.ReleaseError,'match'): release.Release.verify_restore(archive,self.root/'restore',{'file':'wronghash'})

    def maintained_overlay(self):
        path = self.root / 'opt/ciphex/deploy/gcp/compose.gcp.yaml'
        path.write_bytes(OVERLAY)
        return path

    def test_default_upgrade_does_not_load_optional_maintainer_helper(self):
        with patch.object(release, 'maintainer_module', side_effect=AssertionError('optional helper loaded')):
            self.assertEqual(self.instance.apply(NEW, True)['status'], 'healthy')

    def test_maintainer_plan_is_read_only_and_wrong_identity_fails_before_stop(self):
        path = self.maintained_overlay()
        plan = self.instance.maintainer_change(ADMIN)
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertEqual(plan['summary']['administrator'], ADMIN)
        self.assertFalse(self.commands.calls)
        self.assertFalse(self.instance.releases.exists())
        with self.assertRaisesRegex(release.ReleaseError, 'approved'):
            self.instance.apply(NEW, True, maintainer='0x' + '1' * 40)
        self.assertFalse(any('stop' in call for call in self.commands.calls))

    def test_maintainer_upgrade_backs_up_original_overlay_and_validates_before_start(self):
        import io, tarfile
        path = self.maintained_overlay()
        result = self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertIn(ADMIN.encode(), path.read_bytes())
        undo = self.instance.releases / result['maintainerConfig']['undoFile']
        self.assertTrue(undo.is_file())
        archive = Path(result['backup']['local']).read_bytes()[4:][::-1]
        with tarfile.open(fileobj=io.BytesIO(archive), mode='r:gz') as tar:
            self.assertEqual(tar.extractfile('opt/ciphex/deploy/gcp/compose.gcp.yaml').read(), OVERLAY)
        config_index = next(i for i, call in enumerate(self.commands.calls) if call[-2:] == ['config', '--quiet'])
        start_index = next(i for i, call in enumerate(self.commands.calls) if 'up' in call)
        self.assertLess(config_index, start_index)
        self.assertNotIn('beforeBase64', json.dumps(result))

    def test_overlay_changed_after_review_is_preserved_and_original_resumed(self):
        path = self.maintained_overlay()
        original = self.instance.snapshot
        def changed(*args):
            result = original(*args)
            path.write_bytes(OVERLAY + b'# concurrent operator change\n')
            return result
        with patch.object(self.instance, 'snapshot', changed):
            with self.assertRaisesRegex(release.ReleaseError, 'changed after release review'):
                self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertEqual(path.read_bytes(), OVERLAY + b'# concurrent operator change\n')
        self.assertTrue(self.commands.running)
        self.assertEqual(self.commands.image, OLD)
        self.assertFalse(any('up' in call for call in self.commands.calls))

    def test_compose_validation_failure_restores_config_before_original_start(self):
        path = self.maintained_overlay(); self.commands.fail_config = True
        before = self.instance.env_path.read_bytes()
        with self.assertRaisesRegex(release.ReleaseError, 'Compose validation'):
            self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertEqual(self.instance.env_path.read_bytes(), before)
        self.assertTrue(self.commands.running)
        self.assertFalse(any('up' in call for call in self.commands.calls))

    def test_pre_start_image_write_failure_restores_exact_env_and_config(self):
        path = self.maintained_overlay(); before = self.instance.env_path.read_bytes()
        real_set = self.instance.set_image
        def partial(image):
            real_set(image)
            raise release.ReleaseError('Simulated failure after environment replacement')
        with patch.object(self.instance, 'set_image', partial):
            with self.assertRaisesRegex(release.ReleaseError, 'after environment'):
                self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertEqual(self.instance.env_path.read_bytes(), before)
        self.assertTrue(self.commands.running)
        self.assertEqual(self.commands.image, OLD)
        self.assertFalse(any('up' in call for call in self.commands.calls))

    def test_partial_config_write_failure_is_compensated_even_when_helper_did_not_return(self):
        path = self.maintained_overlay()
        module = release.maintainer_module(); original = module.MaintainerConfig.apply
        def partial(config, *args):
            original(config, *args)
            raise OSError('simulated post-replacement failure')
        with patch.object(module.MaintainerConfig, 'apply', partial):
            with self.assertRaises(OSError): self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertTrue(self.commands.running)

    def test_failed_config_compensation_does_not_resume_worker(self):
        path = self.maintained_overlay(); original = self.commands.run
        def changed(args, output_file=None):
            if args[-2:] == ['config', '--quiet']:
                path.write_bytes(path.read_bytes() + b'# changed during validation\n')
                raise release.ReleaseError('Simulated validation failure')
            return original(args, output_file)
        self.commands.run = changed
        with self.assertRaisesRegex(release.ReleaseError, 'changed since release'):
            self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertFalse(self.commands.running)
        self.assertFalse(any('start' in call for call in self.commands.calls))

    def test_health_failure_retains_new_configuration_for_deliberate_rollback(self):
        path = self.maintained_overlay(); self.commands.health_fail = True
        with self.assertRaisesRegex(release.ReleaseError, 'healthy'):
            self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertIn(ADMIN.encode(), path.read_bytes())
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], NEW)
        self.assertFalse(any('start' in call for call in self.commands.calls))
        self.assertEqual((self.root / 'var/lib/ciphex/matches/game.json').read_text(), '{"step":40}')

    def test_deliberate_rollback_restores_origin_config_but_retains_latest_game_and_journal(self):
        path = self.maintained_overlay()
        upgraded = self.instance.apply(NEW, True, maintainer=ADMIN)
        game = self.root / 'var/lib/ciphex/matches/game.json'; game.write_text('{"step":41}')
        journal = b'{"receipts":[{"hash":"new-confirmed"}],"pending":null}'
        self.instance.journal.write_bytes(journal)
        result = self.instance.apply(OLD, True, rollback=True, rollback_record=upgraded)
        self.assertEqual(result['status'], 'healthy')
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertEqual(game.read_text(), '{"step":41}')
        self.assertEqual(self.instance.journal.read_bytes(), journal)
        self.assertEqual(result['maintainerConfigRestored']['originatingRelease'], upgraded['id'])
        with self.assertRaisesRegex(release.ReleaseError, 'configuration-restoring release'):
            self.instance.apply(NEW, True, rollback=True, rollback_record=result)

    def test_rollback_config_validation_failure_restores_candidate_config_before_start(self):
        path = self.maintained_overlay()
        upgraded = self.instance.apply(NEW, True, maintainer=ADMIN)
        enabled = path.read_bytes(); self.commands.fail_config = True
        with self.assertRaisesRegex(release.ReleaseError, 'Compose validation'):
            self.instance.apply(OLD, True, rollback=True, rollback_record=upgraded)
        self.assertEqual(path.read_bytes(), enabled)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], NEW)
        self.assertTrue(self.commands.running)
        self.assertEqual(self.commands.image, NEW)

    def test_rollback_rejects_bad_undo_reference_or_external_config_change_before_stop(self):
        path = self.maintained_overlay()
        upgraded = self.instance.apply(NEW, True, maintainer=ADMIN)
        self.commands.calls.clear()
        bad = {**upgraded, 'maintainerConfig': {**upgraded['maintainerConfig'], 'undoFile': '../outside.json'}}
        with self.assertRaisesRegex(release.ReleaseError, 'recovery file reference'):
            self.instance.apply(OLD, True, rollback=True, rollback_record=bad)
        path.write_bytes(path.read_bytes() + b'# later change\n')
        with self.assertRaisesRegex(release.ReleaseError, 'changed since release'):
            self.instance.apply(OLD, True, rollback=True, rollback_record=upgraded)
        self.assertFalse(any('stop' in call for call in self.commands.calls))

    def test_cli_upgrade_plan_includes_only_public_maintainer_summary(self):
        import contextlib, io
        path = self.maintained_overlay(); output = io.StringIO()
        with patch.object(release, 'Release', return_value=self.instance), contextlib.redirect_stdout(output):
            release.main(['upgrade', '--image', NEW, '--maintainer', ADMIN])
        result = json.loads(output.getvalue())
        self.assertEqual(result['maintainerConfig']['administrator'], ADMIN)
        self.assertNotIn('private-token', output.getvalue())
        self.assertNotIn('beforeBase64', output.getvalue())
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertFalse(any('stop' in call for call in self.commands.calls))

    def test_cli_rollback_plan_uses_origin_and_rejects_record_identity_mismatch(self):
        import contextlib, io
        path = self.maintained_overlay()
        upgraded = self.instance.apply(NEW, True, maintainer=ADMIN)
        record_path = self.instance.releases / (upgraded['id'] + '.json')
        enabled = path.read_bytes(); output = io.StringIO(); self.commands.calls.clear()
        with patch.object(release, 'Release', return_value=self.instance), contextlib.redirect_stdout(output):
            release.main(['rollback', '--release', str(record_path)])
        self.assertEqual(json.loads(output.getvalue())['maintainerConfig']['operation'], 'restore')
        self.assertEqual(path.read_bytes(), enabled)
        self.assertFalse(any('stop' in call for call in self.commands.calls))
        record_path.write_text(json.dumps({**upgraded, 'id': '20261218T100000Z-12345678'}))
        with patch.object(release, 'Release', return_value=self.instance):
            with self.assertRaisesRegex(release.ReleaseError, 'identity does not match'):
                release.main(['rollback', '--release', str(record_path)])

    def test_missing_undo_after_partial_config_change_never_restarts_original(self):
        path = self.maintained_overlay(); module = release.maintainer_module()
        original = module.MaintainerConfig.apply
        def partial(config, plan, undo):
            original(config, plan, undo)
            undo.unlink()
            raise OSError('simulated missing undo after overlay replacement')
        with patch.object(module.MaintainerConfig, 'apply', partial):
            with self.assertRaisesRegex(release.ReleaseError, 'undo record is missing'):
                self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertIn(ADMIN.encode(), path.read_bytes())
        self.assertFalse(self.commands.running)
        self.assertFalse(any('start' in call or 'up' in call for call in self.commands.calls))

    def test_remote_metadata_has_recovery_information_before_start_and_matches_final_local(self):
        self.maintained_overlay(); original = self.commands.run; witnessed = []
        def inspect(args, output_file=None):
            if args[:2] == ['docker', 'compose'] and 'up' in args:
                records = [json.loads(data) for name, data in self.commands.objects.items() if name.endswith('.enc.json')]
                self.assertEqual(len(records), 1)
                self.assertEqual(records[0]['status'], 'switching')
                self.assertEqual(records[0]['maintainerConfig']['administrator'], ADMIN)
                self.assertNotIn('beforeBase64', json.dumps(records[0]))
                witnessed.append(True)
            return original(args, output_file)
        self.commands.run = inspect
        result = self.instance.apply(NEW, True, maintainer=ADMIN)
        remote = json.loads(self.commands.objects[result['backup']['remote'] + '.json'])
        local = json.loads((self.instance.releases / (result['id'] + '.json')).read_text())
        self.assertEqual(witnessed, [True]); self.assertEqual(remote, result); self.assertEqual(remote, local)
        self.assertEqual(remote['status'], 'healthy')

    def test_backup_final_metadata_status_is_synchronized(self):
        result = self.instance.backup()
        remote = json.loads(self.commands.objects[result['backup']['remote'] + '.json'])
        self.assertEqual(remote, result)
        self.assertEqual(remote['status'], 'backup-complete-original-healthy')

    def test_pre_start_metadata_failure_restores_config_and_records_original_resumed(self):
        path = self.maintained_overlay(); self.commands.metadata_fail_status.add('switching')
        with self.assertRaisesRegex(release.ReleaseError, 'metadata synchronization failed'):
            self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertEqual(path.read_bytes(), OVERLAY)
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], OLD)
        self.assertTrue(self.commands.running)
        self.assertFalse(any('up' in call for call in self.commands.calls))
        record_path = next(p for p in self.instance.releases.glob('*.json') if not p.name.endswith('.maintainer-undo.json'))
        record = json.loads(record_path.read_text())
        self.assertEqual(record['status'], 'pre-start-failed-original-resumed')
        self.assertEqual(record['metadataSync']['status'], 'failed')
        self.commands.metadata_fail_status.clear(); self.instance.sync_release(record)
        self.assertEqual(json.loads(self.commands.objects[record['backup']['remote'] + '.json']), record)

    def test_post_start_metadata_failure_does_not_rewind_and_can_retry_upload_only(self):
        path = self.maintained_overlay(); self.commands.metadata_fail_status.add('healthy')
        with self.assertRaisesRegex(release.ReleaseError, 'metadata synchronization failed'):
            self.instance.apply(NEW, True, maintainer=ADMIN)
        self.assertEqual(self.commands.image, NEW); self.assertTrue(self.commands.running)
        self.assertIn(ADMIN.encode(), path.read_bytes())
        self.assertEqual(release.read_env(self.instance.env_path)['CIPHEX_IMAGE'], NEW)
        self.assertFalse(any('start' in call for call in self.commands.calls))
        record_path = next(p for p in self.instance.releases.glob('*.json') if not p.name.endswith('.maintainer-undo.json'))
        record = json.loads(record_path.read_text())
        self.assertEqual(record['status'], 'metadata-sync-failed')
        self.assertEqual(record['metadataSync']['intendedStatus'], 'healthy')
        self.assertIn('do not redeploy', record['metadataSync']['action'])
        self.commands.metadata_fail_status.clear(); self.commands.calls.clear()
        self.instance.sync_release(record)
        self.assertEqual(record['status'], 'healthy')
        self.assertEqual(json.loads(self.commands.objects[record['backup']['remote'] + '.json']), record)
        self.assertTrue(all(call[:3] == ['gcloud', 'storage', 'cp'] for call in self.commands.calls))

    def test_private_undo_fields_are_never_uploaded_as_release_metadata(self):
        self.maintained_overlay(); result = self.instance.apply(NEW, True, maintainer=ADMIN)
        self.commands.calls.clear()
        for location in ('root', 'maintainerConfig'):
            bad = {**result, 'maintainerConfig': dict(result['maintainerConfig'])}
            (bad if location == 'root' else bad['maintainerConfig'])['beforeBase64'] = 'private-overlay'
            with self.assertRaisesRegex(release.ReleaseError, 'metadata'):
                self.instance.sync_release(bad)
        self.assertFalse(self.commands.calls)

    def test_metadata_upload_sees_local_pending_and_private_temporary_public_payload(self):
        result = self.instance.backup(); original = self.commands.run; observations = []
        def inspect(args, output_file=None):
            if args[:3] == ['gcloud', 'storage', 'cp'] and args[4].endswith('.enc.json'):
                local_path = self.instance.releases / (result['id'] + '.json')
                local = json.loads(local_path.read_text())
                public = json.loads(Path(args[3]).read_text())
                self.assertEqual(local['metadataSync']['status'], 'pending')
                self.assertEqual(public['metadataSync']['status'], 'synced')
                self.assertNotEqual(Path(args[3]), local_path)
                if __import__('os').name != 'nt':
                    self.assertEqual(Path(args[3]).stat().st_mode & 0o777, 0o600)
                observations.append(Path(args[3]))
            return original(args, output_file)
        self.commands.run = inspect
        self.instance.sync_release(result)
        self.assertEqual(len(observations), 1)
        self.assertFalse(observations[0].exists())
        self.assertEqual(json.loads((self.instance.releases / (result['id'] + '.json')).read_text())['metadataSync']['status'], 'synced')

    def test_interrupted_upload_never_records_false_confirmation(self):
        result = self.instance.backup(); original = self.commands.run
        def interrupted(args, output_file=None):
            if args[:3] == ['gcloud', 'storage', 'cp']: raise KeyboardInterrupt()
            return original(args, output_file)
        self.commands.run = interrupted
        with self.assertRaises(KeyboardInterrupt): self.instance.sync_release(result)
        local = json.loads((self.instance.releases / (result['id'] + '.json')).read_text())
        self.assertEqual(local['metadataSync']['status'], 'pending')
        self.assertEqual(list(self.instance.releases.glob('.public-release-*')), [])
        self.commands.run = original; self.instance.sync_release(local)
        self.assertEqual(local['metadataSync']['status'], 'synced')

    def test_metadata_only_cli_has_no_runtime_actions_and_validates_record_path(self):
        import contextlib, io, sys, types
        result = self.instance.backup(); record_path = self.instance.releases / (result['id'] + '.json')
        self.commands.calls.clear(); output = io.StringIO()
        with patch.object(release, 'Release', return_value=self.instance), contextlib.redirect_stdout(output):
            release.main(['sync-metadata', '--release', str(record_path)])
        self.assertEqual(json.loads(output.getvalue())['mode'], 'read-only-metadata-preflight')
        self.assertFalse(self.commands.calls)
        fake_fcntl = types.SimpleNamespace(LOCK_EX=1, LOCK_NB=2, flock=lambda *args: None)
        def fake_open(*args, **kwargs): return (self.root / 'release.lock').open('a')
        with patch.object(release, 'Release', return_value=self.instance), patch.dict(sys.modules, {'fcntl': fake_fcntl}), \
             patch.object(release, 'open', fake_open, create=True), patch.object(release.os, 'geteuid', return_value=0, create=True), \
             contextlib.redirect_stdout(io.StringIO()):
            release.main(['sync-metadata', '--release', str(record_path), '--apply'])
        self.assertTrue(self.commands.calls)
        self.assertTrue(all(call[:3] == ['gcloud', 'storage', 'cp'] for call in self.commands.calls))
        self.commands.calls.clear()
        outside = self.root / record_path.name; outside.write_text(record_path.read_text())
        with patch.object(release, 'Release', return_value=self.instance):
            with self.assertRaisesRegex(release.ReleaseError, 'release record from'):
                release.main(['sync-metadata', '--release', str(outside)])
        self.assertFalse(self.commands.calls)

if __name__ == '__main__': unittest.main()
