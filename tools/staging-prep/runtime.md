# Staging actor and runtime

Preparation only until reviewed and executed on the **separate staging VM**.
Never execute with production state, keeper, or environment mounts.

1. Finish/reconcile staging deployment. Do not run deployment, actor funding and
   the app concurrently: they share only the staging keeper nonce.
2. Copy `actor.mjs`, `actor-model.mjs`, `full-flow.mjs`, `http-client.mjs` into the
   staging tools directory. Staging config/deployment must be at
   `/var/lib/ciphex-staging`, owned/readable by UID1000; key is only at
   `/run/ciphex-staging/keeper`.
3. Run actor helper against the pinned image before runtime startup:

```sh
docker run --rm --read-only --network host --tmpfs /tmp:rw,nosuid,size=128m \
  -e CIPHEX_STAGING_EXCLUSIVE=1 \
  -v /var/lib/ciphex-staging:/staging \
  -v /run/ciphex-staging/keeper:/staging/keeper:ro \
  -v /opt/ciphex-staging/tools:/probe:ro \
  --entrypoint node \
  us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:42906fc42c6a00c4437014302a62a78afb2ef8cc897a4e667fdc6e1fab4e2af6 \
  /probe/actor.mjs --funding-target=0.10 --apply
```

The actor key is generated once and saved with mode 0600. A single keeper→actor funding
transfer explicitly targets 0.10 SepETH (default 0.02); reruns never refill after spending. Known test backing
mint targets500tokens, with one journaled mint. Each transaction is signed and
saved before broadcast; receipt lookup reuses the same hash. Per-transaction gas
cap 0.003 SepETH; funding value cap 0.12. Do not delete the private actor journal to
retry. Funding fails if remaining keeper balance cannot cover amount + gas + 0.01 SepETH reserve.
The actor helper requires all nine deployment addresses and an idle deployment
journal before signing. It verifies the original signed payload on every resume.
These are caps, not a claim that the eventual match quote is affordable.

4. `sudo python3 runtime.py --apply` builds the new v9 manifest and starts only
   `ciphex-staging-app`, pinned image, loopback18869,1200MB limit. It does not
   enable adaptive or legacy v8 boot. The staging actor is the only maintainer.
   A running marker prevents the funding helper from racing this worker.
5. Run full-flow in another disposable pinned-image container with networkhost,
   `/staging` and `/probe` mounts but **without the keeper mount**. Set
   `CIPHEX_STAGING_EXCLUSIVE=1`, `STAGING_API_URL=http://127.0.0.1:18869/api`.
   The test uses only actor/session keys. Payment value cap is 0.12 SepETH,
   fee-only cap 0.003 per transaction, and total committed cap 0.13. It checks
   the exact quote, token allowance and remaining balance before payment.
   Setup polling is bounded to ten minutes, with sanitized progress every 30 seconds.
   Monitor RAM:2GBVM may require sequential
   FHE operations; do not silently reduce checks if it exhausts memory.
6. Preserve `full-flow-evidence.json`, public receipts, sanitized progress logs and
   encrypted state. `full-flow-state.json` and `actor-state.json` contain private
   signed bytes/session keys and must never be published.

Browser tunnel must preserve the application's fixed local Host/Origin:

```powershell
gcloud compute ssh ciphex-staging-release --project=claoo-ciphex-v7 --zone=us-central1-a --tunnel-through-iap -- -N -L 18869:127.0.0.1:18869
```

Open **http://127.0.0.1:18869/**. Check the local port is free first. Forwarding to
local18882 without a corresponding preview proxy causes the expected Host/Origin
checks to reject requests; do not disable those checks.

`runtime.py --stop --apply` stops only the named staging container and removes the
running marker. It retains container and state for diagnosis. Use
`runtime.py --restart --apply` to restart the same stopped container after inspection:
the helper verifies image, staging label, mounts, loopback port and resource limits.
It neither replaces the container nor deletes journals. Initial creation refuses
an existing container instead of silently adopting/replacing it.

Validation performed: 5 actor guard tests, 3 runtime tests (manifest, restart/stop
with preserved journal, and refusal of wrong image/mount/public binding), syntax/default
non-executing mode checks. No real FHE integration PASS is claimed by this document.
