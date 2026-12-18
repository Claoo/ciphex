# Maintainer configuration in the online release

Prepared locally; **not installed or applied**. The approved administrator is
`0x9A055E45b4Ea63A05B5092d78e613F6A881De36E`.

The installed release command and systemd service already load
`/opt/ciphex/deploy/gcp/compose.gcp.yaml`. The separate
`compose.maintainers.yaml` is not loaded. Do not copy the candidate's whole base
Compose configuration over the installed version merely to enable maintenance.

`deploy/gcp/maintainer_config.py` adds exactly one literal mapping entry under
`services.app.environment` in the installed GCP overlay:

```yaml
      CIPHEX_MAINTAINERS: '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
```

All existing bytes remain unchanged, including preview configuration, volumes,
image substitution, comments and line endings. An existing identical literal is
a no-op; conflicting values, lists, duplicate keys, aliases/merges in the managed
mapping, unsupported formatting, symlinks or concurrent edits fail closed. This
is a deliberately restricted editor, not a general YAML parser. Validate the
result with the installed Docker Compose parser before recreating containers.
It does not read `.env`, print configuration, change images, run Docker or restart
services.

## Integrated release flow

Implemented locally in `release.py` and `upgrade.ps1`; neither script has been
installed remotely as part of this change. Install the helper beside the updated
release script before using the option. The helper is loaded lazily, so existing
funding scripts that import `release.py` without maintenance continue to work.

Read-only review (no `--apply`):

```text
python3 release.py upgrade --image <immutable-digest> --maintainer 0x9A055E45b4Ea63A05B5092d78e613F6A881De36E
```

The PowerShell wrapper accepts the same public address through `-Maintainer`.
It requires `-Image`, refuses combining the setting with `-RollbackRelease`, and
remains read-only unless `-Apply -CompatibleState` is explicitly supplied.
The implemented sequence is:

1. The optional helper constrains the `--maintainer` argument to this exact
   approved address. Default remains unchanged. `upgrade` with the option plans the change during
   read-only preflight and includes only `Plan.summary()` in public output.
2. Keep the existing exclusive `/run/ciphex-release.lock`, worker stop,
   pending/queued checks, and verified encrypted snapshot. That snapshot must
   contain the **original overlay** before this modification.
3. After the snapshot and last stopped-worker check, before `set_image`, the
   release coordinator applies the reviewed plan, equivalent to:

   ```python
   config = MaintainerConfig(self.root)
   # plan was computed before downtime, so an intervening edit is rejected.
   undo = self.releases / (release_id + '.maintainer-undo.json')
   summary = config.apply(plan, undo)
   record['maintainerConfig'] = {**summary, 'undoFile': undo.name}
   self.write_release(record)
   self.compose('config', '--quiet')
   ```

   The release directory already exists with mode 0700. The helper persists
   original bytes and hashes in a 0600 undo record, fsyncs it and its parent,
   then atomically replaces the overlay while preserving ownership/mode. It
   accepts a repeated identical apply without adding another line.
4. If configuration validation or image assignment fails **before any new
   container is started**, restore this overlay with `config.rollback(undo)`
   before restarting the original app. If restoration fails, report that failure
   and leave service start to the operator; do not hide a configuration mismatch.
   The config step is tracked independently of the image-switch flag, including the
   case where an exception occurs after replacement but before the call returns.
5. Once new code may have submitted transactions, do not auto-restore the game
   snapshot. A reviewed code rollback must use the current game files/journal.
   Read the originating release's `maintainerConfig.undoFile`, constrain it to
   the release directory and the expected `<release-id>.maintainer-undo.json`
   name, then stop/reconcile/snapshot as for an ordinary rollback. Restore the
   overlay before recreating the old image, validate Compose, and check health.
   Keep both undo record and release metadata for audit. Do not globally disable
   maintenance if the originating release contains no maintainer change.
   Rolling back a release that itself restored an earlier maintainer
   configuration is refused for explicit review, rather than silently selecting
   an incorrect inverse configuration.

## Exact configuration rollback

`MaintainerConfig(root).rollback(undo)` recomputes the original and expected
modified file hashes from the private recovery record. It restores only when
the installed overlay exactly matches the expected modified bytes. If already
original it succeeds without writing. Any unrelated subsequent edit refuses
automatic restoration, preserving that edit for operator review. Only this
Compose overlay is restored: no keys, match files, transaction records, chain
state, `.env`, or database rollback occurs.

The undo record contains the original overlay encoded as base64, which is **not
encryption**. Treat it as restricted configuration, never print/upload it to
public artifacts. Release summaries contain only public admin identity, target
path and SHA-256 hashes. The separately verified encrypted snapshot remains the
independent backup if an undo record is lost.

If the overlay has changed and the undo record disappears during a failed
pre-start operation, recovery now **leaves the worker stopped**. It never silently
restarts the original app against unverified configuration.

## Independent metadata and private undo recovery

Public release JSON is synchronized to the encrypted backup's `.json` companion
after snapshot verification, immediately before starting new containers (including
maintainer recovery hashes/reference), after successful health checks, and after
backup-only completion. Only a fixed public metadata schema can be uploaded;
`beforeBase64`, unknown fields and nested configuration values are rejected.
During upload, the durable local record says `metadataSync.status: pending`.
The public payload is a separate 0600 temporary JSON file; local status changes
to `synced` only after successful upload. An interruption therefore cannot leave
a false local confirmation. The owned temporary file is removed in `finally`.

A post-start upload failure does not roll back containers, `.env`, the overlay,
matches or journals. The local record says `metadata-sync-failed`, preserves the
intended runtime status, and instructs the operator to retry **metadata only**.
Use the guarded sync-only command, first without `--apply` to review:

```text
sudo python3 /opt/ciphex/deploy/gcp/release.py sync-metadata --release /var/lib/ciphex/releases/RELEASE_ID.json
sudo python3 /opt/ciphex/deploy/gcp/release.py sync-metadata --release /var/lib/ciphex/releases/RELEASE_ID.json --apply
```

This command validates the release-record path and identity, takes the existing
exclusive release lock for apply, reloads the record under the lock, and performs
only a restricted metadata write and GCS upload. It rejects image/maintainer flags
and does not pull/start images or send transactions. Do not retry
the entire upgrade because only this upload failed. After a pre-start failure
with successful compensation, the record instead identifies the original as
resumed or still stopped.

If the private undo record was lost, reconstruct it from the already verified
encrypted snapshot, not from assumptions about the previous YAML. Stop and
reconcile the worker through the release procedure, hold the exclusive release
lock, and use the exact originating public release record. If the local encrypted
archive was also lost, download only its recorded GCS object to its expected
restricted local location and verify `backup.sha256` before continuing. Do not
extract the archive over `/matches` or `/secrets`.

The following operator Python procedure reconstructs **only** the missing undo
file. Replace the single `RELEASE_ID` placeholder with the reviewed release ID.
Run as root while the release lock is held and the worker is stopped. It decrypts
only inside a private temporary directory under `/run`, reads just the original
overlay member, and prints neither its contents nor any secrets. The passphrase
is fetched from the configured Secret Manager entry into a private file. The
archive checksum, original overlay hash, derived modified overlay hash and
approved admin must all match the public record. Existing undo files are never
overwritten.

```python
import base64, hashlib, json, os, re, sys, tarfile, tempfile
from pathlib import Path
sys.path.insert(0, '/opt/ciphex/deploy/gcp')
from release import Commands, Release, read_env
from maintainer_config import MaintainerConfig, Plan, render

release_id = 'RELEASE_ID'
assert re.fullmatch(r'\d{8}T\d{6}Z-[a-f0-9]{8}', release_id)
directory = Path('/var/lib/ciphex/releases')
record = json.loads((directory / (release_id + '.json')).read_text())
assert record['id'] == release_id
entry = record['maintainerConfig']
undo = directory / (release_id + '.maintainer-undo.json')
assert entry['undoFile'] == undo.name and not undo.exists()
encrypted = directory / (release_id + '.tar.gz.enc')
assert record['backup']['local'] == str(encrypted)
assert not encrypted.is_symlink()
assert hashlib.sha256(encrypted.read_bytes()).hexdigest() == record['backup']['sha256']
Release().stopped()
env = read_env(Path('/etc/ciphex/.env'))
secret = env.get('CIPHEX_BACKUP_PASSPHRASE_SECRET', 'ciphex-backup-passphrase')
assert re.fullmatch(r'[A-Za-z0-9_-]+', secret)
commands = Commands()
with tempfile.TemporaryDirectory(prefix='ciphex-maintainer-recovery-', dir='/run') as temp:
    work = Path(temp)
    password, decoded = work / 'pass', work / 'snapshot.tar.gz'
    with password.open('xb') as out:
        os.chmod(password, 0o600)
        commands.run(['gcloud', 'secrets', 'versions', 'access', 'latest',
                      '--secret=' + secret, '--project=' + env['GCP_PROJECT_ID']], output_file=out)
    assert password.stat().st_size
    commands.run(['openssl', 'enc', '-aes-256-cbc', '-pbkdf2', '-iter', '200000',
                  '-salt', '-d', '-pass', 'file:' + str(password),
                  '-in', str(encrypted), '-out', str(decoded)])
    with tarfile.open(decoded, 'r:gz') as archive:
        members = [m for m in archive.getmembers()
                   if m.name == 'opt/ciphex/deploy/gcp/compose.gcp.yaml']
        assert len(members) == 1 and members[0].isfile() and members[0].size < 2_000_000
        before = archive.extractfile(members[0]).read()
    plan = Plan(before, render(before))
    assert all(entry.get(k) == v for k, v in plan.summary().items())
    config = MaintainerConfig()
    assert config.path.read_bytes() in (plan.before, plan.after)
    recovery = {**plan.summary(), 'beforeBase64': base64.b64encode(before).decode('ascii')}
    fd = os.open(undo, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, 'w') as out:
        json.dump(recovery, out); out.write('\n'); out.flush(); os.fsync(out.fileno())
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)
```

Then use the normal deliberate rollback procedure with the originating release
record. Reconstruction itself makes no configuration or runtime change. Retain
the current match/journal files; restoring an old game snapshot would be a
separate, unsafe chain-state rewind and is not part of this procedure.

## Validation and release checks

`python deploy/gcp/maintainer_config_test.py`: **8 tests passed locally**,
covering read-only planning, exact insertion, idempotency, exact-byte rollback,
durability before replacement, retry after failed replacement, concurrent edits,
tampered recovery metadata, ambiguous YAML rejection, CRLF and the tracked
overlay.

`python deploy/gcp/release_test.py`: **42 tests passed locally**, including all
19 original tests. Added coverage exercises backup-before-edit, config validation
failure, partial config/image write failures, concurrent configuration changes,
failed compensation (worker remains stopped), health failure (no automatic
rollback), deliberate rollback retaining current game/journal, recovery reference
validation and read-only CLI plans. Additional regressions cover missing private
undo, pre-start/final GCS metadata equality, upload failures before and after
startup, upload-only retry and refusing private fields. `upgrade_test.ps1` passes four offline wrapper
scenarios using a fake gcloud command; no remote calls occur. These tests are not
a production apply or Docker integration test.

After recreation, inspect only `process.env.CIPHEX_MAINTAINERS` from the app
container and compare it with the approved address; never dump its environment.
Verify an authenticated admin can access maintenance and another account cannot.
This setting grants the existing application role; it does not bypass wallet
authentication or authorize arbitrary maintenance transactions by itself.
