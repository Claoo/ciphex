# Finished-match staging image switch

Preparation only. No production paths, containers, keys or journals are accepted.
Run only after the real FHE match and settlement have completed and the full-flow
container has exited. The only approved images are initial `42906fc4…`, old
`6e366881…`, and final `fd923d57…`; all are pinned full digests in the helper.

```sh
sudo python3 /opt/ciphex-staging-tools/switch-image.py --prefetch --image IMAGE_AT_REVIEWED_DIGEST --apply
sudo python3 /opt/ciphex-staging-tools/switch-image.py --image IMAGE_AT_REVIEWED_DIGEST
sudo env CIPHEX_STAGING_EXCLUSIVE=1 python3 /opt/ciphex-staging-tools/switch-image.py --image IMAGE_AT_REVIEWED_DIGEST --apply
```

`--prefetch` may run while the match is active: it only pulls an allowlisted image.
It uses the staging VM service account's registry-reader token from metadata,
passes it through stdin, and keeps Docker credentials in a private temporary
`/run` directory. Logout is attempted in `finally`; credentials are then removed.
No token or registry response is printed. The switch itself checks the local
image digest and never pulls during downtime.

The helper checks the actual lobby registry, all registered match checkpoints,
settlement presence, no orphan match state, idle treasury journal and absence of
other running containers mounting staging state/key. It requires the expected
staging identity, mounts, command and resource restrictions. It requires the
prefetched image, stops only `ciphex-staging-app`, then repeats completion and journal checks.

The original container is retained stopped under a unique `-previous-` name. The
replacement is created with the same environment and persistent mounts, loopback
18869, 1200 MB limit, read-only filesystem and restricted capabilities. Private
environment files exist only in a temporary `/run` directory; logs never include
environment or keys. Original state and keys are never restored or rewritten.

Before target start, failures rename/start the unchanged original container.
After any target start attempt, recovery is manual: inspect containers, journal,
checkpoint hashes and keeper nonce before proceeding. No automatic rollback or
state rewind occurs. A failed Docker create may leave a stopped container; if a
name collision prevents automatic fallback, reconcile that exact staging
container manually, preserving volumes and journals.

After HTTP startup the helper waits 30 seconds, checks latest/pending keeper nonce
is unchanged, and checks all checkpoint/key/journal hashes are unchanged. This is
boot evidence, not a complete replay/UI test: separately inspect the completed
match and replay through the guarded browser proxy and repeat the nonce check.
Private `switch-*.json` files contain checkpoint hashes and container identities;
do not publish private state directories. A concise success result has no keys.

Suggested sequence: initial candidate → final candidate → exact old release →
final candidate, verifying completed replay and nonce after each step. Never run
two containers with the same keeper and writable match state simultaneously.

Unit tests cover finished/pending guards, strict images, flow-container exclusion,
mount/port construction, pre-start fallback and post-start refusal to rewind.
No remote switch has been performed by the author of this helper.
