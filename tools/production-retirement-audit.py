#!/usr/bin/env python3
"""Read-only preservation proof against the fixed encrypted production snapshot.

Run only on the production VM as root. No app/container/state mutation occurs.
The backup secret and decrypted tar remain in a private temporary /run directory;
tar members are streamed, never extracted. Output contains counts and hashes only.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import sys
import tarfile
import tempfile

RELEASE='20261218T103034Z-e1c15200'
BACKUP_SHA='c0c8c8f89e194b8a775e3e7f0a858765a6d3d4fd25c108a898fa07772e3b407b'
EXPECTED_ROOMS=12
LOBBY='var/lib/ciphex/secrets/ranked-lobby.json'
RETIRED='var/lib/ciphex/matches/retired.json'
PREFIXES=('var/lib/ciphex/secrets/','var/lib/ciphex/matches/')
ID=re.compile(r'ranked-[0-9a-f]{24}')
class Rejected(Exception):pass

def require(value):
    if not value:raise Rejected('Preservation proof failed')

def unique(pairs):
    out={}
    for key,value in pairs:
        require(key not in out);out[key]=value
    return out

def decode(raw):
    return json.loads(raw,object_pairs_hook=unique,parse_constant=lambda _:require(False))

def canonical(value):
    return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode('utf-8')

def digest(stream):
    result=hashlib.sha256()
    while True:
        data=stream.read(1024*1024)
        if not data:return result.hexdigest()
        result.update(data)

def regular(path):
    for item in (path,*path.parents):require(not item.is_symlink())
    require(path.is_file())

def file_hash(path):
    regular(path)
    with path.open('rb') as stream:return digest(stream)

def rooms(raw):
    rows=decode(raw);require(isinstance(rows,list));out={}
    for row in rows:
        require(isinstance(row,dict) and isinstance(row.get('id'),str) and ID.fullmatch(row['id']) and row['id'] not in out)
        out[row['id']]=row
    return out

def archive_inventory(archive):
    inventory={};seen=set();lobby=None
    with tarfile.open(archive,'r|gz') as tar:
        for member in tar:
            part=PurePosixPath(member.name)
            require(not part.is_absolute() and '..' not in part.parts and '\\' not in member.name and ':' not in member.name)
            require(member.name==part.as_posix() and member.name not in seen and (member.isfile() or member.isdir()))
            seen.add(member.name)
            if member.isdir():continue
            with tar.extractfile(member) as stream:
                if member.name==LOBBY:
                    require(member.size<=16*1024*1024);lobby=stream.read();inventory[member.name]=hashlib.sha256(lobby).hexdigest()
                else:inventory[member.name]=digest(stream)
    require(lobby is not None)
    return inventory,rooms(lobby)

def selected(path,ids):
    return any(path.startswith(prefix) and path[len(prefix):].split('/')[0] in ids and '/' in path[len(prefix):] for prefix in PREFIXES)

def compare(archive,root=Path('/'),expected_rooms=EXPECTED_ROOMS):
    inventory,old_rooms=archive_inventory(archive);ids=set(old_rooms);require(len(ids)==expected_rooms)
    retired_path=root/RETIRED;regular(retired_path)
    retired=decode(retired_path.read_bytes());require(isinstance(retired,list) and all(isinstance(x,str) and ID.fullmatch(x) for x in retired) and len(set(retired))==len(retired) and ids<=set(retired))
    lobby_path=root/LOBBY;regular(lobby_path);current=rooms(lobby_path.read_bytes())
    require(all(key in current and canonical(current[key])==canonical(old_rooms[key]) for key in ids))
    expected={name:value for name,value in inventory.items() if selected(name,ids)}
    counts={key:0 for key in ids}
    for name,value in expected.items():
        require(file_hash(root/name)==value)
        for key in ids:
            if any(name.startswith(prefix+key+'/') for prefix in PREFIXES):counts[key]+=1
    require(all(counts.values()))
    # Reject newly added files in retired per-game directories as well as altered
    # or missing original files. New games and shared journal updates are allowed.
    actual=set()
    for prefix in PREFIXES:
        for key in ids:
            directory=root/(prefix+key)
            for parent in (directory,*directory.parents):require(not parent.is_symlink())
            if not directory.exists():continue
            require(directory.is_dir())
            for entry in directory.rglob('*'):
                require(not entry.is_symlink() and (entry.is_dir() or entry.is_file()))
                if entry.is_file():actual.add(entry.relative_to(root).as_posix())
    require(actual==set(expected))
    # Recheck original entries and file bytes after scanning; unrelated new lobby
    # entries are permitted, but a retired worker modifying its state is not.
    current_again=rooms(lobby_path.read_bytes())
    require(all(key in current_again and canonical(current_again[key])==canonical(old_rooms[key]) for key in ids))
    require(all(file_hash(root/name)==value for name,value in expected.items()))
    require(ids<=set(decode(retired_path.read_bytes())))
    return {'status':'RETIRED_STATE_PRESERVED','retiredMatches':len(ids),'preservedFiles':len(expected),'backupFiles':len(inventory),'currentLobbyEntries':len(current_again),'preservedInventorySha256':hashlib.sha256(canonical(expected)).hexdigest(),'preservedLobbySha256':hashlib.sha256(canonical(old_rooms)).hexdigest(),'backupSha256':BACKUP_SHA}

def main():
    require(len(sys.argv)==1 and hasattr(os,'geteuid') and os.geteuid()==0)
    backup=Path('/var/lib/ciphex/releases')/(RELEASE+'.tar.gz.enc')
    require(file_hash(backup)==BACKUP_SHA)
    helper=Path('/opt/ciphex/deploy/gcp/release.py');regular(helper)
    spec=importlib.util.spec_from_file_location('release_audit_runtime',helper);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    release=module.Release();env=module.read_env(release.env_path)
    secret=env.get('CIPHEX_BACKUP_PASSPHRASE_SECRET','ciphex-backup-passphrase');project=env.get('GCP_PROJECT_ID','')
    require(re.fullmatch(r'[A-Za-z0-9_-]+',secret) and re.fullmatch(r'[a-z][a-z0-9-]{4,62}',project))
    with tempfile.TemporaryDirectory(prefix='ciphex-retirement-audit-',dir='/run') as temp:
        work=Path(temp);os.chmod(work,0o700);password=work/'pass';plain=work/'snapshot.tar.gz'
        with password.open('xb') as out:
            os.chmod(password,0o600)
            release.cmd('gcloud','secrets','versions','access','latest','--secret='+secret,'--project='+project,output_file=out)
        require(password.stat().st_size>0)
        with plain.open('xb') as out:
            os.chmod(plain,0o600)
            release.cmd('openssl','enc','-aes-256-cbc','-pbkdf2','-iter','200000','-salt','-d','-pass','file:'+str(password),'-in',str(backup),output_file=out)
        require(file_hash(backup)==BACKUP_SHA)
        result=compare(plain)
    print(json.dumps(result,sort_keys=True))

if __name__=='__main__':
    try:main()
    except Exception:
        print('{"status":"RETIREMENT_AUDIT_FAILED","details":"Restricted audit failed; no private data emitted"}',file=sys.stderr)
        raise SystemExit(1)
