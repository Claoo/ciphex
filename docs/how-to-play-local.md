# How to Play — local implementation, 18 December 2026

Entry: http://127.0.0.1:8820/design/local-app/how-to-play.html

The local application header now links to How to play. Static files are served
by the existing loopback server without a restart. No backend/business changes,
wallet calls, new contract transactions or production deployment were made.

## Basic training

13 English lessons explain the menu, board/public-private information, camera,
attack, capture/repelled, combined attacks, defence geometry, transfer, reserve
and capital defence, U/K/X, connectivity, victory/withdrawal and history/replay.
Uses LocalBoard, the real indexed Gemini topology, shared validation and the
existing fragment overlay. Capital selection, 2D switch and the recorded first
attack are interactive actions; the remaining lessons use rule questions with
feedback. Next is gated by completion; Back, Restart, Skip and lesson navigation
are available. The exercise replays a recorded legal order; it is not an
unrestricted game simulator and does not execute FHE or settle tokens.

## Seven complete NPC studies

| Map | Seats | Moves | Result |
|---|---:|---:|---|
| Gemini | 2 | 31 | P1 wins |
| Triangulum | 3 | 83 | P2 wins |
| Crux | 4 | 111 | P3 wins |
| Lyra | 5 | 144 | P4 wins |
| Orion | 6 | 197 | P1 wins |
| Pleiade | 7 | 259 | No puzzle winner at round limit |
| Octans | 8 | 124 | P4 wins |

These are the existing **clear-state, synthetic NPC-only** games from
artifacts/local-replay-backend/fixtures. All seats use ranked/tactics.mjs.
They are not online matches and not contract-backed executions. The side chat
confirmed that the known contract-backed Gemini/Octans archives are human+NPC,
so those were not silently presented as the requested NPC-only set.

tools/build-learning-studies.mjs reruns the same policy with the same own-view
inputs, records its reason and exact order, and checks every frame for equality
with the archived fixture before writing a study. Each export includes the
source SHA-256. All **949 decisions** reproduce exactly.

Each study has a short individual editorial, four hand-written turning-point
reviews, computed commentary for every move, before/after controls, explicit
post-match Full reveal, Play/Pause up to 10×, key moments and the entire history.
The default board displays the acting seat's own information. Full reveal is
explicitly hindsight; this is a teaching distinction, not an authorization
barrier (the synthetic files are intentionally public). The adapter rejects
non-synthetic source types and is separate from projectReplay/live DTOs.
Policy reasons are recorded program outputs, not invented NPC thoughts.
Alternative considerations are trade-offs, not untested claims of optimality.

The history DOM remains mounted when selecting moves. Playback is a study
timeline; it shows each decision and state, without creating fragment discovery
events on seek. The recorded opening exercise uses the existing combat and
fragment presentation. All map interaction retains zoom, focus, 2D and Board.

## Validation

- `node tools/build-learning-studies.mjs`: all seven archived games reproduce.
- `node --test design/local-app/*.test.mjs design/board-probe/combat-lab/*.test.mjs`:
  44 passed, 0 failed. Includes all 949 orders, strict combat results, source
  hashes, actor view filtering, lesson references and the Octans equality case.
- Browser: all 13 lessons completed, wrong answer leaves Next disabled, invalid
  opening rejected, capital selection/focus, 2D, fleet maximum and confirmation,
  visible fragment overlay, and final completion screen verified.
- Browser: all seven maps loaded with 25/36/49/61/73/85/97 systems and full
  31/83/111/144/197/259/124-row histories. No horizontal overflow in the tested
  desktop viewport. Gemini playback reached the final move at 10×; before/after,
  explicit reveal, Octans 12=12 repelled and lower-history selection checked.
- Browser console: no errors or warnings during those checks.

## Remaining release work

Production mounting/asset packaging and the final public navigation remain in
docs/online-release-plan.md. The new video review cuts belong to videos/series-v9
and have not been published or embedded by this change. The basic menu lesson
describes current local limitations rather than claiming invitation or wallet
flows have been implemented here. Mobile usability and a full interactive
training sandbox with arbitrary transfers/reinforcements are separate follow-up
improvements, not asserted as completed by this basic course.
