# Final UI candidate on completed adaptive staging

This separate one-use helper upgrades the staging runtime from image `9130faf5454a688eb55c48c98be2a48f2c1f6dfae7b308586211edcb84629967` to the reviewed final UI candidate. The target digest is pinned to `96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf`; arbitrary image arguments are refused. No previous upgrade helper or production pin is changed by this preparation.

Default invocation is completely inert:

```sh
python3 /tmp/adaptive-staging-final-upgrade.py
```

After review, once the five acceptance runners are finished and all their locks are released, main may run on the staging VM only:

```sh
sudo python3 /tmp/adaptive-staging-final-upgrade.py --apply
```

Preconditions are deliberately different from the earlier paused-game upgrades:

- All five cases `gemini`, `crux`, `octans`, `gemini-guest`, `gemini-npc` have completed private checkpoints matching their public evidence files exactly.
- Evidence pins the staging deployment and expected20/35/60-round profiles with15/20/30 initial reserves, successful encrypted attack/reinforce/transfer, privacy, replay and settlement conservation; NPC evidence contains real NPC moves.
- The API exposes each accepted match as complete with matching frames, move count, profile and historical opening reserves. No games are active and no lobby remains open.
- The host actor/deploy/switch locks are available, no helper container or private JavaScript lock remains, actor payments are confirmed on-chain, both signer nonces are idle, and the keeper journal agrees with the chain.

The helper validates the exact old image, scope, command, user, environment, memory, loopback port and four bind mounts. Scoped registry credentials live temporarily under `/run`; packaged compiler-bundle file hashes must match between images. Hash probes have no network, no mounts/secrets and read-only filesystems.

Only the two public staging manifest `image` fields change. Their `contractBuildImage` remains the original `cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d`. All match secrets, acceptance credentials/payment intents, deploy identities and keeper journal files are preserved. Private file hashes and both nonces must remain unchanged before the first child start **and after healthy boot**, since all five cases are already complete.

The old9130 container is retained stopped as `ciphex-staging-adaptive-app-before-final-ui`. Evidence/original public manifest bytes are retained in `/var/lib/ciphex-staging/adaptive-final-ui-upgrade.json`0600. Before a child-start attempt, an error may restore exact manifest bytes and the old container only when state guards pass. After a child-start attempt, no automatic rollback or state rewind occurs; any failed health/hash/nonce check requires manual review.

This does not run browser QA or publish production. Main must inspect the final candidate in the browser after the helper succeeds. No remote action or transaction was executed by the helper author. Local validation:14 focused offline tests PASS; reviewed final digest is pinned.
