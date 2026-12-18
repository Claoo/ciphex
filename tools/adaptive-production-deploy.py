#!/usr/bin/env python3
"""Bounded production adaptive contract deployment; no app activation or retirement.
Default: read-only on-chain quote in an ephemeral candidate container. --apply
signs only after stopping the worker and verifying a fresh local/GCS backup.
--reconcile handles only this workflow's persisted pending transactions.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import time
import uuid
from datetime import datetime,timezone

IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf'
DEPLOYMENT='adaptive-live-20261218'
KEEPER='0xF8bEc33eA7CA978E1790427f7f082593098af18f'
TOKEN='0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB'
BACKING='0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4'
TOPOLOGY='334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71'
NAMES=['RankEntry','TopologyCatalog','RankBoardV9Adaptive','RankSecretsV9','SettlementV9Adaptive','RankCombatV9Adaptive','RankAwardsV9Adaptive','RankArenaV9Adaptive','GameFactoryV8','MatchCheckoutV8']
CONFIG={'schema':1,'scope':'production','chainId':11155111,'deploymentId':DEPLOYMENT,'keeper':KEEPER,'token':TOKEN,'backing':BACKING,'topologyHash':TOPOLOGY,'image':IMAGE,'caps':{'total':'0.10','perTransaction':'0.04','reserve':'0.02'}}
CONTAINER='ciphex-adaptive-production-deploy'
DRAIN_CONTAINER='ciphex-ranked-release-drain'
OLD_IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:4b9bba06e8b1d5d8e94bde2275bc3a220aa7c13dd12e1b0a9fe8ca53465afa8e'

class DeployError(RuntimeError):pass

def regular(path,missing=False):
    if not path.is_absolute():raise DeployError('Absolute operator paths required.')
    for p in (path,*path.parents):
        if p.is_symlink():raise DeployError('Symlinked operator path refused.')
    if path.exists() and not path.is_file():raise DeployError('Expected regular operator file.')
    if not path.exists() and not missing:raise DeployError('Missing operator file.')

def write_new(path,value,uid=1000):
    regular(path,missing=True)
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as out:json.dump(value,out);out.write('\n');out.flush();os.fsync(out.fileno())
    if hasattr(os,'chown'):os.chown(path,uid,uid)

def load_release(path):
    regular(path)
    spec=importlib.util.spec_from_file_location('ciphex_production_release_dependency',path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module

def owned_pending(journal):
    pending=[journal.get('pending'),*journal.get('queued',[])]
    for row in filter(None,pending):
        if not isinstance(row,dict) or row.get('label') not in [DEPLOYMENT+':deploy '+n for n in NAMES]:raise DeployError('Pending transaction belongs to another workflow; do not reconcile or resume automatically.')
    return any(pending)

def public_output(output):
    """Never return subprocess text or arbitrary nested deployer values."""
    result=[]
    for line in output.splitlines():
        try:row=json.loads(line)
        except ValueError:continue
        if not isinstance(row,dict):continue
        status=row.get('status')
        if status=='QUOTE':
            if row.get('deploymentId')!=DEPLOYMENT or row.get('image')!=IMAGE or row.get('keeper','').lower()!=KEEPER.lower():raise DeployError('Quote identity mismatch.')
            safe={'status':'QUOTE','deploymentId':DEPLOYMENT,'image':IMAGE,'keeper':KEEPER}
            for k in ['maximumRemainingCostWei','spentWei','balanceWei','reserveWei','totalCapWei','perTransactionCapWei']:
                if not isinstance(row.get(k),str) or not re.fullmatch(r'\d{1,80}',row[k]):raise DeployError('Invalid numeric quote field.')
                safe[k]=row[k]
            if type(row.get('affordable')) is not bool or type(row.get('nonce')) is not int:raise DeployError('Invalid quote fields.')
            safe.update(affordable=row['affordable'],nonce=row['nonce'])
            projections=[]
            for p in row.get('projections',[]):
                if not isinstance(p,dict) or p.get('name') not in NAMES:raise DeployError('Invalid quote projection.')
                entry={'name':p['name']}
                for key in ['estimate','gasLimit','maximumCostWei','nonce']:
                    if key in p:
                        if not re.fullmatch(r'\d{1,80}',str(p[key])):raise DeployError('Invalid projection amount.')
                        entry[key]=p[key]
                projections.append(entry)
            if len(projections)>10:raise DeployError('Too many deployment projections.')
            safe['projections']=projections;result.append(safe)
        elif status=='ADAPTIVE_DEPLOYMENT_VERIFIED':
            if row.get('deploymentId')!=DEPLOYMENT or row.get('contracts')!=10 or row.get('profiles')!=21:raise DeployError('Deployment verification identity differs.')
            result.append({'status':status,'deploymentId':DEPLOYMENT,'contracts':10,'profiles':21})
        elif status=='RECONCILED':
            if row.get('deploymentId')!=DEPLOYMENT or type(row.get('receipts')) is not int:raise DeployError('Reconcile evidence differs.')
            result.append({'status':status,'deploymentId':DEPLOYMENT,'receipts':row['receipts']})
    if not result:raise DeployError('No valid public deployer result; inspect restricted evidence.')
    return result

class ProductionDeploy:
    def __init__(self,release_module,root=Path('/'),commands=None):
        self.module=release_module;self.root=Path(root);self.reconcile_mode=False
        owner=self
        class StoppedRelease(release_module.Release):
            def stopped(self):
                if not owner.reconcile_mode:return super().stopped()
                if self.container('app')['running']:raise DeployError('Worker still runs; reconciliation backup refused.')
                release_module.journal_status(self.journal)
                owned_pending(json.loads(self.journal.read_text()))
        self.release=StoppedRelease(self.root,commands=commands)
        self.checkpoint=self.root/'var/lib/ciphex/secrets/adaptive-release'
        self.tools=self.root/'opt/ciphex/tools/adaptive-release'
    def check_checkpoint(self):
        for p in (self.checkpoint,*self.checkpoint.parents):
            if p.is_symlink():raise DeployError('Symlinked checkpoint refused.')
        if self.checkpoint.exists():
            if not self.checkpoint.is_dir():raise DeployError('Invalid checkpoint directory.')
            path=self.checkpoint/'config.json';regular(path)
            if json.loads(path.read_text())!=CONFIG:raise DeployError('Existing checkpoint configuration differs; do not overwrite.')
            if (self.checkpoint/'deploy.lock').exists():raise DeployError('Existing helper lock; inspect process/journal before recovery.')
    def baseline(self,reconcile=False,drain=False):
        baseline=self.release.preflight(IMAGE)
        if not all(c['running'] for c in baseline['containers'].values()) or baseline['containers']['app']['health']!='healthy':
            if not (reconcile and not baseline['containers']['app']['running'] and baseline['containers']['preview']['running'] and baseline['containers']['caddy']['running']):raise DeployError('Healthy baseline required, except explicit stopped-worker reconciliation.')
        env=self.module.read_env(self.release.env_path)
        for key,value in [('CIPHEX_SPONSOR',KEEPER),('CIPHEX_WRAPPER',TOKEN),('CIPHEX_BACKING',BACKING)]:
            if env.get(key,'').lower()!=value.lower():raise DeployError('Production account configuration differs.')
        self.check_checkpoint()
        for file in ['deploy.mjs','model.mjs']:regular(self.tools/file)
        active=self.release.cmd('docker','ps','--all','--filter','name=^/'+CONTAINER+'$','--format','{{.ID}}')
        if active.strip():raise DeployError('Deployment container exists; verify it stopped before recovery.')
        drain_active=self.release.cmd('docker','ps','--all','--filter','name=^/'+DRAIN_CONTAINER+'$','--format','{{.ID}}')
        if drain_active.strip():raise DeployError('Drain container exists; verify it stopped before recovery.')
        if drain:
            if baseline['containers']['app']['digest']!=OLD_IMAGE:raise DeployError('Drain requires the exact reviewed old image.')
            regular(self.tools/'drain.mjs')
        if reconcile:owned_pending(json.loads(self.release.journal.read_text()))
        elif not drain and (baseline['journal']['pending'] or baseline['journal']['queued']):raise DeployError('Pending sender requires explicit owning-workflow reconciliation.')
        return baseline
    def compose_run(self,env_path,checkpoint,operation):
        readonly=operation=='quote'
        args=['docker','compose','--project-name','ciphex','--env-file',str(env_path),'-f',str(self.root/'opt/ciphex/compose.yaml'),'-f',str(self.root/'opt/ciphex/compose.sepolia.yaml'),'-f',str(self.root/'opt/ciphex/deploy/gcp/compose.gcp.yaml'),'run','--name',CONTAINER,'--pull','never','--no-deps','--rm','-T','--entrypoint','node','-v',str(checkpoint)+':/adaptive'+(':ro' if readonly else ''),'-v',str(self.tools)+':/runner/tools/adaptive-release:ro','-e','ADAPTIVE_JOURNAL_DIR=/matches/treasury']
        if readonly:args+=['-v',str(self.root/'var/lib/ciphex/matches')+':/matches:ro','-v',str(self.root/'var/lib/ciphex/secrets')+':/secrets:ro']
        else:args+=['-e','CIPHEX_ADAPTIVE_EXCLUSIVE=1']
        args+=['app','/runner/tools/adaptive-release/deploy.mjs']
        if operation!='quote':args+=['--'+operation]
        # Shell environment overrides --env-file interpolation in Compose.
        # Pin the image for this subprocess only and restore before old-app resume.
        prior=os.environ.get('CIPHEX_IMAGE');os.environ['CIPHEX_IMAGE']=IMAGE
        try:return self.release.commands.run(args)
        finally:
            if prior is None:os.environ.pop('CIPHEX_IMAGE',None)
            else:os.environ['CIPHEX_IMAGE']=prior
    def drain(self,work,original):
        if self.release.container('app')['running']:raise DeployError('Drain refused while worker runs.')
        # Preserve the exact signed journal privately before any reconciliation.
        self.release.releases.mkdir(parents=True,exist_ok=True,mode=0o700);os.chmod(self.release.releases,0o700)
        raw=self.release.journal.read_bytes();copy=self.release.releases/('pre-drain-'+uuid.uuid4().hex+'.journal.json')
        fd=os.open(copy,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'wb') as out:out.write(raw);out.flush();os.fsync(out.fileno())
        env=work/'drain.env';body,n=re.subn(rb'^CIPHEX_IMAGE=[^\r\n]*',('CIPHEX_IMAGE='+OLD_IMAGE).encode(),original,flags=re.MULTILINE)
        if n!=1:raise DeployError('Invalid original image declaration.')
        env.write_bytes(body);os.chmod(env,0o600)
        args=['timeout','--signal=TERM','--kill-after=5s','120s','docker','compose','--project-name','ciphex','--env-file',str(env),'-f',str(self.root/'opt/ciphex/compose.yaml'),'-f',str(self.root/'opt/ciphex/compose.sepolia.yaml'),'-f',str(self.root/'opt/ciphex/deploy/gcp/compose.gcp.yaml'),'run','--name',DRAIN_CONTAINER,'--pull','never','--no-deps','--rm','-T','--entrypoint','node','-v',str(self.tools)+':/runner/tools/adaptive-release:ro','-v',str(self.root/'var/lib/ciphex/secrets')+':/secrets:ro','-e','CIPHEX_DRAIN_EXCLUSIVE=1','app','/runner/tools/adaptive-release/drain.mjs']
        prior=os.environ.get('CIPHEX_IMAGE');os.environ['CIPHEX_IMAGE']=OLD_IMAGE
        try:output=self.release.commands.run(args)
        finally:
            if prior is None:os.environ.pop('CIPHEX_IMAGE',None)
            else:os.environ['CIPHEX_IMAGE']=prior
        try:result=json.loads(output.strip())
        except ValueError:raise DeployError('No valid drain result.') from None
        if result.get('status')!='RANKED_DRAIN_RECONCILED' or result.get('newSignatures')!=0:raise DeployError('Drain was not verified.')
        for field in ('existingTransactions','receipts','reverted'):
            if type(result.get(field)) is not int or result[field]<0:raise DeployError('Invalid drain result counts.')
        self.release.stopped()
        if result['reverted']:raise DeployError('Drain recorded a reverted receipt; review before deployment.')
    def run(self,operation='quote',drain=False):
        if operation not in ('quote','apply','reconcile'):raise DeployError('Unsupported operation.')
        if drain and operation!='apply':raise DeployError('--drain requires --apply.')
        self.reconcile_mode=operation=='reconcile';baseline=self.baseline(self.reconcile_mode,drain)
        original=self.release.env_path.read_bytes()
        candidate,n=re.subn(rb'^CIPHEX_IMAGE=[^\r\n]*',('CIPHEX_IMAGE='+IMAGE).encode(),original,flags=re.MULTILINE)
        if n!=1:raise DeployError('Expected one image declaration.')
        # No pull in default mode; operator prepares the exact image separately.
        if operation!='quote':self.release.cmd('docker','pull',IMAGE)
        stop_attempted=False;record=None;executed=False
        run=self.root/'run';run.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='ciphex-contract-deploy-',dir=run) as tmp:
            work=Path(tmp);env_path=work/'candidate.env';env_path.write_bytes(candidate);os.chmod(env_path,0o600)
            try:
                checkpoint=self.checkpoint
                if operation=='quote' and not checkpoint.exists():
                    checkpoint=work/'quote-config';checkpoint.mkdir(mode=0o700)
                    if hasattr(os,'chown'):os.chown(checkpoint,1000,1000)
                    write_new(checkpoint/'config.json',CONFIG)
                if operation!='quote':
                    stop_attempted=True;self.release.compose('stop','--timeout','60','app')
                    if drain:self.drain(work,original)
                    self.release.stopped()
                    if self.release.env_path.read_bytes()!=original:raise DeployError('Active environment changed; do not continue.')
                    self.check_checkpoint()
                    release_id=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:8]
                    backup_work=work/'backup';backup_work.mkdir(mode=0o700)
                    record=self.release.snapshot(baseline,release_id,backup_work)
                    if not all(record['backup'].get(k) is True for k in ('consistent','localRestoreVerified','remoteDownloadRestoreVerified')):raise DeployError('Fresh verified backup required before signer execution.')
                    self.release.stopped();self.check_checkpoint()
                    if not checkpoint.exists():
                        checkpoint.mkdir(mode=0o700)
                        if hasattr(os,'chown'):os.chown(checkpoint,1000,1000)
                        write_new(checkpoint/'config.json',CONFIG)
                    evidence={'deploymentId':DEPLOYMENT,'image':IMAGE,'keeper':KEEPER,'chainId':11155111,'workersStopped':True,'at':int(time.time()*1000),'backupId':release_id}
                    marker=checkpoint/'exclusive.json';regular(marker,missing=True)
                    temporary=checkpoint/('exclusive-'+uuid.uuid4().hex+'.json');write_new(temporary,evidence);os.replace(temporary,marker)
                if self.release.env_path.read_bytes()!=original:raise DeployError('Active environment changed; do not invoke deployer.')
                executed=True
                output=public_output(self.compose_run(env_path,checkpoint,operation))
                required={'quote':'QUOTE','apply':'ADAPTIVE_DEPLOYMENT_VERIFIED','reconcile':'RECONCILED'}[operation]
                if not any(row['status']==required for row in output):raise DeployError('Deployer did not report required completion state.')
                return {'mode':operation,'image':IMAGE,'deploymentId':DEPLOYMENT,'results':output,'backup':record['backup'] if record else None,'applicationActivated':False,'matchesRetired':False}
            finally:
                if stop_attempted:
                    # No blind finally-resume: partial signing leaves the old worker
                    # stopped until this exact owning workflow reconciles its journal.
                    running_helper=self.release.cmd('docker','ps','--all','--filter','name=^/'+CONTAINER+'$','--format','{{.ID}}').strip()
                    running_drain=self.release.cmd('docker','ps','--all','--filter','name=^/'+DRAIN_CONTAINER+'$','--format','{{.ID}}').strip()
                    journal=self.module.journal_status(self.release.journal)
                    idle=not journal['pending'] and not journal['queued']
                    unchanged=self.release.env_path.read_bytes()==original
                    if not running_helper and not running_drain and idle and unchanged:
                        self.release.compose('start','app');self.release.healthy(baseline['containers']['app']['digest'])
                        if record:record['status']='adaptive-contract-deploy-original-app-resumed';self.release.write_release(record);self.release.sync_release(record)
                    else:
                        if record:record['status']='adaptive-contract-deploy-stopped-review-required';self.release.write_release(record)
                        raise DeployError('Original worker remains stopped: pending journal, surviving helper or configuration drift. Review and explicitly reconcile; no automatic retry.')

def main(argv=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release-module',default='/opt/ciphex/deploy/gcp/release.py')
    parser.add_argument('--image',required=True)
    parser.add_argument('--drain',action='store_true',help='Only with --apply: reconcile existing Ranked signatures using the reviewed old image before backup/deploy')
    group=parser.add_mutually_exclusive_group();group.add_argument('--apply',action='store_true');group.add_argument('--reconcile',action='store_true')
    args=parser.parse_args(argv)
    if args.image!=IMAGE:raise DeployError('Only the reviewed immutable candidate is allowed.')
    if not hasattr(os,'geteuid') or os.geteuid()!=0:raise DeployError('Run as root on the deployment VM.')
    instance=ProductionDeploy(load_release(Path(args.release_module)))
    import fcntl
    with open('/run/ciphex-release.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        result=instance.run('apply' if args.apply else 'reconcile' if args.reconcile else 'quote',drain=args.drain)
    print(json.dumps(result,indent=2))
if __name__=='__main__':
    try:main()
    except Exception as error:
        print('Production deployment stopped. '+(str(error) if isinstance(error,DeployError) else 'Inspect restricted checkpoint and operator evidence; no raw subprocess output is printed.'),file=__import__('sys').stderr)
        raise SystemExit(1)
