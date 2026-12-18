import importlib.util,unittest,json,tempfile,copy
from unittest.mock import patch
from types import SimpleNamespace
from pathlib import Path
s=importlib.util.spec_from_file_location('runtime',Path(__file__).with_name('runtime.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class RuntimeTest(unittest.TestCase):
 def container(self,base):
  return {'Name':'/'+m.NAME,'Config':{'Image':m.IMAGE,'Labels':{'ciphex.scope':'staging'}},'State':{'Running':False},'Mounts':[{'Type':'bind','Destination':dst,'Source':src,'RW':rw} for dst,src,rw in [('/matches',str(base/'app-matches'),True),('/secrets',str(base/'app-secrets'),True),('/run/secrets/keeper','/run/ciphex-staging/keeper',False)]],'HostConfig':{'ReadonlyRootfs':True,'Privileged':False,'PortBindings':{'8082/tcp':[{'HostIp':'127.0.0.1','HostPort':'18869'}]},'Memory':1200*1024*1024,'CapDrop':['ALL']}}
 def test_restart_reuses_exact_container_and_keeps_journal(self):
  with tempfile.TemporaryDirectory() as tmp:
   base=Path(tmp);(base/'actor-state.json').write_text('private-journal');item=self.container(base);calls=[]
   def run(args,**kw):calls.append(args);return SimpleNamespace(stdout=json.dumps([item]))
   with patch.object(m.os,'chown',create=True):self.assertEqual(m.container_action('restart',run,base),'STAGING_APP_RESTARTED')
   self.assertEqual(calls[-1],['docker','start',m.NAME]);self.assertEqual((base/'actor-state.json').read_text(),'private-journal');self.assertTrue((base/'app-running').exists())
   self.assertEqual(m.container_action('stop',run,base),'STAGING_APP_STOPPED');self.assertFalse((base/'app-running').exists());self.assertEqual((base/'actor-state.json').read_text(),'private-journal')
 def test_wrong_image_mount_or_public_binding_never_starts(self):
  with tempfile.TemporaryDirectory() as tmp:
   base=Path(tmp);original=self.container(base)
   for change in [lambda x:x['Config'].update(Image='untrusted'),lambda x:x['Mounts'][0].update(Source='/production'),lambda x:x['HostConfig']['PortBindings']['8082/tcp'][0].update(HostIp='0.0.0.0'),lambda x:x['State'].update(Running=True)]:
    item=copy.deepcopy(original);change(item);calls=[]
    def run(args,**kw):calls.append(args);return SimpleNamespace(stdout=json.dumps([item]))
    with self.assertRaises(AssertionError):m.container_action('restart',run,base)
    self.assertEqual(len(calls),1);self.assertFalse((base/'app-running').exists())
 def test_manifest_has_only_fresh_v9_routes(self):
  names=['RankEntry','RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9','RankArenaV9','GameFactoryV9','MatchCheckoutV8']
  d={'kind':'fresh-v9-staging-v1','chainId':11155111,'addresses':{n:'0x'+str(i+1)*40 for i,n in enumerate(names)}}
  result=m.manifest(d);self.assertEqual(result['factoryV9'],d['addresses']['GameFactoryV9']);self.assertNotIn('factoryV8',result)
  d['addresses'].pop('RankEntry')
  with self.assertRaises(AssertionError):m.manifest(d)
if __name__=='__main__':unittest.main()
