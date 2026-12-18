# Ranked gas funding: sponsor balance

Initial implementation report, 18 December 2026. Current release activation
evidence is tracked in `full-release-correction-2026-12-18.md`; this historical
report alone does not establish that the originally reported match resumed.

## Behavior

Ranked matches no longer have a fixed wei spending ceiling derived from the
gas price at admission. `gasWei` remains the historical quote or maker gas
prepayment; it is not an execution allowance. No update of existing room files,
receipts or contract storage is needed.

Before each new signature, the shared signer reads the current native-coin
balance and fee estimate. It checks:

```
new gas limit × maxFeePerGas + all signed pending maximum costs ≤ sponsor balance
```

Confirmed fees are already reflected in that balance and are not subtracted a
second time. All matches use the same serialized nonce assignment and pending
reservations. When the wallet cannot cover this maximum exposure, nothing new
is signed. The match retains its state, reports that the sponsor needs SepETH,
and retries every 30 seconds; funding the wallet allows the same operation to
continue without resubmitting an already confirmed operation.

Registered Ranked jobs use a fresh latest block's gas limit as the technical
ceiling. The estimate margin is preserved when it fits, otherwise only the
margin is capped at the block limit. An estimate above that limit, or missing
or invalid block data, prevents signing. Block number/hash/limit are persisted
in the preflight journal. This is not a guarantee against stricter RPC/network
transaction restrictions; such errors remain explicit.

This policy is selected only by the treasury coordinator, never by order/API
input. Contract-revert handling, bounded publication retries, duplicate
protection, registered/retired-job guards and nonce checks remain.
Standalone/deployment tools can still choose an explicit spending budget;
they retain their reviewed fixed technical ceilings. The Ranked coordinator
explicitly uses `budget: null, networkGasCeiling: true`.

The earlier fixed 16,777,216 ceiling blocked eight-seat initialization even
with adequate funds. Real Octans creation confirmed with a larger transaction
limit; the first seed exposed the same issue. The coherent network policy
supersedes the temporary factory-selector exception. Focused offline signer,
funding and capacity regressions: **13 PASS**. Real Octans continuation remains
tracked separately in the release evidence.

## Admission and payment

The full-match gas estimate is retained for new-lobby affordability checks and
maker prepayments. New sponsored/player-funded lobbies still need enough
currently available funds for the forecast; slots and backing-token checks
remain. The forecast never stops an ongoing match. Maker checkout adds the
quoted prepayment before launch, with the exact existing payment verification.

The former 0.002 SepETH per-match ceiling and 0.005 SepETH global pool ceiling
are removed. `CIPHEX_MAX_GAS_ETH` no longer controls Ranked execution. Compose
and the deployment script no longer emit it. The script accepts the old
`-MaxGasEth` argument solely for command-line compatibility and ignores it.
The 16-digit admission-input restriction was replaced with uint256 validation.

New lobby/signature text calls the amount an estimate, not a maximum allowance.
Refresh any outstanding unsigned lobby quote after upgrading the server.

## Regression evidence

The reported `ranked-81f480ebfdd4433810aa7d99` Lyra configuration yields a quote
of 33,182,400,000 wei at 31 wei/gas. Offline regression fixtures preserve that
quote, model 19.9 Gwei already spent, and price the next signature at
5,000,000 gas × 7,001 wei maximum fee. It is allowed with a 1 SepETH wallet even
though the old match quote and the old global cap have been exceeded.

`arena/signer-gas.test.mjs` executes the real signerQueue, real ethers signing
and disk journal with an ephemeral test key and an offline provider. It verifies
the unchanged legacy quote, confirmed-operation deduplication, insufficient
balance before signing, refill/retry, and two concurrent matches reserving their
combined maximum costs. FHE imports are stubbed to throw if used; no online RPC,
real wallet or blockchain transaction is involved.

```powershell
node --experimental-vm-modules --import ./tools/backend-register.mjs --test arena/gas-policy.test.mjs arena/signer-gas.test.mjs ranked/*.test.mjs
```

Result: **119 passed, 0 failed**. Log:
`artifacts/backend-implementation/gas-policy-tests.log`.

## Applying to the reported live match

The server running that match must receive this code and restart normally while
preserving `/matches` and `/secrets`. Normal startup restores its confirmed
journal, pending transactions and match state; it then retries the next
unconfirmed operation using the new balance check. Do not edit the quote,
discard the journal, reset the match, or resubmit move 40 manually.

Actual recovery must be verified on that server: confirm act 41 and its
publication, continuity of the nonce/receipt journal, and no new budget pause.
That deployment and online verification have not been performed in this task.
