"""Install reviewed public operator scripts; does not execute or activate them."""
import hashlib, json, os, shutil, sys
from pathlib import Path
SOURCE=Path('/tmp/ciphex-adaptive-operator-20261218')
TARGETS={'adaptive-production-deploy.py':Path('/opt/ciphex/tools/adaptive-production-deploy.py'),
 'deploy.mjs':Path('/opt/ciphex/tools/adaptive-release/deploy.mjs'),
 'model.mjs':Path('/opt/ciphex/tools/adaptive-release/model.mjs'),
 'drain.mjs':Path('/opt/ciphex/tools/adaptive-release/drain.mjs'),
 'adaptive_release.py':Path('/opt/ciphex/deploy/gcp/adaptive_release.py')}
assert os.geteuid()==0 and len(sys.argv)==2
manifest=SOURCE/'public-files.json';assert not manifest.is_symlink()
assert hashlib.sha256(manifest.read_bytes()).hexdigest()==sys.argv[1]
files=json.loads(manifest.read_text());assert set(files)==set(TARGETS)
for name,target in TARGETS.items():
    source=SOURCE/name
    assert source.is_file() and not any(p.is_symlink() for p in (source,*source.parents,target,*target.parents))
    assert hashlib.sha256(source.read_bytes()).hexdigest()==files[name]
for name,target in TARGETS.items():
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(SOURCE/name,target);os.chmod(target,0o644)
    assert hashlib.sha256(target.read_bytes()).hexdigest()==files[name]
print(json.dumps({'status':'OPERATOR_TOOLS_INSTALLED','files':files,'servicesChanged':False,'transactionsSent':False}))
