#!/usr/bin/env python3
"""Complete one reviewed release's public metadata only. Default is read-only.

No transactions, container restart, configuration writes or data restoration.
Browser/numeric smoke acceptance is an explicit operator attestation, not an
automatic reading of external reports. The live public match is checked again.
"""
import argparse
import copy
from datetime import datetime, timezone
from decimal import Decimal
import importlib.util
import json
import os
from pathlib import Path
import re
import urllib.request

RELEASE_ID = '20261218T103034Z-e1c15200'
IMAGE = 'us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf'
DEPLOYMENT = 'adaptive-live-20261218'
RULESET = 'ranked-v9-adaptive-1'
MATCH = 'ranked-590ec7ff4f64e1961309c487'
BACKUP_SHA = 'c0c8c8f89e194b8a775e3e7f0a858765a6d3d4fd25c108a898fa07772e3b407b'
TOPOLOGY = '334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71'
BUNDLE = 'ba7df93dd75ecc00c6312eacc795de58f5b5fa64b98d2d9a75f95c972d5d706a'
BEFORE = 'adaptive-healthy-awaiting-public-acceptance'
AFTER = 'adaptive-public-acceptance-verified'
ADDRESSES = {'model': '0xAF2D58617024C0d073fcF119693Aa0466083DB7D',
             'factory': '0x2f690be8c196c5800A7bB6A3976abc0DEf01E622',
             'checkout': '0x2d2219614E24B0F96628Bb1Df443ed0FF2935015'}
ENDPOINT = 'https://ciphex-v7.duckdns.org/api'


class CompletionError(RuntimeError):
    pass


def require(value, message):
    if not value:
        raise CompletionError(message)


def safe_file(path):
    require(path.is_absolute(), 'Absolute file required.')
    require(all(not p.is_symlink() for p in (path, *path.parents)), 'Symlink refused.')
    require(path.is_file(), 'Regular file required.')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise CompletionError('Public API redirect refused.')


def api(operation):
    require(operation in ({'op': 'list'}, {'op': 'view', 'id': MATCH}), 'Read-only public operation required.')
    request = urllib.request.Request(ENDPOINT, data=json.dumps(operation).encode(), method='POST',
        headers={'Content-Type': 'application/json', 'Origin': 'https://ciphex-v7.duckdns.org', 'X-Ranked': '1'})
    with urllib.request.build_opener(NoRedirect()).open(request, timeout=30) as response:
        require(response.status == 200, 'Public API failed.')
        raw = response.read(20_000_001)
        require(len(raw) <= 20_000_000, 'Public response too large.')
        return json.loads(raw)


def ready(value):
    require(value.get('ready') is True and value.get('adaptiveReady') is True and value.get('rulesetId') == RULESET, 'Adaptive readiness differs.')
    capacity = value.get('capacity', {})
    require(capacity.get('limit') == 10 and type(capacity.get('active')) is int and 0 <= capacity['active'] <= 10, 'Capacity differs.')
    deployment = value.get('adaptiveDeployment', {})
    for key, expected in {'deploymentId': DEPLOYMENT, 'chainId': 11155111, 'rulesetId': RULESET, 'topologyHash': TOPOLOGY, 'bundleHash': BUNDLE}.items():
        require(deployment.get(key) == expected, 'Deployment provenance differs.')
    for key, expected in ADDRESSES.items():
        require(deployment.get(key, '').lower() == expected.lower(), 'Deployment address differs.')
    profiles = deployment.get('profiles', [])
    require(isinstance(profiles, list) and len(profiles) == 21, 'Expected 21 profiles.')
    seen = set()
    for p in profiles:
        seats, mode = p.get('seats'), p.get('mode')
        require(type(seats) is int and 2 <= seats <= 8 and mode in ('blitz', 'standard', 'campaign'), 'Invalid profile.')
        require((seats, mode) not in seen, 'Duplicate profile.')
        seen.add((seats, mode)); index = ('blitz', 'standard', 'campaign').index(mode)
        rounds = ((20, 30, 45) if seats <= 3 else (25, 35, 50) if seats <= 5 else (25, 40, 60))[index]
        reserve = ((15, 20, 25) if seats <= 5 else (20, 25, 30))[index]
        require(p.get('rulesetId') == RULESET and p.get('rounds') == rounds and p.get('reserve') == reserve, 'Adaptive profile differs.')


def integer(value, maximum=65535):
    return type(value) is int and 0 <= value <= maximum


def indexed(value, index):
    if isinstance(value, list):
        return value[index] if index < len(value) else None
    return value.get(str(index)) if isinstance(value, dict) else None


def micros(value):
    require(type(value) in (int, float), 'Invalid settlement amount.')
    amount = Decimal(str(value)) * 1_000_000
    require(amount.is_finite() and amount >= 0 and amount == amount.to_integral_value(), 'Invalid micro-unit settlement amount.')
    return int(amount)


def completed(game):
    require(game.get('id') == MATCH and game.get('complete') is True and game.get('stage') == 'complete', 'Fixed production match is not complete.')
    config = game.get('config', {})
    require(config.get('rulesetId') == RULESET and config.get('deploymentId') == DEPLOYMENT and config.get('version') == 9, 'Match deployment differs.')
    require(config.get('rounds') == 20 and config.get('mode') == 'blitz' and config.get('humans') == 2 and config.get('npcs') == 0 and config.get('topologyId') == 'map:gemini', 'Match profile differs.')
    frames = game.get('frames', [])
    require(isinstance(frames, list) and len(frames) > 1 and frames[0].get('move') is None, 'Complete replay from move zero required.')
    cells = len(frames[0].get('owners', [])); require(cells > 0, 'Replay board missing.')
    for i, frame in enumerate(frames):
        owners, views, observer = frame.get('owners'), frame.get('views'), frame.get('observer')
        require(frame.get('step') == i and isinstance(owners, list) and len(owners) == cells and all(integer(v, 2) for v in owners), 'Replay frame order or owners differ.')
        require(isinstance(views, list) and len(views) == 2 and isinstance(observer, dict), 'Authorized replay perspectives missing.')
        require(all(integer(indexed(observer.get('balances'), cell)) and integer(indexed(observer.get('fragments'), cell), 8191) for cell in range(cells)), 'Full authorized observer data missing.')
        for seat, view in enumerate(views):
            require(isinstance(view, dict) and integer(view.get('reserve')) and integer(view.get('types'), 8191), 'Authorized player data missing.')
            require(all(integer(indexed(view.get('balances'), cell)) for cell, owner in enumerate(owners) if owner == seat), 'Authorized owned units missing.')
            if i == 0:
                require(view['reserve'] == 15, 'Initial reserve differs.')
    require(frames[-1].get('ended') is True, 'Final replay is not ended.')
    settlement = game.get('settlement', {}); payouts = settlement.get('payouts')
    require(isinstance(payouts, list) and len(payouts) == 2 and isinstance(settlement.get('sponsor'), dict), 'Settlement missing.')
    rows = [*payouts, settlement['sponsor']]
    require(all(re.fullmatch(r'0x[0-9a-fA-F]{64}', row.get('hash', '')) for row in rows), 'Settlement receipts missing.')
    paid = sum(micros(row.get('paid')) for row in rows) + sum(micros(v.get('paid', 0)) for v in frames[-1]['views'])
    stake = micros(game.get('economy', {}).get('stake'))
    require(stake == 83_000_000 and paid == stake, 'Settlement conservation differs.')
    return {'matchId': MATCH, 'frames': len(frames), 'moves': len(frames)-1, 'rounds': 20, 'initialReserve': 15, 'stakeMicros': stake, 'paidMicros': paid}


def finish(release, apply=False, attested=False, request=api):
    require(not apply or attested, 'Apply requires explicit operator attestation of public smoke and browser PASS.')
    path = release.releases / (RELEASE_ID + '.json'); safe_file(path)
    original = path.read_bytes(); record = json.loads(original)
    release.validate_public_metadata(record)
    require(record.get('id') == RELEASE_ID and record.get('target') == IMAGE and record.get('status') == BEFORE, 'Release identity, target or initial status differs; do not reactivate or reset.')
    backup = record.get('backup', {})
    require(backup.get('sha256') == BACKUP_SHA and backup.get('files') == 48 and all(backup.get(k) is True for k in ('consistent', 'localRestoreVerified', 'remoteDownloadRestoreVerified')), 'Verified activation backup differs.')
    for service in ('app', 'preview'):
        container = release.container(service)
        require(container['digest'] == IMAGE and container['running'] and (service != 'app' or container['health'] == 'healthy'), 'Active runtime identity/health differs.')
    ready(request({'op': 'list'})); proof = completed(request({'op': 'view', 'id': MATCH}))
    result = copy.deepcopy(record); result['status'] = AFTER; result['finishedAt'] = datetime.now(timezone.utc).isoformat()
    release.validate_public_metadata(result)
    require(path.read_bytes() == original, 'Release record changed concurrently.')
    if apply:
        temporary = path.with_suffix('.tmp')
        require(not temporary.exists() and not temporary.is_symlink(), 'Existing metadata temporary file refused.')
        release.write_release(result); release.sync_release(result)
    return {'mode': 'metadata-applied' if apply else 'read-only-metadata-plan', 'id': RELEASE_ID,
            'previousStatus': BEFORE, 'targetStatus': AFTER, 'metadataWritten': apply,
            'runtimeChanged': False, 'transactionsSent': False, 'match': proof,
            'externalAcceptance': 'Operator attestation required: public numeric smoke and browser/replay reports PASS; those external reports are not automatically read.'}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release-module', default='/opt/ciphex/deploy/gcp/release.py')
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--attest-public-smoke-and-browser-pass', action='store_true')
    args = parser.parse_args(argv)
    require(hasattr(os, 'geteuid') and os.geteuid() == 0, 'Run as root on the deployment VM.')
    module_path = Path(args.release_module); safe_file(module_path)
    spec = importlib.util.spec_from_file_location('ciphex_completion_release', module_path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    release = module.Release()
    import fcntl
    with open('/run/ciphex-release.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = finish(release, args.apply, args.attest_public_smoke_and_browser_pass)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        message = str(error) if isinstance(error, CompletionError) else 'Inspect restricted metadata evidence; no subprocess or API payload is printed. Metadata sync failure must be retried with release.py sync-metadata only.'
        print('Release completion refused. ' + message, file=__import__('sys').stderr)
        raise SystemExit(1)
