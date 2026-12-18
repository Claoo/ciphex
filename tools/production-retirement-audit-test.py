import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('audit',Path(__file__).with_name('production-retirement-audit.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class PreservationTest(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name);self.archive=self.root/'archive.tar.gz'
  self.ids=['ranked-'+str(i)*24 for i in range(1,4)]
  self.rows=[{'id':key,'config':{'seats':2},'private':'never output'} for key in self.ids]
  self.files={m.LOBBY:json.dumps(self.rows).encode()}
  for key in self.ids:
   for prefix in m.PREFIXES:self.files[prefix+key+'/state.json']=b'{"private":"retained"}'
  self.write_archive()
  for name,raw in self.files.items():
   path=self.root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(raw)
  path=self.root/m.RETIRED;path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(self.ids))
 def write_archive(self,extra=None):
  with tarfile.open(self.archive,'w:gz') as tar:
   for name,raw in self.files.items():
    info=tarfile.TarInfo(name);info.size=len(raw);tar.addfile(info,io.BytesIO(raw))
   if extra:tar.addfile(extra)
 def verify(self):return m.compare(self.archive,self.root,3)
 def test_all_old_files_and_lobby_preserved_with_new_game_allowed(self):
  rows=self.rows+[{'id':'ranked-'+'f'*24,'config':{'seats':8}}];(self.root/m.LOBBY).write_text(json.dumps(rows))
  result=self.verify();self.assertEqual(result['preservedFiles'],6);self.assertEqual(result['retiredMatches'],3);self.assertEqual(result['currentLobbyEntries'],4)
  self.assertNotIn('private',json.dumps(result));self.assertNotIn(self.ids[0],json.dumps(result))
 def test_changed_missing_or_added_old_game_file_rejected(self):
  target=self.root/(m.PREFIXES[0]+self.ids[0]+'/state.json');original=target.read_bytes()
  target.write_bytes(b'changed')
  with self.assertRaises(m.Rejected):self.verify()
  target.unlink()
  with self.assertRaises(m.Rejected):self.verify()
  target.write_bytes(original);(target.parent/'new.json').write_text('{}')
  with self.assertRaises(m.Rejected):self.verify()
 def test_prior_lobby_entry_changed_rejected(self):
  rows=json.loads(json.dumps(self.rows));rows[0]['config']['seats']=8;(self.root/m.LOBBY).write_text(json.dumps(rows))
  with self.assertRaises(m.Rejected):self.verify()
 def test_retirement_missing_or_wrong_expected_count_rejected(self):
  with self.assertRaises(m.Rejected):m.compare(self.archive,self.root,12)
  (self.root/m.RETIRED).write_text(json.dumps(self.ids[1:]))
  with self.assertRaises(m.Rejected):self.verify()
 def test_archive_special_traversal_and_duplicate_rejected(self):
  for name,kind in [('../unsafe',tarfile.DIRTYPE),('link',tarfile.SYMTYPE),(m.LOBBY,tarfile.REGTYPE)]:
   with self.subTest(name=name):
    member=tarfile.TarInfo(name);member.type=kind;member.linkname='/etc/passwd';self.write_archive(member)
    with self.assertRaises(m.Rejected):self.verify()
 def test_duplicate_json_keys_rejected(self):
  with self.assertRaises(m.Rejected):m.decode('{"id":1,"id":2}')

if __name__=='__main__':unittest.main()
