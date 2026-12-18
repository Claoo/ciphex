# Fresh adaptive Sepolia release helpers

Scope: fresh adaptive ten-contract deployment, real Sepolia acceptance and explicit registry activation. These helpers never publish the application or retire old games. They preserve the old library/model/factory state and never borrow a legacy library address. No helper here has been executed on a chain by its author.

## Candidate build

After Hardhat compile:

```sh
node tools/adaptive-release/export-artifacts.mjs ranked/artifacts/contracts ranked/artifacts/adaptive-release-artifacts.json
```

Package that JSON as `/runner/ranked/compiled/adaptive-release-artifacts.json`, together with `ranked/adaptive-runtime.mjs`. Exporter consumes compiler build-info, including immutable names and library self-address relocations. Runtime verification compares every byte, including metadata, for all ten contracts and both factory-created implementations. There is no metadata exception.

## Deployment configuration

Mount this directory at `/runner/tools/adaptive-release`; mount a new private directory at `/adaptive` (owner UID1000,0700). Keep old staging match archives and journal intact. `/adaptive/config.json` is public configuration, with this shape (addresses and digest below are placeholders):

```json
{
  "schema":1,"scope":"staging","chainId":11155111,
  "deploymentId":"adaptive-staging-20261218",
  "keeper":"0x...","token":"0x...","backing":"0x...",
  "topologyHash":"<candidate topologyCatalog.hash>",
  "image":"<registry/image>@sha256:<exact candidate digest>",
  "caps":{"total":"0.20","perTransaction":"0.05","reserve":"0.001"}
}
```

Caps are explicit review values, not an assurance the deployment fits. Dry-run prints each gas estimate, fee ceiling, remaining worst-case total, signer balance and affordability. The graph contains seven libraries (including TopologyCatalog), adaptive model, GameFactoryV8 and checkout. Gas margin is25%, or15% above13.4M estimate; reviewed large-contract ceiling30M, other transactions16,777,216. Factory estimate uses a read-only RPC state override for the predicted model's code.length check. A provider without this capability fails before sending anything.

```sh
node /runner/tools/adaptive-release/deploy.mjs
```

Dry-run reads no private key, does not open a signer and writes no checkpoint. Set `ADAPTIVE_JOURNAL_DIR` to the actual existing journal for this keeper; **never start an empty journal for a reused production/staging signer**. The latest on-chain nonce must agree with the journal. Config scope `production` requires an explicit journal path. `SOLO_KEEPER_FILE` is used only for apply/reconcile. RPC and key contents are never printed.

Before apply the orchestrator must stop every process using that keeper, reconcile pending/queued transactions using its owning workflow, hold the host release lock, and write `/adaptive/exclusive.json`:

```json
{"deploymentId":"adaptive-staging-20261218","image":"<same immutable image>","keeper":"<same public keeper>","chainId":11155111,"workersStopped":true,"at":1234567890000}
```

`at` is current epoch milliseconds, valid30minutes. This explicit attestation does not itself stop workers. Helper takes its own exclusive lock too. A stale lock after process termination is retained; inspect process/journal before deliberately removing it. Main owns stop/resume orchestration.

```sh
CIPHEX_ADAPTIVE_EXCLUSIVE=1 node /runner/tools/adaptive-release/deploy.mjs --apply
```

Whole-graph affordability is checked before the first signature. Each actual send is reestimated and guarded against per-transaction/total caps and reserve. Actual signerQueue persists signed bytes before broadcast. `/adaptive/deployment.json` checkpoints confirmed addresses only after creation-input and runtime verification. An interrupted manifest save recovers from confirmed sender receipts. Pending transactions require explicit reconciliation; reverted deployment labels fail closed and need a reviewed new deployment identity. Never remove the journal to retry.

```sh
CIPHEX_ADAPTIVE_EXCLUSIVE=1 node /runner/tools/adaptive-release/deploy.mjs --reconcile
```

Reconciliation only accepts pending labels of this deployment. It may rebroadcast the exact persisted transaction; it never creates a new deployment transaction. Review the dry-run again afterwards.

The final `/adaptive/manifest.json` has schema1, chain11155111, ruleset `ranked-v9-adaptive-1`, deploymentId, topologyHash, image, bundleHash, keeper/token/backing, model/factory/checkout, all seven library addresses and flat codeHashes. Before this file is emitted, exact runtimes and all21 on-chain reserve profiles are verified. No legacy manifest is overwritten. Activation variables are `CIPHEX_ADAPTIVE_MANIFEST=<absolute path>` and `CIPHEX_ADAPTIVE_DEPLOYMENT=<explicit id>`; main reviews and configures them. A local31337 manifest is not online proof.

## Evidence and limits

Local tests use injected offline provider/ledger, no keys/RPC. Actual chain deployment and acceptance require separate operator executions. Existing legacy Sepolia flow and local FHE mocks are not adaptive online acceptance evidence. Apply uses the exact candidate compiled bundle. Production should use a separate deploymentId and the production sponsor's existing journal with one exclusive signer, after fresh backup. Staging and production addresses differ; each manifest is verified independently.

## Real API acceptance (five isolated cases)

The runner is available at `acceptance.mjs`. It defaults to a preparation summary and performs no RPC, signing or filesystem writes without `--apply`.

Cases:

| Case | Seats | Mode | Rounds | Reserve | Control |
| --- | ---: | --- | ---: | ---: | --- |
| gemini |2|blitz|20|15|maker plus one test wallet|
| crux |4|standard|35|20|maker plus three test wallets|
| octans |8|campaign|60|30|maker plus seven test wallets|
| gemini-guest |2|blitz|20|15|maker plus one guest link|
| gemini-npc |2|blitz|20|15|maker plus one real server NPC|

Each tier uses an independently paid match, native payment receipt and private checkpoint. Additional test wallets need signatures only; the maker pays the whole stake. The guest case keeps the real restriction that guests cannot withdraw; the maker withdraws with a fresh owner authorization. The NPC case runs the actual server decision pipeline and requires at least one confirmed NPC move. All cases perform real encrypted attack, reinforcement and transfer, followed by controlled owner-signed test withdrawal. Results derive `endedEarly` from the final slot against `initialSlot + rounds * seats`. Guests may continue passing to the round cap; this verifies completion, not sustained full-round combat load. Earlier raw evidence used a constant early flag; the final staging report preserves that legacy value separately and derives authoritative termination from the completed public replay.

Mount the separate funded actor key at `/adaptive/actor`0600. It must differ from the keeper. Do not copy or print it. `/adaptive/acceptance-config.json` must pin the reviewed manifest and explicit per-case spending caps:

```json
{
 "schema":1,"chainId":11155111,"deploymentId":"adaptive-staging-20261218",
 "allowEarlyWithdrawal":true,
 "caps":{"paymentValue":"0.12","gasFeePerTransaction":"0.003","totalCommitted":"0.13","actorReserve":"0.0001"}
}
```

These are example limits, not guaranteed sufficient funds. Checkout gas quotes for larger boards can exceed them. The runner stops before signing an over-cap payment; never automatically increase a cap or refill a wallet. Main reviews actual quotes and funding. `totalCommitted` applies separately to each case's durable transaction journal; review the sum across all five cases too.

```sh
node /runner/tools/adaptive-release/acceptance.mjs --case=gemini
CIPHEX_ADAPTIVE_ACCEPTANCE=1 STAGING_API_URL=http://127.0.0.1:18869/api node /runner/tools/adaptive-release/acceptance.mjs --case=gemini --apply
```

Run sequentially for `crux`, `octans`, `gemini-guest`, `gemini-npc`. The API endpoint must be loopback. A shared exclusive actor lock prevents concurrent cases in this directory. The live keeper worker must run during gameplay; the actor is a different signer. Each case persists signed payment bytes before broadcast and refuses a different intent, lower budget, nonce drift or modified actor identity. Do not delete `acceptance-<case>.json` to retry; it contains private keys, signed bytes and join/session grants. Evidence-only files are `acceptance-<case>-evidence.json` and contain no private key, raw signed transaction, login ticket or invitation token.

Acceptance verifies `adaptiveReady:true`, explicit ruleset/deployment/bundle, advertised effective profile, per-map CDTD topology pins, actual factory creation calldata rounds/readers, clone model, on-chain ruleset and reserve function, decrypted initial reserves for each controlled seat, and historical initial reserves for all seats. It queries Sepolia FHE ACL permissions at the open block: own reader allowed, another reader denied for each encrypted reserve. It exercises real Zama encrypted inputs, checks public/seat API privacy, exact encrypted order result bits, source/target/reserve arithmetic, settlement conservation including earlier withdrawals, and numeric replay projections for every frame/cell/perspective. Replay begins at0 and progresses to the end at10x while filters/perspective can change. No browser/MetaMask claim is implied by these API tests.

The shared runtime verifier and exporter remain frozen for the candidate build. Subsequent helper hardening added orphan checkpoint rejection and bounded reconcile checks without changing compiled bundle content or runtime verification. Local validation at this preparation point:20 offline tests PASS; exporter12-artifact PASS; deployment and acceptance syntax checks PASS. These are preparation proofs, not evidence that Sepolia acceptance has already run.

### Optional fixed mock-backing shortfall

Set `mintTestBacking:true` in `acceptance-config.json` only when reviewed test-token minting is intended. This permits `mint(actor, shortfall)` exclusively on Sepolia backing token `0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4`, with verified18decimals, zero native value and at most1,000mocktokens. Shortfall equals the accepted quote's backing stake minus the actor's current token balance. Existing sufficient balance triggers no mint.

The exact stake, previous balance, recipient and mint amount are persisted before signing. ActorJournal label `mint` applies the same per-transaction gas, total committed and reserve caps as approval/payment. A retry reconciles that exact mint instead of minting again; changing the quote, address, amount or opt-in fails closed. An unsigned saved intent whose balance changes externally is stopped for review. No native transfer or external funding is added. Successful evidence includes only mint transaction hash and amount, never signed bytes or keys.

After this addition:25 offline tests PASS; acceptance syntax PASS. The actual API quotes and Sepolia test executions remain the main operator's evidence, not inferred from these local tests.
