import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('adaptive_production_acceptance',Path(__file__).with_name('adaptive-production-acceptance.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def address(n):return '0x'+str(n).zfill(40)
def manifest():return {'schema':1,'chainId':11155111,'rulesetId':'ranked-v9-adaptive-1','deploymentId':m.DEPLOYMENT,'image':m.IMAGE,'keeper':m.KEEPER,'model':address(1),'factory':address(2),'checkout':address(3),'token':address(4),'backing':address(5),'bundleHash':'a'*64,'topologyHash':'b'*64,'codeHashes':{'model':'0x'+'c'*64}}
def info(value):return {'ready':True,'adaptiveReady':True,'rulesetId':value['rulesetId'],'capacity':{'limit':10,'active':0},'adaptiveDeployment':value.copy()}

class AcceptanceTest(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name).resolve();self.calls=[];self.reads=0;self.block=False;self.orphan=False;self.fail=False;self.bad_evidence=False
  self.value=manifest();self.live=info(self.value);self.ended_early=True;self.completed=True
  def readiness():self.reads+=1;return self.live
  def runner(args,**kwargs):
   self.calls.append(args)
   if args[:2]==['docker','ps']:return SimpleNamespace(returncode=0,stdout='orphan' if self.orphan else '')
   if args[:2]==['docker','run']:
    if self.fail:return SimpleNamespace(returncode=1,stdout='')
    case=next(x.split('=',1)[1] for x in args if x.startswith('--case='));evidence={'caseName':case,'deploymentId':'wrong' if self.bad_evidence else m.DEPLOYMENT,'rulesetId':'ranked-v9-adaptive-1','privacy':True,'replay':True,'endedEarly':True,'numeric':{'encryptedKinds':[1,2,3]},'onchain':{'rounds':20,'reserve':15,'model':self.value['model']},'stake':83,'paid':83,'id':'ranked-test','moves':7,'frames':8}
    evidence['endedEarly']=self.ended_early
    (self.task.state/('acceptance-'+case+'-evidence.json')).write_text(json.dumps(evidence))
    (self.task.state/('acceptance-'+case+'.json')).write_text(json.dumps({'completed':self.completed,'result':evidence}))
   return SimpleNamespace(returncode=0,stdout='{}')
  def locker(handle):
   if self.block:raise BlockingIOError('stage actor busy')
  self.task=m.ProductionAcceptance(self.root,runner,readiness,locker)
  self.task.base.mkdir(parents=True);self.task.source.mkdir(parents=True);self.task.lock.parent.mkdir(parents=True)
  self.task.actor.write_text('TEST PLACEHOLDER NOT A KEY');self.task.manifest.write_text(json.dumps(self.value))
  source=Path(__file__).parent/'adaptive-release'
  for name in m.REQUIRED:shutil.copyfile(source/name,self.task.source/name)
  for helper in [patch.object(m.os,'geteuid',return_value=0,create=True),patch.object(m.os,'chown',create=True),patch.object(m,'private_owned',return_value=True)]:helper.start();self.addCleanup(helper.stop)
 def test_inert_default_no_files_network_container_or_actor_access(self):
  self.task.actor.unlink();self.task.manifest.unlink();r=self.task.run();self.assertEqual(r['mode'],'prepared-only');self.assertEqual(self.calls,[]);self.assertEqual(self.reads,0);self.assertFalse(self.task.state.exists());self.assertFalse(self.task.lock.exists())
 def test_apply_exact_domain_image_caps_and_actor_mount_only(self):
  result=self.task.run('gemini',True);self.assertEqual(result['status'],'PRODUCTION_ADAPTIVE_SMOKE_PASS');self.assertFalse(result['applicationChanged']);cmd=next(c for c in self.calls if c[:2]==['docker','run']);self.assertIn(m.IMAGE,cmd);self.assertIn('STAGING_API_URL='+m.ENDPOINT,cmd);self.assertIn('CIPHEX_PRODUCTION_ACCEPTANCE=1',cmd);self.assertIn('CIPHEX_ADAPTIVE_DEPLOYMENT='+m.DEPLOYMENT,cmd)
  mounts=[cmd[i+1] for i,v in enumerate(cmd) if v=='--mount'];self.assertEqual(len(mounts),3);self.assertTrue(any(str(self.task.actor)+',dst=/adaptive/actor,readonly' in x for x in mounts));self.assertFalse(any('keeper' in x or '/matches' in x or '/secrets' in x for x in mounts));self.assertEqual(json.loads((self.task.state/'acceptance-config.json').read_text())['caps'],m.CAPS)
 def test_shared_actor_lock_prevents_any_network_or_container_work(self):
  self.block=True
  with self.assertRaises(BlockingIOError):self.task.run('gemini',True)
  self.assertEqual(self.calls,[]);self.assertEqual(self.reads,0);self.assertFalse(self.task.state.exists())
 def test_legacy_or_wrong_capacity_stops_before_state_or_runner(self):
  for mutate in [lambda:self.live.update(adaptiveReady=False),lambda:self.live['capacity'].update(limit=5)]:
   self.live=info(self.value);mutate()
   with self.assertRaises(m.AcceptanceError):self.task.run('gemini',True)
   self.assertFalse(self.task.state.exists());self.assertFalse(any(c[:2]==['docker','run'] for c in self.calls))
 def test_manifest_identity_and_helper_byte_drift_rejected_before_public_access(self):
  self.task.manifest.write_text(json.dumps({**self.value,'keeper':address(8)}))
  with self.assertRaises(m.AcceptanceError):self.task.run('gemini',True)
  self.task.manifest.write_text(json.dumps(self.value));(self.task.source/'http-client.mjs').write_text('changed')
  with self.assertRaisesRegex(m.AcceptanceError,'source differs'):self.task.run('gemini',True)
  self.assertEqual(self.calls,[]);self.assertEqual(self.reads,0)
 def test_orphan_staging_container_refuses_without_auto_stop(self):
  self.orphan=True
  with self.assertRaises(m.AcceptanceError):self.task.run('gemini',True)
  self.assertFalse(any('stop' in c or 'rm' in c or c[:2]==['docker','run'] for c in self.calls));self.assertEqual(self.reads,0)
 def test_existing_config_never_overwritten_and_failed_case_retains_state(self):
  self.task.state.mkdir();config=self.task.state/'acceptance-config.json';config.write_text('{"changed":true}')
  with self.assertRaisesRegex(m.AcceptanceError,'differs'):self.task.run('gemini',True)
  self.assertEqual(config.read_text(),'{"changed":true}');config.unlink();self.fail=True
  with self.assertRaisesRegex(m.AcceptanceError,'retain private state'):self.task.run('gemini',True)
  self.assertTrue(config.exists());self.assertTrue(self.task.actor.exists())
 def test_wrong_case_evidence_rejected(self):
  self.bad_evidence=True
  with self.assertRaisesRegex(m.AcceptanceError,'identity differs'):self.task.run('gemini-guest',True)
 def test_round_cap_completion_is_valid_but_incomplete_checkpoint_is_not(self):
  self.ended_early=False;result=self.task.run('gemini-guest',True);self.assertFalse(result['endedEarly'])
  self.completed=False
  with self.assertRaisesRegex(m.AcceptanceError,'checkpoint is incomplete'):self.task.run('gemini-guest',True)
 def test_non_boolean_termination_metadata_is_rejected(self):
  self.ended_early='false'
  with self.assertRaisesRegex(m.AcceptanceError,'acceptance incomplete'):self.task.run('gemini',True)
 def test_only_reviewed_small_cases(self):
  with self.assertRaises(m.AcceptanceError):self.task.run('octans')
  self.assertEqual(self.calls,[])
 def test_public_readiness_wrong_model_bundle_or_hashes_rejected(self):
  for key,val in [('model',address(8)),('bundleHash','c'*64),('codeHashes',{})]:
   live=info(self.value);live['adaptiveDeployment'][key]=val
   with self.assertRaises(m.AcceptanceError):m.public_ready(live,self.value)

if __name__=='__main__':unittest.main()
