"""Run one bounded acceptance case on isolated staging with its test actor."""
import argparse, fcntl, json, os, re, subprocess
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging')
SOURCE=Path('/tmp/ciphex-adaptive-release-tools')
CASES=['gemini','crux','octans','gemini-guest','gemini-npc']

def command(*args):
    p=subprocess.run(args,capture_output=True,text=True)
    if p.returncode:raise RuntimeError('Staging command failed')
    return p.stdout.strip()

def main():
    p=argparse.ArgumentParser();p.add_argument('--image',required=True);p.add_argument('--case',choices=CASES,required=True);p.add_argument('--apply',action='store_true');a=p.parse_args()
    assert os.geteuid()==0 and re.fullmatch(r'us-central1-docker\.pkg\.dev/claoo-ciphex-v7/ciphex/app@sha256:[a-f0-9]{64}',a.image)
    manifest=json.loads((BASE/'adaptive/manifest.json').read_text());assert manifest['image']==a.image and manifest['chainId']==11155111
    running=json.loads(command('docker','inspect','ciphex-staging-adaptive-app'))[0]
    assert running['State']['Running'] and running['Config']['Image']==a.image and running['Config']['Labels']['ciphex.scope']=='staging'
    actor=BASE/'actor';assert actor.is_file() and not actor.is_symlink() and actor.stat().st_uid==1000 and not actor.stat().st_mode&0o077
    config={'schema':1,'chainId':11155111,'deploymentId':manifest['deploymentId'],'allowEarlyWithdrawal':True,'mintTestBacking':True,
      'caps':{'paymentValue':'0.02','gasFeePerTransaction':'0.001','totalCommitted':'0.03','actorReserve':'0.0001'}}
    with open('/run/ciphex-staging-acceptance.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if a.apply:
            path=BASE/'adaptive/acceptance-config.json'
            if path.exists():assert json.loads(path.read_text())==config,'Reviewed acceptance config changed'
            else:
                fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
                with os.fdopen(fd,'w') as f:json.dump(config,f);f.flush();os.fsync(f.fileno())
                os.chown(path,1000,1000)
        cmd=['docker','run','--rm','--name','ciphex-adaptive-acceptance','--label','ciphex.scope=staging','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
          '--memory=700m','--memory-swap=700m','--network=host','--tmpfs','/tmp:rw,nosuid,size=64m',
          '--mount','type=bind,src='+str(SOURCE)+',dst=/runner/tools/adaptive-release,readonly',
          '--mount','type=bind,src='+str(BASE/'adaptive')+',dst=/adaptive'+('' if a.apply else ',readonly'),
          '--mount','type=bind,src='+str(actor)+',dst=/adaptive/actor,readonly',
          '-e','STAGING_API_URL=http://127.0.0.1:18869/api','-e','CIPHEX_ADAPTIVE_ACCEPTANCE=1','-e','NODE_OPTIONS=--max-old-space-size=384',
          a.image,'/runner/tools/adaptive-release/acceptance.mjs','--case='+a.case]
        if a.apply:cmd+=['--apply']
        result=subprocess.run(cmd)
        if result.returncode:raise RuntimeError('Acceptance stopped')

if __name__=='__main__':
    try:main()
    except Exception:raise SystemExit('STAGING_ACCEPTANCE_STOPPED: retain test state and payment journal; production unchanged')
