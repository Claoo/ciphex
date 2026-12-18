"""Read-only staging counts/public profile evidence. No private state in output."""
import json, subprocess, urllib.request, sys
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging')
result={'scope':'isolated-adaptive-staging'}
state=BASE/'adaptive/deployment.json'
if state.exists():
    d=json.loads(state.read_text());result['deployedContracts']=len(d.get('addresses',{}));result['deploymentId']=d['deploymentId']
j=BASE/'app-matches/treasury/transactions.json'
if j.exists():
    d=json.loads(j.read_text());rows=[r for r in d['receipts'] if r['label'].startswith('adaptive-staging-20261218:')]
    result['deploymentReceipts']=len(rows);result['deploymentCostWei']=str(sum(int(r['costWei']) for r in rows))
    result['pending']=d.get('pending') is not None;result['queued']=len(d.get('queued',[]))
    network_rows=[r for r in d['receipts'] if r.get('preflight',{}).get('network')]
    result['networkPolicyReceipts']=len(network_rows)
    result['latestNetworkPolicy']=[{'label':r['label'],'hash':r['hash'],
      'estimate':r['preflight']['estimate'],'limit':r['preflight']['limit'],
      'blockNumber':r['preflight']['network']['blockNumber'],
      'blockHash':r['preflight']['network']['blockHash'],
      'networkGasLimit':r['preflight']['network']['gasLimit']} for r in network_rows[-2:]]
result['manifestExists']=(BASE/'adaptive/manifest.json').exists()
result['acceptance']=[]
for name in ['gemini','crux','octans','gemini-guest','gemini-npc']:
    p=BASE/('adaptive/acceptance-'+name+'.json')
    if p.exists():
        s=json.loads(p.read_text());result['acceptance'].append({'case':name,'completed':bool(s.get('completed')),
          'movesConfirmed':len(s.get('moves',[])),'encryptedCommandsConfirmed':len(s.get('orders',[])),
          'profileChecked':bool(s.get('onchain')),'initialReserveSeatsChecked':len(s.get('initialReserves',{})),
          'pendingOrder':{k:s['pending'].get(k) for k in ['step','kind']} if s.get('pending') else None})
try:
    req=urllib.request.Request('http://127.0.0.1:18869/api',data=b'{"op":"list"}',headers={'Content-Type':'application/json','Origin':'http://127.0.0.1:18869','X-Ranked':'1'})
    with urllib.request.urlopen(req,timeout=20) as r:data=json.load(r)
    evidence=data.get('adaptiveDeployment') or {}
    result['api']={k:data.get(k) for k in ['adaptiveReady','rulesetId','capacity','free']}
    result['api'].update(deploymentId=evidence.get('deploymentId'),topologyHash=evidence.get('topologyHash'),bundleHash=evidence.get('bundleHash'),profiles=evidence.get('profiles',[]),games=len(data.get('games',[])),rooms=len(data.get('rooms',[])))
    result['gameProgress']=[{k:g.get(k) for k in ['id','stage','turn','moves','complete']} for g in data.get('games',[])]
    if '--compact' in sys.argv:result['api']['profiles']=len(result['api']['profiles'])
except Exception:result['api']='not-ready'
print(json.dumps(result))
