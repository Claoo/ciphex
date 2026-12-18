"""Isolated Sepolia adaptive runtime; never accepts production state paths."""
import argparse, json, os, re, subprocess
from pathlib import Path

BASE = Path('/var/lib/ciphex-staging')
NAME = 'ciphex-staging-adaptive-app'
OLD = 'ciphex-staging-app'
DIGEST = re.compile(r'^us-central1-docker\.pkg\.dev/claoo-ciphex-v7/ciphex/app@sha256:[a-f0-9]{64}$')

def run(*args):
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode: raise RuntimeError('Staging command failed: ' + args[0])
    return p.stdout.strip()

def inspect(name):
    found = run('docker', 'ps', '-a', '--filter', 'name=^/'+name+'$', '--format', '{{.ID}}')
    return json.loads(run('docker', 'inspect', found))[0] if found else None

def idle(path):
    if not path.exists(): return
    j = json.loads(path.read_text())
    assert isinstance(j.get('receipts'), list) and 'pending' in j, 'Unknown journal'
    assert not j['pending'] and not j.get('queued'), 'Pending staging transactions'

def write_exact(path, data):
    if path.exists():
        assert path.read_text()==data, 'Existing staging configuration differs'
        return
    fd = os.open(path, os.O_CREAT|os.O_EXCL|os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as f: f.write(data); f.flush(); os.fsync(f.fileno())
    os.chown(path, 1000, 1000)

def main():
    p=argparse.ArgumentParser();p.add_argument('--image',required=True);p.add_argument('--apply',action='store_true');p.add_argument('--stop-legacy',action='store_true');a=p.parse_args()
    assert DIGEST.fullmatch(a.image), 'Pinned candidate image required'
    manifest_path=BASE/'adaptive/manifest.json'
    manifest=json.loads(manifest_path.read_text())
    assert manifest['chainId']==11155111 and manifest['rulesetId']=='ranked-v9-adaptive-1'
    assert re.fullmatch(r'adaptive-[A-Za-z0-9_-]{1,70}',manifest['deploymentId'])
    config=json.loads((BASE/'config.json').read_text()); actor=json.loads((BASE/'actor-info.json').read_text())
    assert actor['keeper'].lower()==manifest['keeper'].lower()
    assert config['wrapper'].lower()==manifest['token'].lower() and config['backing'].lower()==manifest['backing'].lower()
    env={'CIPHEX_SPONSOR':manifest['keeper'],'CIPHEX_BACKING':manifest['backing'],'CIPHEX_WRAPPER':manifest['token'],
      'CIPHEX_ADAPTIVE_MANIFEST':'/secrets/ranked-v9-adaptive-deployment.json','CIPHEX_ADAPTIVE_DEPLOYMENT':manifest['deploymentId'],
      'CIPHEX_MAX_MATCHES':'10','CIPHEX_MAINTAINERS':actor['actor'],'SOLO_RPC':config.get('rpc','https://ethereum-sepolia-rpc.publicnode.com'),
      'NODE_OPTIONS':'--max-old-space-size=512'}
    assert all('\n' not in v and '\r' not in v for v in env.values())
    old=inspect(OLD); current=inspect(NAME)
    if old:
        assert old['Config'].get('Labels',{}).get('ciphex.scope')=='staging'
        binds={m['Destination']:m['Source'] for m in old['Mounts'] if m['Type']=='bind'}
        assert binds.get('/matches')==str(BASE/'app-matches') and binds.get('/secrets')==str(BASE/'app-secrets')
    report={'mode':'apply' if a.apply else 'read-only','image':a.image,'deploymentId':manifest['deploymentId'],'capacity':10,
      'port':'127.0.0.1:18869','oldRunning':bool(old and old['State']['Running']),'currentExists':bool(current)}
    if not a.apply: print(json.dumps(report)); return
    assert os.geteuid()==0
    assert not current,'Existing adaptive container must be reviewed, not overwritten'
    if old and old['State']['Running']:
        assert a.stop_legacy,'Explicit staging worker stop required'
        run('docker','stop','--time','60',OLD)
    idle(BASE/'app-matches/treasury/transactions.json');idle(BASE/'adaptive/transactions.json')
    keeper=Path('/run/ciphex-staging/keeper');assert keeper.is_file() and keeper.stat().st_uid==1000 and not keeper.stat().st_mode&0o077
    for folder in ['adaptive-matches','adaptive-secrets']:
        d=BASE/folder;assert not d.is_symlink();d.mkdir(mode=0o700,exist_ok=True);os.chown(d,1000,1000)
    # One reused keeper keeps one authoritative sender journal across both
    # staging runtimes and deployment. The legacy runtime remains stopped.
    treasury=BASE/'app-matches/treasury';assert treasury.is_dir() and not treasury.is_symlink()
    write_exact(BASE/'adaptive-secrets/ranked-v9-adaptive-deployment.json',json.dumps(manifest)+'\n')
    envfile=BASE/'adaptive-runtime.env';write_exact(envfile,''.join(k+'='+v+'\n' for k,v in env.items()))
    # Deployment prefetches this exact digest using a tmpfs registry login.
    run('docker','image','inspect',a.image)
    run('docker','run','-d','--name',NAME,'--label','ciphex.scope=staging','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
      '--memory=1200m','--memory-swap=1200m','--tmpfs','/tmp:rw,nosuid,size=128m','-p','127.0.0.1:18869:8082',
      '--mount','type=bind,src='+str(BASE/'adaptive-matches')+',dst=/matches',
      '--mount','type=bind,src='+str(BASE/'adaptive-secrets')+',dst=/secrets',
      '--mount','type=bind,src='+str(treasury)+',dst=/matches/treasury',
      '--mount','type=bind,src='+str(keeper)+',dst=/run/secrets/keeper,readonly','--env-file',str(envfile),a.image)
    print(json.dumps({**report,'status':'ADAPTIVE_STAGING_STARTED'}))

if __name__=='__main__':
    try: main()
    except Exception: raise SystemExit('ADAPTIVE_STAGING_STOPPED: inspect private staging configuration; production was not modified')
