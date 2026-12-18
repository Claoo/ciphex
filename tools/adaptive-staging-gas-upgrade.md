# Staging-only Octans gas-ceiling upgrade

Reviewed source image: `cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d`.
Reviewed child image: `81b1302af4891fbf2f678dd5a9574e221510cfdabf801a0092c21594ef9b5198`.
Both use repository `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app` and immutable SHA256 references. Only these exact old/new identities are accepted. Contracts and compiler bundle remain unchanged; the helper compares the packaged bundle file hash independently before stopping anything.

Default is inert (no Docker, HTTP/RPC, key access, lock or filesystem mutation):

```sh
python3 /tmp/adaptive-staging-gas-upgrade.py
```

Operator execution on the staging VM only, after the acceptance runner has exited naturally and released its lock:

```sh
sudo python3 /tmp/adaptive-staging-gas-upgrade.py --apply
```

The helper acquires the same acceptance lock plus staging deployment/switch locks. It refuses an existing acceptance/deployer container, private JavaScript lock, pending keeper journal, actor payment not confirmed on-chain, pending actor/keeper nonce, or unexpected live staging process. It validates the exact old container scope, command, user, known environment, memory, loopback port and all four bind mounts. The only active game must be Octans8/60 at a gas-limit pause before its create transaction, matching the private acceptance checkpoint. It never prints key contents, environment values or signed bytes.

Registry authentication uses a temporary `/run` Docker credential directory and the VM's service-account token via stdin; logout/cleanup follow the pull. No permanent registry credentials are written. A prefetch failure leaves the old app running.

After stopping the idle old worker, the helper hashes all preserved adaptive matches, secrets, deployment/acceptance checkpoints and the authoritative keeper treasury journal. It updates **only** these public manifests:

- `/var/lib/ciphex-staging/adaptive/manifest.json`
- `/var/lib/ciphex-staging/adaptive-secrets/ranked-v9-adaptive-deployment.json`

Their runtime `image` becomes the child digest and `contractBuildImage` retains the source digest. Deployment `config.json` and `deployment.json` identities are unchanged. The old container is renamed `ciphex-staging-adaptive-app-before-gas-81b1302af489` and retained stopped. The child uses the identical environment and state/keeper mounts. Every preserved hash and signer nonce is checked again before the first child start.

Before any child-start attempt, a failure can restore exact original manifest bytes and the old container only if state and journal guards still pass. Once child start has been attempted, there is **no automatic rollback**: the resumed worker may sign the already-paid Octans creation. Its state and nonce are allowed to advance. Health failure leaves explicit manual-review status and retains the old stopped container; no private data is rewound or erased.

Local evidence is `/var/lib/ciphex-staging/adaptive-gas-upgrade-81b1302af489.json`0600. It contains hashes, public manifest backups and progress status, not private state contents. Re-execution after an existing record/container is intentionally refused for review. The helper does not remove a stale acceptance lock or force-stop a runner.

After healthy startup, resume the **existing** incomplete Octans acceptance case using the child image. Do not start a new case or delete its paid checkout state. Gemini and Crux evidence remain untouched. This helper does not publish production or validate the resumed Octans match; main must collect that evidence separately.

Validation here:9 offline tests PASS, including idle/lock refusal, wrong image/mount refusal, compiler-bundle mismatch, two-manifest-only delta, exact pre-start restoration, private-state drift refusal and no rollback after child start. No remote command or transaction was executed by the helper author.
