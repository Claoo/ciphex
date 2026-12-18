# Release preparation — 18 December 2026

> Preparation was followed by the authorized production rollout, now complete.
> [Production report](production-release-2026-12-18.md): fresh verified backup,
> all 8 registered matches preserved, HTTPS/browser/media checks passed.

## Completed production backup

User explicitly authorized remaining tests, rollback verification and a backup.
Only the existing app worker was briefly stopped; the proxy stayed running.
Pending and queued transactions were empty before the consistent snapshot.
The original image restarted healthy; the public domain returned HTTP 200.
No candidate deployment or production configuration change was made.

- Record: `20261218T062250Z-c02bb558`
- Files: 33 (match state, secrets and deployment configuration).
- Local encrypted copy: `/var/lib/ciphex/releases/20261218T062250Z-c02bb558.tar.gz.enc`
- GCS: `gs://claoo-ciphex-v7-ciphex-state-backups/releases/20261218T062250Z-c02bb558.tar.gz.enc`
- SHA256: `798e0025a0007b6ee545bec1a03b6678ed8d3a71bc298d06fdedc788c0867042`
- Local decrypt/restore verification: PASS.
- Independent GCS download, hash, decrypt and restore verification: PASS.
- Restored files were checked in an isolated temporary directory; no signer ran
  against restored state. Plaintext never left the VM.
- Evidence: `artifacts/release-candidate/backup-verified.json` and `backup-execution.log`.
- Tool SHA256: `5b34df81831bed2cb1ea7d22da418bdcf7e293fc58b2278abf9c3aaa2b3362d5`.
- 19 release tests passed, including backup-only success/failure/queued recovery.

This is a preparation backup. A new consistent snapshot is still required at the
actual switch if games have advanced. Never rewind game state independently of
confirmed chain transactions.

## In progress

Checkpoint rollback probe completed successfully in Cloud Build
`c758c57a-9c58-41f3-8070-0f7b092beef8`: exact old→candidate→old images,
three completed and three waiting-human fixtures for v7/v8/v9. Full public DTO
frames, privacy, configuration and unchanged disk contents passed all phases.
Evidence: `artifacts/release-candidate/checkpoint-rollback.json/.log`.
Fixtures are synthetic; this does not certify FHE or signed-transaction recovery.

- Exact old→candidate→old Docker checkpoint probe on disposable synthetic data,
  without network or production credentials. Distinct from the already passed
  empty-state cold-start checks.
- Isolated Sepolia staging preparation. User authorized funding from the sponsor;
  separate test execution identity avoids concurrent production signer use.
- Admin wallet is the requested maintenance operator. Resolve from the existing
  dashboard configuration and prepare a minimal Compose/env delta.

No separate staging VM or secret existed at inventory time: only `ciphex-v7-live`,
`ciphex-keeper-key` and `ciphex-backup-passphrase`. No secret values were returned.
Real FHE/payment/guest results are not yet claimed.

## Staging funding investigation

User authorized the sponsor to finance staging. Separate execution identity:
`0x92e1e8feeE37aD6875CB91D1130cADe725a1Ba08`; private key remains on VM only.
First 0.02 SepETH attempt reverted in block 12361111, transaction
`0x573ac7eb2565a5e1a1b5c81a1759e164f4d4cd092a9b51ac49cdc2623c42f23f`.
Receipt status0, gasUsed26000 matched the helper's incorrect fixed gas limit;
read-only RPC estimate subsequently returned207391. Recipient balance remained0,
journal had960receipts with no pending/queued, original app healthy.
The helper is being corrected to use live estimate plus margin and explicit
confirmed-revert retry; no successful funding is claimed yet. The initial backup
predates this receipt: never restore its old journal over newer chain activity.

Guarded retry subsequently succeeded after dynamic gas estimation (207391,
limit259239). Funding transaction:
`0xd835c511b2c3bf25809b879f3af45803ac10b50ccafcc2859741bdb2c4dee625`,
block12361134, 0.02 SepETH to the separate staging address. The original reverted
receipt is retained; v2 funding is idempotent and verifies the prior on-chain
revert before signing. Original app health check passed after restart.
Evidence: `artifacts/release-candidate/staging-funding-retry.log`.
Funding helper regression: 9 Node + 5 Python tests passed.

Live VM resource check: 969 MiB total, roughly384 MiB available at inspection;
FHE staging will use separate resources rather than compete with the live worker.

## Isolated staging and artifact comparison

Created `ciphex-staging-release` (e2-small, 2 GiB) in a dedicated VPC/subnet.
Only IAP SSH ingress is allowed; application ports have no public ingress.
Its service account can read the application registry and the new staging-key
secret only. It cannot access the production keeper. The VM auto-stops after
24 hours; persistent disk cleanup is a separate operation.

Candidate image is pulled by digest. No candidate worker or contract deployment
has run yet at this checkpoint. The staging identity has 0.02 SepETH.

Old/candidate artifact comparison passed for all 18 actual contract artifacts:
ABI, creation bytecode, runtime bytecode and link references are identical.
Build `2f86239a-9c3a-4638-be67-00fe27448eed`; evidence
`artifacts/release-candidate/contract-comparison-build.json` and
`contract-comparison.log`. The v9 factory role uses the actual `GameFactoryV8`
artifact; there is no separate `GameFactoryV9.sol` in either image.

On-chain library verification is separate and remains in progress. Initial
verification rejected Solidity via-IR self-address relocations; the observed
runtime contains `ADDRESS PUSH32 <own address> EQ`, rather than the older
`PUSH20 <own address> ADDRESS EQ` form. No metadata or arbitrary bytes may be
ignored. Reuse is permitted only after complete expected-byte comparison.

Prepared production operator address, as requested by the user:
`0x9A055E45b4Ea63A05B5092d78e613F6A881De36E` (existing admin configuration).
The optional maintainer overlay is not installed and the production image is
unchanged. A fresh backup is required after funding/journal changes and before
any eventual image/configuration switch.

Additional staging funding confirmed: 0.20 SepETH, block12361223, transaction
`0x2193860c8aaace412aa70945bbafb076cb561605cf2dc07df3a83cedbb0fa724`.
Funding label `release-tests-20261218` is idempotent and distinct from the initial
funding/revert retry. Total transferred to staging: 0.22 SepETH. Sponsor retained
approximately2.28 SepETH; original app restarted healthy. Evidence: `staging-topup.log`.

After correctly relocating Solidity via-IR library self-addresses, strict runtime
comparison still rejects RankEntry at byte3267 of3310, inside metadata. Existing
libraries will therefore NOT be reused for this test. Fresh candidate libraries
and contracts will be deployed only after a new bounded affordability quote.

## Fresh staging contracts and real flow

Fresh nine-contract deployment completed successfully, all receipts status1,
no pending/queued deployment transactions. Actual cost:
0.043990602795495606 SepETH. Evidence `staging-fresh-deploy.log` and
`staging-deployed-contracts.json`. Staging model/factory/checkout:

- RankArenaV9: `0x9a9467bbF4a8160778D5b32AF0b70a3e7cB1bF9D`
- GameFactoryV9 role: `0x039BCc29d5fCa027B626d6cabB35a09284f9180D`
- MatchCheckoutV8: `0x60973FC114cbf26fB500C87aeBCE2f78E9c58FF6`

Separate player `0xe32d867FCd1DD45CB0b5c1e7DBa21e9ab100dd0B` received
0.10 SepETH from the staging keeper and500 ZAMAMock from the existing faucet.
No additional production-sponsor transfer was made. Private actor keys remain
on the staging VM. Runtime binds127.0.0.1:18869 only and uses fresh app state,
fresh manifests and the pinned candidate image; no production state/key mounts.

Real wallet-maker/private-guest test is running in
`ranked-9e1e02713e5d163357cef165` (2humans,15rounds, legacyv9).
Exact78-token checkout confirmed in transaction
`0x8e0dd6e50e6e6281317e918645cff3ffb6032ded59363d13a3e686fe250ca091`;
quoted gas deposit0.0714565270152 SepETH. Setup/open and initial encrypted orders
from both independent sessions have succeeded. Settlement/replay are pending.

Support API integration passed8 checks against the actual candidate: operator
allow, anonymous/invalid-session/non-maintainer denial, report idempotency,
private access, unmatched recovery refusal and operator update. One staging-only
report remains closed as evidence. Actual auth time-expiry was not simulated;
no executable maintenance retry or on-chain support action was submitted.

## Signed journal rollback result

Cloud Build `16d9a5b0-ef21-4786-9ed3-50d1a9d71fc8` SUCCESS: exact old→candidate→old
images, actual signerQueue and ethers signatures with offline provider and
ephemeral keys. All17 phase checks passed, covering durable-before-broadcast,
timeout/restart, confirmed receipts without duplicate signatures, pending+queued
nonce continuity, corrupted hashes and nonce gaps. No network or production
data/keys were available inside these containers. Evidence `journal-build.json`
and `journal-rollback.log`. This complements the checkpoint and backup drills;
it is not a deliberate interruption of an actual Sepolia transaction.

## Updated preparation backup and maintainer preflight

Latest backup: `20261218T071416Z-3fd8d99b`,35files, including staging funding
identity and the latest production treasury journal (962receipts, no pending or
queued transactions at subsequent preflight).
Remote: `gs://claoo-ciphex-v7-ciphex-state-backups/releases/20261218T071416Z-3fd8d99b.tar.gz.enc`.
SHA256: `51c6b485fb3642c418626c4fcf7201c1403ae07a75aefa5669aa323abae18a25`.
Both local restore and independently downloaded GCS restore passed. Original
app/preview digests remain unchanged and healthy; public HTTPS endpoint returned200.
Evidence: `backup-final-verified.json`, `backup-final-preparation.log`.
This remains a preparation backup; actual rollout takes another consistent snapshot.

Read-only maintainer planning on the real installed overlay succeeded. Only the
approved admin literal would be added to app.environment; all other bytes remain.
Before hash `a402a396681593854a84484bf9cd0813eae17b38fe6f5914d1bc415ba63bd9f0`,
planned after hash `b9fe34c83e5024f43ff5b2976a761b91e683c78faf45d9ea94d00a3f54d689d2`.
Nothing installed/applied. Independent review subsequently identified missing-undo
compensation and stale remote metadata cases; fixes and regression tests are in
progress before freezing the release tooling.

Actual-image headless Chrome checked Home/Create/Matches/Archives/How to play/
Support/live Jury routes on desktop and390px mobile. All routes200, no horizontal
overflow, but three browser fallback favicon requests returned403. Landing also
overstated older-factory readiness on a v9-only server. Four UI-only files were
corrected; backend/contracts/build dependency inputs are unchanged.
New snapshot `candidate-a503aeef3cf2a2d5`, source SHA256
`a503aeef3cf2a2d5d59c40fff1b1a9ebc46da6cfab6beed50f3bbac2aecdd54a`,268files,
97,529,075bytes. Build `4d66542a-6857-45a5-af9e-daf263f19ad1` is in progress.
Do not treat the previous browser error run as zero-error validation.

## Final candidate and post-restart preflight

The final build completed successfully: `4d66542a-6857-45a5-af9e-daf263f19ad1`,
67 contracts compiled, 32 container checks passed. Immutable image:
`us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b`.
Only four HTML/landing files differ from the initial candidate; backend and
contract inputs are identical. The following probes were repeated against FINAL:

- Checkpoints old → final → old: build `53b0220d-b032-4004-ae53-29690240d8ed`, PASS.
- Signed journal old → final → old: build `4162b3a3-a516-44b1-adef-733c1f20f556`, 17 phase checks PASS.
- All 18 contract artifacts: build `841849de-0c82-4c59-bfdf-0b5a2127b3c7`, exact ABI/creation/runtime/link-reference match.

Evidence: `final-build`, `final-checkpoint`, `final-journal`, `final-contracts`
JSON/log files under `artifacts/release-candidate/`. Offline probes use synthetic
checkpoints and an offline transaction provider, not a second production signer.

Release tools are frozen after 42 orchestrator, 8 maintainer-helper and 4 wrapper
tests. SHA256: release.py `018a121fd9ff71e6e2a4a09087b3c244db295d3889e3c01145eb062e5185a95a`;
maintainer_config.py `e99ab59a8455d61f4ab7bcbb2585bc02f138a0593f2774be6db2fcbb78e03f64`.
Missing private undo fails closed; public metadata is uploaded before start and
after completion, with explicit pending/synced/failure state. These tools remain
temporary copies on the live VM; no final-image switch or maintainer patch applied.

An external session stopped/resized/restarted the live VM at 07:23–07:25 UTC.
It now reports c2d-standard-4 and boot time 07:25:53 UTC. Neither this release
task nor the synchronized video side chat performed that change. `/tmp` was
cleared; persistent backup records survived. The reviewed tool/helper were copied
again into a new private temporary directory and their hashes verified.
`final-preflight.log` confirms old app/preview digests unchanged, app healthy,
962 journal receipts, no pending/queued transactions and the same exact planned
admin config delta. This read-only preflight does not replace backup restore proof.

The user confirmed the live resize was intentional and no other changes remain
active. Real Sepolia integration then passed: 30 orders, 31 historical frames,
two independent wallet/guest sessions, actual encrypted inputs and confirmed
settlement. Stake78 tokens equals total payouts78 exactly. Public/live-seat
privacy and all replay projections passed. App journal:75 receipts, no pending
or queued transaction; app gas spent0.029806186032846265 SepETH (separate from
deployment cost). Evidence: `staging-final-flow-status.log` and
`staging-public-initial.json`. The flow process retained background handles after
printing PASS; it is being stopped explicitly after checking completed state and
the idle journal, before switching staging images. This is not a failed game.

## Completed staging rollback and browser acceptance

All three actual staging switches passed: INITIAL→FINAL→OLD→FINAL. Each switch
required completed settlement, an idle transaction journal, and exclusive access
to the staging state/key. Every persistent file hash and the keeper's latest/
pending nonce stayed unchanged. No production container/state was involved.
Evidence: `staging-switch-{final,old,restored}.log`. Exact hashes of configuration,
economy, identities, all31 historical frames and settlement compare equal across
images in `staging-public-{initial,final,old,restored}.json`.

The old production image opened the real match results and its original replay
UI in isolated Chrome (`staging-browser/old-replay.json`, PNG). The final image
passed Home/Create/Matches/Archives/How to play/Support/Jury route checks, with
no console/HTTP errors and no overflow on the tested390px mobile pages.
Replay browser evidence: index0→30,10×, perspective/filter changes while playing,
all30 move events exactly once, selection zoom220%, wheel173%, Fit100%, 2D/3D,
history scroll905→905. Evidence `staging-browser/{smoke,replay}.json` and screenshots.
No browser wallet extension was used; wallet signing/payment and guest claiming
were exercised through the real API by separate authorized staging identities.

### Release scope and remaining checks

The final candidate, backup, code-rollback procedure and representative real FHE
flow are prepared and verified. This is not a production deployment or a claim
of exhaustive acceptance. Remaining separate coverage: manual MetaMask prompts/
account switching, two-wallet/public-guest variations and reconnect races,
actual-chain withdrawal/maintenance retry edge cases, time-expired operator
authentication, concurrent-match load and low-end device profiling. Local
regressions cover several underlying policies, but do not replace those probes.

At actual rollout: recheck exclusive operator access and empty pending/queued
journal; install the two hash-verified tools; take a fresh consistent backup;
apply final image plus approved admin only; verify HTTPS/routing/assets and
existing matches on `ciphex-v7.duckdns.org`. If needed, use code rollback with
the NEWEST compatible state/journal, never restore this preparation snapshot over
subsequent confirmed chain activity. Adaptive Sepolia remains disabled.

Staging remains on FINAL, loopback-only, accessible through the existing IAP
tunnel/proxy at `http://127.0.0.1:18883/`. Its VM has a24-hour automatic stop;
disk, isolated identities and remaining test funds are retained for review.
Do not delete those keys or data before reconciling balances/evidence. No further
funding transfer or cleanup was performed. Artifact Registry read-only inspection
reported no cleanup policy for the ciphex repository; keep the old digest retained.

## Installed preparation tools; no application rollout

After the final rollback drill, both reviewed tools were installed under
`/opt/ciphex/deploy/gcp/` (helper0644 first, orchestrator0755, root-owned).
Installed SHA256 values match the frozen reviewed sources exactly; evidence
`installed-tool-hashes.log`. Running the real Windows wrapper WITHOUT `-Apply`
passed against those installed files: `installed-preflight.log`. Old app/preview
digests remain unchanged, app healthy, journal962 receipts/none pending/none queued;
maintainer configuration is only planned, not applied. No service restart was
needed for installing these scripts. This supersedes earlier temporary-only notes.

Machine-readable handoff: `artifacts/release-candidate/release-plan.json`.
Independent review found no new material blocker for this controlled release;
the explicitly untested coverage above remains untested. This is preparation,
not an approval bypass and not a production deployment claim.
