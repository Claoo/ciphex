"""Read-only match preservation audit. Private baseline stays root-only on VM."""
import argparse, hashlib, json, os, re
from pathlib import Path

ROOT=Path('/var/lib/ciphex')
BASELINE=Path('/run/ciphex-entry-checkout-baseline.json')

def read(path):
    if path.is_symlink(): raise RuntimeError('Audit refuses symlinks')
    return json.loads(path.read_text())

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def capture():
    rooms=read(ROOT/'secrets/ranked-lobby.json')
    records={}
    for room in rooms:
        ident=room['id']
        if not re.fullmatch(r'ranked-[a-zA-Z0-9-]+',ident): raise RuntimeError('Unexpected match id')
        path=ROOT/'secrets'/ident/'state.json'
        record={'roomState':room.get('state'),'configHash':digest(room['config'])}
        if path.exists():
            state=read(path)
            record.update(stage=state.get('stage'),
                identities={k:digest(state[k]) for k in ['match','accounts','keys'] if state.get(k)},
                frames=[digest({k:f.get(k) for k in ['step','slot','alive','ended','winner','owners','at','move']}) for f in state.get('frames',[])],
                history=[digest(h) for h in state.get('history',[])])
        records[ident]=record
    journal=read(ROOT/'matches/treasury/transactions.json')
    retired_path=ROOT/'matches/retired.json'
    retired=read(retired_path) if retired_path.exists() else []
    files={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest()
           for folder in ['matches','secrets'] for p in (ROOT/folder).rglob('*')
           if p.is_file() and not p.is_symlink() and not p.name.endswith('.tmp')}
    return {'rooms':records,'files':files,'retiredRegistered':sum(i in retired for i in records),
            'receipts':[digest(r) for r in journal['receipts']],
            'pending':bool(journal.get('pending')),'queued':len(journal.get('queued',[]))}

def summary(data):
    return {'matches':len(data['rooms']),
            'startedMatches':sum(r['roomState']=='started' for r in data['rooms'].values()),
            'otherLobbyEntries':sum(r['roomState']!='started' for r in data['rooms'].values()),
            'retiredRegistered':data.get('retiredRegistered'),
            'completedMatches':sum(r.get('stage')=='complete' for r in data['rooms'].values()),
            'cancelledMatches':sum(r.get('stage')=='cancelled' for r in data['rooms'].values()),
            'totalFrames':sum(len(r.get('frames',[])) for r in data['rooms'].values()),
            'totalHistoryEntries':sum(len(r.get('history',[])) for r in data['rooms'].values()),
            'files':len(data['files']),'receipts':len(data['receipts']),
            'pending':data['pending'],'queued':data['queued']}

def main():
    global BASELINE
    parser=argparse.ArgumentParser();parser.add_argument('phase',choices=['before','after']);parser.add_argument('--baseline',choices=['original','css-hotfix'],default='original');args=parser.parse_args()
    if args.baseline=='css-hotfix':BASELINE=Path('/run/ciphex-css-hotfix-baseline.json')
    if os.geteuid()!=0: raise RuntimeError('Root required for private baseline')
    current=capture()
    if args.phase=='before':
        fd=os.open(BASELINE,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as stream:json.dump(current,stream);stream.flush();os.fsync(stream.fileno())
        result={'status':'BASELINE_SAVED',**summary(current)}
    else:
        prior=read(BASELINE)
        if not set(prior['rooms'])<=set(current['rooms']):raise RuntimeError('Existing match missing')
        if not set(prior['files'])<=set(current['files']):raise RuntimeError('Previously persistent file missing')
        for ident,old in prior['rooms'].items():
            new=current['rooms'][ident]
            if old.get('stage') in ['complete','cancelled'] and new.get('stage')!=old['stage']:
                raise RuntimeError('Previously final match stage changed; inspect privately on VM')
            if old['configHash']!=new['configHash']:raise RuntimeError('Existing match settings changed; inspect privately on VM')
            for key,hashed in old.get('identities',{}).items():
                if new.get('identities',{}).get(key)!=hashed:raise RuntimeError('Existing identity changed; inspect privately on VM')
            for key in ['frames','history']:
                old_items=old.get(key,[])
                if new.get(key,[])[:len(old_items)]!=old_items:raise RuntimeError('Historical data changed; inspect privately on VM')
        if current['receipts'][:len(prior['receipts'])]!=prior['receipts']:raise RuntimeError('Confirmed journal history changed')
        result={'status':'PASS','existingMatchesPreserved':len(prior['rooms']),
                'existingFilesPreserved':len(prior['files']),
                'changedFiles':sum(current['files'][p]!=h for p,h in prior['files'].items()),
                'priorFramesPreserved':sum(len(v.get('frames',[])) for v in prior['rooms'].values()),
                'priorReceiptsPreserved':len(prior['receipts']),**summary(current)}
    print(json.dumps(result))

if __name__=='__main__':main()
