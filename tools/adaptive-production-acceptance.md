# Public adaptive smoke from the staging VM

This is post-activation smoke preparation. It changes no image, service configuration, contract deployment, worker or existing match. No helper here has been run against the public service by its author.

The only permitted public target is `https://ciphex-v7.duckdns.org/api`, deployment `adaptive-live-20261218`, chain11155111, keeper `0xF8bEc33eA7CA978E1790427f7f082593098af18f`, image `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf`. The supplied public manifest must pin the exact production model, factory, checkout, compiler bundle and runtime hashes. A legacy site or adaptive staging deployment is rejected.

## Operator preparation, on the staging VM only

1. Copy the reviewed **public** production manifest to `/var/lib/ciphex-staging/production-acceptance-manifest.json`. Do not copy the production keeper key or treasury journal.
2. Upload the reviewed helper files into the **separate** directory `/tmp/ciphex-adaptive-production-acceptance-tools`: `acceptance.mjs`, `acceptance-model.mjs`, `actor-journal.mjs`, `test-backing.mjs`, `http-client.mjs`. The wrapper contains exact SHA256 pins for these five files. Do not overwrite the tools directory mounted by a running staging test. A changed helper requires review and updating the pins.
3. Install `tools/adaptive-production-acceptance.py` separately. The candidate image must already exist locally; this helper does not pull or deploy images.
4. Keep the existing staging test actor at `/var/lib/ciphex-staging/actor` UID1000,0600. It is mounted read-only in place, never copied. The production keeper is never mounted. Fresh sessions and payment journal live only under `/var/lib/ciphex-staging/production-acceptance`, UID1000,0700; individual files0600.

Default execution is completely inert: no file/key reads, HTTP, Docker or lock creation.

```sh
python3 /tmp/adaptive-production-acceptance.py --case gemini
```

Only after full activation and completion of the ongoing staging actor test:

```sh
sudo python3 /tmp/adaptive-production-acceptance.py --case gemini --apply
```

Optional separate cases are `gemini-guest` and `gemini-npc`. Crux/Octans are deliberately excluded from this bounded public smoke. Each case uses the existing real acceptance runner unchanged and reports its early controlled withdrawal rather than pretending to play a full20-round match.

## Bounds and concurrency

The host lock is **the same** `/run/ciphex-staging-acceptance.lock` used by `adaptive-staging-acceptance.py`. The production state directory has its own JavaScript lock too. Existing staging or production acceptance containers cause refusal; the wrapper never automatically stops them. A crashed process or pending payment requires journal review, not deleting locks or state.

Per-case native limits match staging: checkout value0.02SepETH, gas fee per transaction0.001SepETH, total committed0.03SepETH, actor reserve0.0001SepETH. The original actorJournal still persists bytes before broadcasting and reconciles the same intent. There is no native refill or external funding operation. `mintTestBacking:true` permits only the already reviewed fixed mock backing token shortfall, with its1,000-token cap and the same gas limits.

Before creating private production state or launching the actor container, the wrapper makes a read-only public list request and requires adaptiveReady, exact production deployment/model/bundle/runtime hashes and capacity10. The HTTPS transport independently repeats that check before every non-read request, including challenge/login, lobby creation, payment submission and orders. TLS certificate verification remains enabled; redirects and any other URL are refused. Loopback remains the default transport everywhere else.

Public operator output contains status, exact endpoint/deployment/image, case and final match ID/counts. Private actor keys, session credentials, raw signed transactions and invitation tokens are not copied outside the staging VM or printed. The supplied public manifest and final sanitized evidence can be retained as release evidence.

## Local validation

- 10 Python wrapper tests PASS: inert default, shared lock, exact mounts/pins, readiness refusal before writes, orphan-container refusal, immutable config, helper hash drift and final evidence identity.
- 5 transport tests PASS; all30 adaptive helper Node tests PASS.
- Tests inject offline subprocess/HTTP implementations. They do not prove that the public application is already activated or that a public match has passed.
