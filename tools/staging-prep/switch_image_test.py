import importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
s=importlib.util.spec_from_file_location('switch',Path(__file__).with_name('switch-image.py'));m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class SwitchTests(unittest.TestCase):
 def fixture(self,base):
  for folder in ['app-secrets/ranked-test','app-matches/treasury']:(base/folder).mkdir(parents=True)
  (base/'app-secrets/ranked-lobby.json').write_text(json.dumps([{'id':'ranked-test','state':'started'}]))
  (base/'app-secrets/ranked-test/state.json').write_text(json.dumps({'stage':'complete','pending':None,'frames':[{'ended':True}],'settlement':{}}))
  (base/'app-matches/treasury/transactions.json').write_text(json.dumps({'receipts':[],'pending':None}))
 def test_completion_and_pending_guards(self):
  with tempfile.TemporaryDirectory() as tmp:
   base=Path(tmp);self.fixture(base);self.assertEqual(m.finished(base),['ranked-test'])
   file=base/'app-secrets/ranked-test/state.json';original=file.read_text()
   for change in [{'stage':'input'},{'pending':{'kind':1}},{'frames':[{'ended':False}]},{'settlement':None}]:
    state=json.loads(original);state.update(change);file.write_text(json.dumps(state))
    with self.assertRaises(m.Stop):m.finished(base)
   file.write_text(original);journal=base/'app-matches/treasury/transactions.json'
   for value in [{'receipts':[],'pending':{}},{'receipts':[],'pending':None,'queued':[{}]}]:
    journal.write_text(json.dumps(value))
    with self.assertRaises(m.Stop):m.finished(base)
 def test_only_exact_approved_images(self):
  self.assertTrue(m.allowed(m.INITIAL));self.assertTrue(m.allowed(m.OLD));self.assertFalse(m.allowed(m.REPO+'f'*64));self.assertFalse(m.allowed(None))
 def test_prefetch_scoped_token_is_stdin_only_and_logout_on_failure(self):
  with tempfile.TemporaryDirectory() as tmp:
   calls=[];logins=[]
   def command(args):
    calls.append(args)
    if 'pull' in args:raise m.Stop('SIMULATED_PULL_FAILURE')
    return ''
   with self.assertRaises(m.Stop):m.prefetch(m.FINAL,command,lambda:'private-token',lambda args,token:logins.append((args,token)),tmp)
   self.assertEqual(logins[0][1],'private-token');self.assertIn('--password-stdin',logins[0][0]);self.assertEqual(calls[-1][-2:],['logout','us-central1-docker.pkg.dev']);self.assertNotIn('private-token',str(calls));self.assertFalse(list(Path(tmp).iterdir()))
   with self.assertRaises(m.Stop):m.prefetch('evil/image',command,lambda:self.fail('token requested'),lambda *_:None,tmp)
 def test_concurrent_flow_mount_refused(self):
  item={'Id':'app'}
  def command(args):return 'flow' if args[1]=='ps' else json.dumps([{'Id':'flow','Mounts':[{'Source':str(m.BASE)}]}])
  with self.assertRaisesRegex(m.Stop,'OTHER_CONTAINER'):m.exclusive(item,command)
 def test_create_keeps_staging_mounts_no_host_network(self):
  args=m.create_args(m.OLD,Path('/run/private.env'));text=' '.join(args).replace('\\','/')
  self.assertNotIn('--network host',text);self.assertIn('127.0.0.1:18869:8082',text);self.assertIn('src=/run/ciphex-staging/keeper,dst=/run/secrets/keeper,readonly',text);self.assertNotIn('/var/lib/ciphex/',text)
 def scenario(self,after_start):
  with tempfile.TemporaryDirectory() as tmp:
   base=Path(tmp);self.fixture(base);calls=[];running=True
   item={'Name':'/'+m.NAME,'Id':'app','Config':{'Image':m.INITIAL},'State':{'Running':True}}
   def command(args):
    nonlocal running
    calls.append(args)
    if args[1:3]==['image','inspect']:return json.dumps([{'RepoDigests':[m.OLD]}])
    if args[1]=='inspect':return json.dumps([{**item,'State':{'Running':running}}])
    if args[1]=='stop':running=False
    if args[1]=='create' and not after_start:raise m.Stop('SIMULATED_CREATE_FAILURE')
    if args[1]=='start':
     if after_start:raise m.Stop('SIMULATED_START_FAILURE')
     running=True
    return ''
   real_temp=tempfile.TemporaryDirectory
   def private_temp(**kw):return real_temp(dir=base)
   with patch.object(m,'validate_container',return_value={'SOLO_RPC':'https://rpc.invalid','CIPHEX_SPONSOR':'staging'}),patch.object(m,'exclusive'),patch.object(m.tempfile,'TemporaryDirectory',private_temp):
    with self.assertRaises(m.Stop):m.switch(m.OLD,command,base,lambda *_:12,lambda *_:None)
   return calls,running
 def test_failure_before_target_start_renames_and_restarts_original(self):
  calls,running=self.scenario(False);self.assertTrue(running);self.assertEqual(calls[-1],['docker','start',m.NAME]);self.assertEqual(calls[-2][0:2],['docker','rename'])
 def test_failure_after_target_start_never_restarts_original(self):
  calls,running=self.scenario(True);self.assertFalse(running);self.assertEqual(sum(c[1]=='start' for c in calls),1);self.assertEqual(sum(c[1]=='rename' for c in calls),1)
if __name__=='__main__':unittest.main()
