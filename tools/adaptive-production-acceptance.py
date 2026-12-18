#!/usr/bin/env python3
"""Post-activation public smoke, executed only on the staging VM. Default is inert."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import urllib.request

IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf'
DEPLOYMENT='adaptive-live-20261218'
KEEPER='0xF8bEc33eA7CA978E1790427f7f082593098af18f'
ENDPOINT='https://ciphex-v7.duckdns.org/api'
CASES=('gemini','gemini-guest','gemini-npc')
CAPS={'paymentValue':'0.02','gasFeePerTransaction':'0.001','totalCommitted':'0.03','actorReserve':'0.0001'}
CONTAINER='ciphex-production-acceptance'
REQUIRED=('acceptance.mjs','acceptance-model.mjs','actor-journal.mjs','test-backing.mjs','http-client.mjs')
TOOLS_SHA256={'acceptance.mjs': 'd41a87df317af18b96e2b0c80e93ce79b6600833448fda60122ac92a81cdef6a', 'acceptance-model.mjs': '731c9963d3dc12e5630116b9edb78730ddc4ab94b3d1b0eb310f074ee48c3d7a', 'actor-journal.mjs': 'eaf2117feae7160bf823a46a2d22f1e0a981613150c1392037a8d6ad02b2fbed', 'test-backing.mjs': '5ceb4561a44e9ea6ae1c243a6fc3d7ba0cfb7113a4b0975b8d45026880e41438', 'http-client.mjs': 'f9c6033eb6d84504aabc8c1d132977127a0263ec15c21092af303cc72d3b3486'}

class AcceptanceError(RuntimeError):pass

def require(value,message):
    if not value:raise AcceptanceError(message)

def address(value):return isinstance(value,str) and re.fullmatch(r'0x[0-9a-fA-F]{40}',value) and value.lower()!='0x'+'0'*40

def manifest_identity(value):
    require(isinstance(value,dict),'Public manifest required')
    require(value.get('schema')==1 and value.get('chainId')==11155111 and value.get('rulesetId')=='ranked-v9-adaptive-1','Wrong manifest chain or ruleset')
    require(value.get('deploymentId')==DEPLOYMENT and value.get('image')==IMAGE and value.get('keeper','').lower()==KEEPER.lower(),'Wrong production deployment')
    for key in ('model','factory','checkout','token','backing'):require(address(value.get(key)),'Invalid public manifest address')
    for key in ('bundleHash','topologyHash'):require(isinstance(value.get(key),str) and re.fullmatch(r'[0-9a-f]{64}',value[key]),'Invalid public artifact hash')
    require(isinstance(value.get('codeHashes'),dict) and value['codeHashes'],'Missing runtime hashes')
    return value

def public_ready(value,manifest):
    manifest_identity(manifest)
    require(isinstance(value,dict) and value.get('ready') is True and value.get('adaptiveReady') is True and value.get('rulesetId')==manifest['rulesetId'],'Full adaptive application is not active')
    capacity=value.get('capacity',{})
    require(capacity.get('limit')==10 and type(capacity.get('active')) is int and 0<=capacity['active']<=10,'Public capacity is not10')
    live=value.get('adaptiveDeployment',{})
    for key in ('deploymentId','chainId','rulesetId','bundleHash','topologyHash','codeHashes'):require(live.get(key)==manifest[key],'Public deployment provenance differs')
    for key in ('model','factory','checkout'):require(live.get(key,'').lower()==manifest[key].lower(),'Public deployment address differs')

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):raise AcceptanceError('API redirect refused')

def readiness():
    req=urllib.request.Request(ENDPOINT,data=b'{"op":"list"}',headers={'Content-Type':'application/json','Origin':'https://ciphex-v7.duckdns.org','X-Ranked':'1'},method='POST')
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=30) as response:
        require(response.status==200,'Public readiness failed')
        data=response.read(20_000_001);require(len(data)<=20_000_000,'Public response too large');return json.loads(data)

def safe_path(path,kind=None,missing=False):
    require(path.is_absolute(),'Absolute paths required')
    for part in (path,*path.parents):require(not part.is_symlink(),'Symlinked acceptance path refused')
    if path.exists():
        if kind=='file':require(path.is_file(),'Expected regular file')
        if kind=='dir':require(path.is_dir(),'Expected private directory')
    elif not missing:raise AcceptanceError('Missing acceptance input')

def private_owned(path):return path.stat().st_uid==1000 and not stat.S_IMODE(path.stat().st_mode)&0o077

def write_exact(path,value):
    safe_path(path,'file',missing=True)
    if path.exists():
        require(json.loads(path.read_text())==value,'Existing acceptance state/config differs')
        require(private_owned(path),'Private file permissions differ');return
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as stream:json.dump(value,stream);stream.write('\n');stream.flush();os.fsync(stream.fileno())
    os.chown(path,1000,1000)

class ProductionAcceptance:
    def __init__(self,root=Path('/'),runner=subprocess.run,readiness_fn=readiness,locker=None):
        self.root=root;self.base=root/'var/lib/ciphex-staging';self.state=self.base/'production-acceptance';self.source=root/'tmp/ciphex-adaptive-production-acceptance-tools'
        self.actor=self.base/'actor';self.manifest=self.base/'production-acceptance-manifest.json';self.lock=root/'run/ciphex-staging-acceptance.lock'
        self.runner=runner;self.readiness=readiness_fn;self.locker=locker;self.phase='PREPARE'
    def checked(self,args):
        result=self.runner(args,capture_output=True,text=True)
        require(result.returncode==0,'Read-only container check failed');return result.stdout.strip()
    def command(self,case):
        return ['docker','run','--rm','--name',CONTAINER,'--label','ciphex.scope=production-smoke','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
          '--memory=700m','--memory-swap=700m','--network=host','--tmpfs','/tmp:rw,nosuid,size=64m',
          '--mount','type=bind,src='+str(self.source)+',dst=/runner/tools/adaptive-release,readonly',
          '--mount','type=bind,src='+str(self.state)+',dst=/adaptive',
          '--mount','type=bind,src='+str(self.actor)+',dst=/adaptive/actor,readonly',
          '-e','STAGING_API_URL='+ENDPOINT,'-e','CIPHEX_PRODUCTION_ACCEPTANCE=1','-e','CIPHEX_ADAPTIVE_DEPLOYMENT='+DEPLOYMENT,
          '-e','CIPHEX_ADAPTIVE_ACCEPTANCE=1','-e','NODE_OPTIONS=--max-old-space-size=384',IMAGE,'/runner/tools/adaptive-release/acceptance.mjs','--case='+case,'--apply']
    def run(self,case='gemini',apply=False):
        require(case in CASES,'Unreviewed production smoke case')
        report={'mode':'apply' if apply else 'prepared-only','endpoint':ENDPOINT,'deploymentId':DEPLOYMENT,'image':IMAGE,'keeper':KEEPER,'case':case,'caps':CAPS,'stateDirectory':str(self.state),'sharedActorLock':str(self.lock),'applicationChanged':False}
        if not apply:return report  # No file/key/network/container access.
        require(os.geteuid()==0,'Run only as staging VM operator')
        self.phase='VALIDATE_INPUTS';safe_path(self.base,'dir');safe_path(self.actor,'file');safe_path(self.manifest,'file');safe_path(self.source,'dir');safe_path(self.state,'dir',missing=True)
        require(private_owned(self.actor),'Actor file ownership/permissions differ')
        for name in REQUIRED:
            path=self.source/name;safe_path(path,'file');require(hashlib.sha256(path.read_bytes()).hexdigest()==TOOLS_SHA256.get(name),'Reviewed helper source differs')
        manifest=manifest_identity(json.loads(self.manifest.read_text()))
        self.phase='ACTOR_LOCK';safe_path(self.lock,'file',missing=True)
        with open(self.lock,'a') as lock:
            if self.locker:self.locker(lock)
            else:
                import fcntl
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            # Same lock as adaptive-staging-acceptance.py, plus orphan detection.
            for name in ('ciphex-adaptive-acceptance',CONTAINER):require(not self.checked(['docker','ps','-a','--filter','name=^/'+name+'$','--format','{{.ID}}']),'An acceptance container still exists')
            self.checked(['docker','image','inspect',IMAGE])
            self.phase='PUBLIC_READINESS';public_ready(self.readiness(),manifest)
            # No private state or actor mount is created until activation is proven.
            if not self.state.exists():self.state.mkdir(mode=0o700);os.chown(self.state,1000,1000)
            require(private_owned(self.state),'Private state directory permissions differ')
            config={'schema':1,'chainId':11155111,'deploymentId':DEPLOYMENT,'allowEarlyWithdrawal':True,'mintTestBacking':True,'caps':CAPS}
            write_exact(self.state/'manifest.json',manifest);write_exact(self.state/'acceptance-config.json',config)
            self.phase='RUN_CASE';result=self.runner(self.command(case));require(result.returncode==0,'Production smoke stopped; retain private state')
            self.phase='VERIFY_EVIDENCE';path=self.state/('acceptance-'+case+'-evidence.json');safe_path(path,'file');evidence=json.loads(path.read_text())
            require(evidence.get('caseName')==case and evidence.get('deploymentId')==DEPLOYMENT and evidence.get('rulesetId')=='ranked-v9-adaptive-1','Case evidence identity differs')
            checkpoint=json.loads((self.state/('acceptance-'+case+'.json')).read_text())
            require(checkpoint.get('completed') is True and not checkpoint.get('pending') and checkpoint.get('result')==evidence,'Case checkpoint is incomplete or differs from evidence')
            require(evidence.get('privacy') is True and evidence.get('replay') is True and type(evidence.get('endedEarly')) is bool,'Case acceptance incomplete')
            require(evidence.get('numeric',{}).get('encryptedKinds')==[1,2,3],'Encrypted command coverage incomplete')
            require(evidence.get('onchain',{}).get('rounds')==20 and evidence['onchain'].get('reserve')==15,'On-chain profile evidence differs')
            require(evidence['onchain'].get('model','').lower()==manifest['model'].lower(),'Evidence model differs')
            require(evidence.get('paid')==evidence.get('stake') and isinstance(evidence.get('stake'),(int,float)),'Settlement conservation evidence differs')
            report.update(status='PRODUCTION_ADAPTIVE_SMOKE_PASS',id=evidence.get('id'),moves=evidence.get('moves'),frames=evidence.get('frames'),endedEarly=evidence['endedEarly'])
            return report

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--case',choices=CASES,default='gemini');parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    task=ProductionAcceptance()
    try:print(json.dumps(task.run(args.case,args.apply)))
    except Exception:raise SystemExit('PRODUCTION_ACCEPTANCE_STOPPED: '+task.phase+'; retain private staging actor state; no application deployment performed')

if __name__=='__main__':main()
