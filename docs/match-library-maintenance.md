# Match library and maintenance — local implementation, 18 December 2026

## Try it locally

Open **http://127.0.0.1:8822/**. This portal forwards game operations to the existing
Hardhat/FHE mock service on port 8820. The game service was not restarted and its
active matches were preserved. Start the companion, when needed, with
`node design/local-portal/server.mjs` while the 8820 backend is running.

The portal is bound to loopback. Its maintenance screen acts as the operator on
this computer; it does not operate the online service. All money is test money.

## Implemented

- English Home, Matches, Archives, Create lobby, How to Play, Bugs & Features.
- Match colors plus text/symbols: mint Your turn, blue Waiting for turn, gold Won,
  rose Lost, gray Draw/Finished, purple Open lobby, orange Needs attention.
- Recorded start/end timestamps, participant names, settings, and settled personal
  token cash flow. P/L excludes gas and unsettled positions; it includes archived
  matches. A creator who funds the whole match can win and still have negative P/L.
- Favorites and archive/restore. These preferences belong to the browser and wallet,
  not the contract. Archiving does not stop a match or hide it from other players.
- Search by settings/ID, participant name or wallet, winner, map/status/favorites
  in the local library. Ranked has text settings search and the corresponding
  participant/winner/status/favorite filters.
- Withdrawal entry from match cards. Local confirmation explains permanent loss,
  requires acknowledgement, and uses the existing legal order. Ranked links to its
  withdrawal panel. This does not bypass turn, eligibility or guest restrictions.
- Persistent bug, feature and stuck-match reports; private reporter list; operator
  status and audit notes; read-only diagnosis; guarded recovery request.
- Existing general trailer followed immediately by Play by link. The actual Ranked
  landing uses existing public, funded, unclaimed guest-seat listings. The local
  single-human/NPC backend has no public guest seats and says so explicitly.

## Maintenance boundaries and deployment configuration

Local reports: `artifacts/local-portal/support.json`.
Ranked reports: `/matches/support-reports.json`, on the persistent matches volume.
Browser report keys allow unsigned reporters to revisit their own reports; only
their hashes are stored server-side. Signed wallet sessions can also access their
own reports. Reports are not a public feed.

Ranked operators must be explicitly configured with `CIPHEX_MAINTAINERS`, a
comma-separated wallet allowlist. It defaults to empty. Compose forwards it;
`deploy/gcp/deploy.ps1` accepts `-Maintainers`. The operator signs in through
Matches before opening Bugs & Features. Organizers and reporters do not
automatically receive maintenance authority. Expired sessions are rejected.

Recovery is a request to resume the existing guarded worker, not a way to rewrite
ownership, results, balances or transaction history. Running workers, finished
matches, unresolved reverted transactions and state mismatches cannot be retried
through this screen. Known funding/setup pauses can be rechecked; resolution must
be inspected before closing the report. Locally only a paid lobby awaiting its
existing idempotent start operation is eligible. Other failures require diagnosis.

## Evidence and limits

- Browser: Home/library; status filter; match ID search; favorite and archive/restore;
  withdrawal warning and cancellation; report submission, diagnosis, close and
  reload persistence. Zero browser console errors/warnings in these checks.
- QA report `0e8dd31a-1bdb-4642-8259-6d20909fa3dc` is explicitly labeled LOCAL QA
  and closed. Match `bee22f8c-bcb7-415a-9588-182862be8241` remained at revision 7,
  move 5. No withdrawal or recovery transaction was submitted during these checks.
- Tests cover status/unknown results, wallet-scoped preferences, searches, settled
  cash flow, report persistence/privacy/rate limits, operator authentication,
  recovery policy and both public asset allowlists. Existing checkout and local
  graphics/tutorial regressions remain part of validation.
- Final Node regression: **127 passed, 0 failed** with
  `node --experimental-vm-modules --import ./tools/backend-register.mjs --test arena/gas-policy.test.mjs arena/signer-gas.test.mjs ranked/*.test.mjs`.
  Local UI/graphics regression: **44 passed, 0 failed** with
  `node --test design/local-app/*.test.mjs design/board-probe/combat-lab/*.test.mjs`.
- No production deployment, online recovery or real-wallet transaction was done.
  Production browser/staging checks, guest join with independent sessions, operator
  authentication and actual recoverable-pause validation remain release gates.
- This does not finish mounting the new renderer/tutorial in Ranked. Those
  packaging/integration tasks remain in `docs/online-release-plan.md`.
