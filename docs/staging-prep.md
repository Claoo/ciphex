# Isolated Sepolia staging preparation

## Current preparation update

Latest decision: strict remote comparison rejected RankEntry at byte 3267 of 3310
(metadata). Metadata is not ignored. The selected path is **fresh deployment of
all nine contracts**, with explicit total gas budget **0.20 SepETH**, per-transaction
cap 0.05, reserve 0.001 and the same 15% large-contract margin. All nine are quoted
before signing; apply remains conditional on affordability. Verified reuse remains
available in code but must not be enabled for this mismatching inventory.

Funding now supports an explicit `--funding-id=release-tests-20261218` for a
separate deterministic top-up, capped at 0.20 SepETH. Without that option the
original 0.05 cap and v1 idempotence remain. Funding IDs cannot combine with
reverted retries; repeated successful IDs never pay twice. No automatic refill.
Sponsor reserve 0.05 and transfer-gas cost cap 0.001 remain unchanged.

Optional **byte-exact library reuse** now exists. `verify-libraries.mjs` reads
`/staging/library-addresses.json` (addresses or `{addresses:{...}}`), compares all
six live library runtimes with the candidate artifacts, and writes the public
`verified-libraries.json` only if all pass. It substitutes only declared runtime
link references and exact Solidity self-check patterns at decoded opcode boundaries:
PUSH20 + 20 zero bytes + ADDRESS/EQ (`73…3014`), or via-IR ADDRESS + PUSH32 +
32 zero bytes + EQ (`307f…14`). Via-IR substitutes only the low 20 bytes and retains
the high 12 zeros. Scanning stops at Solidity's opcode-boundary INVALID separator
or the CBOR metadata boundary; pushed data, appended constants and metadata are
never searched for relocations, but remain fully byte-compared. Actual self
address must match the configured address. Every other byte, including metadata,
must match; immutables, unresolved placeholders and unknown/missing links fail.
Real local compiler artifacts produce self slots [19] for five libraries and [62]
for RankAwardsV9. Seven verifier tests cover these via-IR patterns and exclusions.

Set `reuseVerifiedLibraries:true` in staging config to deploy only the new model,
factory and checkout. Deployment revalidates the full runtime again; a stored hash
alone is insufficient. Default remains fresh libraries. Nothing activates adaptive.

Deployment caps are now 0.20 SepETH total and 0.05 per transaction, with 0.001
retained for runtime. Large deployment margin is 15%, consistent with signerQueue;
the 25,316,232 model estimate produces a 29,113,667 limit below the 30M ceiling.
The full quote is still checked before the first transaction. **22 Node helper
tests and 5 Python orchestration tests pass**; no new chain operation was performed
by the helper implementation task.

User authorized sponsor-funded testing and the existing admin as maintenance
operator. These scripts are prepared locally; no remote execution or transfer was
performed by this task. Review before execution. They do not deploy the candidate.

## Funding helper

Copy only `tools/staging-prep/fund.mjs` and `run.py` into a root-owned temporary VM
directory. Invoke `run.py` using the already reviewed VM copy of `release.py`:

```text
sudo python3 /tmp/ciphex-staging-prep/run.py --release-tool /tmp/ciphex-backup-prep-20261218.py --amount 0.02
```

Default dry-run generates a separate random test key **on the VM only**, using
exclusive creation and file mode 0600. It is persisted under
`/var/lib/ciphex/secrets/staging/keeper`, a 0700 directory included in subsequent
normal secrets backups. It never replaces an existing key or logs it. Only public
addresses, balances and an upper gas-cost estimate are printed. Initial creation
is a local file mutation; dry-run means no blockchain transfer, not zero writes.

The requested amount is bounded to `(0, 0.05]` SepETH, defaults to 0.02, and leaves
at least 0.05 SepETH on the sponsor after maximum transfer gas. Main must review
the actual dry-run and staging cost before running the same command with `--apply`.
These are conservative preparation limits, not estimates of total FHE test cost.

Apply acquires the release lock, records the actual baseline, stops only app and
verifies both pending and queued are empty. A one-off container uses the original
image/environment and the existing sponsor journal. The native transfer is signed
and persisted as the normal `pending {label,hash,raw,preflight}` **before** broadcast.
Receipt fields match the existing `signerQueue` schema. On process interruption,
the original worker can reconcile that transaction. Never erase/recreate this
journal or send a second transfer to resolve a timeout.

The deterministic label is `staging-fund:<recipient>:v1`. Repeating after a receipt
does not pay again. Pending raw transactions are checked against recipient, chain
and amount before rebroadcast. The original app is started in `finally` and its
original image health is checked. No image/config switch is performed.

Nine injected-provider Node tests and five Python orchestration tests pass: dry-run
does not sign/write/broadcast; receipt idempotency; persist-before-broadcast;
timeout/retry without signing again; bad raw hash/sender/recipient/nonce rejection;
fee and nonce caps; original-worker restart after partial stop/funding failure;
restart errors are not reported as success. Transfer gas is capped at 0.001 SepETH.
An actual funded run and real interrupted/retry integration test have **not** been
executed. The wrapper must remain the only execution path
for `fund.mjs --apply`; its environment marker alone is not an inter-process lock.

### Observed funding failure and correction

The first execution performed by main reverted with status 0, hash
`0x573ac7eb2565a5e1a1b5c81a1759e164f4d4cd092a9b51ac49cdc2623c42f23f`,
nonce 969, block 12361111. Gas used reached the original hardcoded limit 26,000;
the actual RPC estimate for this transfer was 207,391. No 0.02 SepETH principal
arrived; the failed transaction consumed gas and remains in the journal.

The helper now estimates the actual transfer and adds 25% (207,391 → 259,239),
while retaining a 500,000 technical ceiling and the 0.001 SepETH gas-cost cap.
It never silently retries a reverted funding transaction. The operator must supply
`--retry-reverted=<original hash>`; both journal and chain must confirm status 0,
sender/recipient/value/chain must match, and the retry uses a distinct deterministic
v2 label. The original receipt is preserved. A confirmed v2 success cannot be paid
again. Diagnostics reveal only safe public facts, never keys or signed raw data.

## Fresh contract deployment after funding

`deploy.mjs` now deploys fresh RankEntry, RankBoardV9, RankSecretsV9, SettlementV9,
RankCombatV9, RankAwardsV9, RankArenaV9, GameFactoryV8 (named GameFactoryV9 in the
manifest), and MatchCheckoutV8. It does not reuse production libraries or read
production manifests. This is legacy v9 staging, not adaptive activation.

Upload only deploy.mjs and deploy-model.mjs. Run them in the exact candidate image
on isolated staging infrastructure, with `/staging` mounted privately and
`SOLO_KEEPER_FILE=/staging/keeper`. The script rejects detectable production key,
lobby or treasury mounts. Do not mount the live `/matches`, `/secrets`, or keeper.

Configuration `/staging/config.json` contains public token addresses only:

```json
{"schema":1,"chainId":11155111,"backing":"0x...","wrapper":"0x..."}
```

The script derives library dependency order from candidate artifact linkReferences,
adds the model dependency for the factory, predicts fresh addresses using the
staging nonce, and estimates every pending deployment. Factory estimation needs
an RPC read-only state override at the predicted model address (`code:0x00`) to
satisfy its code.length check. No state override is persisted. An unsupported RPC
fails before any transaction; it must not be interpreted as a complete quote.

Before `--apply` signs anything, the full projected upper gas cost must fit the
0.10 SepETH total budget, the 0.05 per-transaction cap, and actual balance with
0.001 SepETH retained. Dry-run prints this affordability result and estimated gas
per contract. These caps can make an underfunded run refuse before its first tx;
they are not a claim that the full deployment always fits 0.02 SepETH.

Apply uses the staging signerQueue journal `/staging/transactions.json`; its labels
use `v9:deploy <contract>` so existing technical large-contract ceilings apply.
The staging manifest `/staging/deployment.json` has kind `fresh-v9-staging-v1`.
Confirmed creations are validated against expected candidate creation input,
staging sender, receipt/address and deployed code. A receipt persisted before its
manifest can be recovered; changed artifacts/configuration cannot silently reuse
old labels. Pending staging transactions must be reconciled before planning.

Six injected-provider/ledger tests pass for linking, topology, constructors,
idempotence, keeper mismatch, creation-input mismatch, budget caps and
receipt-before-manifest recovery. CLI syntax passes. Actual deployment, RPC
state-override support and real FHE operation remain to be tested by main.

Wallet test actors must differ from the staging keeper. Fund their gas/mock tokens
before starting the staging worker, using the staging keeper's own journal, then
let the worker alone control its keeper nonce. Actors sign checkout/auth commands
with their separate keys. Guest keys remain browser identities, not a second keeper.
## Existing admin identity

The dashboard sources use `CIPHEX_ADMIN`, otherwise the existing default
`0x9A055E45b4Ea63A05B5092d78e613F6A881De36E`. Main should inspect only that public
configuration value (not a full environment dump) before assigning it to
`CIPHEX_MAINTAINERS`. No default-address grant is performed by these scripts.
