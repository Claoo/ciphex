"""Export only the deliberately public acceptance results; never actor checkpoints."""
import json, re
from pathlib import Path

base = Path('/var/lib/ciphex-staging/adaptive')
cases = ['gemini', 'crux', 'octans', 'gemini-guest', 'gemini-npc']
allowed = {'id','caseName','deploymentId','rulesetId','profile','onchain','numeric',
           'endedEarly','withdrawals','npcMoves','frames','moves','winner','stake',
           'paid','earlierWithdrawals','privacy','replay','checkoutHash',
           'mockMintHash','mockMintWei'}
results = []
for name in cases:
    path = base / ('acceptance-' + name + '-evidence.json')
    if not path.exists():
        continue
    assert not path.is_symlink()
    data = json.loads(path.read_text())
    assert set(data) <= allowed and data['caseName'] == name
    assert re.fullmatch(r'ranked-[a-f0-9]{24}', data['id'])
    assert data['deploymentId'] == 'adaptive-staging-20261218'
    assert set(data['onchain']) <= {'creationHash','openHash','rounds','reserve','model','aclSeats'}
    assert set(data['profile']) <= {'seats','mode','rounds','reserve','npcs','guests'}
    assert set(data['numeric']) <= {'comparisons','encryptedKinds'}
    results.append(data)
print(json.dumps({'scope':'real-Sepolia-isolated-staging','cases':results,
                  'fullRoundEnduranceTest':False}, indent=2))
