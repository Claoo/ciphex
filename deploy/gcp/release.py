#!/usr/bin/env python3
"""Controlled cipheX image upgrades. Default mode is read-only preflight.

Run on the Linux VM as root. No chain rollback or automatic data restoration.
Only subprocess.run is used; commands never pass through a shell.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import time
import uuid
from datetime import datetime, timezone

DIGEST = re.compile(r"^[a-z0-9][a-z0-9./_-]+@sha256:[a-f0-9]{64}$")
CONFIG_PATHS = ("etc/ciphex", "opt/ciphex/compose.yaml", "opt/ciphex/compose.sepolia.yaml", "opt/ciphex/deploy/gcp", "etc/systemd/system/ciphex.service", "etc/systemd/system/ciphex-backup.service", "etc/systemd/system/ciphex-backup.timer")

class ReleaseError(RuntimeError):
    pass


def maintainer_module():
    # Funding tooling imports release.py without installing this optional helper.
    # Resolve it beside this script only when the feature is explicitly used.
    import importlib.util
    import sys
    name = '_ciphex_release_maintainer_config'
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name('maintainer_config.py'))
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        try: spec.loader.exec_module(module)
        except Exception:
            sys.modules.pop(name, None)
            raise ReleaseError('Optional maintainer helper could not be loaded.') from None
    return sys.modules[name]

def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()

def read_env(path):
    values = {}
    for line in path.read_text().splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        key, sep, value = line.partition('=')
        if not sep or not re.fullmatch(r'[A-Z][A-Z0-9_]*', key):
            raise ReleaseError('Unsupported env syntax; inspect configuration manually.')
        if key in values:
            raise ReleaseError('Duplicate env key; inspect configuration manually.')
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[key] = value
    return values

def journal_status(path):
    if not path.is_file():
        raise ReleaseError('Transaction journal is missing; cannot establish a safe stop.')
    data = json.loads(path.read_text())
    if not isinstance(data, dict) or not isinstance(data.get('receipts'), list) or 'pending' not in data:
        raise ReleaseError('Unknown transaction journal schema.')
    pending = data.get('pending')
    queued = data.get('queued', [])
    if pending is not None and not isinstance(pending, dict) or not isinstance(queued, list):
        raise ReleaseError('Unknown pending transaction schema.')
    return {'pending': pending is not None, 'queued': len(queued), 'receipts': len(data['receipts'])}

class Commands:
    def run(self, args, output_file=None):
        # stderr is deliberately not echoed: upstream tools can include secrets.
        result = subprocess.run(args, stdout=output_file or subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        if result.returncode:
            raise ReleaseError(f'{Path(args[0]).name} failed (exit {result.returncode}); inspect its restricted operator logs.')
        return '' if output_file else result.stdout.decode().strip()

class Release:
    def __init__(self, root=Path('/'), commands=None, sleep=time.sleep):
        self.root = Path(root)
        self.commands = commands or Commands()
        self.sleep = sleep
        self.env_path = self.root / 'etc/ciphex/.env'
        self.journal = self.root / 'var/lib/ciphex/matches/treasury/transactions.json'
        self.releases = self.root / 'var/lib/ciphex/releases'

    def cmd(self, *args, output_file=None):
        return self.commands.run(list(args), output_file=output_file)

    def compose(self, *args):
        return self.cmd('docker', 'compose', '--project-name', 'ciphex', '--env-file', str(self.env_path),
            '-f', str(self.root / 'opt/ciphex/compose.yaml'), '-f', str(self.root / 'opt/ciphex/compose.sepolia.yaml'),
            '-f', str(self.root / 'opt/ciphex/deploy/gcp/compose.gcp.yaml'), *args)

    def container(self, service):
        ids = self.compose('ps', '--all', '--quiet', service).splitlines()
        if len(ids) != 1 or not ids[0]:
            raise ReleaseError('Expected exactly one ' + service + ' container.')
        fields = self.cmd('docker', 'inspect', '--format', '{{.Image}}|{{.State.Running}}|{{if .State.Health}}{{.State.Health.Status}}{{end}}', ids[0]).split('|')
        if len(fields) != 3:
            raise ReleaseError('Invalid Docker inspection result.')
        digests = json.loads(self.cmd('docker', 'image', 'inspect', '--format', '{{json .RepoDigests}}', fields[0]))
        if not digests or not DIGEST.fullmatch(digests[0]):
            raise ReleaseError('A registry digest is required for ' + service + '.')
        return {'id': ids[0], 'imageId': fields[0], 'digest': digests[0], 'running': fields[1] == 'true', 'health': fields[2]}

    def preflight(self, image=None, rollback=False):
        if image and not DIGEST.fullmatch(image):
            raise ReleaseError('Use an immutable registry image@sha256:digest, not a mutable tag.')
        env = read_env(self.env_path)
        for key in ('CIPHEX_IMAGE', 'CADDY_IMAGE', 'GCP_PROJECT_ID', 'CIPHEX_BACKUP_BUCKET'):
            if not env.get(key):
                raise ReleaseError('Missing required configuration: ' + key)
        if not re.fullmatch(r'[a-z][a-z0-9-]{4,62}', env['GCP_PROJECT_ID']) or not re.fullmatch(r'[a-z0-9][a-z0-9._-]{1,220}', env['CIPHEX_BACKUP_BUCKET']):
            raise ReleaseError('Invalid project or backup bucket.')
        containers = {s: self.container(s) for s in ('app', 'preview', 'caddy')}
        if not rollback and containers['app']['digest'] != containers['preview']['digest']:
            raise ReleaseError('App and preview differ; review the existing deployment first.')
        mounts = json.loads(self.cmd('docker', 'inspect', '--format', '{{json .Mounts}}', containers['app']['id']))
        for target, source in [('/matches', 'var/lib/ciphex/matches'), ('/secrets', 'var/lib/ciphex/secrets')]:
            if not any(m.get('Destination') == target and Path(m.get('Source', '')) == self.root / source for m in mounts):
                raise ReleaseError('Unexpected persistent mount for ' + target)
        return {'schema': 1, 'target': image, 'containers': containers, 'journal': journal_status(self.journal),
            'mode': 'read-only-preflight', 'backupRestorationVerified': False}

    def stopped(self):
        if self.container('app')['running']:
            raise ReleaseError('App worker is still running; snapshot refused.')
        j = journal_status(self.journal)
        if j['pending'] or j['queued']:
            raise ReleaseError('Signed pending/queued transactions remain; resume the unchanged worker to reconcile them.')

    def set_image(self, image):
        if not DIGEST.fullmatch(image):
            raise ReleaseError('Invalid digest.')
        before = self.env_path.read_bytes()
        text = before.decode()
        after, count = re.subn(r'^CIPHEX_IMAGE=.*$', 'CIPHEX_IMAGE=' + image, text, flags=re.MULTILINE)
        if count != 1:
            raise ReleaseError('Expected exactly one CIPHEX_IMAGE line.')
        self.replace_env(before, after.encode())

    def replace_env(self, before, after):
        if self.env_path.read_bytes() != before:
            raise ReleaseError('Environment changed after review; replacement refused.')
        old = self.env_path.stat()
        temp = self.env_path.with_name('.env.release-' + uuid.uuid4().hex)
        try:
            fd = os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, stat.S_IMODE(old.st_mode))
            with os.fdopen(fd, 'wb') as out:
                out.write(after); out.flush(); os.fsync(out.fileno())
            if hasattr(os, 'chown'):
                os.chown(temp, old.st_uid, old.st_gid)
            if self.env_path.read_bytes() != before:
                raise ReleaseError('Environment changed during replacement; replacement refused.')
            os.replace(temp, self.env_path)
        finally:
            if temp.exists(): temp.unlink()

    def inventory(self):
        paths = [self.root / p for p in CONFIG_PATHS if (self.root / p).exists()]
        paths += [self.root / 'var/lib/ciphex/matches', self.root / 'var/lib/ciphex/secrets']
        files = {}
        for path in paths:
            if not path.exists(): raise ReleaseError('Required backup path missing.')
            entries = [path] + sorted(path.rglob('*')) if path.is_dir() else [path]
            for entry in entries:
                if entry.is_symlink() or not (entry.is_dir() or entry.is_file()):
                    raise ReleaseError('Special file in backup; manual review required.')
                if entry.is_file(): files[entry.relative_to(self.root).as_posix()] = sha(entry)
        return paths, files

    @staticmethod
    def verify_restore(archive, target, expected):
        restored = {}
        with tarfile.open(archive, 'r:gz') as tar:
            for entry in tar:
                part = PurePosixPath(entry.name)
                if part.is_absolute() or '..' in part.parts or '\\' in entry.name or ':' in entry.name or not (entry.isfile() or entry.isdir()):
                    raise ReleaseError('Unsafe archive member.')
                dest = target.joinpath(*part.parts)
                if entry.isdir(): dest.mkdir(parents=True, exist_ok=True); continue
                if entry.name in restored: raise ReleaseError('Duplicate archive member.')
                dest.parent.mkdir(parents=True, exist_ok=True)
                with tar.extractfile(entry) as src, dest.open('xb') as out: shutil.copyfileobj(src, out)
                os.chmod(dest, 0o600)
                restored[entry.name] = sha(dest)
        if restored != expected:
            raise ReleaseError('Restored files do not match the snapshot inventory.')

    def snapshot(self, baseline, release_id, work):
        self.stopped()
        env = read_env(self.env_path)
        paths, inventory = self.inventory()
        plain, encrypted, decoded = work / 'snapshot.tar.gz', work / 'snapshot.enc', work / 'verified.tar.gz'
        with tarfile.open(plain, 'w:gz', dereference=False) as archive:
            for path in paths: archive.add(path, arcname=path.relative_to(self.root).as_posix(), recursive=True)
        if inventory != self.inventory()[1]: raise ReleaseError('Files changed during snapshot; another writer is active.')
        self.stopped()
        password = work / 'pass'
        secret = env.get('CIPHEX_BACKUP_PASSPHRASE_SECRET', 'ciphex-backup-passphrase')
        if not re.fullmatch(r'[A-Za-z0-9_-]+', secret): raise ReleaseError('Invalid backup secret name.')
        with password.open('xb') as out:
            os.chmod(password, 0o600)
            self.cmd('gcloud', 'secrets', 'versions', 'access', 'latest', '--secret=' + secret, '--project=' + env['GCP_PROJECT_ID'], output_file=out)
        if not password.stat().st_size: raise ReleaseError('Backup passphrase is empty.')
        crypt = ['openssl', 'enc', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-salt', '-pass', 'file:' + str(password)]
        self.commands.run(crypt + ['-in', str(plain), '-out', str(encrypted)])
        self.commands.run(crypt + ['-d', '-in', str(encrypted), '-out', str(decoded)])
        if sha(plain) != sha(decoded): raise ReleaseError('Encrypted backup roundtrip failed.')
        self.verify_restore(decoded, work / 'restore', inventory)
        self.releases.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(self.releases, 0o700)
        local = self.releases / (release_id + '.tar.gz.enc')
        shutil.copyfile(encrypted, local); os.chmod(local, 0o600)
        remote = 'gs://' + env['CIPHEX_BACKUP_BUCKET'] + '/releases/' + local.name
        self.cmd('gcloud', 'storage', 'cp', str(local), remote, '--quiet')
        # Verify the independent remote copy before changing any running image.
        # Reuse the private restoration workspace to limit peak tmpfs consumption.
        plain.unlink(); decoded.unlink(); shutil.rmtree(work / 'restore')
        downloaded = work / 'downloaded.enc'
        self.cmd('gcloud', 'storage', 'cp', remote, str(downloaded), '--quiet')
        if sha(downloaded) != sha(local): raise ReleaseError('Downloaded backup checksum mismatch.')
        self.commands.run(crypt + ['-d', '-in', str(downloaded), '-out', str(decoded)])
        self.verify_restore(decoded, work / 'restore', inventory)
        result = {'schema': 1, 'id': release_id, 'createdAt': datetime.now(timezone.utc).isoformat(),
            'previous': baseline['containers'], 'target': baseline['target'], 'backup': {'local': str(local), 'remote': remote,
            'sha256': sha(local), 'files': len(inventory), 'consistent': True, 'localRestoreVerified': True,
            'remoteDownloadRestoreVerified': True}, 'status': 'backup-verified'}
        self.write_release(result)
        self.sync_release(result)
        return result

    def write_release(self, result):
        path = self.releases / (result['id'] + '.json')
        temp = path.with_suffix('.tmp')
        temp.write_text(json.dumps(result, indent=2) + '\n'); os.chmod(temp, 0o600); os.replace(temp, path)

    def validate_public_metadata(self, result):
        # Upload only public release metadata, never the private overlay undo.
        # Reject unknown fields rather than risk uploading configuration bytes.
        allowed = {'schema', 'id', 'createdAt', 'previous', 'target', 'backup', 'status',
                   'finishedAt', 'maintainerConfig', 'maintainerConfigRestored', 'metadataSync'}
        fields = {
            'previous': {'app', 'preview', 'caddy'},
            'backup': {'local', 'remote', 'sha256', 'files', 'consistent', 'localRestoreVerified', 'remoteDownloadRestoreVerified'},
            'maintainerConfig': {'schema', 'target', 'administrator', 'beforeSha256', 'afterSha256', 'changed', 'undoFile'},
            'maintainerConfigRestored': {'schema', 'target', 'administrator', 'beforeSha256', 'afterSha256', 'changed', 'operation', 'originatingRelease'},
            'metadataSync': {'status', 'intendedStatus', 'action'},
        }
        if set(result) - allowed:
            raise ReleaseError('Unexpected public release metadata fields; upload refused.')
        for key, names in fields.items():
            if key in result and (not isinstance(result[key], dict) or set(result[key]) - names):
                raise ReleaseError('Unexpected nested release metadata; upload refused.')
            if key in result and key != 'previous' and any(isinstance(v, (dict, list)) for v in result[key].values()):
                raise ReleaseError('Non-scalar public release metadata; upload refused.')
        for container in result.get('previous', {}).values():
            if not isinstance(container, dict) or set(container) - {'id', 'imageId', 'digest', 'running', 'health'}:
                raise ReleaseError('Unexpected container metadata; upload refused.')
            if any(isinstance(v, (dict, list)) for v in container.values()):
                raise ReleaseError('Non-scalar container metadata; upload refused.')
        if not re.fullmatch(r'\d{8}T\d{6}Z-[a-f0-9]{8}', result['id']):
            raise ReleaseError('Invalid release metadata identity.')
        remote = result['backup']['remote']
        if not re.fullmatch(r'gs://[a-z0-9][a-z0-9._-]{1,220}/releases/' + re.escape(result['id']) + r'\.tar\.gz\.enc', remote):
            raise ReleaseError('Invalid release metadata destination.')
        return remote + '.json'

    def load_release(self, filename):
        path = Path(filename).resolve()
        if path.parent != self.releases or not re.fullmatch(r'\d{8}T\d{6}Z-[a-f0-9]{8}\.json', path.name):
            raise ReleaseError('Use a release record from /var/lib/ciphex/releases.')
        record = json.loads(path.read_text())
        if record.get('id') != path.stem:
            raise ReleaseError('Release record identity does not match its filename.')
        return record

    def sync_release(self, result):
        remote = self.validate_public_metadata(result)
        if result['status'] == 'metadata-sync-failed':
            result['status'] = result['metadataSync']['intendedStatus']
        intended = result['status']
        action = 'Retry public release metadata synchronization only; do not redeploy or rewind state.'
        result['metadataSync'] = {'status': 'pending', 'intendedStatus': intended, 'action': action}
        self.write_release(result)
        public = {**result, 'metadataSync': {'status': 'synced'}}
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode='w', prefix='.public-release-', suffix='.json', dir=self.releases, delete=False) as out:
                temporary = Path(out.name); os.chmod(temporary, 0o600)
                json.dump(public, out, indent=2); out.write('\n'); out.flush(); os.fsync(out.fileno())
            self.cmd('gcloud', 'storage', 'cp', str(temporary), remote, '--quiet')
            result['metadataSync'] = {'status': 'synced'}
            self.write_release(result)
        except Exception:
            result['status'] = 'metadata-sync-failed'
            result['metadataSync'] = {'status': 'failed', 'intendedStatus': intended,
                'action': action}
            self.write_release(result)
            raise ReleaseError('Release metadata synchronization failed. Runtime/state are not rewound; consult the local release record and retry metadata upload only.') from None
        finally:
            if temporary is not None and temporary.exists(): temporary.unlink()

    def healthy(self, image, attempts=60):
        for _ in range(attempts):
            app, preview = self.container('app'), self.container('preview')
            if app['digest'] == image and preview['digest'] == image and app['running'] and preview['running'] and app['health'] == 'healthy':
                return
            self.sleep(2)
        raise ReleaseError('Candidate did not become healthy. No automatic state rollback was attempted.')

    def backup(self):
        baseline = self.preflight()
        if not baseline['containers']['app']['running'] or baseline['containers']['app']['health'] != 'healthy':
            raise ReleaseError('Backup requires a healthy running baseline.')
        release_id = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
        try:
            self.compose('stop', '--timeout', '60', 'app')
            self.stopped()
            run = self.root / 'run'; run.mkdir(exist_ok=True)
            with tempfile.TemporaryDirectory(prefix='ciphex-release-', dir=run) as tmp:
                record = self.snapshot(baseline, release_id, Path(tmp))
        finally:
            self.compose('start', 'app')
        self.healthy(baseline['containers']['app']['digest'])
        record['status'] = 'backup-complete-original-healthy'
        self.write_release(record)
        self.sync_release(record)
        return record

    def maintainer_change(self, maintainer=None, rollback_record=None):
        if rollback_record and rollback_record.get('maintainerConfigRestored'):
            raise ReleaseError('Rollback of a configuration-restoring release requires explicit configuration review.')
        if not maintainer and not (rollback_record and rollback_record.get('maintainerConfig')):
            return None
        module = maintainer_module()
        config = module.MaintainerConfig(self.root)
        def call(method, *args):
            try: return getattr(config, method)(*args)
            except module.MaintainerError as error: raise ReleaseError(str(error)) from None
        if maintainer:
            if rollback_record: raise ReleaseError('Maintainer assignment is only supported for upgrades.')
            plan = call('plan', maintainer)
            return {'config': config, 'call': call, 'plan': plan, 'mode': 'assign', 'summary': plan.summary(), 'initial': plan.before}
        origin = rollback_record.get('id', '')
        if not re.fullmatch(r'\d{8}T\d{6}Z-[a-f0-9]{8}', origin):
            raise ReleaseError('Invalid originating release identity for maintainer rollback.')
        entry = rollback_record['maintainerConfig']
        filename = origin + '.maintainer-undo.json'
        if entry.get('undoFile') != filename:
            raise ReleaseError('Invalid maintainer recovery file reference.')
        undo = self.releases / filename
        plan = call('recovery_plan', undo)
        if any(entry.get(key) != value for key, value in plan.summary().items()):
            raise ReleaseError('Release and maintainer recovery metadata disagree.')
        if config.path.read_bytes() not in (plan.before, plan.after):
            raise ReleaseError('Overlay changed since release; automatic restore refused.')
        return {'config': config, 'call': call, 'plan': plan, 'mode': 'restore', 'undo': undo,
                'initial': config.path.read_bytes(),
                'summary': {**plan.summary(), 'operation': 'restore', 'originatingRelease': origin}}

    def apply(self, image, compatible_state=False, rollback=False, maintainer=None, rollback_record=None):
        if not compatible_state: raise ReleaseError('Review backward state compatibility and pass --compatible-state before switching code.')
        if maintainer and rollback: raise ReleaseError('Maintainer assignment is only supported for upgrades.')
        if rollback_record and (not rollback or rollback_record['previous']['app']['digest'] != image):
            raise ReleaseError('Rollback image does not match the originating release.')
        baseline = self.preflight(image, rollback=rollback)
        change = self.maintainer_change(maintainer, rollback_record)
        env_before = self.env_path.read_bytes()
        if not all(c['running'] for name,c in baseline['containers'].items() if not rollback or name == 'caddy'): raise ReleaseError('Required baseline services are not running.')
        if not rollback and baseline['containers']['app']['health'] != 'healthy': raise ReleaseError('Baseline app is not healthy.')
        if (image == baseline['containers']['app']['digest'] == baseline['containers']['preview']['digest']
                and baseline['containers']['app']['running'] and baseline['containers']['app']['health'] == 'healthy'
                and read_env(self.env_path)['CIPHEX_IMAGE'] == image):
            raise ReleaseError('Requested image is already running.')
        self.cmd('docker', 'pull', image)  # Prefetch before downtime; mutable tags are never accepted.
        release_id = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8]
        stopped, start_attempted, config_attempted, image_attempted = False, False, False, False
        undo = None
        try:
            stopped = True
            self.compose('stop', '--timeout', '60', 'app')
            self.stopped()
            # Private tmpfs workspace: no plaintext backup is kept on the persistent disk.
            run = self.root / 'run'; run.mkdir(exist_ok=True)
            with tempfile.TemporaryDirectory(prefix='ciphex-release-', dir=run) as tmp:
                record = self.snapshot(baseline, release_id, Path(tmp))
            self.stopped()
            if change:
                if change['config'].path.read_bytes() != change['initial']:
                    raise ReleaseError('Overlay changed after release review; no configuration edit performed.')
                config_attempted = True
                if change['mode'] == 'assign':
                    undo = self.releases / (release_id + '.maintainer-undo.json')
                    change['call']('apply', change['plan'], undo)
                    record['maintainerConfig'] = {**change['summary'], 'undoFile': undo.name}
                else:
                    undo = change['undo']
                    change['call']('rollback', undo)
                    record['maintainerConfigRestored'] = change['summary']
                self.write_release(record)
                self.compose('config', '--quiet')
            image_attempted = True
            self.set_image(image)
            record['status'] = 'switching'; self.write_release(record)
            self.sync_release(record)
            start_attempted = True
            self.compose('up', '-d', '--no-deps', 'app', 'preview')
            self.healthy(image)
            record['status'] = 'healthy'; record['finishedAt'] = datetime.now(timezone.utc).isoformat(); self.write_release(record)
            self.sync_release(record)
            return record
        except Exception:
            if stopped and not start_attempted:
                # No new container has been requested, so restore configuration
                # only. Match files/journal are always retained at their latest state.
                if image_attempted:
                    expected, count = re.subn(rb'^CIPHEX_IMAGE=.*$', ('CIPHEX_IMAGE=' + image).encode(), env_before, flags=re.MULTILINE)
                    if count != 1: raise ReleaseError('Cannot establish the pre-start environment rollback.')
                    current = self.env_path.read_bytes()
                    if current != env_before: self.replace_env(expected, env_before)
                if config_attempted:
                    if change['config'].path.read_bytes() != change['initial']:
                        if not undo or not undo.is_file():
                            raise ReleaseError('Maintainer configuration changed but its undo record is missing; worker remains stopped for manual recovery.')
                        if change['initial'] == change['plan'].before: change['call']('rollback', undo)
                        else: change['call']('apply', change['plan'], undo)
                # Old code + same journal. This resumes pending/queued work, never a new order.
                if baseline['containers']['app']['running']: self.compose('start', 'app')
                if 'record' in locals() and record.get('metadataSync', {}).get('status') == 'failed':
                    record['status'] = 'pre-start-failed-original-resumed' if baseline['containers']['app']['running'] else 'pre-start-failed-original-stopped'
                    record['metadataSync']['intendedStatus'] = record['status']
                    self.write_release(record)
            # Once new code may have submitted transactions, automatic rewind is unsafe.
            raise

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', nargs='?', choices=['preflight', 'backup', 'upgrade', 'rollback', 'sync-metadata'], default='preflight')
    parser.add_argument('--image', help='Candidate immutable registry digest')
    parser.add_argument('--release', help='Prior release JSON for code-only rollback')
    parser.add_argument('--apply', action='store_true', help='Explicitly execute the planned change')
    parser.add_argument('--compatible-state', action='store_true', help='Operator has validated that both code versions read current state without migration')
    parser.add_argument('--maintainer', help='Optional approved administrator literal for upgrade planning/apply')
    args = parser.parse_args(argv)
    instance = Release()
    image = args.image
    record = None
    if args.maintainer and (args.operation not in ('upgrade', 'preflight') or not image):
        parser.error('--maintainer requires an upgrade target and cannot be used with backup/rollback')
    if args.operation == 'sync-metadata' and (args.image or args.maintainer or args.compatible_state):
        parser.error('sync-metadata accepts only --release and optional --apply; it cannot switch images/configuration')
    if args.operation in ('rollback', 'sync-metadata'):
        if not args.release: parser.error(args.operation + ' requires --release')
        record = instance.load_release(args.release)
        if args.operation == 'rollback': image = record['previous']['app']['digest']
    if args.apply:
        if args.operation == 'preflight' or (args.operation not in ('backup', 'sync-metadata') and not image): parser.error('--apply requires backup, sync-metadata or upgrade/rollback with a target image')
        if hasattr(os, 'geteuid') and os.geteuid() != 0: raise ReleaseError('Apply requires root on the deployment VM.')
        import fcntl
        with open('/run/ciphex-release.lock', 'a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if args.operation == 'sync-metadata':
                # Reload under the exclusive lock, avoiding a stale pre-lock record.
                record = instance.load_release(args.release)
                instance.sync_release(record); output = record
            else:
                output = instance.backup() if args.operation == 'backup' else instance.apply(image, args.compatible_state,
                    rollback=args.operation == 'rollback', maintainer=args.maintainer, rollback_record=record)
    else:
        if args.operation == 'sync-metadata':
            output = {'mode': 'read-only-metadata-preflight', 'id': record['id'], 'status': record['status'],
                      'destination': instance.validate_public_metadata(record), 'runtimeChanges': False}
        else:
            output = instance.preflight(image, rollback=args.operation == 'rollback')
            change = instance.maintainer_change(args.maintainer, record)
            if change: output['maintainerConfig'] = change['summary']
    print(json.dumps(output, indent=2))

if __name__ == '__main__':
    try: main()
    except (ReleaseError, OSError, ValueError, KeyError) as error:
        raise SystemExit('Release stopped: ' + str(error))
