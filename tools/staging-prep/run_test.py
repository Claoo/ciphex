import importlib.util, pathlib, unittest
spec=importlib.util.spec_from_file_location('runner',pathlib.Path(__file__).with_name('run.py'));runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
class Fake:
 def __init__(self,fail=None): self.calls=[];self.fail=fail
 def compose(self,*args):
  self.calls.append(args[0])
  if args[0]==self.fail: raise RuntimeError('injected '+self.fail)
  return 'public result'
 def stopped(self): self.calls.append('idle')
 def healthy(self,image): self.calls.append('healthy');assert image=='original'
class Checks(unittest.TestCase):
 def test_dry(self):
  r=Fake();runner.perform(r,{},['run'],False);self.assertEqual(r.calls,['run'])
 def test_success(self):
  r=Fake();runner.perform(r,{'containers':{'app':{'digest':'original'}}},['run'],True);self.assertEqual(r.calls,['stop','idle','run','start','healthy'])
 def test_failure_after_stop_resumes_original(self):
  r=Fake('run')
  with self.assertRaises(RuntimeError):runner.perform(r,{},['run'],True)
  self.assertEqual(r.calls,['stop','idle','run','start'])
 def test_partial_stop_resumes_original(self):
  r=Fake('stop')
  with self.assertRaises(RuntimeError):runner.perform(r,{},['run'],True)
  self.assertEqual(r.calls,['stop','start'])
 def test_restart_failure_is_not_reported_success(self):
  r=Fake('start')
  with self.assertRaises(RuntimeError):runner.perform(r,{},['run'],True)
  self.assertNotIn('healthy',r.calls)
if __name__=='__main__':unittest.main()
