import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


m = load('completion', Path(__file__).with_name('adaptive-release-complete.py'))
r = load('release_completion_test', Path(__file__).resolve().parents[1] / 'deploy/gcp/release.py')


class LocalRelease(r.Release):
    def __init__(self, root):
        super().__init__(root); self.calls = []; self.bad_image = False; self.fail_sync = False
    def container(self, service):
        self.calls.append(('container', service))
        return {'digest': 'wrong' if self.bad_image else m.IMAGE, 'running': True, 'health': 'healthy'}
    def cmd(self, *args, **kwargs):
        self.calls.append(args)
        if self.fail_sync:
            raise RuntimeError('simulated metadata upload failure')
        assert args[:3] == ('gcloud', 'storage', 'cp')
        assert args[-1] == '--quiet'
        assert args[-2].endswith(m.RELEASE_ID + '.tar.gz.enc.json')
        return ''


class CompletionTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.release = LocalRelease(Path(self.temp.name)); self.release.releases.mkdir(parents=True)
        self.path = self.release.releases / (m.RELEASE_ID + '.json')
        self.record = {'schema': 1, 'id': m.RELEASE_ID, 'createdAt': '2026-12-18T10:30:34Z', 'target': m.IMAGE,
            'previous': {}, 'status': m.BEFORE, 'finishedAt': '2026-12-18T10:31:00Z', 'metadataSync': {'status': 'synced'},
            'backup': {'local': str(self.release.releases / (m.RELEASE_ID + '.tar.gz.enc')),
                'remote': 'gs://reviewed-backup/releases/' + m.RELEASE_ID + '.tar.gz.enc', 'sha256': m.BACKUP_SHA,
                'files': 48, 'consistent': True, 'localRestoreVerified': True, 'remoteDownloadRestoreVerified': True}}
        self.path.write_text(json.dumps(self.record)); self.original = self.path.read_bytes()
        profiles = []
        for seats in range(2, 9):
            for index, mode in enumerate(('blitz', 'standard', 'campaign')):
                profiles.append({'seats': seats, 'mode': mode, 'rulesetId': m.RULESET,
                    'rounds': ((20,30,45) if seats <= 3 else (25,35,50) if seats <= 5 else (25,40,60))[index],
                    'reserve': ((15,20,25) if seats <= 5 else (20,25,30))[index]})
        self.ready = {'ready': True, 'adaptiveReady': True, 'rulesetId': m.RULESET, 'capacity': {'limit': 10, 'active': 1},
            'adaptiveDeployment': {'deploymentId': m.DEPLOYMENT, 'chainId': 11155111, 'rulesetId': m.RULESET,
                'topologyHash': m.TOPOLOGY, 'bundleHash': m.BUNDLE, **m.ADDRESSES, 'profiles': profiles}}
        frame = {'step': 0, 'move': None, 'owners': [0,1,2], 'ended': False,
            'views': [{'reserve':15, 'types':0, 'balances': {'0':1}}, {'reserve':15, 'types':0, 'balances': {'1':1}}],
            'observer': {'balances': [1,1,1], 'fragments': [0,1,2]}}
        last = copy.deepcopy(frame); last.update(step=1, move={'kind':0}, ended=True)
        self.game = {'id':m.MATCH, 'complete':True, 'stage':'complete', 'config': {'version':9, 'rulesetId':m.RULESET,
            'deploymentId':m.DEPLOYMENT, 'rounds':20, 'mode':'blitz', 'humans':2, 'npcs':0, 'topologyId':'map:gemini'},
            'frames':[frame,last], 'economy':{'stake':83}, 'settlement': {'payouts':[{'hash':'0x'+'1'*64,'paid':40},{'hash':'0x'+'2'*64,'paid':40}],
                'sponsor':{'hash':'0x'+'3'*64,'paid':3}}}
        self.requests = []
    def request(self, operation):
        self.requests.append(operation)
        if operation == {'op':'list'}: return copy.deepcopy(self.ready)
        self.assertEqual(operation, {'op':'view','id':m.MATCH}); return copy.deepcopy(self.game)
    def finish(self, **kwargs):
        return m.finish(self.release, request=self.request, **kwargs)
    def test_default_is_readonly_and_checks_fixed_public_match(self):
        result = self.finish(); self.assertFalse(result['metadataWritten']); self.assertEqual(self.path.read_bytes(), self.original)
        self.assertEqual(len(self.requests), 2); self.assertFalse(any(c[0]=='gcloud' for c in self.release.calls))
    def test_apply_requires_external_attestation_before_reads_or_writes(self):
        with self.assertRaisesRegex(m.CompletionError,'attestation'): self.finish(apply=True)
        self.assertEqual(self.requests, []); self.assertEqual(self.path.read_bytes(), self.original)
    def test_apply_changes_only_completion_metadata_and_uploads(self):
        result=self.finish(apply=True,attested=True); after=json.loads(self.path.read_text())
        self.assertEqual(after['status'],m.AFTER); self.assertNotEqual(after['finishedAt'],self.record['finishedAt'])
        self.assertEqual({k:v for k,v in after.items() if k not in ('status','finishedAt')}, {k:v for k,v in self.record.items() if k not in ('status','finishedAt')})
        self.assertFalse(result['runtimeChanged']); self.assertFalse(result['transactionsSent'])
        self.assertEqual(sum(c[0]=='gcloud' for c in self.release.calls),1)
    def test_already_completed_or_other_release_refuses_reactivation(self):
        for field,value in [('status',m.AFTER),('id','another'),('target','wrong')]:
            bad=copy.deepcopy(self.record); bad[field]=value; self.path.write_text(json.dumps(bad)); before=self.path.read_bytes()
            with self.assertRaises(Exception): self.finish(apply=True,attested=True)
            self.assertEqual(self.path.read_bytes(),before)
    def test_invalid_backup_and_unknown_public_fields_refuse(self):
        for mutate in [lambda d:d['backup'].update(sha256='0'*64), lambda d:d['backup'].update(remoteDownloadRestoreVerified=False),lambda d:d.update(secret='never-upload')]:
            bad=copy.deepcopy(self.record); mutate(bad); self.path.write_text(json.dumps(bad)); before=self.path.read_bytes()
            with self.assertRaises(Exception): self.finish(apply=True,attested=True)
            self.assertEqual(self.path.read_bytes(),before)
        self.assertFalse(any(c[0]=='gcloud' for c in self.release.calls))
    def test_runtime_identity_refused_before_public_requests(self):
        self.release.bad_image=True
        with self.assertRaises(m.CompletionError): self.finish(apply=True,attested=True)
        self.assertEqual(self.requests,[]); self.assertEqual(self.path.read_bytes(),self.original)
    def test_wrong_capacity_and_any_wrong_profile_refuse(self):
        original=copy.deepcopy(self.ready)
        for mutate in [lambda d:d['capacity'].update(limit=3), lambda d:d['adaptiveDeployment']['profiles'][20].update(reserve=15),lambda d:d['adaptiveDeployment'].update(deploymentId='staging')]:
            self.ready=copy.deepcopy(original); mutate(self.ready)
            with self.assertRaises(m.CompletionError): self.finish(apply=True,attested=True)
            self.assertEqual(self.path.read_bytes(),self.original)
    def test_live_incomplete_private_sparse_wrong_reserve_or_unconserved_refuses(self):
        original=copy.deepcopy(self.game)
        for mutate in [lambda g:g.update(complete=False),lambda g:g.update(id='another'),lambda g:g['frames'][0].pop('observer'),
                       lambda g:g['frames'][0]['observer']['balances'].pop(),lambda g:g['frames'][0]['views'][0].update(reserve=20),
                       lambda g:g['settlement']['sponsor'].update(paid=2),lambda g:g['frames'][-1].update(step=99)]:
            self.game=copy.deepcopy(original); mutate(self.game)
            with self.assertRaises(m.CompletionError): self.finish(apply=True,attested=True)
            self.assertEqual(self.path.read_bytes(),self.original)
    def test_concurrent_record_change_refuses_cas(self):
        def changed(op):
            result=self.request(op)
            if op['op']=='view': self.path.write_bytes(self.original+b'\n')
            return result
        with self.assertRaisesRegex(m.CompletionError,'concurrently'): m.finish(self.release,True,True,changed)
        self.assertEqual(self.path.read_bytes(),self.original+b'\n'); self.assertFalse(any(c[0]=='gcloud' for c in self.release.calls))
    def test_sync_failure_preserves_completion_intent_without_runtime_rewind(self):
        self.release.fail_sync=True
        with self.assertRaises(r.ReleaseError): self.finish(apply=True,attested=True)
        after=json.loads(self.path.read_text()); self.assertEqual(after['status'],'metadata-sync-failed')
        self.assertEqual(after['metadataSync']['intendedStatus'],m.AFTER); self.assertEqual(after['backup'],self.record['backup'])
        self.assertTrue(all(c[0] in ('container','gcloud') for c in self.release.calls))


if __name__ == '__main__': unittest.main()
