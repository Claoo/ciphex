import contextlib,copy,importlib.util,io,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('public_manifest_export',Path(__file__).with_name('public-manifest-export.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def addr(n):return '0x'+str(n).zfill(40)
def valid():return {'schema':1,'rulesetId':'ranked-v9-adaptive-1','chainId':11155111,'deploymentId':m.DEPLOYMENT,'topologyHash':m.TOPOLOGY,'image':m.IMAGE,'bundleHash':'a'*64,'keeper':m.KEEPER,'token':m.TOKEN,'backing':m.BACKING,'model':addr(1),'factory':addr(2),'checkout':addr(3),'libraries':{n:addr(i+10) for i,n in enumerate(m.LIBRARIES)},'codeHashes':{n:'0x'+'b'*64 for n in (*m.LIBRARIES,'model','factory','checkout')}}
class ExportTest(unittest.TestCase):
 def test_valid_exact_schema_and_optional_original_provenance(self):
  value=valid();self.assertEqual(m.public_manifest(value),value);value['contractBuildImage']=m.CONTRACT_BUILD_IMAGE;self.assertEqual(m.public_manifest(value),value)
 def test_unknown_private_fields_nested_fields_and_missing_fields_refused(self):
  for mutate in [lambda v:v.update(privateKey='secret'),lambda v:v['libraries'].update(secret='secret'),lambda v:v['codeHashes'].update(raw='secret'),lambda v:v.pop('factory')]:
   value=valid();mutate(value)
   with self.assertRaises(m.Rejected):m.public_manifest(value)
 def test_wrong_public_identity_or_image_refused(self):
  for key,value in [('schema',True),('chainId',31337),('deploymentId','adaptive-staging'),('keeper',addr(8)),('token',addr(8)),('backing',addr(8)),('image',m.CONTRACT_BUILD_IMAGE),('topologyHash','b'*64),('contractBuildImage',m.IMAGE)]:
   row=valid();row[key]=value
   with self.assertRaises(m.Rejected):m.public_manifest(row)
 def test_addresses_and_hashes_must_be_full_valid_shape_without_duplicates(self):
  for mutate in [lambda v:v.update(model='0x0'),lambda v:v.update(factory=v['model']),lambda v:v['libraries'].update(RankEntry=v['model']),lambda v:v['codeHashes'].update(model='0x123'),lambda v:v.update(bundleHash='0'*64),lambda v:v['codeHashes'].update(model='0x'+'0'*64)]:
   row=valid();mutate(row)
   with self.assertRaises(m.Rejected):m.public_manifest(row)
 def test_duplicate_json_keys_and_nan_refused(self):
  with self.assertRaises(m.Rejected):json.loads('{"schema":1,"schema":1}',object_pairs_hook=m.unique_object)
  with self.assertRaises(m.Rejected):json.loads('{"schema":NaN}',parse_constant=m.forbidden_constant)
 def test_readonly_success_and_failure_emit_no_private_source_or_error(self):
  with tempfile.TemporaryDirectory() as folder:
   path=Path(folder).resolve()/'manifest.json';path.write_text(json.dumps(valid()));original=path.read_bytes()
   with patch.object(m,'SOURCE',path),patch.object(m.sys,'argv',['export.py']):
    out,err=io.StringIO(),io.StringIO()
    with contextlib.redirect_stdout(out),contextlib.redirect_stderr(err):self.assertEqual(m.main(),0)
    self.assertEqual(json.loads(out.getvalue()),valid());self.assertEqual(err.getvalue(),'');self.assertEqual(path.read_bytes(),original)
    path.write_text(json.dumps({**valid(),'privateKey':'DO_NOT_PRINT'}));out,err=io.StringIO(),io.StringIO()
    with contextlib.redirect_stdout(out),contextlib.redirect_stderr(err):self.assertEqual(m.main(),1)
    self.assertEqual(out.getvalue(),'');self.assertEqual(json.loads(err.getvalue()),{'error':'PUBLIC_MANIFEST_EXPORT_REJECTED'});self.assertNotIn('DO_NOT_PRINT',err.getvalue())
 def test_alternate_path_and_arguments_refused(self):
  with self.assertRaises(m.Rejected):m.read_public(Path('/other/config.json'))
  with patch.object(m.sys,'argv',['export.py','/other/config.json']),patch.object(m,'read_public') as read,contextlib.redirect_stderr(io.StringIO()):self.assertEqual(m.main(),1);read.assert_not_called()
if __name__=='__main__':unittest.main()
