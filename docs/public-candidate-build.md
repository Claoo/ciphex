# Public candidate build

This process builds a separate image; it does not deploy or restart the live app.
Never submit the entire working tree to Cloud Build. The explicit snapshot omits
environment files, match data, keys, local servers, caches and video source media.

```powershell
python -B design/board-probe/compile_catalog.py --studio-root E:/Projects/aeVea-Studio --check
node tools/public-release-package.mjs --snapshot
```

The snapshot records every input hash in `source-manifest.json`, rejects symlinks,
and checks each copied file against its original hash. The snapshot directory is
immutable by convention; the tool refuses to overwrite an existing snapshot.
`ethers.mjs` and `encrypt.js` are generated in the pinned Docker build.

Candidate prepared on 18 December 2026:

- Snapshot: `artifacts/release-candidate/candidate-3d18cc0270eb7a49`
- Source SHA-256: `3d18cc0270eb7a4939f8df956c7e323f6e574a1114283807140e8874145777fa`
- 268 inputs, 97,529,270 bytes (plus the source manifest).
- Intended tag: `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app:rc-3d18cc0270eb7a49`.
- Cloud Build **SUCCESS**, ID `2da0b39d-24b0-4e0c-a6b5-3c5a0bcd3a77`:
  67 Solidity files compiled; 32 container tests passed, zero failed.
- Registry digest: `sha256:42906fc42c6a00c4437014302a62a78afb2ef8cc897a4e667fdc6e1fab4e2af6`.
- Evidence: `artifacts/release-candidate/cloud-build.json` and `cloud-build.log`.
- Isolated cold boot **PASS for both exact old and candidate digests**, build
  `110b28f4-59c9-4341-88e7-b680a3139308`; evidence `cold-start.json/.log`.
  The real arena/server starts with empty state, no credentials and no network;
  public routes, read-only directory, candidate media ranges and manifest load pass.
  This does not claim checkpoint recovery, actual FHE or paid multiplayer validation.
  First smoke attempt failed because Node fetch did not preserve the required Host
  header; the probe now uses explicit node:http requests. Images were unchanged.

```powershell
gcloud builds submit artifacts/release-candidate/candidate-3d18cc0270eb7a49 `
  --config=deploy/gcp/candidate-build.json `
  --substitutions=_IMAGE=us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app:rc-3d18cc0270eb7a49 `
  --region=us-central1 --project=claoo-ciphex-v7 --async
```

Build stages compile Solidity, build the runtime/browser SDK, construct the app,
then run selected production-contained tests inside the final image with no
network, a read-only filesystem and a small writable `/tmp`. No signer, RPC,
production data or environment is mounted. A successful build pushes only the
candidate tag. Deployment must use its recorded registry digest.

The complete 195-test workspace suite additionally covers local reference models
and graphic probes. Those design fixtures are deliberately excluded from the
runtime package, so the selected container suite does not claim to rerun all
workspace/differential tests. Contract FHE mock test evidence remains separate.

Release gates: [release-compatibility.md](release-compatibility.md) and
[release-operations.md](release-operations.md). Adaptive Sepolia is not enabled.
