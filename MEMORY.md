# cipheX — accepted decisions and implemented state

Updated: 18 December 2026. This is the current project memory, not a backlog.
Conversation may be Romanian; all player-facing UI, narration and captions are English.
Historical proposals, incidents and test evidence remain in docs/; they do not override the decisions below.

## Published application

- Public site: https://ciphex-v7.duckdns.org/ on Google Cloud, Sepolia.
- Current release: `20261218T115658Z-8707a310`; image digest `47f4e8433cd0504e0d34fb49103af3b4bdf354a93bfc3bc4571ec63215006f6b`.
- Adaptive deployment: `adaptive-live-20261218`, ruleset `ranked-v9-adaptive-1`.
- New matches use the adaptive contracts, economic profiles, NPC logic and common topology catalog. Admission capacity is 10 simultaneous matches.
- The latest checkout/UI release preserved existing match records and histories. Backups and verified restore procedures accompany releases.

## Rules and backend

| Players / maps | Blitz / Standard / Campaign rounds | Corresponding reserves |
|---|---|---|
| 2–3: Gemini, Triangulum | 20 / 30 / 45 | 15 / 20 / 25 |
| 4–5: Crux, Lyra | 25 / 35 / 50 | 15 / 20 / 25 |
| 6–8: Orion, Pleiade, Octans | 25 / 40 / 60 | 20 / 25 / 30 |

- Quick Start is Crux Standard: 35 rounds, reserve 20. Menu, quote, economy, NPC and contract must agree.
- Active-match gas funding follows the sponsor's available balance with pending commitments accounted for. Transaction gas limits, nonce handling and retry protections remain enforced.
- Create & Pay and Join & Pay form one application flow per paying participant. Exact quotes, allowance, wrapping and confidential deposit continue through the flow; wallet confirmations remain necessary. Validate Game is separate.
- Pending payment progress survives refresh; receipt recovery and idempotency prevent repeating a completed deposit. Changed prices, rules or wallet require a valid fresh intent.
- Public replay and presentation use authorized projections. Unknown values stay unknown; private opponent fleet amounts are not exposed.
- U has 3 pieces, K has 6, X has 4. Capital inheritance transfers eligible K/X pieces, not U. Collection changes follow authorized historical state.

## Accepted graphics and interaction

- Players choose simple Strategy 2D or the illustrated semi-3D Board. Both use the same state and identities.
- Standard browser SVG and transparent raster layers provide depth and animation without a 3D engine. Browser hardware acceleration may be used normally.
- The canonical renderer and assets are in `ranked/public/presentation/`; the local app reuses it.
- CDTD organizes assets, relationships and animation recipes. The common catalog has 60 records, 99 relationships and backend anchors 100–108. Visual effects follow game rules.
- Dark metallic hexes have beveled edges and luminous outlines. Shared valid defence equipment is drawn once; map-boundary protection follows the actual topology.
- Modular shield: no shield at defence 0; one curved support at defence 1; valid adjacent supports form curved panels, building an angular vault. Hits illuminate existing shield sections.
- Shield icon and defence value sit near the upper shield junction. Fleet icon and authorized value are legible. Short system labels such as A1/B3 sit below the star.
- The player's total attack is shown in the command/pending-order panel. On-map routes and individual source contributions remain visible alongside ships and shields.
- Eight distinguishable star silhouettes support natural colors or player colors. Dwarfs, ordinary stars and giants differ in apparent size; the set includes a pulsar and a disc-bearing star.
- Detailed layered ship sprites have faction colors, engines and weapon effects. Attacks can arrive from 1–6 adjacent systems. All perspectives see combat motion; private numbers depend on authorization.
- Transfers may combine adjacent sources within the destination limit of 10 and retain the required unit at each source. Reinforcement uses reserve and capital connectivity rules.
- Capitals occupy actual map corners. Hangars sit outside the board; hangar defenders fight in free space around the capital hex.
- Selecting a system focuses and zooms automatically. Mouse wheel zoom, pan and Fit remain available. The board viewport uses a more square layout with compact surrounding controls.
- Fleet selection uses one source per row with minus/input/plus and zero/max shortcuts. History preserves its scroll position on selection.
- Recent moves can be highlighted on turn arrival or window return and by a dedicated button, with camera restoration afterward.
- The capital-connected component has a stronger exterior outline. Disconnected systems and unavailable collection pieces have explicit visual states.
- U/K/X collection bars remain visible below the board. Fragment gain/loss animation appears in a framed screen-space layer independent of map zoom; combat animation follows map zoom.
- Replay seeking does not trigger discovery celebrations. Playback consumes events across all traversed frames.
- Prominent new visual elements require presentation and user approval before adoption. Functional tests do not establish visual approval.

## Navigation, learning and identity

- Home presents the trailer and public Play by Link opportunities. Navigation includes Create lobby, Matches, How to play and Bugs & Features.
- Match lists distinguish your turn, waiting, finished results and joinable lobbies; show dates and confirmed personal P/L; support filtering by settings, participants/wallet and winner.
- Favorites and archive visibility are stored per browser/wallet. They do not delete blockchain history or financial records.
- Replay starts before move 1, supports Play/Pause and up to 10×, and allows perspective/filter changes during playback.
- Withdrawal uses explicit confirmation and applicable turn/rule validation.
- How to play contains 13 guided lessons and seven map studies labelled as synthetic NPC examples.
- Bugs & Features supports authenticated reports and authorized administrator diagnostics/retry actions.
- Approved branding is the Relic logo with transparent background: `ranked/public/ciphex-logo-relic-transparent-v2.png`, preserving its proportions.
- Approved standard video intro lasts 5.5 seconds. The five English videos/captions use the transparent-v3 edition; public copies are packaged under `ranked/public/tutorials/`.

## Verification and release discipline

- Latest checkout/UI release: 155 Ranked tests passed; staging/public browser and public replay checks passed. Checkout wallet/API/FHE browser tests were simulated, not a new real Sepolia payment.
- Adaptive release evidence includes real staging contract cases and a real production match, settlement and replay. Capacity 10/admission 11 was tested in isolated fixtures; this is not a ten-match production load benchmark.
- Local contract testing uses Hardhat and FHE mock, with real contract execution in that environment. It is not proof of real FHE latency or external-wallet multiplayer behavior.
- Local contract regression suite passed 18 tests. Deployment requires consistent encrypted backup, verified restore, reconciliation of pending operations and post-release checks.
- Never store private keys, live runtime state, credentials or private checkpoints in Git. Preserve audit evidence separately.
- Source reports: `docs/adaptive-online-release-2026-12-18.md`, `docs/entry-checkout-and-overlay-audit-2026-12-18.md`, `docs/local-contracts-testing.md` and `docs/release-operations.md`.
