"""Prepare a separate adaptive deploy checkpoint on the staging VM only."""
import argparse, json, os, re, subprocess, time
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging')

def command(*args):
    p=subprocess.run(args,capture_output=True,text=True)
    if p.returncode: raise RuntimeError('Staging preparation command failed')
    return p.stdout.strip()

def idle(path):
    if path.exists():
        j=json.loads(path.read_text());assert isinstance(j.get('receipts'),list) and 'pending' in j
        assert not j['pending'] and not j.get('queued'),'Pending staging journal'

def main():
    p=argparse.ArgumentParser();p.add_argument('--image',required=True);p.add_argument('--apply',action='store_true');p.add_argument('--exclusive',action='store_true');a=p.parse_args()
    assert re.fullmatch(r'us-central1-docker\.pkg\.dev/claoo-ciphex-v7/ciphex/app@sha256:[a-f0-9]{64}',a.image)
    c=json.loads((BASE/'config.json').read_text()); actor=json.loads((BASE/'actor-info.json').read_text())
    assert c['chainId']==11155111
    config={'schema':1,'scope':'staging','chainId':11155111,'deploymentId':'adaptive-staging-20261218',
      'image':a.image,'keeper':actor['keeper'],'backing':c['backing'],'token':c['wrapper'],
      'topologyHash':'334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71',
      'caps':{'total':'0.10','perTransaction':'0.04','reserve':'0.001'}}
    if not a.apply: print(json.dumps({'mode':'read-only','config':config}));return
    assert os.geteuid()==0
    target=BASE/'adaptive';assert not target.is_symlink();target.mkdir(mode=0o700,exist_ok=True);os.chown(target,1000,1000)
    journal=target/'journal';journal.mkdir(mode=0o700,exist_ok=True);os.chown(journal,1000,1000)
    path=target/'config.json'
    if path.exists(): assert json.loads(path.read_text())==config,'Existing deploy configuration differs'
    else:
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as f:json.dump(config,f);f.flush();os.fsync(f.fileno())
        os.chown(path,1000,1000)
    if a.exclusive:
        # Inspect actual names/labels/mounts before stopping only our staging app.
        for name,folder in [('ciphex-staging-app','app-matches'),('ciphex-staging-adaptive-app','adaptive-matches')]:
            found=command('docker','ps','-a','--filter','name=^/'+name+'$','--format','{{.ID}}')
            if not found:continue
            item=json.loads(command('docker','inspect',found))[0]
            assert item['Config'].get('Labels',{}).get('ciphex.scope')=='staging'
            assert any(m.get('Source')==str(BASE/folder) and m['Destination']=='/matches' for m in item['Mounts'])
            if item['State']['Running']:command('docker','stop','--time','60',name)
        for filename in ['transactions.json','app-matches/treasury/transactions.json','adaptive-matches/treasury/transactions.json','adaptive/journal/transactions.json']:
            idle(BASE/filename)
        evidence={k:config[k] for k in ['deploymentId','image','keeper','chainId']};evidence.update(workersStopped=True,at=int(time.time()*1000))
        path=target/'exclusive.json';path.write_text(json.dumps(evidence));os.chmod(path,0o600);os.chown(path,1000,1000)
    print(json.dumps({'status':'STAGING_PREPARED','exclusive':a.exclusive,'deploymentId':config['deploymentId']}))

if __name__=='__main__':
    try:main()
    except Exception:raise SystemExit('STAGING_PREPARATION_STOPPED: inspect private staging state; production unchanged')
