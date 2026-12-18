import importlib.util
import json
import os
import re
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'deploy/gcp'))
import release_test as base
spec=importlib.util.spec_from_file_location('production_deploy',Path(__file__).with_name('adaptive-production-deploy.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class ProductionDeployTest(unittest.TestCase):
    def setUp(self):
        base.ReleaseTest.setUp(self)
        env=self.root/'etc/ciphex/.env'
        env.write_text(env.read_text()+'CIPHEX_SPONSOR='+m.KEEPER+'\nCIPHEX_WRAPPER='+m.TOKEN+'\nCIPHEX_BACKING='+m.BACKING+'\n')
        self.original=env.read_bytes();self.instance=m.ProductionDeploy(base.release,self.root,self.commands)
        self.instance.release.sleep=lambda _:None
        self.instance.tools.mkdir(parents=True)
        for f in ['deploy.mjs','model.mjs']:(self.instance.tools/f).write_text('// public tool')
        self.command=self.commands.run;self.helper_calls=[];self.fail_helper=False;self.pending_helper=False;self.surviving=False;self.orphan_after=False;self.drift_after=False;self.fail_drain=False;self.drain_calls=[]
        def run(args,output_file=None):
            if args[0]=='timeout':
                self.commands.calls.append(args);self.drain_calls.append(args)
                self.assertEqual(args[:4],['timeout','--signal=TERM','--kill-after=5s','120s'])
                self.assertFalse(self.commands.running);self.assertEqual(os.environ['CIPHEX_IMAGE'],m.OLD_IMAGE)
                self.assertIn(m.DRAIN_CONTAINER,args);self.assertIn('/runner/tools/adaptive-release/drain.mjs',args)
                copies=list(self.instance.release.releases.glob('pre-drain-*.journal.json'));self.assertEqual(len(copies),1)
                self.assertEqual(copies[0].read_bytes(),self.instance.release.journal.read_bytes())
                if self.fail_drain:raise RuntimeError('simulated drain timeout')
                self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':None,'queued':[]}))
                return json.dumps({'status':'RANKED_DRAIN_RECONCILED','existingTransactions':1,'receipts':1,'reverted':0,'newSignatures':0})
            if args[:2]==['docker','ps']:
                self.commands.calls.append(args);return 'running-helper' if self.surviving else ''
            if args[:2]==['docker','compose'] and 'run' in args:
                self.commands.calls.append(args);self.helper_calls.append(args)
                candidate=Path(args[args.index('--env-file')+1]).read_bytes()
                expected=re.sub(rb'^CIPHEX_IMAGE=[^\r\n]*',('CIPHEX_IMAGE='+m.IMAGE).encode(),self.original,flags=re.MULTILINE);self.assertEqual(candidate,expected);self.assertEqual(env.read_bytes(),self.original)
                self.assertEqual(os.environ.get('CIPHEX_IMAGE'),m.IMAGE)
                apply='--apply' in args;reconcile='--reconcile' in args
                if apply or reconcile:
                    self.assertFalse(self.commands.running)
                    self.assertTrue(any(c[:3]==['gcloud','storage','cp'] and c[3].startswith('gs://') for c in self.commands.calls))
                    marker=json.loads((self.instance.checkpoint/'exclusive.json').read_text());self.assertTrue(marker['workersStopped']);self.assertEqual(marker['image'],m.IMAGE)
                if self.pending_helper:
                    self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':{'label':m.DEPLOYMENT+':deploy RankEntry','raw':'private'},'queued':[]}))
                if reconcile:self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':None,'queued':[]}))
                if self.orphan_after:self.surviving=True
                if self.drift_after:env.write_bytes(self.original+b'# operator change\n')
                if self.fail_helper:raise RuntimeError('private stderr must never be printed')
                if reconcile:return json.dumps({'status':'RECONCILED','deploymentId':m.DEPLOYMENT,'receipts':1})
                if apply:return json.dumps({'status':'ADAPTIVE_DEPLOYMENT_VERIFIED','deploymentId':m.DEPLOYMENT,'contracts':10,'profiles':21})
                quote={'status':'QUOTE','deploymentId':m.DEPLOYMENT,'image':m.IMAGE,'keeper':m.KEEPER,'nonce':7,'affordable':True,'projections':[{'name':'RankEntry','gasLimit':'123','maximumCostWei':'123','nonce':7}],**{k:'123' for k in ['maximumRemainingCostWei','spentWei','balanceWei','reserveWei','totalCapWei','perTransactionCapWei']},'privateKey':'DO_NOT_PRINT'}
                return json.dumps(quote)
            return self.command(args,output_file=output_file)
        self.commands.run=run
    def drain_ready(self):
        self.commands.image=m.OLD_IMAGE
        self.original=self.original.replace(base.OLD.encode(),m.OLD_IMAGE.encode());self.instance.release.env_path.write_bytes(self.original)
        (self.instance.tools/'drain.mjs').write_text('// reviewed drain')
        self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':{'label':'ranked-'+'a'*24+':open','raw':'private-signed'},'queued':[]}))
    def test_explicit_drain_consumes_pending_before_normal_verified_backup_and_deploy(self):
        self.drain_ready();result=self.instance.run('apply',drain=True)
        self.assertEqual(len(self.drain_calls),1);self.assertEqual(len(self.helper_calls),1);self.assertTrue(result['backup']['remoteDownloadRestoreVerified']);self.assertTrue(self.commands.running);self.assert_env()
        stop=next(i for i,c in enumerate(self.commands.calls) if 'stop' in c)
        pull=next(i for i,c in enumerate(self.commands.calls) if c[:2]==['docker','pull'])
        drain=next(i for i,c in enumerate(self.commands.calls) if c[0]=='timeout')
        download=next(i for i,c in enumerate(self.commands.calls) if c[:3]==['gcloud','storage','cp'] and c[3].startswith('gs://'))
        self.assertLess(pull,stop);self.assertLess(stop,drain);self.assertLess(drain,download)
    def test_drain_timeout_leaves_pending_worker_stopped_without_new_deployment(self):
        self.drain_ready();self.fail_drain=True
        with self.assertRaisesRegex(m.DeployError,'remains stopped'):self.instance.run('apply',drain=True)
        self.assertFalse(self.commands.running);self.assertEqual(self.helper_calls,[]);self.assertTrue(json.loads(self.instance.release.journal.read_text())['pending']);self.assert_env()
        self.assertFalse(any('start' in c for c in self.commands.calls))
    def test_drain_requires_exact_old_image_and_explicit_apply(self):
        with self.assertRaisesRegex(m.DeployError,'requires --apply'):self.instance.run('quote',drain=True)
        with self.assertRaisesRegex(m.DeployError,'requires --apply'):self.instance.run('reconcile',drain=True)
        with self.assertRaisesRegex(m.DeployError,'exact reviewed old image'):self.instance.run('apply',drain=True)
        self.assertEqual(self.drain_calls,[]);self.assertEqual(self.helper_calls,[])
    def assert_env(self):self.assertEqual(self.instance.release.env_path.read_bytes(),self.original)
    def test_quote_ephemeral_readonly_no_stop_pull_or_checkpoint(self):
        result=self.instance.run();self.assertEqual(result['mode'],'quote');self.assertNotIn('DO_NOT_PRINT',json.dumps(result));self.assertFalse(self.instance.checkpoint.exists())
        self.assertFalse(any('stop' in c or 'pull' in c for c in self.commands.calls));self.assert_env()
        args=self.helper_calls[0];self.assertIn(str(self.root/'var/lib/ciphex/matches')+':/matches:ro',args);self.assertNotIn('CIPHEX_ADAPTIVE_EXCLUSIVE=1',args)
    def test_apply_verified_backup_temporary_image_and_original_resume(self):
        result=self.instance.run('apply');self.assertFalse(result['applicationActivated']);self.assertFalse(result['matchesRetired']);self.assertTrue(result['backup']['remoteDownloadRestoreVerified']);self.assertTrue(self.commands.running);self.assertEqual(self.commands.image,base.OLD);self.assert_env()
        self.assertEqual(json.loads((self.instance.checkpoint/'config.json').read_text()),m.CONFIG);self.assertFalse(any('up' in c for c in self.commands.calls))
    def test_pending_refuses_normal_apply_without_stopping(self):
        self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':{'label':m.DEPLOYMENT+':deploy RankEntry'}}))
        with self.assertRaisesRegex(m.DeployError,'Pending sender'):self.instance.run('apply')
        self.assertFalse(any('stop' in c for c in self.commands.calls));self.assert_env()
    def test_backup_failure_no_signer_or_config_created_resumes_old(self):
        self.commands.download_fail=True
        with self.assertRaises(Exception):self.instance.run('apply')
        self.assertEqual(self.helper_calls,[]);self.assertFalse(self.instance.checkpoint.exists());self.assertTrue(self.commands.running);self.assert_env()
    def test_failed_helper_idle_journal_resumes_original_worker(self):
        self.fail_helper=True
        with self.assertRaises(Exception):self.instance.run('apply')
        self.assertTrue(self.commands.running);self.assertEqual(self.commands.image,base.OLD);self.assert_env()
    def test_failed_helper_pending_journal_never_resumes_old_worker(self):
        self.fail_helper=True;self.pending_helper=True
        with self.assertRaisesRegex(m.DeployError,'remains stopped'):self.instance.run('apply')
        self.assertFalse(self.commands.running);self.assertFalse(any('start' in c for c in self.commands.calls));self.assert_env()
    def test_reconcile_owned_pending_snapshots_it_before_rebroadcast_then_resumes(self):
        self.commands.running=False
        self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':{'label':m.DEPLOYMENT+':deploy RankEntry','raw':'preserve-signed'},'queued':[]}))
        result=self.instance.run('reconcile');self.assertEqual(result['mode'],'reconcile');self.assertTrue(result['backup']['localRestoreVerified']);self.assertTrue(self.commands.running);self.assert_env()
    def test_reconcile_idle_is_safe_and_does_not_create_new_deployments(self):
        result=self.instance.run('reconcile');self.assertEqual(result['results'][0]['status'],'RECONCILED');self.assertIn('--reconcile',self.helper_calls[0]);self.assertNotIn('--apply',self.helper_calls[0])
    def test_reconcile_unknown_and_queued_suffix_labels_refused(self):
        for label in ['ranked-other:act 1',m.DEPLOYMENT+':deploy RankEntry malicious',m.DEPLOYMENT+':deploy NotAllowed']:
            with self.subTest(label=label):
                self.instance.release.journal.write_text(json.dumps({'receipts':[],'pending':None,'queued':[{'label':label}]}))
                with self.assertRaisesRegex(m.DeployError,'another workflow'):self.instance.run('reconcile')
        self.assertEqual(self.helper_calls,[]);self.assertFalse(any('stop' in c for c in self.commands.calls))
    def test_surviving_container_after_invoke_leaves_old_worker_stopped(self):
        self.orphan_after=True
        with self.assertRaisesRegex(m.DeployError,'remains stopped'):self.instance.run('apply')
        self.assertFalse(self.commands.running);self.assertFalse(any('start' in c for c in self.commands.calls))
    def test_environment_drift_after_invoke_leaves_worker_stopped(self):
        self.drift_after=True
        with self.assertRaisesRegex(m.DeployError,'remains stopped'):self.instance.run('apply')
        self.assertFalse(self.commands.running);self.assertFalse(any('start' in c for c in self.commands.calls))
    def test_shell_image_override_is_pinned_for_run_then_restored(self):
        with patch.dict(os.environ,{'CIPHEX_IMAGE':'malicious-or-stale-tag'}):
            self.instance.run()
            self.assertEqual(os.environ['CIPHEX_IMAGE'],'malicious-or-stale-tag')
    def test_existing_checkpoint_config_is_not_overwritten(self):
        self.instance.checkpoint.mkdir();bad={**m.CONFIG,'caps':{'total':'10','perTransaction':'1','reserve':'0'}};(self.instance.checkpoint/'config.json').write_text(json.dumps(bad))
        with self.assertRaisesRegex(m.DeployError,'configuration differs'):self.instance.run('apply')
        self.assertEqual(json.loads((self.instance.checkpoint/'config.json').read_text()),bad);self.assertEqual(self.helper_calls,[])
    def test_existing_helper_container_refuses_all_operations(self):
        self.surviving=True
        with self.assertRaisesRegex(m.DeployError,'container exists'):self.instance.run('apply')
        self.assertEqual(self.helper_calls,[])
    def test_public_output_drops_arbitrary_text_and_unknown_fields(self):
        row={'status':'RECONCILED','deploymentId':m.DEPLOYMENT,'receipts':4,'secret':'do-not-show'}
        self.assertEqual(m.public_output('raw secret\n'+json.dumps(row)),[{'status':'RECONCILED','deploymentId':m.DEPLOYMENT,'receipts':4}])
        with self.assertRaises(m.DeployError):m.public_output('private error text')

if __name__=='__main__':unittest.main()
