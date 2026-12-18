"""Read-only final runtime identity; emit no environment values except approved flags."""
import json,subprocess
FINAL='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:fe9692cc22356090c2bb8d216a1e9d1e8eef351efcf91b88162fb64bb5bdb231'
ADMIN='0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
items=json.loads(subprocess.check_output(['docker','inspect','ciphex-app-1','ciphex-preview-1','ciphex-caddy-1'],text=True))
result={}
for item in items:
    name=item['Name'].lstrip('/')
    result[name]={'image':item['Config']['Image'],'running':item['State']['Running'],
                  'health':item['State'].get('Health',{}).get('Status'),'restartCount':item['RestartCount']}
    assert item['State']['Running'],'Service stopped'
    if name in ['ciphex-app-1','ciphex-preview-1']:assert item['Config']['Image']==FINAL,'Image differs'
    if name=='ciphex-app-1':
        env=dict(s.split('=',1) for s in item['Config']['Env'])
        assert env.get('CIPHEX_MAINTAINERS')==ADMIN,'Administrator differs'
        assert env.get('CIPHEX_MAX_MATCHES')=='10','Capacity differs'
        assert env.get('CIPHEX_ADAPTIVE_DEPLOYMENT')=='adaptive-live-20261218','Deployment differs'
        assert env.get('CIPHEX_ADAPTIVE_MANIFEST')=='/secrets/ranked-v9-adaptive-deployment.json','Manifest differs'
        assert result[name]['health']=='healthy','App not healthy'
result.update(approvedAdminConfigured=True,capacity=10,deploymentId='adaptive-live-20261218')
print(json.dumps({'status':'PASS',**result}))
