"""Run reviewed deployment helpers only on isolated staging, with one journal."""
import argparse, fcntl, json, os, re, subprocess, tempfile, urllib.request
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging')
SOURCE=Path('/tmp/ciphex-adaptive-release-tools')
phase='CONFIG'

def run(*args):
    p=subprocess.run(args,capture_output=True,text=True)
    if p.returncode:raise RuntimeError('Staging command failed')
    return p.stdout.strip()

def prefetch(image):
    req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',headers={'Metadata-Flavor':'Google'})
    with urllib.request.urlopen(req,timeout=10) as response:data=json.load(response)
    token=data['access_token'];assert data['token_type'].lower()=='bearer' and isinstance(token,str) and not any(c in token for c in '\r\n')
    with tempfile.TemporaryDirectory(prefix='ciphex-adaptive-registry-',dir='/run') as temp:
        prefix=['docker','--config',temp]
        result=subprocess.run(prefix+['login','us-central1-docker.pkg.dev','--username','oauth2accesstoken','--password-stdin'],input=token+'\n',text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        del token,data
        assert result.returncode==0,'Registry login failed'
        try:run(*prefix,'pull',image)
        finally:run(*prefix,'logout','us-central1-docker.pkg.dev')

def main():
    global phase
    p=argparse.ArgumentParser();p.add_argument('--image',required=True);g=p.add_mutually_exclusive_group();g.add_argument('--apply',action='store_true');g.add_argument('--reconcile',action='store_true');a=p.parse_args()
    assert os.geteuid()==0 and re.fullmatch(r'us-central1-docker\.pkg\.dev/claoo-ciphex-v7/ciphex/app@sha256:[a-f0-9]{64}',a.image)
    phase='HELPER_FILES';assert (SOURCE/'deploy.mjs').is_file() and not SOURCE.is_symlink()
    config=json.loads((BASE/'adaptive/config.json').read_text());assert config['image']==a.image and config['scope']=='staging'
    keeper=Path('/run/ciphex-staging/keeper');journal=BASE/'app-matches/treasury'
    phase='JOURNAL_DIRECTORY';assert journal.is_dir() and not journal.is_symlink()
    with open('/run/ciphex-staging-adaptive.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if a.apply or a.reconcile:
            for ident in run('docker','ps','--quiet').splitlines():
                c=json.loads(run('docker','inspect',ident))[0]
                assert not any(m.get('Source')==str(keeper) for m in c.get('Mounts',[])),'Another staging signer process is running'
        phase='PULL_IMAGE';prefetch(a.image)
        cmd=['docker','run','--rm','--name','ciphex-adaptive-deployer','--label','ciphex.scope=staging','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
          '--memory=1000m','--memory-swap=1000m','--tmpfs','/tmp:rw,nosuid,size=64m',
          '--mount','type=bind,src='+str(SOURCE)+',dst=/runner/tools/adaptive-release,readonly',
          '--mount','type=bind,src='+str(BASE/'adaptive')+',dst=/adaptive'+('' if a.apply or a.reconcile else ',readonly'),
          '--mount','type=bind,src='+str(journal)+',dst=/journal'+('' if a.apply or a.reconcile else ',readonly'),
          '-e','ADAPTIVE_JOURNAL_DIR=/journal']
        if a.apply or a.reconcile:cmd+=['--mount','type=bind,src='+str(keeper)+',dst=/run/secrets/keeper,readonly','-e','CIPHEX_ADAPTIVE_EXCLUSIVE=1']
        cmd += [a.image,'/runner/tools/adaptive-release/deploy.mjs']
        if a.apply:cmd+=['--apply']
        if a.reconcile:cmd+=['--reconcile']
        # Only the helper's allowlisted public diagnostics reach stdout.
        phase='RUN_CONTAINER';result=subprocess.run(cmd)
        if result.returncode:raise RuntimeError('Adaptive deployer stopped')

if __name__=='__main__':
    try:main()
    except Exception:raise SystemExit('STAGING_DEPLOY_STOPPED at '+phase+': retain journal and checkpoint; production unchanged')
