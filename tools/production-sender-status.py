"""Read-only allowlisted sender status; never emit raw transactions or keys."""
import json,re
from pathlib import Path
p=Path('/var/lib/ciphex/matches/treasury/transactions.json')
assert not any(x.is_symlink() for x in (p,*p.parents))
j=json.loads(p.read_text())
def public(row):
    if not row:return None
    label=row.get('label','');tx=row.get('hash','')
    assert re.fullmatch(r'[A-Za-z0-9_ :.-]{1,160}',label)
    assert re.fullmatch(r'0x[0-9a-fA-F]{64}',tx)
    nonce=row.get('preflight',{}).get('nonce')
    assert nonce is None or type(nonce) is int
    return {'label':label,'hash':tx,'nonce':nonce}
print(json.dumps({'pending':public(j.get('pending')),'queued':[public(r) for r in j.get('queued',[])],
                  'receiptCount':len(j['receipts']),'lastReceipts':[public(r) for r in j['receipts'][-3:]]}))
