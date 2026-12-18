"""Validate proposed business anchors with Studio; do not change either manifest."""
import json
import sys
from pathlib import Path
sys.dont_write_bytecode = True
studio = Path('E:/Projects/aeVea-Studio')
sys.path.insert(0, str(studio))
from studio.graph import Graph, read_json
from studio.project_space import ProjectSpace
root = Path(__file__).resolve().parents[2]
registry = read_json(root/'design/board-probe/catalog.compiled.json')
ids = ['map:'+name for name in ['gemini','triangulum','crux','lyra','orion','pleiade','octans']]
ids += ['ruleset:ranked-v9-legacy', 'ruleset:ranked-v9-adaptive-1']
for anchor, key in enumerate(ids, 100):
    registry['nodes'].append({'id': key, 'kind': 'reference', 'cell': str(anchor), 'status': 'reserved-proposal'})
    registry['edges'].append({'from': 'catalog:ciphex', 'relation': 'includes', 'to': key})
transport = read_json(studio/'memorie/studio.json')['transport']
summary = ProjectSpace(studio, registry, Graph(registry), registry['cdtd']['revizie'], transport).summary()
result = {'status': 'candidate-anchors-validated-not-compiled', 'anchors': dict(zip(ids, map(str, range(100,109)))),
          'records': summary['fise_ancorate'], 'relations': summary['relatii_cu_traseu'],
          'note': 'Final backend logical IDs validated against Studio. Public manifest is unchanged.'}
(root/'design/board-probe/backend-anchor-evidence.json').write_text(json.dumps(result, indent=2)+'\n', encoding='utf-8')
print(json.dumps(result))
