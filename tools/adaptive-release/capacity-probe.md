# Isolated adaptive capacity acceptance

`capacity-probe.mjs` verifies the admission gate without creating real matches,
spending tokens, or signing transactions. The runtime limit is read from the
actual `arena/capacity.mjs` module and `CIPHEX_MAX_MATCHES` environment.

The probe executes unchanged function bodies extracted from the candidate's
`ranked/server.mjs` and `arena/server.mjs`: the HTTP dispatcher, directory API,
room budget, registration, paid-room activation and status function. It uses
the real serialization, capacity, admission, room, profile and economy modules.
Source and extracted-function SHA-256 values appear in the report.

The HTTP handler is invoked in memory, and `/secrets/ranked-lobby.json` writes
are redirected to a newly created disposable temporary fixture directory.
Authentication, verified deployment identity, RPC estimates/balances, confirmed
checkout receipts and match workers are explicitly synthetic inputs. The signer
module is never imported. No HTTP listener or real RPC connection is created.

## Assertions

- Eleven concurrent start requests pass through the production admission lock:
  exactly ten register, and the eleventh receives `All match slots are in use.`
- The actual list API reports `capacity.limit=10`, `active=10`, `free=0`.
- A quote also rejects at full capacity.
- A fixture with a confirmed payment remains queued at capacity, then starts
  after one active entry completes.
- An unsettled retired entry frees a slot while preserving its financial hold;
  the production signing guard rejects orders for it.
- The packaged treasury still selects a five-transaction sender window. This
  check is static; no nonce or signer throughput is exercised.

## Local reproduction

```powershell
node --import ./tools/backend-register.mjs --test tools/adaptive-release/capacity-probe.test.mjs
node --import ./tools/backend-register.mjs tools/adaptive-release/capacity-probe.mjs
```

The negative controls run separate processes with a limit of three, a mismatched
expected limit, and the invalid value eleven. This ensures the probe cannot pass
by reporting a hard-coded ten.

## Exact-image reproduction

Run the reviewed immutable application image with **no production volumes,
secrets, network or published ports**. Mount only this public helper read-only
and an empty writable evidence directory. Example shell command; resolve the
three variables to reviewed absolute paths and the immutable digest first:

```sh
docker run --rm --network none --read-only \
  --tmpfs /tmp:rw,nosuid,size=32m \
  -e CIPHEX_PROBE_ROOT=/runner -e CIPHEX_MAX_MATCHES=10 -e CIPHEX_EXPECT_LIMIT=10 \
  -v "$probePath:/probe/capacity-probe.mjs:ro" \
  -v "$evidencePath:/probe-output:rw" \
  "$immutableImage" /probe/capacity-probe.mjs --out=/probe-output/capacity-probe.json
```

The evidence directory must be writable by the image's configured user. The
image's existing `node` entrypoint is retained. The helper loads production code
and ethers from `/runner`; it does not depend on host project modules.

## Interpretation

A PASS supports the statement **“the configured ten-slot admission gate accepts
ten and rejects or queues the eleventh correctly.”** It does not prove that ten
real FHE games sustain acceptable latency on the VM, that RPC quotas accommodate
that load, or that all games reach their configured round limit. Real wallet,
checkout, FHE and settlement acceptance remains separate. Workspace evidence is
not an exact-image result until the isolated immutable-image run also passes.

Initial workspace validation: three tests PASS; standalone probe PASS with
eleven concurrent requests, ten accepted, one rejected, queued payment released
after completion, retired liability preserved, zero network/signing calls.
