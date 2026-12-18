#!/usr/bin/env python3
"""Prepare/start only the separate staging runtime. No production paths accepted."""
import argparse,json,os,subprocess,tempfile
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging')
IMAGE='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:42906fc42c6a00c4437014302a62a78afb2ef8cc897a4e667fdc6e1fab4e2af6'
NAME='ciphex-staging-app'

def assert_container(item,base=BASE):
    assert item['Name']=='/'+NAME and item['Config']['Image']==IMAGE
    assert item['Config'].get('Labels',{}).get('ciphex.scope')=='staging'
    expected={'/matches':(str(base/'app-matches'),True),'/secrets':(str(base/'app-secrets'),True),'/run/secrets/keeper':('/run/ciphex-staging/keeper',False)}
    actual={m['Destination']:(m['Source'],m['RW']) for m in item['Mounts'] if m['Type']=='bind'}
    assert actual==expected and all(m['Type'] in ['bind','tmpfs'] for m in item['Mounts'])
    h=item['HostConfig'];assert h['ReadonlyRootfs'] and not h.get('Privileged')
    assert h['PortBindings']=={'8082/tcp':[{'HostIp':'127.0.0.1','HostPort':'18869'}]}
    assert h['Memory']==1200*1024*1024 and 'ALL' in h.get('CapDrop',[])

def container_action(action,run=subprocess.run,base=BASE):
    item=json.loads(run(['docker','inspect',NAME],capture_output=True,text=True,check=True).stdout)[0]
    assert_container(item,base)
    marker=base/'app-running'
    if action=='restart':
        assert not item['State']['Running'],'Stop and reconcile before restart'
        marker.write_text(NAME);os.chmod(marker,0o600);os.chown(marker,1000,1000)
        run(['docker','start',NAME],check=True,stdout=subprocess.DEVNULL)
    else:
        run(['docker','stop','--time','60',NAME],check=True);marker.unlink(missing_ok=True)
    return 'STAGING_APP_'+('RESTARTED' if action=='restart' else 'STOPPED')
def manifest(deployment):
    assert deployment['kind']=='fresh-v9-staging-v1' and deployment['chainId']==11155111
    required=['RankEntry','RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9','RankArenaV9','GameFactoryV9','MatchCheckoutV8']
    import re
    assert all(re.fullmatch('0x[0-9a-fA-F]{40}',deployment['addresses'].get(k,'')) for k in required)
    return {'owner':'staging-preprovisioned','addresses':{k:deployment['addresses'][k] for k in required},'factoryV9':deployment['addresses']['GameFactoryV9'],'checkoutV8':deployment['addresses']['MatchCheckoutV8']}
def main():
    p=argparse.ArgumentParser();p.add_argument('--apply',action='store_true');actions=p.add_mutually_exclusive_group();actions.add_argument('--stop',action='store_true');actions.add_argument('--restart',action='store_true');args=p.parse_args()
    if not args.apply: print(json.dumps({'mode':'prepared-only','image':IMAGE,'port':'127.0.0.1:18869','container':NAME}));return
    assert os.geteuid()==0
    if args.stop or args.restart:
        print(container_action('restart' if args.restart else 'stop'));return
    d=json.loads((BASE/'deployment.json').read_text());a=json.loads((BASE/'actor-info.json').read_text());c=json.loads((BASE/'config.json').read_text());m=manifest(d)
    assert d['keeper'].lower()==a['keeper'].lower() and d['keeper'].lower()!=a['actor'].lower()
    assert c['backing'].lower()==d['backing'].lower() and c['wrapper'].lower()==d['wrapper'].lower()
    keeper=Path('/run/ciphex-staging/keeper');assert keeper.is_file() and keeper.stat().st_uid==1000 and not keeper.stat().st_mode&0o077
    existing=subprocess.run(['docker','ps','-a','--filter','name=^/'+NAME+'$','--format','{{.ID}}'],capture_output=True,text=True,check=True).stdout.strip()
    assert not existing,'Existing staging container: inspect/reconcile; do not overwrite'
    for folder in ['app-secrets','app-matches']:
        path=BASE/folder;path.mkdir(mode=0o700,exist_ok=True);os.chown(path,1000,1000)
    target=BASE/'app-secrets/ranked-v9-deployment.json'
    if target.exists(): assert json.loads(target.read_text())==m,'Staging manifest changed'
    else: target.write_text(json.dumps(m));os.chmod(target,0o600);os.chown(target,1000,1000)
    env={'CIPHEX_SPONSOR':d['keeper'],'CIPHEX_BACKING':d['backing'],'CIPHEX_WRAPPER':d['wrapper'],'CIPHEX_FACTORY_V9':d['addresses']['GameFactoryV9'],'CIPHEX_MAINTAINERS':a['actor'],'SOLO_RPC':c.get('rpc','https://ethereum-sepolia-rpc.publicnode.com'),'NODE_OPTIONS':'--max-old-space-size=512'}
    assert all('\n' not in v and '\r' not in v for v in env.values())
    envfile=BASE/'runtime.env';envfile.write_text(''.join(k+'='+v+'\n' for k,v in env.items()));os.chmod(envfile,0o600)
    marker=BASE/'app-running';marker.write_text(NAME);os.chmod(marker,0o600);os.chown(marker,1000,1000)
    command=['docker','run','-d','--name',NAME,'--label','ciphex.scope=staging','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=1200m','--memory-swap=1200m','--tmpfs','/tmp:rw,nosuid,size=128m','-p','127.0.0.1:18869:8082','--mount','type=bind,src='+str(BASE/'app-matches')+',dst=/matches','--mount','type=bind,src='+str(BASE/'app-secrets')+',dst=/secrets','--mount','type=bind,src='+str(keeper)+',dst=/run/secrets/keeper,readonly','--env-file',str(envfile),IMAGE]
    subprocess.run(command,check=True,stdout=subprocess.DEVNULL)
    print(json.dumps({'status':'STAGING_APP_STARTED','container':NAME,'listen':'127.0.0.1:18869','maintainer':a['actor'],'image':IMAGE}))
if __name__=='__main__':
    try: main()
    except Exception: raise SystemExit('STAGING_RUNTIME_STOPPED: inspect private staging configuration/container state; nothing was applied to production')
