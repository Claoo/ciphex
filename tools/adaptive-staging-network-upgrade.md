# Staging seed-phase network-ceiling upgrade

This separate one-use helper preserves the previous `adaptive-staging-gas-upgrade.py` and its saved container/evidence. It accepts old runtime image `81b1302af4891fbf2f678dd5a9574e221510cfdabf801a0092c21594ef9b5198`. The target is pinned to `9130faf5454a688eb55c48c98be2a48f2c1f6dfae7b308586211edcb84629967`; arbitrary image arguments are refused.

Default is inert. After review, main can upload/run on the staging VM only:

```sh
python3 /tmp/adaptive-staging-network-upgrade.py
sudo python3 /tmp/adaptive-staging-network-upgrade.py --apply
```

The existing Octans acceptance runner must first reach its natural setup deadline and release the shared actor lock. No runner is force-stopped and no lock/checkpoint is deleted.

Inherited safeguards remain: exact old container scope, mounts, environment, port and resources; shared actor/deploy/switch locks; no other active signer/state container; confirmed actor payments; idle keeper journal and both on-chain nonces; scoped temporary registry credentials; identical packaged compiler-bundle file hashes; complete private-state hashes before first child start; original container retained stopped; automatic metadata/container restoration only before a child-start attempt.

Additional seed-phase gates require exactly one active Octans8/60 game paused at `seed 0` by a gas-limit check, no actor orders or on-chain acceptance phase already recorded, exactly one confirmed create journal receipt, and the same confirmed receipt on Sepolia with keeper sender and actual manifest factory recipient. Any already-recorded seed0 transaction is refused: this operation is for an unsigned preflight pause, not a transaction retry.

Only both public staging manifests receive the new runtime `image`. Their `contractBuildImage` must already be and remain **the original** `cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d`; it is never changed to81b130. Deploy config/checkpoint identities, match secrets, payment state, acceptance sessions and treasury journal are preserved.

The previous81b130 container is retained as `ciphex-staging-adaptive-app-before-network-ceiling`; progress and original public manifest bytes are retained in `/var/lib/ciphex-staging/adaptive-network-ceiling-upgrade.json`0600. The earlier savedcd4733 container/evidence are untouched. Once the new worker starts, paid seed/setup transactions may progress; the helper does not rewind state or automatically restore the earlier image afterward.

After healthy startup, resume the same incomplete Octans acceptance case using the reviewed new image. This helper does not itself finish that case, prove the remaining tests, or activate production. There were no remote operations by this helper's author. Local validation with the reviewed target digest pinned:13 offline tests PASS.
