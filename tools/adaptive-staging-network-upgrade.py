#!/usr/bin/env python3
"""One reviewed staging-only network gas-ceiling image upgrade; no contract/state migration."""
import argparse,base64,contextlib,hashlib,json,os,re,stat,subprocess,tempfile,time,urllib.request
from pathlib import Path
REPO='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:'
CONTRACT_BUILD_IMAGE=REPO+'cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d'
OLD_IMAGE=REPO+'81b1302af4891fbf2f678dd5a9574e221510cfdabf801a0092c21594ef9b5198'
NEW_IMAGE=REPO+'9130faf5454a688eb55c48c98be2a48f2c1f6dfae7b308586211edcb84629967'
NAME='ciphex-staging-adaptive-app';PREVIOUS=NAME+'-before-network-ceiling'
DEPLOYMENT='adaptive-staging-20261218'
KEEPER='0x92e1e8feeE37aD6875CB91D1130cADe725a1Ba08'
ENV_KEYS={'CIPHEX_SPONSOR','CIPHEX_BACKING','CIPHEX_WRAPPER','CIPHEX_ADAPTIVE_MANIFEST','CIPHEX_ADAPTIVE_DEPLOYMENT','CIPHEX_MAX_MATCHES','CIPHEX_MAINTAINERS','SOLO_RPC','NODE_OPTIONS'}
DEFAULT_ENV={'PATH','NODE_VERSION','YARN_VERSION','HOME','XDG_CACHE_HOME'}
class UpgradeError(RuntimeError):pass

def need(ok,reason):
 if not ok:raise UpgradeError(reason)
def digest(data):return hashlib.sha256(data).hexdigest()
def regular(path,missing=False,folder=False):
 need(path.is_absolute() and not any(p.is_symlink() for p in (path,*path.parents)),'Unsafe staging path')
 if path.exists():need(path.is_dir() if folder else path.is_file(),'Unexpected staging file kind')
 else:need(missing,'Missing staging file')
 return path
def load(path):return json.loads(regular(path).read_text())
def command(args):
 result=subprocess.run(args,capture_output=True,text=True);need(result.returncode==0,'Staging Docker command failed');return result.stdout.strip()
def rpc_call(url,method,params):
 req=urllib.request.Request(url,data=json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),headers={'Content-Type':'application/json'})
 with urllib.request.urlopen(req,timeout=30) as r:value=json.load(r)
 need('result' in value,'Staging RPC failed');return value['result']
def api(body):
 req=urllib.request.Request('http://127.0.0.1:18869/api',data=json.dumps(body).encode(),headers={'Origin':'http://127.0.0.1:18869','X-Ranked':'1','Content-Type':'application/json'})
 with urllib.request.urlopen(req,timeout=10) as r:return json.load(r)
def private_write(path,data):
 regular(path,missing=True);tmp=path.with_name(path.name+'.tmp');regular(tmp,missing=True)
 fd=os.open(tmp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 try:
  with os.fdopen(fd,'wb') as f:f.write(data);f.flush();os.fsync(f.fileno())
  os.chown(tmp,1000,1000);os.replace(tmp,path)
 finally:
  if tmp.exists():tmp.unlink()
def record_write(path,value):private_write(path,(json.dumps(value,indent=2)+'\n').encode())
def registry_token():
 req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',headers={'Metadata-Flavor':'Google'})
 with urllib.request.urlopen(req,timeout=10) as response:data=json.load(response)
 token=data.get('access_token');need(data.get('token_type','').lower()=='bearer' and isinstance(token,str) and token and not any(c in token for c in '\r\n'),'Invalid scoped registry token');return token
def prefetch(image,run=command,token_reader=registry_token,login_runner=subprocess.run,temp_parent='/run'):
 need(image==NEW_IMAGE,'Unreviewed target image')
 with tempfile.TemporaryDirectory(prefix='ciphex-staging-network-registry-',dir=temp_parent) as tmp:
  prefix=['docker','--config',tmp];attempted=False
  try:
   token=token_reader();attempted=True
   result=login_runner(prefix+['login','us-central1-docker.pkg.dev','--username','oauth2accesstoken','--password-stdin'],input=token+'\n',text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE);del token
   need(result.returncode==0,'Scoped registry login failed');run(prefix+['pull',image])
  finally:
   if attempted:run(prefix+['logout','us-central1-docker.pkg.dev'])

class StagingUpgrade:
 def __init__(self,root=Path('/'),run=command,rpc=rpc_call,api_fn=api,pull=prefetch,sleep=time.sleep,locker=None):
  self.root=root;self.base=root/'var/lib/ciphex-staging';self.keeper=root/'run/ciphex-staging/keeper';self.run=run;self.rpc=rpc;self.api=api_fn;self.pull=pull;self.sleep=sleep;self.locker=locker;self.phase='PREPARE'
  self.manifests=[self.base/'adaptive/manifest.json',self.base/'adaptive-secrets/ranked-v9-adaptive-deployment.json'];self.record=self.base/'adaptive-network-ceiling-upgrade.json'
 def inspect(self,name):
  found=self.run(['docker','ps','-a','--filter','name=^/'+name+'$','--format','{{.ID}}']);return json.loads(self.run(['docker','inspect',found]))[0] if found else None
 def validate(self,item,image,name=NAME):
  need(item and item.get('Name')=='/'+name and item['Config']['Image']==image,'Wrong staging container/image');c=item['Config'];h=item['HostConfig']
  need(c.get('Labels',{}).get('ciphex.scope')=='staging','Staging scope missing')
  need(c.get('Entrypoint')==['node'] and c.get('Cmd')==['../arena/server.mjs'] and c.get('WorkingDir')=='/runner/ranked' and c.get('User') in ('node','1000','1000:1000'),'Unexpected runtime command')
  mounts={m['Destination']:(m['Source'],m['RW']) for m in item['Mounts'] if m['Type']=='bind'}
  expected={'/matches':(str(self.base/'adaptive-matches'),True),'/secrets':(str(self.base/'adaptive-secrets'),True),'/matches/treasury':(str(self.base/'app-matches/treasury'),True),'/run/secrets/keeper':(str(self.keeper),False)}
  need(mounts==expected and all(m['Type'] in ('bind','tmpfs') for m in item['Mounts']),'Unexpected staging mounts')
  need(h.get('PortBindings')=={'8082/tcp':[{'HostIp':'127.0.0.1','HostPort':'18869'}]} and h.get('ReadonlyRootfs') and not h.get('Privileged') and h.get('Memory')==1200*1024*1024 and h.get('MemorySwap')==1200*1024*1024 and 'ALL' in h.get('CapDrop',[]) and any(v.startswith('no-new-privileges') for v in h.get('SecurityOpt',[])),'Unexpected staging isolation')
  need(h.get('Init') is True and h.get('Tmpfs')=={'/tmp':'rw,nosuid,size=128m'},'Unexpected staging tmpfs/init')
  env={}
  for line in c['Env']:
   key,sep,value=line.partition('=');need(sep and key not in env and '\n' not in value and '\r' not in value,'Invalid environment');env[key]=value
  need(set(env)<=ENV_KEYS|DEFAULT_ENV and ENV_KEYS<=set(env),'Unexpected environment names')
  expected_env={}
  for line in regular(self.base/'adaptive-runtime.env').read_text().splitlines():
   key,sep,value=line.partition('=');need(sep and key not in expected_env,'Invalid runtime environment file');expected_env[key]=value
  need(set(expected_env)==ENV_KEYS and all(env.get(k)==v for k,v in expected_env.items()),'Runtime environment differs from installed file')
  manifest=load(self.manifests[0]);actor=load(self.base/'actor-info.json')
  need(env['CIPHEX_SPONSOR'].lower()==KEEPER.lower()==manifest['keeper'].lower() and env['CIPHEX_MAINTAINERS'].lower()==actor['actor'].lower(),'Staging public identities differ')
  need(env['CIPHEX_BACKING'].lower()==manifest['backing'].lower() and env['CIPHEX_WRAPPER'].lower()==manifest['token'].lower(),'Staging token identity differs')
  need(env['CIPHEX_ADAPTIVE_MANIFEST']=='/secrets/ranked-v9-adaptive-deployment.json' and env['CIPHEX_ADAPTIVE_DEPLOYMENT']==DEPLOYMENT and env['CIPHEX_MAX_MATCHES']=='10','Adaptive runtime configuration differs')
  need(env['NODE_OPTIONS']=='--max-old-space-size=512' and env.get('HOME')=='/tmp/ciphex' and env.get('XDG_CACHE_HOME')=='/tmp/ciphex/cache','Staging runtime limits differ')
  return env
 def exclusive(self,item):
  for name in ('ciphex-adaptive-acceptance','ciphex-production-acceptance','ciphex-adaptive-deployer'):need(not self.inspect(name),'Acceptance/deployment container still exists')
  ids=self.run(['docker','ps','--quiet']).splitlines()
  for other in json.loads(self.run(['docker','inspect',*ids])) if ids else []:
   if other['Id']==item['Id']:continue
   for mount in other.get('Mounts',[]):
    source=mount.get('Source','');need(source!=str(self.keeper) and source!=str(self.base) and not source.startswith(str(self.base)+'/'),'Another staging process owns state or signer')
  for path in (self.base/'adaptive/acceptance.lock',self.base/'production-acceptance/acceptance.lock',self.base/'adaptive/deploy.lock'):need(not path.exists(),'Private helper lock still exists; do not delete it')
 def idle(self,env):
  journal=load(self.base/'app-matches/treasury/transactions.json');need(isinstance(journal.get('receipts'),list) and 'pending' in journal and not journal['pending'] and not journal.get('queued'),'Keeper transaction pending')
  need(int(self.rpc(env['SOLO_RPC'],'eth_chainId',[]),16)==11155111,'Wrong RPC chain')
  def nonce(address):
   latest=int(self.rpc(env['SOLO_RPC'],'eth_getTransactionCount',[address,'latest']),16);pending=int(self.rpc(env['SOLO_RPC'],'eth_getTransactionCount',[address,'pending']),16);need(latest==pending,'Signer nonce pending');return latest
  kn=nonce(KEEPER);actor=load(self.base/'actor-info.json')['actor'];an=nonce(actor)
  if journal['receipts']:need(kn==journal['receipts'][-1]['preflight']['nonce']+1,'Keeper journal nonce differs')
  for path in sorted((self.base/'adaptive').glob('acceptance-*.json')):
   if path.name.endswith('-evidence.json') or path.name=='acceptance-config.json':continue
   state=load(path);need(state.get('actor','').lower()==actor.lower() and not state.get('pending'),'Acceptance order pending')
   for tx in state.get('transactions',{}).values():
    need(tx.get('confirmed') is True and re.fullmatch(r'0x[0-9a-f]{64}',tx.get('hash','')),'Actor transaction pending')
    receipt=self.rpc(env['SOLO_RPC'],'eth_getTransactionReceipt',[tx['hash']]);need(receipt and int(receipt['status'],16)==1 and receipt['from'].lower()==actor.lower(),'Actor transaction receipt differs')
  return {'keeper':kn,'actor':an,'receipts':len(journal['receipts'])}
 def paused_octans(self,env):
  value=self.api({'op':'list'});need(value.get('adaptiveReady') is True and value.get('adaptiveDeployment',{}).get('deploymentId')==DEPLOYMENT,'Unexpected staging API deployment')
  active=[g for g in value.get('games',[]) if g.get('stage')!='complete'];need(len(active)==1,'Expected only the paused Octans case')
  game=active[0];cfg=game.get('config',{});need(game.get('stage')=='seed 0' and cfg.get('rulesetId')=='ranked-v9-adaptive-1' and cfg.get('humans',0)+cfg.get('npcs',0)==8 and cfg.get('rounds')==60,'Expected pre-sign Octans seed0 pause')
  need('gas' in str(game.get('pause','')).lower() and 'limit' in str(game.get('pause','')).lower(),'Unexpected setup pause')
  saved=load(self.base/'adaptive/acceptance-octans.json');need(saved.get('id')==game['id'] and not saved.get('completed') and not saved.get('pending') and not saved.get('moves') and not saved.get('orders') and not saved.get('onchain'),'Octans checkpoint differs')
  journal=load(self.base/'app-matches/treasury/transactions.json');rows=journal['receipts'];label=game['id']+':create'
  created=[r for r in rows if r.get('label')==label and r.get('status')==1];need(len(created)==1,'Confirmed Octans create receipt missing or ambiguous')
  need(not any(r.get('label')==game['id']+':seed 0' for r in rows),'Seed0 was already signed; reconcile its result instead')
  creation=created[0];need(re.fullmatch(r'0x[0-9a-f]{64}',creation.get('hash','')),'Invalid create receipt hash')
  receipt=self.rpc(env['SOLO_RPC'],'eth_getTransactionReceipt',[creation['hash']]);manifest=load(self.manifests[0])
  need(receipt and receipt.get('transactionHash','').lower()==creation['hash'].lower() and int(receipt['status'],16)==1 and receipt['from'].lower()==KEEPER.lower() and receipt.get('to','').lower()==manifest['factory'].lower() and int(receipt['gasUsed'],16)>0,'On-chain create receipt identity differs')
  return game['id']
 def inventory(self):
  result={}
  for folder in ('adaptive','adaptive-matches','adaptive-secrets','app-matches/treasury'):
   root=regular(self.base/folder,folder=True)
   for path in sorted(root.rglob('*')):
    need(not path.is_symlink(),'Symlink in preserved staging state')
    if path.is_file():result[str(path.relative_to(self.base))]=digest(path.read_bytes())
    else:need(path.is_dir(),'Special file in staging state')
  return result
 def create(self,envfile):
  return ['docker','create','--name',NAME,'--label','ciphex.scope=staging','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=1200m','--memory-swap=1200m','--tmpfs','/tmp:rw,nosuid,size=128m','-p','127.0.0.1:18869:8082',
   '--mount','type=bind,src='+str(self.base/'adaptive-matches')+',dst=/matches','--mount','type=bind,src='+str(self.base/'adaptive-secrets')+',dst=/secrets','--mount','type=bind,src='+str(self.base/'app-matches/treasury')+',dst=/matches/treasury','--mount','type=bind,src='+str(self.keeper)+',dst=/run/secrets/keeper,readonly','--env-file',str(envfile),'--user','node','--workdir','/runner/ranked','--entrypoint','node',NEW_IMAGE,'../arena/server.mjs']
 def perform(self,image=None,apply=False):
  image=NEW_IMAGE if image is None else image
  if apply:need(isinstance(NEW_IMAGE,str) and re.fullmatch(re.escape(REPO)+r'[a-f0-9]{64}',NEW_IMAGE),'Reviewed target digest has not been supplied')
  need(image==NEW_IMAGE and image!=OLD_IMAGE,'Only the reviewed child digest is permitted')
  report={'mode':'apply' if apply else 'prepared-only','source':OLD_IMAGE,'target':image,'scope':'staging','previousContainer':PREVIOUS,'contractsChanged':False,'productionChanged':False}
  if not apply:return report
  need(os.geteuid()==0,'Staging VM root required');self.phase='LOCKS'
  with contextlib.ExitStack() as stack:
   for name in ('ciphex-staging-acceptance.lock','ciphex-staging-adaptive.lock','ciphex-staging-switch.lock'):
    path=regular(self.root/'run'/name,missing=True);lock=stack.enter_context(open(path,'a'))
    if self.locker:self.locker(lock)
    else:
     import fcntl
     fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
   self.phase='VALIDATE_OLD';item=self.inspect(NAME);env=self.validate(item,OLD_IMAGE);need(item['State']['Running'],'Old staging app not running');need(not self.inspect(PREVIOUS),'Saved previous container already exists');need(not self.record.exists(),'Existing upgrade record requires review')
   for secret in (self.keeper,self.base/'actor'):
    regular(secret);need(secret.stat().st_uid==1000 and not stat.S_IMODE(secret.stat().st_mode)&0o077,'Staging signer file permissions differ')
   self.exclusive(item);before_idle=self.idle(env);match=self.paused_octans(env)
   originals={str(path):regular(path).read_bytes() for path in self.manifests};values=[json.loads(v) for v in originals.values()]
   need(values[0]==values[1] and values[0].get('image')==OLD_IMAGE and values[0].get('deploymentId')==DEPLOYMENT and values[0].get('chainId')==11155111,'Staging manifest identity differs')
   need(values[0].get('contractBuildImage')==CONTRACT_BUILD_IMAGE,'Unexpected contract provenance')
   updated={**values[0],'image':NEW_IMAGE,'contractBuildImage':CONTRACT_BUILD_IMAGE};new_bytes=(json.dumps(updated,indent=2)+'\n').encode()
   self.phase='PREFETCH';self.pull(NEW_IMAGE);cached=json.loads(self.run(['docker','image','inspect',NEW_IMAGE]))[0];need(NEW_IMAGE in cached.get('RepoDigests',[]),'Child image not cached by exact digest')
   old_hash=self.run(['docker','run','--rm','--network','none','--read-only','--entrypoint','sha256sum',OLD_IMAGE,'/runner/ranked/compiled/adaptive-release-artifacts.json']).split()[0]
   new_hash=self.run(['docker','run','--rm','--network','none','--read-only','--entrypoint','sha256sum',NEW_IMAGE,'/runner/ranked/compiled/adaptive-release-artifacts.json']).split()[0]
   need(re.fullmatch(r'[0-9a-f]{64}',old_hash) and old_hash==new_hash,'Compiled contract bundle changed')
   self.exclusive(item);need(self.idle(env)==before_idle,'Signer changed during prefetch');need(self.paused_octans(env)==match,'Paused case changed')
   stopped=False;start_attempted=False;baseline=None
   record={**report,'status':'prepared','match':match,'beforeNonce':before_idle,'bundleFileHash':old_hash,'originalManifests':{p:base64.b64encode(v).decode() for p,v in originals.items()}}
   record_write(self.record,record)
   try:
    self.phase='STOP_OLD';stopped=True;self.run(['docker','stop','--time','60',NAME]);need(not self.inspect(NAME)['State']['Running'],'Old worker failed to stop')
    self.exclusive(item);need(self.idle(env)==before_idle,'Signer changed while stopping');baseline=self.inventory();record['beforeHashes']=baseline;record['status']='old-stopped';record_write(self.record,record)
    for path in self.manifests:need(path.read_bytes()==originals[str(path)],'Manifest changed after review');private_write(path,new_bytes)
    expected={**baseline,**{str(path.relative_to(self.base)):digest(new_bytes) for path in self.manifests}}
    self.phase='CREATE_CHILD';self.run(['docker','rename',NAME,PREVIOUS])
    with tempfile.TemporaryDirectory(prefix='ciphex-staging-network-env-',dir=str(self.root/'run')) as tmp:
     envfile=Path(tmp)/'runtime.env';fd=os.open(envfile,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
     with os.fdopen(fd,'w') as f:f.write(''.join(k+'='+v+'\n' for k,v in env.items()));f.flush();os.fsync(f.fileno())
     self.run(self.create(envfile))
    created=self.inspect(NAME);self.validate(created,NEW_IMAGE);need(not created['State']['Running'],'Child started outside reviewed sequence');need(self.inventory()==expected,'Private state changed before child start');need(self.idle(env)==before_idle,'Signer changed before child start')
    self.phase='START_CHILD';record['status']='child-start-attempted';record_write(self.record,record);start_attempted=True;self.run(['docker','start',NAME])
    for _ in range(60):
     current=self.inspect(NAME);self.validate(current,NEW_IMAGE);need(current['State']['Running'],'Child app exited')
     try:
      live=self.api({'op':'list'});d=live.get('adaptiveDeployment',{});ready=live.get('adaptiveReady') is True and live.get('capacity',{}).get('limit')==10 and d.get('deploymentId')==DEPLOYMENT and d.get('bundleHash')==updated['bundleHash'] and d.get('model','').lower()==updated['model'].lower()
     except Exception:ready=False
     if ready:break
     self.sleep(2)
    else:raise UpgradeError('Child health deadline exceeded')
    record.update(status='child-healthy',preStartPrivateStateUnchanged=True);record_write(self.record,record)
    return {**report,'status':'STAGING_NETWORK_UPGRADE_HEALTHY','match':match,'preStartPrivateStateUnchanged':True,'record':str(self.record),'note':'The new worker may now resume the paid Octans seed/setup; state/nonce can advance normally'}
   except Exception:
    if stopped and not start_attempted:
     try:
      self.phase='PRESTART_RESTORE';self.idle(env)
      current=self.inspect(NAME);previous=self.inspect(PREVIOUS)
      if current and current['Id']!=item['Id']:
       self.validate(current,NEW_IMAGE);need(not current['State']['Running'] and current['State'].get('StartedAt','0001').startswith('0001'),'Child may have run; manual recovery required');self.run(['docker','rm',current['Id']]);current=None
      if previous:
       need(previous['Id']==item['Id'] and not previous['State']['Running'] and current is None,'Previous container identity differs');self.run(['docker','rename',PREVIOUS,NAME])
      else:need(current and current['Id']==item['Id'],'Original container missing')
      for path in self.manifests:
       live=path.read_bytes();need(live in (originals[str(path)],new_bytes),'Manifest drift; manual recovery required')
       if live!=originals[str(path)]:private_write(path,originals[str(path)])
      if baseline is not None:need(self.inventory()==baseline,'Private state drift; old worker will remain stopped')
      self.idle(env);old=self.inspect(NAME);self.validate(old,OLD_IMAGE)
      if not old['State']['Running']:self.run(['docker','start',NAME])
      record['status']='restored-before-child-start';record_write(self.record,record)
     except Exception:
      record['status']='prestart-restore-failed-manual-review';record_write(self.record,record);raise UpgradeError('Pre-start restoration failed; inspect retained containers and public manifest backups')
    else:
     record['status']='child-start-attempted-manual-review';record_write(self.record,record)
    raise

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--image',default=NEW_IMAGE);parser.add_argument('--apply',action='store_true');args=parser.parse_args();task=StagingUpgrade()
 try:print(json.dumps(task.perform(args.image,args.apply)))
 except Exception:raise SystemExit('STAGING_NETWORK_UPGRADE_STOPPED at '+task.phase+'; retain private state and previous container; no automatic rewind after child start')
if __name__=='__main__':main()
