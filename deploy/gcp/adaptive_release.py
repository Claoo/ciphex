#!/usr/bin/env python3
"""One-way fresh adaptive activation. Default is read-only. No on-chain actions.

Run beside release.py and maintainer_config.py as root on the deployment VM.
After start is attempted there is NO automatic rollback. Old code is not
compatible with newly created adaptive games. Restore configuration only before
start; never rewind a chain journal or silently claim locked pools were refunded.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import uuid
from datetime import datetime, timezone
from release import Release, ReleaseError, DIGEST, journal_status
from maintainer_config import render as validate_maintainer, APPROVED_ADMIN

TOPOLOGY = '334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71'
RULESET = 'ranked-v9-adaptive-1'
OVERLAY = 'opt/ciphex/deploy/gcp/compose.gcp.yaml'
MANIFEST = 'var/lib/ciphex/secrets/ranked-v9-adaptive-deployment.json'
ROOMS = 'var/lib/ciphex/secrets/ranked-lobby.json'
RETIRED = 'var/lib/ciphex/matches/retired.json'
LIBRARIES = ['TopologyCatalog','RankBoardV9Adaptive','RankSecretsV9','SettlementV9Adaptive','RankCombatV9Adaptive','RankAwardsV9Adaptive','RankEntry']
MATCH_ID = re.compile(r'^ranked-[0-9a-f]{24}$')
DEPLOY_ID = re.compile(r'^[a-zA-Z0-9_-]{1,80}$')


def digest(data): return hashlib.sha256(data).hexdigest() if data is not None else None

def safe_path(path):
    for p in (path, *path.parents):
        if p.is_symlink(): raise ReleaseError('Symlinked migration path refused.')
    if path.exists() and not path.is_file(): raise ReleaseError('Migration target must be a regular file.')

def contents(path):
    safe_path(path)
    return path.read_bytes() if path.exists() else None

def validate_manifest(raw, deployment_id):
    if not DEPLOY_ID.fullmatch(deployment_id): raise ReleaseError('Invalid deployment identity.')
    try: m = json.loads(raw)
    except (ValueError, TypeError): raise ReleaseError('Invalid deployment JSON.') from None
    if not isinstance(m,dict) or m.get('schema') != 1 or m.get('chainId') != 11155111 or m.get('rulesetId') != RULESET or m.get('topologyHash') != TOPOLOGY or m.get('deploymentId') != deployment_id:
        raise ReleaseError('Adaptive manifest identity/chain/ruleset/topology differs.')
    keys = ['factory','model','keeper','token','backing','checkout']
    address = lambda x: isinstance(x,str) and re.fullmatch(r'0x[0-9a-fA-F]{40}',x) and int(x,16) != 0
    codehash = lambda x: isinstance(x,str) and re.fullmatch(r'0x[0-9a-fA-F]{64}',x)
    if any(not address(m.get(k)) for k in keys): raise ReleaseError('Invalid manifest address.')
    if not isinstance(m.get('libraries'),dict) or set(m['libraries']) != set(LIBRARIES) or any(not address(m['libraries'][k]) for k in LIBRARIES): raise ReleaseError('Invalid adaptive library inventory.')
    if not isinstance(m.get('codeHashes'),dict) or any(not codehash(m['codeHashes'].get(k)) for k in ['factory','model','checkout',*LIBRARIES]): raise ReleaseError('Missing runtime code hashes.')
    if not isinstance(m.get('bundleHash'),str) or not re.fullmatch(r'[0-9a-f]{64}',m['bundleHash']): raise ReleaseError('Missing compiled artifact provenance.')
    # Install only the public runtime schema, never arbitrary deployer checkpoint fields.
    return {k:m[k] for k in ['schema','chainId','rulesetId','topologyHash','deploymentId','bundleHash',*keys,'libraries']} | {'codeHashes':{k:m['codeHashes'][k] for k in ['factory','model','checkout',*LIBRARIES]}}

def render_overlay(before, deployment_id):
    if not DEPLOY_ID.fullmatch(deployment_id): raise ReleaseError('Invalid deployment identity.')
    try:
        if validate_maintainer(before, APPROVED_ADMIN) != before: raise ReleaseError('Approved administrator must already be configured explicitly.')
    except Exception: raise ReleaseError('Unsupported overlay or administrator configuration.') from None
    text = before.decode(); nl = '\r\n' if '\r\n' in text else '\n'
    lines = text.splitlines(keepends=True)
    start = lines.index('  app:'+nl)
    stop = next((i for i in range(start+1,len(lines)) if lines[i].strip() and not lines[i].lstrip().startswith('#') and not lines[i].startswith('    ')),len(lines))
    env = next(i for i in range(start+1,stop) if lines[i].rstrip('\r\n') == '    environment:')
    env_stop = next((i for i in range(env+1,stop) if lines[i].strip() and not lines[i].lstrip().startswith('#') and not lines[i].startswith('      ')),stop)
    values = {'CIPHEX_ADAPTIVE_MANIFEST':'/secrets/ranked-v9-adaptive-deployment.json','CIPHEX_ADAPTIVE_DEPLOYMENT':deployment_id,'CIPHEX_MAX_MATCHES':'10'}
    # A prior activation requires review, not another fresh reset.
    if any(re.match(r'^      (?:CIPHEX_ADAPTIVE_MANIFEST|CIPHEX_ADAPTIVE_DEPLOYMENT|CIPHEX_LOCAL_ADAPTIVE_MANIFEST):',line) for line in lines[env+1:env_stop]): raise ReleaseError('Existing adaptive activation requires explicit migration review.')
    block=[]
    for line in lines[env+1:env_stop]:
        if re.match(r'^      CIPHEX_MAX_MATCHES:',line): continue
        block.append(line)
    lines[env+1:env_stop] = ["      "+k+": '"+v+"'"+nl for k,v in values.items()] + block
    return ''.join(lines).encode()

def retired_ids(room_bytes, retired_bytes):
    try:
        rooms=json.loads(room_bytes); old=json.loads(retired_bytes) if retired_bytes is not None else []
    except (ValueError,TypeError): raise ReleaseError('Invalid lobby/retirement JSON.') from None
    if not isinstance(rooms,list) or not isinstance(old,list) or any(not isinstance(i,str) or not MATCH_ID.fullmatch(i) for i in old): raise ReleaseError('Unsupported lobby/retirement schema.')
    ids=[]; states={}
    for r in rooms:
        if not isinstance(r,dict) or not isinstance(r.get('id'),str) or not MATCH_ID.fullmatch(r['id']): raise ReleaseError('Invalid existing room identity.')
        if r['id'] in ids: raise ReleaseError('Duplicate existing room identity.')
        if r.get('config',{}).get('rulesetId') == RULESET: raise ReleaseError('Adaptive games already exist; fresh reset refused.')
        if r.get('state') not in ('waiting','paying','started','cancelled'): raise ReleaseError('Unknown room lifecycle; review before retirement.')
        checkout=r.get('checkout') or {}
        if r['state']=='paying' or (checkout.get('hash') and not checkout.get('confirmed')): raise ReleaseError('Unreconciled checkout; retirement refused.')
        ids.append(r['id']);states[r['state']]=states.get(r['state'],0)+1
    return sorted(set(old+ids)), {'existingRooms':len(ids),'alreadyRetired':len(set(old)),'newlyRetired':len(set(ids)-set(old)),'roomStates':states}

def atomic_cas(path, before, after):
    safe_path(path)
    if contents(path)!=before: raise ReleaseError('Migration file changed after review.')
    if after is None:
        if before is not None: path.unlink()
        return
    info=path.stat() if path.exists() else path.parent.stat()
    mode=stat.S_IMODE(info.st_mode) if before is not None else 0o644
    temp=path.with_name(path.name+'.adaptive-'+uuid.uuid4().hex)
    try:
        fd=os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,mode)
        with os.fdopen(fd,'wb') as out: out.write(after);out.flush();os.fsync(out.fileno())
        if hasattr(os,'chown'): os.chown(temp,info.st_uid,info.st_gid)
        if contents(path)!=before: raise ReleaseError('Migration file changed during preparation.')
        os.replace(temp,path)
        if hasattr(os,'O_DIRECTORY'):
            fd=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
            try: os.fsync(fd)
            finally: os.close(fd)
    finally:
        if temp.exists(): temp.unlink()

class AdaptiveRelease(Release):
    def plan(self,image,manifest_path,deployment_id):
        baseline=self.preflight(image)
        if baseline['journal']['pending'] or baseline['journal']['queued']: raise ReleaseError('Pending/queued transactions must reconcile before release.')
        if not all(c['running'] for c in baseline['containers'].values()) or baseline['containers']['app']['health']!='healthy': raise ReleaseError('Healthy running baseline required.')
        if baseline['containers']['app']['digest']==image: raise ReleaseError('Candidate already runs; fresh reset refused.')
        manifest_path=Path(manifest_path)
        if not manifest_path.is_absolute(): raise ReleaseError('Manifest source must be an absolute regular path.')
        raw=contents(manifest_path);manifest=validate_manifest(raw,deployment_id)
        room_bytes=contents(self.root/ROOMS);retired_before=contents(self.root/RETIRED)
        retired,counts=retired_ids(room_bytes,retired_before)
        overlay=contents(self.root/OVERLAY);env=contents(self.env_path)
        if overlay is None or env is None: raise ReleaseError('Missing configuration.')
        env_after,n=re.subn(rb'^CIPHEX_IMAGE=.*$',('CIPHEX_IMAGE='+image).encode(),env,flags=re.MULTILINE)
        if n!=1: raise ReleaseError('Expected exactly one image declaration.')
        changes=[(MANIFEST,contents(self.root/MANIFEST),(json.dumps(manifest,indent=2)+'\n').encode()),(OVERLAY,overlay,render_overlay(overlay,deployment_id)),(RETIRED,retired_before,(json.dumps(retired,indent=2)+'\n').encode()),('etc/ciphex/.env',env,env_after)]
        summary={'schema':1,'mode':'read-only-adaptive-preflight','target':image,'deploymentId':deployment_id,'chainId':11155111,'rulesetId':RULESET,'topologyHash':TOPOLOGY,'bundleHash':manifest['bundleHash'],'maxMatches':10,**counts,'financialRecordsPreserved':True,'onChainRefundsPerformed':False,'rollbackAfterStart':'Manual compatibility review required; no automatic state or chain rewind.','changes':[{'path':p,'beforeSha256':digest(b),'afterSha256':digest(a)} for p,b,a in changes]}
        return {'baseline':baseline,'changes':changes,'rooms':room_bytes,'source':raw,'sourcePath':manifest_path,'summary':summary}

    def unchanged(self,plan):
        if contents(self.root/ROOMS)!=plan['rooms'] or contents(plan['sourcePath'])!=plan['source']: raise ReleaseError('Lobby or manifest changed after review.')
        for p,b,a in plan['changes']:
            if contents(self.root/p)!=b: raise ReleaseError('Configuration changed after review.')

    def apply_fresh(self,image,manifest_path,deployment_id):
        plan=self.plan(image,manifest_path,deployment_id)
        self.cmd('docker','pull',image)
        release_id=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:8]
        stop_attempted=False;start_attempted=False;changed=[];undo=None
        try:
            stop_attempted=True;self.compose('stop','--timeout','60','app');self.stopped();self.unchanged(plan)
            run=self.root/'run';run.mkdir(exist_ok=True)
            with tempfile.TemporaryDirectory(prefix='ciphex-adaptive-release-',dir=run) as tmp:
                record=self.snapshot(plan['baseline'],release_id,Path(tmp))
            if not all(record['backup'].get(k) is True for k in ('consistent','localRestoreVerified','remoteDownloadRestoreVerified')): raise ReleaseError('Verified local and remote backup required.')
            self.stopped();self.unchanged(plan)
            undo=self.releases/(release_id+'.adaptive-undo.json')
            safe_path(undo)
            recovery={'schema':1,'releaseId':release_id,'startAttempted':False,'changes':[{'path':p,'beforeSha256':digest(b),'afterSha256':digest(a),'beforeBase64':base64.b64encode(b).decode() if b is not None else None} for p,b,a in plan['changes']]}
            fd=os.open(undo,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,'w') as out: json.dump(recovery,out);out.flush();os.fsync(out.fileno())
            if hasattr(os,'O_DIRECTORY'):
                fd=os.open(undo.parent,os.O_RDONLY|os.O_DIRECTORY)
                try: os.fsync(fd)
                finally: os.close(fd)
            recovery_expected=json.loads(json.dumps(recovery))
            # Persist the private exact undo BEFORE the first configuration change.
            for p,b,a in plan['changes']:
                changed.append((p,b,a))
                if p=='etc/ciphex/.env': self.set_image(image)
                else: atomic_cas(self.root/p,b,a)
            self.compose('config','--quiet');self.stopped()
            record['status']='adaptive-switching';self.write_release(record);self.sync_release(record)
            # Persist intent before Docker: even a partially failed start may submit transactions.
            recovery['startAttempted']=True
            atomic_cas(undo,undo.read_bytes(),(json.dumps(recovery)+'\n').encode())
            start_attempted=True
            self.compose('up','-d','--no-deps','app','preview');self.healthy(image)
            record['status']='adaptive-healthy-awaiting-public-acceptance';record['finishedAt']=datetime.now(timezone.utc).isoformat();self.write_release(record);self.sync_release(record)
            summary={**plan['summary'],'mode':'applied','id':release_id,'status':record['status'],'backup':record['backup'],'runtimeHealthy':True,'publicAcceptanceVerified':False}
            path=self.releases/(release_id+'.adaptive-summary.json');atomic_cas(path,None,(json.dumps(summary,indent=2)+'\n').encode())
            return summary
        except Exception:
            if stop_attempted and not start_attempted:
                # CAS prevents overwriting concurrent edits. If restoration fails,
                # leave the worker stopped and require recovery from the private undo.
                if changed:
                    if undo is None or contents(undo) is None: raise ReleaseError('Undo missing; keep worker stopped for manual recovery.') from None
                    recovered=json.loads(undo.read_text())
                    if recovered != recovery_expected or recovered.get('startAttempted') is not False: raise ReleaseError('Undo integrity or start state differs; automatic restore refused.') from None
                    for p,b,a in reversed(changed):
                        current=contents(self.root/p)
                        if current==b: continue
                        if current!=a: raise ReleaseError('Concurrent configuration edit; worker remains stopped.') from None
                        if p=='etc/ciphex/.env':self.replace_env(a,b)
                        else:atomic_cas(self.root/p,a,b)
                self.compose('start','app')
                if 'record' in locals(): record['status']='adaptive-pre-start-failed-original-resumed';self.write_release(record)
            raise

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--image',required=True);parser.add_argument('--manifest',required=True);parser.add_argument('--deployment-id',required=True);parser.add_argument('--apply',action='store_true')
    args=parser.parse_args(argv);instance=AdaptiveRelease()
    if args.apply:
        if not hasattr(os,'geteuid') or os.geteuid()!=0: raise ReleaseError('Apply requires root on Linux.')
        import fcntl
        with open('/run/ciphex-release.lock','a') as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            result=instance.apply_fresh(args.image,args.manifest,args.deployment_id)
    else: result=instance.plan(args.image,args.manifest,args.deployment_id)['summary']
    print(json.dumps(result,indent=2))

if __name__=='__main__':
    try: main()
    except Exception as error:
        # Never print a malformed input record or subprocess stdout/stderr.
        if isinstance(error,ReleaseError): print('Adaptive release refused: '+str(error),file=__import__('sys').stderr)
        else: print('Adaptive release failed; inspect restricted operator evidence.',file=__import__('sys').stderr)
        raise SystemExit(1)
