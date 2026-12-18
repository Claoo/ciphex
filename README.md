# cipheX

[Memorie de proiect — grafica validată și starea prototipurilor](MEMORY.md)

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

[Open cipheX](https://ciphex-v7.duckdns.org) · [Play on Sepolia](https://ciphex-v7.duckdns.org/player) · [Watch in Jury](https://ciphex-v7.duckdns.org/jury) · [Google Cloud Deployment](docs/google-cloud-deployment.md) · [Seven NPC replays](docs/jury-replays.md)

cipheX is a turn-based hex strategy game for two to eight human or NPC players. The board and ownership are public. Zama's FHEVM keeps troop counts, XKey fragments, X fragments and Safe Retreat Code progress encrypted on Sepolia during play.

**Ranked v8** builds on the same on-chain game rules (`RankArenaV7`) with **1-click checkout** (`MatchCheckoutV8`) and **mixed multiplayer seats** (`GameFactoryV8`). Capture systems to assemble XKey and decode X. A duplicate XKey fragment from a newly captured system fills a missing Safe Retreat Code piece. To win, submit the correct X and complete the code. The code also protects eligible human players' remaining troops and reserve at settlement.

## Watch a game without a wallet

Open a completed game in **Jury**, select **Watch replay**, then choose a player or **Observer** under **Replay perspective**. Compare what a player knew before a contested move with the outcome recorded on Sepolia. The host reconstructs earlier observer balances from the final board and recorded player views.

- **Live Jury directory (Google Cloud US-Central):** [Watch all live & completed replays](https://ciphex-v7.duckdns.org/jury)
  - [Pleiade (7 seats · Sepolia)](https://ciphex-v7.duckdns.org/jury?match=ranked-aff09e032baa5e52a0a64d52)
  - [Triangulum (3 seats · Sepolia)](https://ciphex-v7.duckdns.org/jury?match=ranked-dacc619c6a458ae705a57bbf)
- **Historical Sepolia on-chain proofs:** [Seven NPC benchmark results](docs/jury-replays.md) · Crux v4 ([Final result on Sepolia](https://sepolia.etherscan.io/tx/0x04a93ebc067aaece76b79f62be983763ee9e2365f09efc7c8f08069482c5a898)) · Orion v6 ([Final move on Sepolia](https://sepolia.etherscan.io/tx/0xcc2ac1e98057b0ad2881ddbac4e5830642906aaaf71848548b32879d1f9d99f1))

The live server is hosted on Google Cloud (`us-central1`) at [ciphex-v7.duckdns.org](https://ciphex-v7.duckdns.org) and runs cleanly on Ranked v8 (with v7 core arena rules); every completed match appears automatically in **Jury** without requiring a wallet.

## Choose a match

Configured organizers can start sponsored or player-funded rooms. Other players can join an open seat, accept an invitation or fund a private guest game. All payments use Sepolia test assets.

| Mode | Who funds the game | What players need |
| --- | --- | --- |
| Sponsored | The sponsor covers the arena and gas. This includes NPC-only demos and sponsored guest seats. | Registered humans use a wallet. A guest uses a private link. |
| Player-funded | Each human deposits cZAMAMock and pays the gas for that deposit. The sponsor covers NPCs, neutral systems and move gas. | Each human needs a registered Sepolia wallet, shielded credits and SepETH. |
| Play by Link / 1-Click Funded | In **Ranked v8**, the Game Maker funds SepETH gas and the full stake in **one checkout transaction** (`MatchCheckoutV8`) using existing `cZAMAMock` or wrapping `ZAMAMock` directly. | Supports solo browser guests, all-guest multiplayer, wallet-only maker-funded rooms, and mixed wallet + guest multiplayer seats. |

Select a system to center the board and see its actions. **Attack** targets an opposing or neutral system. **Transfer** moves troops from neighboring systems you own. **Reinforce** draws from your reserve.

### Choose a wallet and shield once

Use **Choose wallet** or **Switch wallet** to select a MetaMask account before starting or joining a room. Existing seats and payment obligations stay with their registered accounts. A guest plays through a browser session and cannot spend the maker's wallet balance.

In **Game Credits**, enter a larger amount and select **Shield and get credits** once. Choose **cZAMAMock** under **Play by Link payment** to reuse those credits. The browser remembers this choice separately for each wallet. You can change it on the match card before submitting payment. The last conversion shown in this browser is a receipt. It does not show how much remains.

With **cZAMAMock**, the browser encrypts the stake and submits one ERC-7984 transfer. In Ranked v8, [MatchCheckoutV8](ranked/contracts/MatchCheckoutV8.sol) receives the stake alongside SepETH gas prepayment in a single checkout order and forwards both once the arena opens (with encrypted decline detection and automatic retry/recovery). In legacy v7, [LinkCredits](ranked/contracts/LinkCredits.sol) forwards the exact stake to the designated arena. The wrapper refunds rejected transfers, including duplicate payments by the same maker through this receiver. Only the funding result is decrypted. The stake schedule, wallet addresses and SepETH gas remain public. A successful transaction alone does not establish that the arena received the funds.

### 1-Click Checkout & Play by Link (Ranked v8)

1. Connect the Game Maker wallet in **Player**, choose the map, rounds, total human seats, and how many seats should be **browser guests** (`0` for wallet-only maker funding, or `1..N` for solo/mixed/all-guest Play by Link).
2. Select **1-Click Funded (Maker)**, choose **cZAMAMock** (existing shielded credits) or **ZAMAMock** (wrap public tokens directly), and review the quote.
3. Select **Pay** to submit the single Sepolia checkout transaction (`MatchCheckoutV8`). If the page reloads or a quote expires after broadcast, **Verify transaction** (or automatic pending-hash recovery) lets you confirm the on-chain receipt without paying twice.
4. Once confirmed and when a match slot is ready, the server creates the arena via `GameFactoryV8` and forwards the checkout funds. Copy individual **guest links** (or share public open-guest seats) for wallet-free players, while registered wallet players join with MetaMask.

The Game Treasury receives arena payouts and keeps unused gas prepayment. If a payment was already sent, always use **Verify transaction** with its hash before paying again. In mixed rooms, wallet seats receive payouts at their registered MetaMask addresses while guest seats route payouts to the Game Treasury.

### Player-funded entries

Select **Player-funded** when creating the lobby. In **Game Credits**, use **Shield and get credits** to convert ZAMAMock to cZAMAMock 1:1 in your registered wallet. MetaMask requests an exact ERC-20 approval if needed, followed by the wrapper transaction. Both use SepETH for gas. Deployments using the [Zama Sepolia mock pair](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#mock-tokens) also expose **Claim test ZAMAMock**.

A 30-round entry costs 32.5 cZAMAMock. Of that, 15 covers initial troops and reserve, 15 goes to the prize pool and 2.5 is the game fee. The arena accepts one exact deposit per registered player. All human deposits must be confirmed before the map opens. Incomplete funding can expire one hour after arena creation.

A human winner receives the prize pool. An NPC victory or a finish without a winner returns each human's prize contribution. Withdrawals with a complete Safe Retreat Code pay immediately. Before play, cancelled entries are refunded. After play starts, a unanimous cancellation caps each refund at the original deposit minus any withdrawal already paid. An insufficient balance is shared in proportion to those caps, rounded down to the wrapper's smallest unit.

## Ranked v8 & v7 on Sepolia

The organizer or Game Maker signs the funding terms for each new match. The factory creates a separate arena clone and fixes its funding mode in the same transaction. Only player-funded arenas collect personal deposits. Ranked v8 adds `GameFactoryV8` and `MatchCheckoutV8` (verified `exact_match` on Sepolia) on top of the existing `RankArenaV7` implementation and libraries.

| Hosted contract | Address | Deployment / Verification |
| --- | --- | --- |
| GameFactoryV8 | [`0xF0dfc929e62D8c9dcBBf5dAb36970F4C1816C1fF`](https://sepolia.etherscan.io/address/0xF0dfc929e62D8c9dcBBf5dAb36970F4C1816C1fF) | Block 12353684 · Sourcify `exact_match` |
| MatchCheckoutV8 | [`0x674B1BD5C9655f88b96badFcbC59dC1693d283F9`](https://sepolia.etherscan.io/address/0x674B1BD5C9655f88b96badFcbC59dC1693d283F9) | Block 12353685 · Sourcify `exact_match` |
| RankArenaV7 implementation | [`0xf5FF663dB8bcD6F6613462173679b406b98e8de5`](https://sepolia.etherscan.io/address/0xf5FF663dB8bcD6F6613462173679b406b98e8de5) | [Block 12352131](https://sepolia.etherscan.io/tx/0xf9ab7d0db916cc33f4d1febfc0d3080af5b228881df09994c02f1d1bd2160095) |
| GameFactory (v7) | [`0xbcEF794e1F3993e6c2f8FEe8C65954A1d28dF7A2`](https://sepolia.etherscan.io/address/0xbcEF794e1F3993e6c2f8FEe8C65954A1d28dF7A2) | [Block 12352132](https://sepolia.etherscan.io/tx/0x1ea32b884e690feb97a5d28aa976fb345675bece4852133a399090767acc3bd7) |
| LinkCredits (v7) | [`0x8ab74aeFd8Bd902f41a2Ff1dD7C9365f576A5835`](https://sepolia.etherscan.io/address/0x8ab74aeFd8Bd902f41a2Ff1dD7C9365f576A5835) | [Block 12352134](https://sepolia.etherscan.io/tx/0x179fe408ed319fec91df5410a4f0511da67265e57c2c1a0c88ec70a39e7d8e54) |

These contracts are linked against a dedicated set of six shared v7 libraries (`RankBoard`, `RankSecrets`, `Settlement`, `RankCombat`, `RankAwards`, `RankEntry`) provisioned via [deploy-v7-contracts.mjs](ranked/deploy-v7-contracts.mjs) and extended to v8 via [deploy-v8-contracts.mjs](ranked/deploy-v8-contracts.mjs) with zero preloaded matches. The contract tests below use mock FHE. The linked v4/v6 replays document earlier deployments.

## Run locally

Docker with Compose builds the browser bundle, API and contracts from this repository.

```sh
docker compose up --build
```

Open [Player](http://127.0.0.1:18869/player) or [Jury](http://127.0.0.1:18869/jury). A fresh installation starts with an empty lobby and no signer. Hosted matches and replays stay on the server that created them.

### Verify locally

```sh
docker build --target tests -t ciphex-tests .
docker run --rm --network none ciphex-tests npx --no-install hardhat --config hardhat.config.cjs test --no-compile
docker run --rm --network none ciphex-tests node --test "*.test.mjs"
docker build -t ciphex .
docker run --rm --network none --tmpfs /matches:mode=1777 --tmpfs /secrets:mode=1777 -e ISOLATED_LOBBY_TEST=1 ciphex --experimental-test-module-mocks check-lobby.mjs
```

The first build downloads npm dependencies and the Solidity compiler. Tests run with networking disabled. The contract suite exercises encrypted order binding, seat combinations, duplicate handling, victory requirements, refunds and settlement. The lobby test uses disposable signers and intercepts the transaction queue.

For recovery and v8 checkout tests, keep the last command's flags and temporary volumes. Replace only `check-lobby.mjs` with `check-v8-checkout.mjs`, `check-publication-recovery.mjs`, `check-withdrawal-recovery.mjs` for v6 or `check-withdrawal-recovery.mjs --v7` for v7.

### Host matches on Sepolia

Use a dedicated sponsor funded with SepETH and an 18-decimal backing token. For a fresh test deployment, deploy the example [backing token](ranked/contracts/demo/TestBackingToken.sol) with 18 decimals, deploy the [ERC-7984 wrapper](ranked/contracts/demo/ShieldUnshieldProbe.sol) against it and mint test backing to the sponsor.

1. Copy [.env.example](.env.example) to `.env`. Set the sponsor, backing token, wrapper, gas budget and comma-separated organizer addresses. A human seat's registered wallet is its payout recipient.
2. Set `CIPHEX_KEEPER_FILE` to a local file containing the dedicated Sepolia signer's hex key. The container's `node` user needs read access. The Compose overlay mounts the file read-only. Keep the key and both match volumes private.
3. Run `docker compose -f compose.yaml -f compose.sepolia.yaml up --build`. In Player, connect an organizer wallet, create a regular room and sign the start terms. The first signed start provisions the shared contracts within the displayed gas cap. Play by Link becomes available once the factory is ready.

For Ranked v8, provision `GameFactoryV8` and `MatchCheckoutV8` with [deploy-v8-contracts.mjs](ranked/deploy-v8-contracts.mjs) (or set `CIPHEX_FACTORY_V8` and `CIPHEX_CHECKOUT_V8` in `.env` to existing verified deployments). For optional legacy v7 encrypted Play by Link funding, deploy [LinkCredits](ranked/contracts/LinkCredits.sol) with your ERC-7984 wrapper, your v7 factory and your v4 factory (use the zero address if there is no v4 deployment) and set `CIPHEX_LINK_CREDITS`. Without v8 or `LinkCredits`, the standalone app supports direct ZAMAMock conversion for Play by Link. Player-funded entries always use shielded credits.

The server checks the chain ID, the wrapper's underlying asset and conversion rate, and the funded amount in the confirmed transfer. The sponsor signs deployment, play, publication and settlement transactions. Its backing balance and reserved gas limit how many matches can start.

### Deploy on Google Cloud

The production Ranked deployment runs on a single Compute Engine VM (`us-central1`) with Docker Compose, automatic Let's Encrypt HTTPS + per-IP API rate limiting via Caddy, RAM-only `tmpfs` Secret Manager key loading, IAP-only SSH, and scheduled AES-256 encrypted backups to Cloud Storage.

- Full architecture, cost breakdown, and Windows PowerShell `gcloud` runbook: [docs/google-cloud-deployment.md](docs/google-cloud-deployment.md)
- Reproducible scripts and Compose/Caddy/systemd templates: [deploy/gcp/](deploy/gcp)
- Standalone resumable Sepolia v7 + `LinkCredits` contract deployer (with `--dry-run` default): [ranked/deploy-v7-contracts.mjs](ranked/deploy-v7-contracts.mjs)
- Standalone `signerQueue`-synced Ranked v8 (`GameFactoryV8` + `MatchCheckoutV8`) deployer & GCP helper (`DEPLOY-V8` confirmation + safe `ciphex-app-1` stop): [ranked/deploy-v8-contracts.mjs](ranked/deploy-v8-contracts.mjs), [deploy/gcp/provision-v8.ps1](deploy/gcp/provision-v8.ps1)

## Code and confidentiality

| Component | Responsibility |
| --- | --- |
| [Player and Jury PWA](ranked/public) | Renders public and authorized views, encrypts order amounts through the Zama SDK and signs orders through a session key. |
| [GameFactory](ranked/contracts/GameFactory.sol) & [GameFactoryV8](ranked/contracts/GameFactoryV8.sol) | Create arena clones, bind wallet and guest seat controllers, and verify session authorization. |
| [MatchCheckoutV8](ranked/contracts/MatchCheckoutV8.sol) | Escrows 1-click SepETH gas prepayment + `cZAMAMock` / `ZAMAMock` stakes and forwards them on arena creation. |
| [RankArena and libraries](ranked/contracts/RankArena.sol) | Enforce legal turns and capture, evaluate encrypted combat and puzzle rules, verify the public decryption proof and handle settlement. |
| [Ranked API](ranked/server.mjs) | Runs NPCs, requests permitted decryptions and public results, and publishes replay progress after a finish. |
| [Treasury](arena/treasury.mjs) | Serializes shared funding, journals Sepolia sends and enforces the gas budget. |

Routes and acting identities are public metadata. The host manages NPCs and reader wallets and can access the views assigned to those readers. A confirmed win opens the results screen while payouts and the replay are prepared. Jury reveals individual views and hidden map state after the match is complete. For player-funded cancellations after opening, the pool balance and earlier withdrawal amounts are publicly decrypted to calculate refunds. Completed match replays and payouts are public.

## License

Copyright (c) 2026 Claudiu Stirbei.

cipheX is licensed under the **Business Source License 1.1 (`BUSL-1.1`)** — see [LICENSE](LICENSE). Viewing, local testing, auditing, and non-commercial evaluation (including for the Zama Developer Program) are permitted. Public hosting, production deployment, or commercial operation of cipheX without prior written permission from the author is prohibited until the Change Date (`2030-12-17`), when the code converts to `AGPL-3.0-or-later`. The `cipheX` name and logo remain reserved.

The Solidity toolchain lockfile is derived from Zama's FHEVM Hardhat template. See its [license](LICENSES/Zama-Hardhat-template.txt).
