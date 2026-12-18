# Synthetic checkpoint old → candidate → old probe

`tools/release-checkpoint-probe.mjs` and `deploy/gcp/checkpoint-smoke.json` run the
actual servers sequentially against disposable synthetic storage. No production
data, credentials, wallet, RPC or chain is available; Docker uses `--network none`.
The three dummy private keys are explicitly public scalar test values 1, 2 and 3.
They are only reader placeholders required by checkpoint parsing, never funded.

Upload ONLY the probe script at the source workspace root. Set `_OLD_IMAGE` and
`_IMAGE` to the recorded exact registry digests. Both state directories are created
inside that disposable build workspace, never on the production VM.

Coverage: legacy v7/v8/v9 completed and waiting-human checkpoints, real server
startup/resume, list/view, public privacy for active games, original config/owners/
result preserved and no persisted-data changes caused by boot/view. The candidate
phase constructs the new replaySchema2 observer representation using its actual
reconstructObserver function. The final old-image phase must read those additions
without losing them. The support report file is also retained.

Limits: synthetic storage fixtures intentionally model parsing states, not full
legal on-chain match histories. This is NOT a settlement execution, FHE proof,
signed pending/queued transaction replay, wallet/guest login or live checkpoint
recovery test. Passing does not by itself authorize `--compatible-state` for every
live checkpoint. Real encrypted backups and state inventory checks remain separate.

Initial execution is delegated to the parent; syntax check alone is not PASS.
