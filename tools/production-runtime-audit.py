"""Return only non-secret runtime booleans/digests after the controlled release."""
import json,subprocess
FINAL='us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b'
ADMIN='0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
items=json.loads(subprocess.check_output(['docker','inspect','ciphex-app-1','ciphex-preview-1','ciphex-caddy-1'],text=True))
result={}
for item in items:
    name=item['Name'].lstrip('/')
    result[name]={'image':item['Config']['Image'],'running':item['State']['Running'],
                  'health':item['State'].get('Health',{}).get('Status'),
                  'restartCount':item['RestartCount']}
    if name in ['ciphex-app-1','ciphex-preview-1']:
        assert item['Config']['Image']==FINAL,'Unexpected deployed image'
    assert item['State']['Running'],'Service stopped'
    if name=='ciphex-app-1':
        environment=dict(s.split('=',1) for s in item['Config']['Env'])
        result['approvedAdminConfigured']=environment.get('CIPHEX_MAINTAINERS')==ADMIN
        assert result['approvedAdminConfigured'],'Administrator configuration mismatch'
        assert result[name]['health']=='healthy','App not healthy'
print(json.dumps({'status':'PASS',**result}))
