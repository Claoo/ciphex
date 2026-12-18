# Reproducible adaptive generation inputs

These four Solidity files preserve the exact measured inputs from the local
`artifacts/optimization-bench-20261218/contracts` experiment. They are source
inputs, not deployable release artifacts. `manifest.json` pins their SHA256
hashes after LF normalization. Updating a measured template requires review and
new validation; the generator refuses an unrecorded change.

Production generation now needs only repository sources:

```powershell
node tools/build-adaptive.mjs --check
node --test tools/build-adaptive.test.mjs
```

`--check` generates all eight outputs in memory and compares exact UTF-8 bytes,
without writes. It covers the backend catalog, public topology catalog and six
Solidity outputs. With no arguments the generator writes those outputs. Both
paths work without `artifacts/`, historical test data, installed packages, keys,
or RPC access. Existing canonical outputs remain byte-for-byte unchanged.

The separately requested `--prepare-tests` option additionally creates the old
local Hardhat benchmark workspace. That optional research/test preparation
still depends on the historical benchmark bundle and its installed packages;
it is not part of production source generation or the release build.

The isolation tests copy only the enumerated repository inputs into a temporary
workspace without `artifacts/` or `node_modules/`. They verify reproduction and
reject both stale generated output and changed measured input, without silently
rewriting either during checks.

This establishes reproducibility of source generation. It does not assert
on-chain activation, real-network performance, or correctness beyond the
separate contract and deployment tests.
