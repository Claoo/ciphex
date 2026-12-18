# Controlled cipheX upgrade and code rollback

> Production rollout completed and verified in release `20261218T075302Z-2f7d5672`.
> See [production evidence](production-release-2026-12-18.md). Commands below are
> the reusable procedure, not instructions to repeat the completed deployment.

Production image switching follows the staging gate in
`release-candidate-2026-12-18.md`. A hash-verified temporary script has now completed
a backup-only operation on the live VM: original worker stopped briefly, full
encrypted backup uploaded and downloaded, restore verified in isolation, original
worker restarted healthy. No candidate image or configuration was installed.
See `release-preparation-2026-12-18.md` for the exact record and later funding receipts.
Both reviewed release tools have now been installed and SHA-256 verified, without
app restart or configuration change. The actual wrapper's final read-only plan
passed. Browser acceptance and the staging FINAL→OLD→FINAL drill also passed;
production image/admin switching is still an execution step, not a completed action.

## Components

- `deploy/gcp/release.py`: Linux VM orchestrator (Python 3 standard library).
- `deploy/gcp/maintainer_config.py`: optional exact-byte maintainer overlay edit
  and hash-guarded private undo; install beside `release.py`.
- `deploy/gcp/upgrade.ps1`: Windows IAP client; default read-only preflight.
- `deploy/gcp/rollback.ps1`: code-only rollback using a recorded prior digest;
  default read-only. The former mutable ImageTag/Force bypass is removed.
- `deploy/gcp/release_test.py`: filesystem/backup/workflow failure tests.

The legacy `deploy.ps1` bootstrap and periodic `backup-state.sh` were deliberately
not changed. Do not use bootstrap to upgrade this existing deployment: it rewrites
the live environment. The periodic archive is supplementary and not a verified,
consistent release snapshot. The new flow produces a complete release snapshot.

## Prerequisites and gate

1. Build an identified candidate and record its Artifact Registry **digest**. Tags
   are rejected by the upgrade tool. Validate the public UI, wallet/guest, FHE,
   state/version compatibility and replay on isolated staging first.
2. The old and candidate code must read the same latest state without destructive
   migration. `-CompatibleState` records that the operator checked this; it does
   not itself prove compatibility. If incompatible, stop and design a migration.
3. Ensure free memory/disk for the snapshot: the plaintext archive, decrypted copy
   and restoration tree are temporary under private `/run/ciphex-release-*`;
   only encrypted files persist under `/var/lib/ciphex/releases`.
4. Existing VM tools: Python 3, Docker Compose, OpenSSL, gcloud, existing Secret
   Manager passphrase access, and GCS object-create/read permission. No new wallet,
   network listener, IAM grant or duplicate signer is created.
5. **Completed preparation:** both reviewed files are installed on the VM,
   independently of the app. `installed-tool-hashes.log` verifies the installed
   pair, and `installed-preflight.log` records the real wrapper's read-only plan.
   The reviewed temporary pair
   is under `/tmp/ciphex-release-review-20261218-final/` with these SHA-256 values:

   - `release.py`: `018a121fd9ff71e6e2a4a09087b3c244db295d3889e3c01145eb062e5185a95a`
   - `maintainer_config.py`: `e99ab59a8455d61f4ab7bcbb2585bc02f138a0593f2774be6db2fcbb78e03f64`

   The commands below document reproducible installation, not an instruction to
   repeat an already completed copy. For any reinstall, verify temporary files,
   compare **exactly** with these hashes, and
   stop on any mismatch. If either source changes, review and record new hashes
   before installation. This copies code only; it does not run release actions
   or read keys. Install the helper first so the new orchestrator always finds it:

```powershell
gcloud compute ssh ciphex-v7-live --tunnel-through-iap --project=claoo-ciphex-v7 --zone=us-central1-a --command="sha256sum /tmp/ciphex-release-review-20261218-final/release.py /tmp/ciphex-release-review-20261218-final/maintainer_config.py"
# Only after both exact SHA-256 comparisons succeed:
gcloud compute ssh ciphex-v7-live --tunnel-through-iap --project=claoo-ciphex-v7 --zone=us-central1-a --command="sudo install -o root -g root -m 0644 /tmp/ciphex-release-review-20261218-final/maintainer_config.py /opt/ciphex/deploy/gcp/maintainer_config.py"
gcloud compute ssh ciphex-v7-live --tunnel-through-iap --project=claoo-ciphex-v7 --zone=us-central1-a --command="sudo install -o root -g root -m 0755 /tmp/ciphex-release-review-20261218-final/release.py /opt/ciphex/deploy/gcp/release.py"
gcloud compute ssh ciphex-v7-live --tunnel-through-iap --project=claoo-ciphex-v7 --zone=us-central1-a --command="sudo sha256sum /opt/ciphex/deploy/gcp/release.py /opt/ciphex/deploy/gcp/maintainer_config.py"
```

   The installed pair must match the same two hashes before any apply. If the
   temporary directory is unavailable, copy both reviewed local files to a new
   private staging directory and repeat verification; do not install an unverified
   replacement. The helper is lazily loaded, but is required for the admin change.

## Inspect, then apply

```powershell
# Read-only: reports actual container digests and pending/queued counts, not keys.
.\deploy\gcp\upgrade.ps1 -ProjectId claoo-ciphex-v7

# Final built candidate; earlier 42906fc4... is superseded.
$CandidateImage = 'us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b'
.\deploy\gcp\upgrade.ps1 -ProjectId claoo-ciphex-v7 -Image $CandidateImage

# Staging/browser/rollback evidence is now accepted for this controlled release.
# Review the current plan; only the final command executes production changes:
$ApprovedAdmin = '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
.\deploy\gcp\upgrade.ps1 -ProjectId claoo-ciphex-v7 -Image $CandidateImage -Maintainer $ApprovedAdmin
.\deploy\gcp\upgrade.ps1 -ProjectId claoo-ciphex-v7 -Image $CandidateImage -Maintainer $ApprovedAdmin -Apply -CompatibleState
```

The tool checks expected bind mounts, exactly one container per service, current
app/preview consistency, image digests, configuration and transaction journal
schema. It never prints environment values or secret material. It pre-pulls the
candidate before downtime.

The first rollout cannot rely on a new maintenance gate because the old worker
does not implement it. The bootstrap path stops **only app**, leaving Caddy and
preview present; users may see unavailable responses during the window. After
stop, it verifies the worker is stopped and **both `pending` and `queued` are empty**.
If transactions remain, it starts the same old container and aborts: the old
worker reconciles its persisted journal. It does not erase or re-create orders.
There is no Force override.

## What is backed up and verified

After the worker is stopped and journal clear:

- `/var/lib/ciphex/matches` and `/var/lib/ciphex/secrets`;
- `/etc/ciphex` (including `.env`, proxy origin and Caddy config);
- installed Compose files and `/opt/ciphex/deploy/gcp`;
- existing ciphex and backup systemd units;
- metadata identifying prior app, preview and Caddy registry digests.

The inventory is hashed before/after archive creation; any observed concurrent
write aborts. Symlinks and special files are rejected for manual review. The
archive is encrypted with OpenSSL AES-256-CBC/PBKDF2 using the existing Secret
Manager passphrase. A decrypt-and-restore test runs in an isolated temporary tree;
every restored regular file must match its original hash. No signer/container is
started from restored data. Passphrase/plaintext are removed when the temporary
workspace closes.

The encrypted archive and a restricted public metadata record are retained locally
and uploaded to `gs://<configured-bucket>/releases/`. Snapshot upload failures abort
before container startup and resume the old worker. The tool independently downloads the
encrypted object, compares its hash, decrypts and restores it in the private
temporary tree, and verifies every file again. Only then does metadata record
`remoteDownloadRestoreVerified: true`. Denied download, corruption or restoration
failure aborts before switching and resumes the unchanged worker. This flow does
not expand IAM. Caddy certificate volumes and
Secret Manager key versions remain in place and are not rewritten.

## Switching and failure behavior

Only `CIPHEX_IMAGE` changes in the existing `.env`. With the explicit approved
`-Maintainer`, the loaded GCP overlay additionally receives the literal admin
entry after the verified snapshot; no other existing configuration is rewritten.
Its exact original bytes stay in a private 0600 undo record, never in public GCS
metadata. See `maintainer-release.md` for the precise configuration rollback.
The tool recreates app and preview with `--no-deps`; Caddy stays on its current
image. App must become Docker-healthy and both app/preview must report the target
digest. This is an infrastructure check, **not** a substitute for post-release
HTTPS/assets/login/gameplay checks, which the main release operator performs.

Before any container-start attempt, a failure restores changed image/config bytes
and resumes the unchanged app only if safe. Missing undo or a mismatched overlay
leaves the worker stopped for explicit recovery. Once
candidate code may have submitted a transaction, there is no automatic data or
code rewind. The release record remains in `switching` if health fails. Inspect
the worker/journal and use the explicit code rollback only after compatibility
review. A second apply attempt is serialized with `/run/ciphex-release.lock`.

Public metadata is synchronized before startup and after healthy/backup completion.
Local `metadataSync` remains `pending` until upload succeeds. A post-start metadata
failure never rewinds code/data; retry only `release.py sync-metadata --release
/var/lib/ciphex/releases/<id>.json --apply` after reviewing the read-only form.
That command takes the same lock, validates the record and performs no image,
container, configuration or transaction action.

## Rollback

```powershell
# Release ID is printed by a successful snapshot / stored in releases/*.json.
.\deploy\gcp\rollback.ps1 -ProjectId claoo-ciphex-v7 -ReleaseId 20261218T120000Z-1234abcd
.\deploy\gcp\rollback.ps1 -ProjectId claoo-ciphex-v7 -ReleaseId 20261218T120000Z-1234abcd -Apply -CompatibleState
```

The old digest is read from the record. Rollback uses **current** state and creates
another verified snapshot first. It permits stopped/unhealthy app or preview and
mixed app/preview versions left by a partial switch; Caddy must still be running,
containers inspectable, and journal guards remain mandatory. If Docker removed a
service container entirely or the journal/schema/config is unknown, the tool
fails closed for manual recovery; it does not infer a signer configuration.

Never restore a stale journal simply because the old image is needed. On-chain
transactions are not undone by filesystem restoration. Disaster recovery from an
archive requires separate chain reconciliation; this tool does not automate it.

## Validation

`python deploy/gcp/release_test.py`: **42 PASS**, including all original release
regressions plus maintainer snapshot/undo, partial failures, missing undo refusal,
remote metadata equality, conservative pending upload status and sync-only CLI.
`python deploy/gcp/maintainer_config_test.py`: **8 PASS**.
`& ./deploy/gcp/upgrade_test.ps1`: **4 offline wrapper scenarios PASS**.
Docker/gcloud are simulated in these unit tests; they are not production apply.

Final exact-image Cloud Builds also passed:

- Build `4d66542a-6857-45a5-af9e-daf263f19ad1`: 67 Solidity files compiled and 32
  isolated container tests passed.
- Checkpoint `53b0220d-b032-4004-ae53-29690240d8ed`: old→final→old synthetic
  completed/waiting-human v7/v8/v9 fixtures.
- Journal `4162b3a3-a516-44b1-adef-733c1f20f556`: actual signerQueue, real ephemeral
  signatures and offline provider, old→final→old pending/queued recovery.
- Contracts `841849de-0c82-4c59-bfdf-0b5a2127b3c7`: 18 packaged artifacts exactly
  match; not on-chain bytecode/FHE validation.

## Final read-only preflight and independent backup evidence

`artifacts/release-candidate/final-preflight.log` records SHA verification of both
reviewed temporary tools and a successful final read-only plan. Production still
runs the old app/preview digest
`6e366881c7f17bb5a70c6bfd20ff6851f3c7b308b8cf97fdca95cc729a702e65`; app is healthy,
preview/Caddy are running, pending=false, queued=0, receipts=962. Expected mounts,
journal schema and the proposed approved-admin overlay hashes were accepted.
The target is the final `fd923d57…` digest. That temporary-tool preflight did not
install or apply anything. Subsequently `installed-tool-hashes.log` verified both
installed tools, and `installed-preflight.log` records the actual wrapper plan:
same old healthy image, 962 receipts, pending=false, queued=0 and same admin delta.
Only tool copies were installed; no app restart, image switch or maintainer apply.

Production was resized to c2d-standard-4 outside this release workflow before the
final check. The user confirmed the resize was intentional and no other changes
were active; the release workflow did not perform it.
Recheck actual resources and load behavior; an older e2-micro observation is no
longer the current machine specification.

`backup-final-verified.json` independently records backup
`20261218T071416Z-3fd8d99b`, 35 files, both local and downloaded-GCS restoration
verified, and original service healthy afterward. Archive SHA-256:
`51c6b485fb3642c418626c4fcf7201c1403ae07a75aefa5669aa323abae18a25`.
The read-only preflight's `backupRestorationVerified:false` does not negate this
separate evidence; preflight itself does not run backup restoration.

The isolated real Sepolia flow now passed: 30 moves / 31 frames, stake=paid=78,
privacy/replay verified; app journal has 75 receipts with pending=null and queued=0
(`staging-final-flow-status.log`, `staging-full-flow.log`). The runner printed PASS
but retained handles, so it was explicitly stopped after idle verification.
Docker stop exit 1 is not claimed as a clean runner exit 0.

Initial→FINAL→OLD→FINAL staging service switches passed with state hashes and
keeper nonce unchanged (`staging-switch-{final,old,restored}.log`). All eight public
projection hashes in `staging-public-{initial,final,old,restored}.json` match exactly.
The paid flow ran on the initial backend; the four reviewed changes to final are
UI-only. No second complete paid flow on final is claimed.

Browser artifacts in `staging-browser/` passed main-route smoke without recorded
errors and without desktop/mobile 390px overflow. Replay passed index 0→30 at 10×,
filters/perspective during Play, focus 220%, wheel 173%, Fit 100% and history
905→905. All 30 events were observed exactly once, with `maxEventsPerTick: 1`, not a multi-event batch
claim. The old UI loaded the completed results/replay during rollback. Independent
rollback review found no new material blocker for controlled release.

Manual MetaMask interaction, sustained concurrent load and real authentication
time-expiry remain documented untested coverage; they are not new approval gates.
A fresh verified snapshot and pending/queued check after stopping the actual
worker, the controlled production switch and HTTPS/assets/health smoke are the
remaining execution steps. No production switch is claimed by this document.
