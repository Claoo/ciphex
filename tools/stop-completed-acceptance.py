"""Stop only a successfully completed, idle staging acceptance process."""
import json, subprocess, sys
from pathlib import Path
BASE=Path('/var/lib/ciphex-staging')
case=sys.argv[1] if len(sys.argv)==2 else None
assert case in ['gemini','crux','octans','gemini-guest','gemini-npc']
s=json.loads((BASE/('adaptive/acceptance-'+case+'.json')).read_text())
e=json.loads((BASE/('adaptive/acceptance-'+case+'-evidence.json')).read_text())
assert s.get('completed') is True and s.get('result')==e and not s.get('pending')
assert all(tx.get('confirmed') is True for tx in s['transactions'].values())
match=json.loads((BASE/'adaptive-secrets'/s['id']/'state.json').read_text())
assert match['stage']=='complete'
j=json.loads((BASE/'app-matches/treasury/transactions.json').read_text());assert not j['pending'] and not j.get('queued')
c=json.loads(subprocess.check_output(['docker','inspect','ciphex-adaptive-acceptance'],text=True))[0]
assert c['Config']['Labels']['ciphex.scope']=='staging' and '--case='+case in c['Config']['Cmd']
assert any(m.get('Source')==str(BASE/'actor') and m['Destination']=='/adaptive/actor' for m in c['Mounts'])
subprocess.run(['docker','stop','--time','10','ciphex-adaptive-acceptance'],check=True,stdout=subprocess.DEVNULL)
print(json.dumps({'status':'COMPLETED_RUNNER_STOPPED','case':case,'evidencePreserved':True,'appUnchanged':True}))
