# Release compatibility and controlled-release evidence

> The candidate was subsequently deployed and checked in production. See
> [production report](production-release-2026-12-18.md). Evidence boundaries below
> remain valid; deployment is no longer a pending step.

Audit: 18 December 2026. **Preparation and the reviewed staging/rollback checks
have passed. Production image/configuration switching has not occurred in this
record.** The installed release tools are verified; execution steps and bounded
coverage are distinguished below. See `release-preparation-2026-12-18.md` for the
chronological backup/funding record.

## Exact old image and final candidate

The live app tag is `v7-3accb59-20261217203930`, but its image includes v9 source
not represented by Git HEAD `3accb59`. Rebuilding HEAD is not an adequate rollback
image. Preserve the old app/preview digest:
`sha256:6e366881c7f17bb5a70c6bfd20ff6851f3c7b308b8cf97fdca95cc729a702e65`.

Read-only inspection of actual old-image source confirmed RankArenaV9 and its
manifest/factory/provisioning, strict retreat, linked supply, hangar defence,
receipts/pending/queued journal handling and `npcMemory`. It did not find
`replaySchema` or `reconstructObserver`. Installed Compose originally contained
no `CIPHEX_MAINTAINERS` forwarding. Only source identifiers/public metadata were
returned; no environment dump, private key or player state was printed.

Final source snapshot: `candidate-a503aeef3cf2a2d5`, SHA-256
`a503aeef3cf2a2d5d59c40fff1b1a9ebc46da6cfab6beed50f3bbac2aecdd54a`.
Final app digest:
`sha256:fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b`.
The earlier `42906fc4…` candidate is superseded as the production target.

## Evidence and its limits

All named artifacts below are under `artifacts/release-candidate/`.

| Evidence | Result and boundary |
|---|---|
| `final-build.json` / `.log`, build `4d66542a-6857-45a5-af9e-daf263f19ad1` | SUCCESS: 67 Solidity files compiled and 32 isolated container tests passed |
| `final-checkpoint.json` / `.log`, build `53b0220d-b032-4004-ae53-29690240d8ed` | SUCCESS: actual old→final→old images read synthetic completed and waiting-human v7/v8/v9 checkpoints; persistent data and public privacy preserved; no chain transactions |
| `final-journal.json` / `.log`, build `4162b3a3-a516-44b1-adef-733c1f20f556` | SUCCESS: actual signerQueue, real ephemeral signatures, pending+queued restart, receipt recovery, timeout/rebroadcast, corruption/gap rejection, nonce continuity and idempotency; provider offline, no production key |
| `final-contracts.json` / `.log`, build `841849de-0c82-4c59-bfdf-0b5a2127b3c7` | SUCCESS: 18 packaged artifacts exactly match old image. Not on-chain runtime verification or FHE behavior evidence |
| `backup-final-verified.json` | Backup `20261218T071416Z-3fd8d99b`, 35 files; local and independently downloaded GCS restoration verified; original app healthy afterward |
| `staging-final-flow-status.log` / `staging-full-flow.log` | Real isolated Sepolia flow PASS: 30 moves/31 frames, stake=paid=78, privacy and replay/projections passed; app journal 75 receipts, pending=null, queued=0 |
| `staging-switch-{final,old,restored}.log` | Initial→FINAL→OLD→FINAL service switches passed; file hashes and keeper nonce unchanged at every switch |
| `staging-public-{initial,final,old,restored}.json` | All eight public hashes exactly equal across all four observations: identity/config/economy/match/users/accounts/frames/settlement |
| `staging-browser/smoke.json`, `replay.json`, `old-replay.json` | Main routes and desktop/mobile 390px smoke passed without recorded errors/overflow; final replay controls passed; old UI loaded completed results/replay |
| `installed-tool-hashes.log`, `installed-preflight.log` | Both reviewed tools installed and SHA-256 verified; actual wrapper read-only plan passed with final target/admin. Old app healthy, 962 receipts, pending=false, queued=0; no image/config switch |

The verified backup SHA-256 is
`51c6b485fb3642c418626c4fcf7201c1403ae07a75aefa5669aa323abae18a25`.
Preflight reports `backupRestorationVerified:false` because that read-only
operation does not run restoration. The separate backup record provides that
proof. A fresh stopped-worker snapshot is still required during release execution.

The real paid flow ran on the initial candidate backend. The final candidate has
four reviewed UI-file changes; a second paid match on final is not claimed.
Completed state and projections were checked across the actual service switches.
The runner printed PASS but retained handles and was explicitly stopped after
idle verification. Docker stop exit 1 is not represented as runner exit 0.

## State and contract compatibility boundaries

| Area | Behavior/evidence |
|---|---|
| Existing matches | `makeTable` uses each original config/model/address; absent ruleset remains legacy and v8 maps to RankArenaV7. Existing contracts are not retargeted |
| Journal | Both images preserve receipts/pending/queued. Final offline signed-journal recovery passed; live staging switch preserved nonce and file hashes |
| Lobby/config | Missing ruleset keeps legacy rounds/economy; adaptive requires explicit pinning. In-memory login sessions are not promised to survive restart |
| Replay | Candidate reconstructs v9 observer history and writes `replaySchema:2` when settling. Unknown historical values remain unknown; old-image completed replay loaded during the service rollback |
| Support data | `/matches/support-reports.json` is separate from match registration and must survive code rollback |
| NPC memory | Both versions store it; candidate tactics have added behavior/version rules. No hidden information or legal-order guarantee is inferred merely from file readability |
| Authentication | Wallet/guest keys remain in their persistent locations; reconnect/relogin remains distinct from preserving process-memory sessions |

Rollback retains the latest files and reconciles confirmed chain transactions.
Never restore a stale game/journal snapshot merely to return to the old image.

## Adaptive release remains local-only

`ranked/adaptive-deployment.mjs` requires chainId 31337. Adaptive registration is
opt-in through `CIPHEX_LOCAL_ADAPTIVE_MANIFEST` and depends on a local artifact
outside the production image. This image release ships UI/backend with existing
legacy v9 rules, not enabled adaptive Sepolia contracts. Public adaptive controls
remain gated. Enabling them requires separate reviewed deployment/packaging; do
not remove the chain check or point production at a local manifest.

## Release tooling and production preparation

Persistent mounts, journal location, project `ciphex`, Compose and systemd paths
match the actual installation. Python/Compose/gcloud/OpenSSL and required backup
upload/download were exercised; effective IAM role names were not queried or
expanded. Snapshots include config, state and prior app/preview/Caddy digests.
Only app is stopped; avoid any second writer or signer over the same state.

Production was resized to c2d-standard-4 outside this release workflow. The user
confirmed it was intentional and no other changes were active. The subsequent
preflight passed; this observation does not constitute a concurrent-load test.

Both tools are now installed under `/opt/ciphex/deploy/gcp/`, helper first:

- `release.py`: `018a121fd9ff71e6e2a4a09087b3c244db295d3889e3c01145eb062e5185a95a`
- `maintainer_config.py`: `e99ab59a8455d61f4ab7bcbb2585bc02f138a0593f2774be6db2fcbb78e03f64`

Installation changed only tool files, without app restart or configuration apply.
The approved optional admin is `0x9A055E45b4Ea63A05B5092d78e613F6A881De36E`.
Its read-only overlay plan passed; actual forwarding remains unapplied. The helper
adds only this literal after snapshot, preserves all other bytes and stores private
exact-byte undo. Missing undo or a hash mismatch fails closed. Public metadata
uploads exclude the undo content; local status stays pending until upload succeeds.
See `maintainer-release.md` and `release-operations.md`.

Tooling validation: 42 release tests, 8 maintainer tests and 4 offline wrapper
scenarios passed. Earlier focused source regression passed 9 tests. These have
different scopes and must not be presented as one exhaustive acceptance suite.

## Browser acceptance and remaining coverage

Final browser replay ran index 0→30 at 10× while filters/perspective changed during
Play. Focus zoom reached 220%, wheel zoom 173%, Fit 100%; history scroll remained
905→905. All 30 traversal events were observed exactly once, with
`maxEventsPerTick:1`; this browser run does not claim multi-event batching within
one animation tick. Routes had `errors:[]`, with no observed desktop/mobile 390px
overflow. Old-image UI loaded completed results/replay during rollback.

Independent rollback review found no new material blocker for controlled release.
Documented untested coverage includes manual MetaMask extension interaction,
sustained concurrent-match load on the resized VM, actual time-based operator
session expiry, a live retry race, and every map/command combination. The staging
support probe passed configured-operator, anonymous/invalid-session/non-maintainer
denial, private report access/idempotency and operator update. These limitations
are not new approval requests or newly invented release blockers.

Remaining execution steps: fresh preflight, post-stop pending/queued check, fresh
consistent snapshot, controlled image/admin configuration switch, metadata sync,
and production HTTPS/assets/health smoke at the same URL. Earlier idle counts and
backups do not replace these execution-time checks. Production switching is not
claimed by any of the preparation evidence above.

## Historical preflight

`preflight.json` captured the early 06:11:45 UTC read-only run with 959 receipts.
`final-preflight.log` subsequently checked the final candidate/admin plan using
temporary reviewed scripts; `installed-preflight.log` repeats it through the real
wrapper after verified tool installation, with 962 receipts. Historical counts
are not a reason to skip the mandatory post-stop journal check.
