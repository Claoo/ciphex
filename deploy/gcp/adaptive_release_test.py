import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).parent))
import adaptive_release as adaptive
import release_test as base

class AdaptiveReleaseTest(unittest.TestCase):
    def setUp(self):
        base.ReleaseTest.setUp(self)
        self.overlay=self.root/adaptive.OVERLAY
        self.overlay.write_bytes(base.OVERLAY.replace(b'      NODE_OPTIONS:',("      CIPHEX_MAINTAINERS: '"+adaptive.APPROVED_ADMIN+"'\n      NODE_OPTIONS:").encode()))
        self.rooms=[{'id':'ranked-'+'1'*24,'state':'started','config':{'version':9},'seats':[{'code':'private-guest-code'}]},{'id':'ranked-'+'2'*24,'state':'cancelled','config':{'version':9}}]
        (self.root/adaptive.ROOMS).write_text(json.dumps(self.rooms))
        self.manifest={'schema':1,'chainId':11155111,'rulesetId':adaptive.RULESET,'topologyHash':adaptive.TOPOLOGY,'deploymentId':'adaptive-live-test','bundleHash':'a'*64,**{k:'0x'+str(i+1)*40 for i,k in enumerate(['factory','model','keeper','token','backing','checkout'])},'libraries':{k:'0x'+'7'*40 for k in adaptive.LIBRARIES},'codeHashes':{k:'0x'+'8'*64 for k in ['factory','model','checkout',*adaptive.LIBRARIES]}}
        self.source=self.root/'public-manifest.json';self.source.write_text(json.dumps(self.manifest))
        self.instance=adaptive.AdaptiveRelease(self.root,self.commands,sleep=lambda _:None)
        self.original={p:self.root.joinpath(p).read_bytes() for p in [adaptive.OVERLAY,adaptive.ROOMS,'etc/ciphex/.env','var/lib/ciphex/matches/treasury/transactions.json','var/lib/ciphex/secrets/private.json']}
    def plan(self):return self.instance.plan(base.NEW,self.source,'adaptive-live-test')
    def apply(self):return self.instance.apply_fresh(base.NEW,self.source,'adaptive-live-test')
    def assert_original(self):
        for p,data in self.original.items():self.assertEqual((self.root/p).read_bytes(),data,p)
        self.assertFalse((self.root/adaptive.MANIFEST).exists());self.assertFalse((self.root/adaptive.RETIRED).exists())
    def test_readonly_plan_counts_and_no_secrets(self):
        p=self.plan()['summary'];self.assertEqual(p['existingRooms'],2);self.assertEqual(p['newlyRetired'],2);self.assertEqual(p['maxMatches'],10)
        text=json.dumps(p);self.assertNotIn('private-guest-code',text);self.assertNotIn('private-token',text)
        self.assert_original();self.assertFalse(any('stop' in c or 'pull' in c for c in self.commands.calls))
    def test_activation_backup_first_preserves_every_original_game_record(self):
        original_atomic=adaptive.atomic_cas
        def checked_atomic(path,before,after):
            if str(path).endswith(('ranked-v9-adaptive-deployment.json','compose.gcp.yaml','retired.json')) and after is not None:
                self.assertTrue(any(c[:3]==['gcloud','storage','cp'] and c[3].startswith('gs://') for c in self.commands.calls),'remote backup download must precede mutation')
                undos=list(self.instance.releases.glob('*.adaptive-undo.json'));self.assertEqual(len(undos),1)
                recovery=json.loads(undos[0].read_text());self.assertEqual(len(recovery['changes']),4)
            return original_atomic(path,before,after)
        with patch.object(adaptive,'atomic_cas',side_effect=checked_atomic):result=self.apply()
        self.assertTrue(result['backup']['localRestoreVerified']);self.assertTrue(result['backup']['remoteDownloadRestoreVerified']);self.assertFalse(result['publicAcceptanceVerified'])
        self.assertEqual(self.commands.image,base.NEW)
        for p in [adaptive.ROOMS,'var/lib/ciphex/matches/treasury/transactions.json','var/lib/ciphex/secrets/private.json']:self.assertEqual((self.root/p).read_bytes(),self.original[p])
        self.assertEqual(json.loads((self.root/adaptive.RETIRED).read_text()),[r['id'] for r in self.rooms])
        text=self.overlay.read_text();self.assertIn("CIPHEX_MAX_MATCHES: '10'",text);self.assertIn(adaptive.APPROVED_ADMIN,text);self.assertIn('NODE_OPTIONS: --max-old-space-size=512',text);self.assertIn('  preview:',text)
        self.assertTrue(json.loads(next(self.instance.releases.glob('*.adaptive-undo.json')).read_text())['startAttempted'])
    def test_remote_backup_failure_no_config_or_retirement_changes(self):
        self.commands.download_fail=True
        with self.assertRaises(Exception):self.apply()
        self.assert_original();self.assertTrue(self.commands.running);self.assertEqual(self.commands.image,base.OLD)
    def test_pending_refused_before_any_stop(self):
        p=self.instance.journal;p.write_text(json.dumps({'receipts':[],'pending':{'signed':'private'},'queued':[]}))
        with self.assertRaisesRegex(Exception,'Pending/queued'):self.apply()
        self.assertFalse(any('stop' in c for c in self.commands.calls))
    def test_pending_appearing_at_stop_resumes_unchanged_worker(self):
        self.commands.inject_pending=True
        with self.assertRaisesRegex(Exception,'pending/queued'):self.apply()
        self.assertEqual(self.overlay.read_bytes(),self.original[adaptive.OVERLAY]);self.assertFalse((self.root/adaptive.RETIRED).exists());self.assertTrue(self.commands.running)
    def test_prestart_validation_failure_restores_exact_configuration(self):
        self.commands.fail_config=True
        with self.assertRaises(Exception):self.apply()
        self.assert_original();self.assertTrue(self.commands.running);self.assertEqual(self.commands.image,base.OLD)
    def test_failed_start_never_restores_or_resumes_old_code(self):
        self.commands.fail_switch=True
        with self.assertRaises(Exception):self.apply()
        self.assertTrue((self.root/adaptive.RETIRED).exists());self.assertIn(base.NEW,(self.root/'etc/ciphex/.env').read_text())
        self.assertFalse(any('start' in c for c in self.commands.calls));self.assertFalse(self.commands.running)
    def test_failed_health_never_rewinds_retirement_or_configuration(self):
        self.commands.health_fail=True
        with self.assertRaises(Exception):self.apply()
        self.assertEqual(self.commands.image,base.NEW);self.assertTrue((self.root/adaptive.RETIRED).exists());self.assertFalse(any('start' in c for c in self.commands.calls))
    def test_rerun_with_adaptive_rooms_is_refused(self):
        self.rooms[0]['config']['rulesetId']=adaptive.RULESET;(self.root/adaptive.ROOMS).write_text(json.dumps(self.rooms))
        with self.assertRaisesRegex(Exception,'Adaptive games already'):self.plan()
    def test_unreconciled_checkout_refused(self):
        self.rooms[0]['state']='paying';(self.root/adaptive.ROOMS).write_text(json.dumps(self.rooms))
        with self.assertRaisesRegex(Exception,'Unreconciled checkout'):self.plan()
    def test_retirement_unions_existing_ids_and_reports_counts(self):
        (self.root/adaptive.RETIRED).write_text(json.dumps([self.rooms[0]['id'],'ranked-'+'3'*24]));p=self.plan()
        self.assertEqual(p['summary']['newlyRetired'],1);self.assertEqual(p['summary']['alreadyRetired'],2)
        self.assertEqual(len(json.loads(next(a for path,b,a in p['changes'] if path==adaptive.RETIRED))),3)
    def test_strict_manifest_chain_id_topology_bundle_and_addresses(self):
        for key,value in [('chainId',31337),('rulesetId','legacy'),('topologyHash','0'*64),('deploymentId','wrong'),('bundleHash',None),('factory','0x'+'0'*40)]:
            with self.subTest(key=key):
                m={**self.manifest,key:value}
                with self.assertRaises(adaptive.ReleaseError):adaptive.validate_manifest(json.dumps(m),'adaptive-live-test')
    def test_private_deployer_fields_not_installed(self):
        m={**self.manifest,'privateKey':'NEVER_INSTALL','checkpoint':{'signed':'NEVER_INSTALL'}}
        clean=adaptive.validate_manifest(json.dumps(m),'adaptive-live-test');self.assertNotIn('NEVER_INSTALL',json.dumps(clean))
    def test_cas_refuses_configuration_change_and_stays_stopped(self):
        original=self.instance.compose
        def compose(*args):
            if args[0]=='config':
                self.overlay.write_bytes(self.overlay.read_bytes()+b'# concurrent writer\n')
                raise RuntimeError('Validation failed')
            return original(*args)
        with patch.object(self.instance,'compose',side_effect=compose):
            with self.assertRaisesRegex(Exception,'Concurrent configuration'):self.apply()
        self.assertFalse(self.commands.running);self.assertIn('concurrent writer',self.overlay.read_text())
    def test_corrupted_undo_refuses_automatic_restore(self):
        original=self.instance.compose
        def compose(*args):
            if args[0]=='config':
                path=next(self.instance.releases.glob('*.adaptive-undo.json'))
                record=json.loads(path.read_text());record['changes'][0]['beforeSha256']='corrupt';path.write_text(json.dumps(record))
                raise RuntimeError('Validation failed')
            return original(*args)
        with patch.object(self.instance,'compose',side_effect=compose):
            with self.assertRaisesRegex(Exception,'Undo integrity'):self.apply()
        self.assertFalse(self.commands.running)
    def test_manifest_path_traversal_identity_refused(self):
        for identity in ['../bad','../../etc','x:y','id with spaces']:
            with self.subTest(identity=identity):
                with self.assertRaises(adaptive.ReleaseError):adaptive.validate_manifest(json.dumps(self.manifest),identity)
    def test_overlay_only_changes_app_and_preserves_preview_and_admin(self):
        before=self.overlay.read_bytes()+b"  unrelated:\n    environment:\n      CIPHEX_MAX_MATCHES: '4'\n"
        after=adaptive.render_overlay(before,'adaptive-live-test')
        self.assertEqual(before.split(b'  preview:')[1],after.split(b'  preview:')[1])
        self.assertIn(adaptive.APPROVED_ADMIN.encode(),after)
        with self.assertRaisesRegex(Exception,'Existing adaptive activation'):adaptive.render_overlay(after,'adaptive-live-test')
    def test_room_change_during_backup_refused_before_config_mutation(self):
        original=self.instance.snapshot
        def snapshot(*args):
            result=original(*args);(self.root/adaptive.ROOMS).write_text('[]');return result
        with patch.object(self.instance,'snapshot',side_effect=snapshot):
            with self.assertRaisesRegex(Exception,'Lobby or manifest changed'):self.apply()
        self.assertFalse((self.root/adaptive.RETIRED).exists());self.assertEqual(self.overlay.read_bytes(),self.original[adaptive.OVERLAY])

if __name__=='__main__':unittest.main()
