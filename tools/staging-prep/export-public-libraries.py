"""VM-only read of public deployment addresses, never key/journal values."""
import json,re
from pathlib import Path
names=['RankEntry','RankBoardV9','RankSecretsV9','SettlementV9','RankCombatV9','RankAwardsV9']
result={}
for filename in ['ranked-v7-deployment.json','ranked-v9-deployment.json']:
    p=Path('/var/lib/ciphex/secrets')/filename
    if not p.exists(): continue
    data=json.loads(p.read_text()).get('addresses',{})
    for name in names:
        value=data.get(name)
        if value is None: continue
        if not isinstance(value,str) or not re.fullmatch(r'0x[0-9a-fA-F]{40}',value): raise SystemExit('Invalid public address')
        if name in result and result[name].lower()!=value.lower(): raise SystemExit('Conflicting public library address')
        result[name]=value
if set(result)!=set(names): raise SystemExit('Missing public library address')
print(json.dumps({'schema':1,'chainId':11155111,'addresses':result}))
