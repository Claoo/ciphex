# Entry checkout and overlay audit

Status: published on https://ciphex-v7.duckdns.org/. Runtime, source provenance, preservation and the final serial replay checks passed.

## Why the large total appeared

The requested feature was the attacker's own total and contributions before confirmation and until the authoritative result. The request did not approve a large Sigma badge over the fleets.

The implementation added the badge in `ranked/public/presentation/board.mjs`, inside `LocalBoard.preview`. The frozen, published renderer under `artifacts/release-candidate/camera-final/board.mjs` contains it; its SHA-256 is `041e1d49fe81c78ee29d53443e9716adf0124d39526adf1d06230ac3236c2d1d`.

The combat prototype also contained `Σ ATAC`, with a `Σ` variant in the hangar view. These are implementation choices, not evidence of user approval. The files are currently untracked in Git, so there is no reliable commit attribution or first-introduction timestamp to claim.

The local application reexports the same public renderer from `design/local-app/board.mjs`. Therefore the defect existed locally as well; it was not introduced solely by deployment.

The tests checked the privacy of numeric labels, including whether the total was available only to the attacker. They did not check obstruction of animated ships. A functional/privacy test was incorrectly treated as sufficient visual acceptance.

## Targeted visual correction

| Element | User requirement / decision | Action |
| --- | --- | --- |
| Large Sigma total over ships | Explicitly rejected in the latest request | Removed from the board and combat/hangar prototype |
| Own total before sending | Explicitly required | Remains in the existing command panel |
| Own total while pending | Explicitly required | Remains in the pending-order panel |
| Per-source contributions and routes | Explicitly required | Preserved |
| Ships, shields, turrets and battle animations | Explicitly required | Preserved |
| Larger fleet/defence symbols and values | Previously requested explicitly | Not redesigned in this patch |
| No Link and fragment effects | Separate accepted decisions recorded in MEMORY.md | Not redesigned in this patch |

`tools/board-label-audit.mjs` compares the actual frozen release renderer with the corrected renderer on the same synthetic scene. Both retain five animated ships, the same route and shields; only the total badge is removed. Chrome reports no page errors. Evidence and before/after screenshots: `artifacts/release-candidate/board-label-audit/`.

For subsequent visual work, distinguish the requested information from its proposed placement/style. Prominent new overlays, symbols or obstructions are proposals until shown and accepted. Include screenshots from the actual candidate, at overview/focus and narrow widths, in the release evidence. Passing numeric/privacy tests does not establish visual approval.

## Unified entry flow

- Create & Pay records the creator's exact seat price for player-funded matches. Maker-funded checkout continues to cover the full match only when that funding mode was selected.
- Join & Pay records each joining wallet's own seat price and selected payment source.
- ZAMAMock chains exact allowance if needed, wrapping and confidential entry transfer. Existing cZAMAMock skips wrapping. Necessary wallet transaction confirmations remain; these are not additional application payment buttons.
- The accepted entry intent survives arena setup independently of the short-lived gas quote. Changed gas quotes still require review; this patch does not extend gas-price authorization.
- Pending transactions, confirmed wrapping and the submitted entry hash are recorded before continuing. Polling, refresh and resume do not repeat completed steps. Wallet refusal pauses the flow until Resume checkout.
- Legacy submitted deposits are recovered before any new wrap or transfer. New recovery records use a versioned storage key so the old client cannot automatically consume them after rollback.
- Validate game remains separate. No automatic game-session signing, token minting, contract replacement or change to match economics is added.

Validation distinguishes synthetic wallet/controller tests from real chain tests: browser checkout uses the real staging UI but an explicitly simulated API, wallet and encrypted input. No new Sepolia payment is claimed by this probe. Existing on-chain acceptance games are checked for preservation by the staging upgrade operator.

## Release scope

Contract artifacts, CDTD topology, adaptive rounds/reserves and capacity 10 stay unchanged. `funding.backing` is an additive public DTO field. No persistent server-state migration is required. Existing active and archived matches must be retained. Publication requires a fresh verified encrypted backup and post-switch preservation audit.

## Publication evidence

Final image: `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:47f4e8433cd0504e0d34fb49103af3b4bdf354a93bfc3bc4571ec63215006f6b`.

Final release: `20261218T115658Z-8707a310`; healthy at `2026-12-18T11:57:10.865002+00:00`.

| Release | Backup SHA-256 | Verified |
| --- | --- | --- |
| `20261218T115139Z-86453b54` | `7938c7a66c682caedaa004e1f7e448b6b582e97d3aa02a56e822e2713946cebe` | 54 files; local restore and GCS download/restore |
| `20261218T115658Z-8707a310` | `8716ba90484ec2c1513063800df087df675f277c1ffdaf3ebc4c4441628961a0` | 54 files; local restore and GCS download/restore |

Backups are encrypted under `/var/lib/ciphex/releases/` and `gs://claoo-ciphex-v7-ciphex-state-backups/releases/` using these release IDs. A code rollback must preserve the latest match state; these archives are not instructions to rewind current transactions. The first release preserves the prior adaptive image; the second preserves the first checkout patch.

Verification:

- 155 Ranked tests pass on final sources (`artifacts/release-candidate/entry-checkout-resume/ranked-tests.log`).
- Cloud Build tested each immutable candidate; final build `a90f4bf1-7ba0-4d3d-ab2e-4c44781c97e2` succeeded.
- All five staging acceptance games, private state and signer nonces stayed unchanged during the staging switch; compiled contract bundle unchanged.
- Actual staging UI checkout passed in Chrome for existing cZAMAMock and ZAMAMock, desktop/mobile, reload without repayment. API/wallet/FHE are explicitly simulated in this browser test; it is not a new real Sepolia payment.
- Public routes and all 21 adaptive menu profiles passed; production capacity remains 10.
- Public source hashes match the reviewed local sources, including the corrected renderer.
- App and preview run the exact final digest, app healthy, zero restarts; configured administrator and adaptive deployment unchanged.
- Post-release preservation audit passed: all 16 previous match records and 34 persistent files retained, 443 existing frames and 1,135 existing confirmed receipts preserved. The 12 previously retired entries remain retired; this patch retires none. Subsequent play added frames/receipts normally.
- A browser replay probe hit HTTP429 while another public probe was running. The rate limit was retained; the serial replay rerun passed with no errors, including index 0, Play/10×, perspective/filter changes, focus/wheel zoom and history scroll preservation.

Evidence roots: `artifacts/release-candidate/entry-checkout/`, `entry-checkout-final/`, and `entry-checkout-resume/`. The versioned recovery ledger also prevents an older client from consuming a partial new checkout automatically. A late-ready lobby now leaves its expired gas-quote progress state and exposes Resume, without discarding the accepted seat payment.
