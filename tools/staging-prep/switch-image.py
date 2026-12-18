#!/usr/bin/env python3
"""Switch only a finished, isolated staging runtime; default is read-only planning."""
import argparse,hashlib,json,os,re,subprocess,tempfile,time,urllib.request,uuid
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging');NAME='ciphex-staging-app';KEEPER=Path('/run/ciphex-staging/keeper')
REPO='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:'
INITIAL=REPO+'42906fc42c6a00c4437014302a62a78afb2ef8cc897a4e667fdc6e1fab4e2af6'
OLD=REPO+'6e366881c7f17bb5a70c6bfd20ff6851f3c7b308b8cf97fdca95cc729a702e65'
FINAL=REPO+'fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b'
ENV_KEYS={'CIPHEX_SPONSOR','CIPHEX_BACKING','CIPHEX_WRAPPER','CIPHEX_FACTORY_V9','CIPHEX_MAINTAINERS','SOLO_RPC','NODE_OPTIONS'}
class Stop(RuntimeError):pass
def require(value,code):
 if not value:raise Stop(code)
def allowed(image):return image in {INITIAL,OLD,FINAL} and isinstance(image,str) and re.fullmatch(re.escape(REPO)+r'[a-f0-9]{64}',image)
def regular(path):
 require(not any(p.is_symlink() for p in (path,*path.parents)) and path.is_file(),'STAGING_PATH_INVALID')
 return path
def load(path):return json.loads(regular(path).read_text())
def private_json(path,value):
 fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'w') as f:json.dump(value,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
def run(args):
 r=subprocess.run(args,capture_output=True,text=True)
 require(r.returncode==0,'STAGING_DOCKER_COMMAND_FAILED');return r.stdout.strip()
def registry_token():
 req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',headers={'Metadata-Flavor':'Google'})
 with urllib.request.urlopen(req,timeout=10) as response:data=json.load(response)
 require(data.get('token_type','').lower()=='bearer' and isinstance(data.get('access_token'),str) and data['access_token'] and not any(c in data['access_token'] for c in '\r\n'),'STAGING_REGISTRY_TOKEN_INVALID')
 return data['access_token']
def login(args,token):
 result=subprocess.run(args,input=token+'\n',stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
 require(result.returncode==0,'STAGING_REGISTRY_LOGIN_FAILED')
def prefetch(target,command=run,token_reader=registry_token,login_command=login,temp_parent='/run'):
 require(allowed(target),'STAGING_TARGET_NOT_APPROVED')
 registry='us-central1-docker.pkg.dev'
 with tempfile.TemporaryDirectory(prefix='ciphex-staging-registry-',dir=temp_parent) as tmp:
  prefix=['docker','--config',tmp];attempted=False
  try:
   token=token_reader();attempted=True;login_command(prefix+['login',registry,'--username','oauth2accesstoken','--password-stdin'],token);del token
   command(prefix+['pull',target])
  finally:
   if attempted:command(prefix+['logout',registry])
 return {'status':'prefetched','target':target,'workerUnchanged':True}
def finished(base=BASE):
 rooms=load(base/'app-secrets/ranked-lobby.json');require(isinstance(rooms,list) and rooms,'STAGING_NO_COMPLETED_MATCHES')
 ids=set()
 for room in rooms:
  ident=room.get('id');require(isinstance(ident,str) and re.fullmatch(r'ranked-[a-zA-Z0-9-]+',ident),'STAGING_BAD_MATCH_ID')
  require(ident not in ids and room.get('state')=='started','STAGING_UNFINISHED_LOBBY');ids.add(ident)
  state=load(base/'app-secrets'/ident/'state.json')
  require(state.get('stage')=='complete' and not state.get('pending'),'STAGING_MATCH_ACTIVE')
  require(state.get('frames') and state['frames'][-1].get('ended') is True and isinstance(state.get('settlement'),dict),'STAGING_MATCH_NOT_SETTLED')
 for file in (base/'app-secrets').glob('ranked-*/state.json'):require(file.parent.name in ids,'STAGING_ORPHAN_MATCH')
 journal=load(base/'app-matches/treasury/transactions.json')
 require(isinstance(journal.get('receipts'),list) and 'pending' in journal and journal['pending'] is None and isinstance(journal.get('queued',[]),list) and not journal.get('queued'),'STAGING_JOURNAL_PENDING')
 return sorted(ids)
def inventory(base=BASE):
 result={}
 for folder in ['app-secrets','app-matches']:
  for path in sorted((base/folder).rglob('*')):
   require(not path.is_symlink(),'STAGING_SYMLINK_REFUSED')
   if path.is_file():result[str(path.relative_to(base))]=hashlib.sha256(path.read_bytes()).hexdigest()
   else:require(path.is_dir(),'STAGING_SPECIAL_FILE_REFUSED')
 return result
def validate_container(item,base=BASE):
 require(item['Name']=='/'+NAME and allowed(item['Config']['Image']),'STAGING_WRONG_CONTAINER')
 c=item['Config'];h=item['HostConfig'];require(c.get('Labels',{}).get('ciphex.scope')=='staging','STAGING_LABEL_REQUIRED')
 require(c.get('Entrypoint')==['node'] and c.get('Cmd')==['../arena/server.mjs'] and c.get('WorkingDir')=='/runner/ranked' and c.get('User') in ['node','1000','1000:1000'],'STAGING_COMMAND_MISMATCH')
 mounts={m['Destination']:(m['Source'],m['RW']) for m in item['Mounts'] if m['Type']=='bind'}
 expected={'/matches':(str(base/'app-matches'),True),'/secrets':(str(base/'app-secrets'),True),'/run/secrets/keeper':(str(KEEPER),False)}
 require(mounts==expected and all(m['Type'] in ['bind','tmpfs'] for m in item['Mounts']),'STAGING_MOUNT_MISMATCH')
 require(h['PortBindings']=={'8082/tcp':[{'HostIp':'127.0.0.1','HostPort':'18869'}]} and h['ReadonlyRootfs'] and not h.get('Privileged') and h['Memory']==1200*1024*1024 and 'ALL' in h.get('CapDrop',[]) and any(v.startswith('no-new-privileges') for v in h.get('SecurityOpt',[])),'STAGING_ISOLATION_MISMATCH')
 env={}
 for line in c['Env']:
  key,sep,value=line.partition('=');require(sep and key not in env and '\n' not in value and '\r' not in value,'STAGING_ENV_INVALID');env[key]=value
 require(set(env)<=ENV_KEYS|{'PATH','NODE_VERSION','YARN_VERSION','HOME','XDG_CACHE_HOME'},'STAGING_UNEXPECTED_ENV')
 d=load(base/'deployment.json');a=load(base/'actor-info.json')
 require(d['kind']=='fresh-v9-staging-v1' and d['chainId']==11155111,'STAGING_DEPLOYMENT_INVALID')
 for key,value in {'CIPHEX_SPONSOR':d['keeper'],'CIPHEX_BACKING':d['backing'],'CIPHEX_WRAPPER':d['wrapper'],'CIPHEX_FACTORY_V9':d['addresses']['GameFactoryV9'],'CIPHEX_MAINTAINERS':a['actor']}.items():require(env.get(key,'').lower()==value.lower(),'STAGING_IDENTITY_MISMATCH')
 require(env['CIPHEX_SPONSOR'].lower()!=env['CIPHEX_MAINTAINERS'].lower(),'STAGING_IDENTITY_MISMATCH')
 require(env.get('NODE_OPTIONS')=='--max-old-space-size=512','STAGING_HEAP_MISMATCH')
 regular(KEEPER);info=KEEPER.stat();require(info.st_uid==1000 and not info.st_mode&0o077,'STAGING_KEY_PERMISSIONS')
 require(env.get('HOME')=='/tmp/ciphex' and env.get('XDG_CACHE_HOME')=='/tmp/ciphex/cache','STAGING_CACHE_MISMATCH')
 return env
def exclusive(item,command=run,base=BASE):
 ids=command(['docker','ps','--quiet']).splitlines()
 if not ids:return
 for other in json.loads(command(['docker','inspect',*ids])):
  if other['Id']==item['Id']:continue
  for mount in other.get('Mounts',[]):
   source=mount.get('Source','');require(source!=str(KEEPER) and source!=str(base) and not source.startswith(str(base)+'/'),'STAGING_OTHER_CONTAINER_ACTIVE')
def nonce(rpc,address):
 def call(method,params):
  req=urllib.request.Request(rpc,data=json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),headers={'Content-Type':'application/json'})
  with urllib.request.urlopen(req,timeout=30) as r:value=json.load(r)
  require('result' in value,'STAGING_RPC_FAILED');return int(value['result'],16)
 require(call('eth_chainId',[])==11155111,'STAGING_WRONG_CHAIN')
 latest=call('eth_getTransactionCount',[address,'latest']);pending=call('eth_getTransactionCount',[address,'pending']);require(latest==pending,'STAGING_NONCE_PENDING');return latest
def create_args(target,envfile,base=BASE):
 return ['docker','create','--name',NAME,'--label','ciphex.scope=staging','--init','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=1200m','--memory-swap=1200m','--tmpfs','/tmp:rw,nosuid,size=128m','-p','127.0.0.1:18869:8082','--mount','type=bind,src='+str(base/'app-matches')+',dst=/matches','--mount','type=bind,src='+str(base/'app-secrets')+',dst=/secrets','--mount','type=bind,src='+str(KEEPER)+',dst=/run/secrets/keeper,readonly','--env-file',str(envfile),'--user','node','--workdir','/runner/ranked','--entrypoint','node',target,'../arena/server.mjs']
def switch(target,command=run,base=BASE,nonce_reader=nonce,sleep=time.sleep):
 require(allowed(target),'STAGING_TARGET_NOT_APPROVED')
 item=json.loads(command(['docker','inspect',NAME]))[0];env=validate_container(item,base)
 require(item['State']['Running'] and item['Config']['Image']!=target,'STAGING_SOURCE_NOT_RUNNING_OR_SAME')
 exclusive(item,command,base);matches=finished(base)
 # Prefetch separately using temporary scoped registry credentials. This check is
 # local only, so no registry authentication is needed during the stopped window.
 cached=json.loads(command(['docker','image','inspect',target]))[0]
 require(target in cached.get('RepoDigests',[]),'STAGING_IMAGE_NOT_PREFETCHED')
 stamp=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())+'-'+uuid.uuid4().hex[:8];previous=NAME+'-previous-'+stamp
 stopped=renamed=created=start_attempted=False
 record={'schema':1,'source':item['Config']['Image'],'target':target,'previousContainer':previous,'matches':matches,'status':'preparing'}
 evidence=base/('switch-'+stamp+'.json')
 try:
  stopped=True;command(['docker','stop','--time','60',NAME]);require(not json.loads(command(['docker','inspect',NAME]))[0]['State']['Running'],'STAGING_STOP_FAILED')
  exclusive(item,command,base);require(finished(base)==matches,'STAGING_MATCH_SET_CHANGED')
  before=inventory(base);record['beforeHashes']=before
  before_nonce=nonce_reader(env['SOLO_RPC'],env['CIPHEX_SPONSOR']);record['beforeNonce']=before_nonce
  private_json(evidence,record)
  command(['docker','rename',NAME,previous]);renamed=True
  with tempfile.TemporaryDirectory(prefix='ciphex-staging-switch-',dir='/run') as temp:
   file=Path(temp)/'runtime.env';fd=os.open(file,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
   with os.fdopen(fd,'w') as f:f.write(''.join(k+'='+v+'\n' for k,v in env.items()))
   command(create_args(target,file,base));created=True
  require(inventory(base)==before,'STAGING_STATE_CHANGED_BEFORE_START')
  start_attempted=True;command(['docker','start',NAME])
  for _ in range(60):
   current=json.loads(command(['docker','inspect',NAME]))[0];require(current['State']['Running'],'STAGING_TARGET_EXITED')
   try:
    req=urllib.request.Request('http://127.0.0.1:18869/',headers={'Host':'127.0.0.1:18869'})
    with urllib.request.urlopen(req,timeout=5) as r:ready=r.status==200
    if ready:break
   except OSError:pass
   sleep(2)
  else:raise Stop('STAGING_TARGET_HEALTH_TIMEOUT')
  sleep(30);after_nonce=nonce_reader(env['SOLO_RPC'],env['CIPHEX_SPONSOR']);require(after_nonce==before_nonce,'STAGING_NONCE_CHANGED')
  require(finished(base)==matches and inventory(base)==before,'STAGING_PERSISTENT_STATE_CHANGED')
  private_json(base/('switch-'+stamp+'-verified.json'),{**record,'status':'boot-verified','afterNonce':after_nonce,'stateUnchanged':True})
  return {'status':'boot-verified','source':record['source'],'target':target,'previousContainer':previous,'matches':matches,'keeperNonceUnchanged':True,'stateUnchanged':True,'evidence':str(evidence)}
 except Exception:
  if stopped and not start_attempted:
   if created:command(['docker','rm',NAME])
   if renamed:command(['docker','rename',previous,NAME])
   command(['docker','start',NAME])
  raise
def main():
 p=argparse.ArgumentParser();p.add_argument('--image',required=True);p.add_argument('--apply',action='store_true');p.add_argument('--prefetch',action='store_true');args=p.parse_args();require(allowed(args.image),'STAGING_TARGET_NOT_APPROVED')
 if not args.apply:print(json.dumps({'mode':'prepared-only','target':args.image,'operation':'prefetch' if args.prefetch else 'switch','requires':'scoped staging VM registry reader' if args.prefetch else 'all staging games settled, no flow container, idle nonce/journal','production':False}));return
 require(os.geteuid()==0,'STAGING_ROOT_REQUIRED')
 if args.prefetch:print(json.dumps(prefetch(args.image)));return
 require(os.environ.get('CIPHEX_STAGING_EXCLUSIVE')=='1','STAGING_EXCLUSIVE_REQUIRED')
 import fcntl
 with open('/run/ciphex-staging-switch.lock','a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB);print(json.dumps(switch(args.image)))
if __name__=='__main__':
 try:main()
 except Exception as error:raise SystemExit(error.args[0] if isinstance(error,Stop) else 'STAGING_SWITCH_STOPPED: inspect private evidence/container state; no automatic fallback after target start')
