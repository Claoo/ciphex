import copy,importlib.util,json,os,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('staging_final_upgrade',Path(__file__).with_name('adaptive-staging-final-upgrade.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def addr(n):return '0x'+str(n).zfill(40)
class UpgradeTest(unittest.TestCase):
 def setUp(self):
  approved=patch.object(m,'NEW_IMAGE',m.REPO+'f'*64);approved.start();self.addCleanup(approved.stop)
  self.active=False;self.poststart_drift=False;self.final_slots={};self.incomplete_view=False
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name).resolve();self.calls=[];self.pulls=[];self.fail_create=False;self.fail_health=False;self.drift=False;self.locked=False;self.pending=False;self.bundle_change=False
  self.task=m.StagingUpgrade(self.root,self.docker,self.rpc,self.api,self.pulls.append,lambda _:None,self.lock)
  b=self.task.base
  for d in ['adaptive','adaptive-matches','adaptive-secrets','app-matches/treasury']:(b/d).mkdir(parents=True,exist_ok=True)
  self.task.keeper.parent.mkdir(parents=True);self.task.keeper.write_text('placeholder');(b/'actor').write_text('placeholder')
  (b/'actor-info.json').write_text(json.dumps({'actor':addr(9)}));(b/'app-matches/treasury/transactions.json').write_text(json.dumps({'receipts':[{'preflight':{'nonce':6}}],'pending':None}))
  self.manifest={'image':m.OLD_IMAGE,'contractBuildImage':m.CONTRACT_BUILD_IMAGE,'keeper':m.KEEPER,'backing':addr(2),'token':addr(3),'model':addr(4),'deploymentId':m.DEPLOYMENT,'chainId':11155111,'bundleHash':'a'*64}
  for p in self.task.manifests:p.write_text(json.dumps(self.manifest))
  (b/'adaptive/config.json').write_text('{"identity":"preserve-old-deploy"}')
  (b/'adaptive/deployment.json').write_text('{"checkpoint":"preserve"}')
  self.evidence={}
  for case,n,rounds,reserve in [('gemini',2,20,15),('crux',4,35,20),('octans',8,60,30),('gemini-guest',2,20,15),('gemini-npc',2,20,15)]:
   evidence={'id':'ranked-'+case,'caseName':case,'deploymentId':m.DEPLOYMENT,'rulesetId':'ranked-v9-adaptive-1','profile':{'seats':n,'rounds':rounds,'reserve':reserve},'onchain':{'rounds':rounds,'reserve':reserve,'model':addr(4)},'privacy':True,'replay':True,'endedEarly':True,'numeric':{'encryptedKinds':[1,2,3],'comparisons':100},'stake':83,'paid':83,'frames':2,'moves':1,'npcMoves':1 if case=='gemini-npc' else 0}
   self.evidence[case]=evidence
   (b/('adaptive/acceptance-'+case+'.json')).write_text(json.dumps({'id':evidence['id'],'actor':addr(9),'transactions':{},'completed':True,'result':evidence}))
   (b/('adaptive/acceptance-'+case+'-evidence.json')).write_text(json.dumps(evidence))
  self.env={'CIPHEX_SPONSOR':m.KEEPER,'CIPHEX_BACKING':addr(2),'CIPHEX_WRAPPER':addr(3),'CIPHEX_ADAPTIVE_MANIFEST':'/secrets/ranked-v9-adaptive-deployment.json','CIPHEX_ADAPTIVE_DEPLOYMENT':m.DEPLOYMENT,'CIPHEX_MAX_MATCHES':'10','CIPHEX_MAINTAINERS':addr(9),'SOLO_RPC':'https://example.invalid','NODE_OPTIONS':'--max-old-space-size=512'}
  (b/'adaptive-runtime.env').write_text(''.join(k+'='+v+'\n' for k,v in self.env.items()))
  self.env.update(HOME='/tmp/ciphex',XDG_CACHE_HOME='/tmp/ciphex/cache',PATH='/bin')
  self.old={'Id':'old-id','Name':'/'+m.NAME,'Config':{'Image':m.OLD_IMAGE,'Labels':{'ciphex.scope':'staging'},'Entrypoint':['node'],'Cmd':['../arena/server.mjs'],'WorkingDir':'/runner/ranked','User':'node','Env':[k+'='+v for k,v in self.env.items()]},'State':{'Running':True,'StartedAt':'2026-12-18'},'Mounts':[{'Type':'bind','Source':str(source),'Destination':dest,'RW':rw} for source,dest,rw in [(b/'adaptive-matches','/matches',True),(b/'adaptive-secrets','/secrets',True),(b/'app-matches/treasury','/matches/treasury',True),(self.task.keeper,'/run/secrets/keeper',False)]],'HostConfig':{'PortBindings':{'8082/tcp':[{'HostIp':'127.0.0.1','HostPort':'18869'}]},'ReadonlyRootfs':True,'Privileged':False,'Memory':1200*1024*1024,'MemorySwap':1200*1024*1024,'CapDrop':['ALL'],'SecurityOpt':['no-new-privileges'],'Init':True,'Tmpfs':{'/tmp':'rw,nosuid,size=128m'}}}
  self.containers={m.NAME:self.old};self.before=self.task.inventory()
  for p in [patch.object(m.os,'geteuid',return_value=0,create=True),patch.object(m.os,'chown',create=True)]:p.start();self.addCleanup(p.stop)
  original=Path.stat
  def stats(path,*args,**kwargs):
   value=original(path,*args,**kwargs)
   if path in [self.task.keeper,b/'actor']:
    fields=list(value);fields[0]=(fields[0]&~0o777)|0o600;fields[4]=1000;return os.stat_result(fields)
   return value
  p=patch.object(Path,'stat',stats);p.start();self.addCleanup(p.stop)
 def lock(self,handle):
  if self.locked:raise BlockingIOError('acceptance still running')
 def rpc(self,url,method,params):
  if method=='eth_chainId':return hex(11155111)
  if method=='eth_getTransactionCount':return hex(8 if self.pending and params[1]=='pending' else 7)
  raise AssertionError(method)
 def api(self,body):
  item=self.containers.get(m.NAME);new=bool(item and item['Config']['Image']==m.NEW_IMAGE)
  if body['op']=='view':
   e=next(v for v in self.evidence.values() if v['id']==body['id']);p=e['profile'];return {'complete':not self.incomplete_view,'settlement':{'paid':83},'config':{'deploymentId':m.DEPLOYMENT,'rulesetId':'ranked-v9-adaptive-1','humans':p['seats'],'npcs':0,'rounds':p['rounds']},'frames':[{'step':0,'slot':1,'views':[{'reserve':p['reserve']} for _ in range(p['seats'])]},{'step':1,'slot':self.final_slots.get(e['caseName'],2),'ended':True}]}
  return {'adaptiveReady':not(new and self.fail_health),'capacity':{'limit':10},'adaptiveDeployment':{'deploymentId':m.DEPLOYMENT,'bundleHash':'a'*64,'model':addr(4)},'rooms':[],'games':[{'id':e['id'],'stage':'input' if self.active else 'complete'} for e in self.evidence.values()]}
 def docker(self,args):
  self.calls.append(args)
  if args[:2]==['docker','ps']:
   if '--quiet' in args:return '\n'.join(c['Id'] for c in self.containers.values() if c['State']['Running'])
   name=args[args.index('--filter')+1][7:-1];return self.containers[name]['Id'] if name in self.containers else ''
  if args[:2]==['docker','inspect']:
   values=[]
   for name in args[2:]:values.append(next(c for k,c in self.containers.items() if k==name or c['Id']==name))
   return json.dumps(values)
  if args[:3]==['docker','image','inspect']:return json.dumps([{'RepoDigests':[m.NEW_IMAGE]}])
  if args[:2]==['docker','run']:return ('b'*64 if self.bundle_change and m.NEW_IMAGE in args else 'a'*64)+'  artifact.json'
  if args[:2]==['docker','stop']:self.containers[args[-1]]['State']['Running']=False;return ''
  if args[:2]==['docker','rename']:
   value=self.containers.pop(args[2]);value['Name']='/'+args[3];self.containers[args[3]]=value;return ''
  if args[:2]==['docker','create']:
   if self.fail_create:raise RuntimeError('create failed')
   value=copy.deepcopy(self.old);value['Id']='new-id';value['Name']='/'+m.NAME;value['Config']['Image']=m.NEW_IMAGE;value['State']={'Running':False,'StartedAt':'0001-01-01'};self.containers[m.NAME]=value
   if self.drift:(self.task.base/'adaptive/deployment.json').write_text('unexpected change')
   return 'new-id'
  if args[:2]==['docker','start']:
   self.containers[args[-1]]['State']={'Running':True,'StartedAt':'2026-12-18'}
   if self.poststart_drift and self.containers[args[-1]]['Config']['Image']==m.NEW_IMAGE:(self.task.base/'adaptive/deployment.json').write_text('unexpected after-start mutation')
   return ''
  if args[:2]==['docker','rm']:
   name=next(k for k,v in self.containers.items() if k==args[-1] or v['Id']==args[-1]);del self.containers[name];return ''
  raise AssertionError(args)
 def test_inert_default_no_locks_rpc_docker(self):
  result=self.task.perform();self.assertEqual(result['mode'],'prepared-only');self.assertEqual(self.calls,[]);self.assertEqual(self.pulls,[]);self.assertFalse(self.task.record.exists())
 def test_termination_uses_actual_slots_not_legacy_flag_or_move_count(self):
  self.final_slots['gemini-guest']=41
  result=self.task.completed_cases();guest=next(v for v in result['termination'] if v['caseName']=='gemini-guest')
  self.assertFalse(guest['endedEarly']);self.assertTrue(guest['roundLimitReached']);self.assertTrue(guest['legacyReportedEndedEarly']);self.assertEqual(guest['slotLimit'],41)
  self.assertTrue(next(v for v in result['termination'] if v['caseName']=='octans')['endedEarly'])
 def test_invalid_slots_and_incomplete_replay_remain_rejected(self):
  for value in [-1,42,None,True]:
   self.final_slots['gemini-guest']=value
   with self.assertRaisesRegex(m.UpgradeError,'slot coverage'):self.task.completed_cases()
  self.final_slots={};self.incomplete_view=True
  with self.assertRaisesRegex(m.UpgradeError,'completed match'):self.task.completed_cases()
 def test_strict_new_and_old_image_guards(self):
  with self.assertRaises(m.UpgradeError):self.task.perform(m.OLD_IMAGE)
  self.old['Config']['Image']='latest'
  with self.assertRaises(m.UpgradeError):self.task.perform(apply=True)
  self.assertFalse(any(c[:2]==['docker','stop'] for c in self.calls))
 def test_active_acceptance_or_pending_nonce_never_stops_app(self):
  self.locked=True
  with self.assertRaises(BlockingIOError):self.task.perform(apply=True)
  self.assertEqual(self.calls,[]);self.locked=False;self.pending=True
  with self.assertRaises(m.UpgradeError):self.task.perform(apply=True)
  self.assertFalse(any(c[:2]==['docker','stop'] for c in self.calls))
 def test_only_two_public_manifest_changes_before_child_start(self):
  result=self.task.perform(apply=True);self.assertEqual(result['status'],'STAGING_FINAL_UPGRADE_HEALTHY');self.assertTrue(self.containers[m.NAME]['State']['Running']);self.assertFalse(self.containers[m.PREVIOUS]['State']['Running']);after=self.task.inventory();changed={k for k in after if after[k]!=self.before[k]};self.assertEqual(changed,{str(p.relative_to(self.task.base)) for p in self.task.manifests})
  for p in self.task.manifests:self.assertEqual(json.loads(p.read_text()),{**self.manifest,'image':m.NEW_IMAGE,'contractBuildImage':m.CONTRACT_BUILD_IMAGE})
  self.assertEqual(self.pulls,[m.NEW_IMAGE]);self.assertEqual(self.containers[m.NAME]['Config']['Env'],self.old['Config']['Env'])
  for call in [c for c in self.calls if c[:2]==['docker','run']]:self.assertEqual(call[call.index('--network')+1],'none');self.assertIn('--read-only',call)
 def test_changed_compiler_bundle_refuses_before_stopping(self):
  self.bundle_change=True
  with self.assertRaisesRegex(m.UpgradeError,'bundle changed'):self.task.perform(apply=True)
  self.assertTrue(self.old['State']['Running']);self.assertEqual(self.task.inventory(),self.before)
 def test_prestart_create_failure_restores_old_and_exact_manifest_bytes(self):
  self.fail_create=True
  with self.assertRaises(RuntimeError):self.task.perform(apply=True)
  self.assertEqual(self.containers[m.NAME]['Id'],'old-id');self.assertTrue(self.old['State']['Running']);self.assertEqual(self.task.inventory(),self.before);self.assertEqual(load_status(self.task),'restored-before-child-start')
 def test_after_start_health_failure_never_rewinds_or_restarts_old(self):
  self.fail_health=True
  with self.assertRaises(m.UpgradeError):self.task.perform(apply=True)
  self.assertTrue(self.containers[m.NAME]['State']['Running']);self.assertFalse(self.containers[m.PREVIOUS]['State']['Running']);self.assertEqual(load_status(self.task),'child-start-attempted-manual-review');self.assertEqual(json.loads(self.task.manifests[0].read_text())['image'],m.NEW_IMAGE)
 def test_private_state_drift_before_start_fails_closed_old_stays_stopped(self):
  self.drift=True
  with self.assertRaises(m.UpgradeError):self.task.perform(apply=True)
  self.assertFalse(self.containers[m.NAME]['State']['Running']);self.assertEqual(load_status(self.task),'prestart-restore-failed-manual-review')
 def test_wrong_mount_refuses_before_network_or_stop(self):
  self.old['Mounts'][0]['Source']='/var/lib/production'
  with self.assertRaises(m.UpgradeError):self.task.perform(apply=True)
  self.assertEqual(self.pulls,[]);self.assertFalse(any(c[:2]==['docker','stop'] for c in self.calls))
 def test_missing_or_unfinished_case_blocks_before_prefetch(self):
  path=self.task.base/'adaptive/acceptance-gemini-npc-evidence.json';path.unlink()
  with self.assertRaises(m.UpgradeError):self.task.perform(apply=True)
  self.assertEqual(self.pulls,[]);self.assertFalse(any(c[:2]==['docker','stop'] for c in self.calls))
 def test_any_active_game_blocks_before_prefetch(self):
  self.active=True
  with self.assertRaisesRegex(m.UpgradeError,'still active'):self.task.perform(apply=True)
  self.assertEqual(self.pulls,[])
 def test_wrong_profile_or_missing_npc_evidence_blocks(self):
  path=self.task.base/'adaptive/acceptance-gemini-npc-evidence.json';value=json.loads(path.read_text());value['npcMoves']=0;path.write_text(json.dumps(value));statepath=self.task.base/'adaptive/acceptance-gemini-npc.json';state=json.loads(statepath.read_text());state['result']=value;statepath.write_text(json.dumps(state))
  with self.assertRaisesRegex(m.UpgradeError,'NPC coverage'):self.task.perform(apply=True)
  self.assertEqual(self.pulls,[])
 def test_poststart_state_drift_is_detected_without_rewinding(self):
  self.poststart_drift=True
  with self.assertRaisesRegex(m.UpgradeError,'after completed-state boot'):self.task.perform(apply=True)
  self.assertTrue(self.containers[m.NAME]['State']['Running']);self.assertFalse(self.containers[m.PREVIOUS]['State']['Running']);self.assertEqual(load_status(self.task),'child-start-attempted-manual-review')
 def test_unapproved_target_is_apply_blocked(self):
  with patch.object(m,'NEW_IMAGE',None):
   with self.assertRaisesRegex(m.UpgradeError,'not been supplied'):self.task.perform(apply=True)
  self.assertEqual(self.calls,[])
def load_status(task):return json.loads(task.record.read_text())['status']
if __name__=='__main__':unittest.main()
