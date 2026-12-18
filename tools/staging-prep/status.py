"""Read-only summary of isolated staging. Never serializes raw signed payloads."""
import json
from pathlib import Path
base=Path('/var/lib/ciphex-staging')
result={'scope':'isolated-staging'}
for name,path in [('deploy','transactions.json'),('app','app-matches/treasury/transactions.json')]:
    p=base/path
    if p.exists():
        j=json.loads(p.read_text())
        result[name]={'receipts':len(j.get('receipts',[])),
          'spentWei':str(sum(int(r['costWei']) for r in j.get('receipts',[]))),
          'pending':j.get('pending',{}).get('label') if j.get('pending') else None,
          'queued':len(j.get('queued',[])),
          'last':[{k:r.get(k) for k in ('label','hash','status','block')} for r in j.get('receipts',[])[-2:]]}
p=base/'deployment.json'
if p.exists(): result['contracts']=json.loads(p.read_text()).get('addresses',{})
p=base/'full-flow-evidence.json'
if p.exists(): result['integration']=json.loads(p.read_text())
print(json.dumps(result))
