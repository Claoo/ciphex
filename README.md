# cipheX

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

[Open cipheX](https://ciphex-v7.duckdns.org) · [Play on Sepolia](https://ciphex-v7.duckdns.org/player) · [Watch in Jury](https://ciphex-v7.duckdns.org/jury) · [Google Cloud Deployment](docs/google-cloud-deployment.md) · [Seven NPC replays](docs/jury-replays.md)

cipheX is a turn-based hex strategy game for two to eight human or NPC players. The board and ownership are public. Zama's FHEVM keeps troop counts, XKey fragments, X fragments and Safe Retreat Code progress encrypted on Sepolia during play.

**Ranked v7** uses the same rules for all new matches. Capture systems to assemble XKey and decode X. A duplicate XKey fragment from a newly captured system fills a missing Safe Retreat Code piece. To win, submit the correct X and complete the code. The code also protects eligible human players' remaining troops and reserve at settlement.

## Watch a game without a wallet

Open a completed game in **Jury**, select **Watch replay**, then choose a player or **Observer** under **Replay perspective**. Compare what a player knew before a contested move with the outcome recorded on Sepolia. The host reconstructs earlier observer balances from the final board and recorded player views.

- The [seven NPC demos](docs/jury-replays.md) cover every map from Gemini to Octans. They were played on v4, when victory required decoding X alone.
- [Crux v4](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-6f3f71017251570b078a4dba) shows the earlier victory rule. [Final result on Sepolia](https://sepolia.etherscan.io/tx/0x04a93ebc067aaece76b79f62be983763ee9e2365f09efc7c8f08069482c5a898)
- [Orion v6](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-61bfae2cbdb3f5837f51f5aa) shows the Safe Retreat Code rule also used in v7. [Final move on Sepolia](https://sepolia.etherscan.io/tx/0xcc2ac1e98057b0ad2881ddbac4e5830642906aaaf71848548b32879d1f9d99f1)

The live Ranked v7 server is hosted on Google Cloud at [ciphex-v7.duckdns.org](https://ciphex-v7.duckdns.org) and starts clean on v7; completed matches appear automatically in **Jury**. The historical v4 and v6 links above document earlier deployments.

## Choose a match

Configured organizers can start sponsored or player-funded rooms. Other players can join an open seat, accept an invitation or fund a private guest game. All payments use Sepolia test assets.

| Mode | Who funds the game | What players need |
| --- | --- | --- |
| Sponsored | The sponsor covers the arena and gas. This includes NPC-only demos and sponsored guest seats. | Registered humans use a wallet. A guest uses a private link. |
| Player-funded | Each human deposits cZAMAMock and pays the gas for that deposit. The sponsor covers NPCs, neutral systems and move gas. | Each human needs a registered Sepolia wallet, shielded credits and SepETH. |
| Play by Link | The Game Maker prepays gas in SepETH and pays from existing cZAMAMock or converts ZAMAMock directly into the arena. | One guest can play against NPCs in a browser without a wallet or payment. |

Select a system to center the board and see its actions. **Attack** targets an opposing or neutral system. **Transfer** moves troops from neighboring systems you own. **Reinforce** draws from your reserve.

### Choose a wallet and shield once

Use **Choose wallet** or **Switch wallet** to select a MetaMask account before starting or joining a room. Existing seats and payment obligations stay with their registered accounts. A guest plays through a browser session and cannot spend the maker's wallet balance.

In **Game Credits**, enter a larger amount and select **Shield and get credits** once. Choose **cZAMAMock** under **Play by Link payment** to reuse those credits. The browser remembers this choice separately for each wallet. You can change it on the match card before submitting payment. The last conversion shown in this browser is a receipt. It does not show how much remains.

With **cZAMAMock**, the browser encrypts the stake and submits one ERC-7984 transfer. [LinkCredits](ranked/contracts/LinkCredits.sol) forwards the exact stake to the designated arena. The wrapper refunds rejected transfers, including duplicate payments by the same maker through this receiver. Only the funding result is decrypted. The stake schedule, wallet addresses and SepETH gas remain public. A successful transaction alone does not establish that the arena received the funds.

### Play by Link

1. Connect the Game Maker wallet in **Player**, select **Create Play by Link**, choose the map and rounds, then approve the quote.
2. Select **Prepay gas**. After two Sepolia confirmations and when a slot is available, the server creates the arena.
3. In **My matches**, choose **cZAMAMock** to spend existing credits or **ZAMAMock** to wrap public tokens directly into the arena. Verify the wallet and amount on the card, then select **Pay**. The public token path may require an approval first.
4. Once the map opens, select **Copy Play by Link** and send it privately. The first browser session to claim the link gets the seat. Copying a new link before anyone joins invalidates the previous one. The guest should return with the same browser profile and keep its site data.

The Game Treasury receives arena payouts and keeps unused gas prepayment. If a payment was already sent, use the transaction verification option with its hash before paying again.

### Player-funded entries

Select **Player-funded** when creating the lobby. In **Game Credits**, use **Shield and get credits** to convert ZAMAMock to cZAMAMock 1:1 in your registered wallet. MetaMask requests an exact ERC-20 approval if needed, followed by the wrapper transaction. Both use SepETH for gas. Deployments using the [Zama Sepolia mock pair](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#mock-tokens) also expose **Claim test ZAMAMock**.

A 30-round entry costs 32.5 cZAMAMock. Of that, 15 covers initial troops and reserve, 15 goes to the prize pool and 2.5 is the game fee. The arena accepts one exact deposit per registered player. All human deposits must be confirmed before the map opens. Incomplete funding can expire one hour after arena creation.

A human winner receives the prize pool. An NPC victory or a finish without a winner returns each human's prize contribution. Withdrawals with a complete Safe Retreat Code pay immediately. Before play, cancelled entries are refunded. After play starts, a unanimous cancellation caps each refund at the original deposit minus any withdrawal already paid. An insufficient balance is shared in proportion to those caps, rounded down to the wrapper's smallest unit.

## Ranked v7 on Sepolia

The organizer or Game Maker signs the funding terms for each new match. The factory creates a separate arena clone and fixes its funding mode in the same transaction. Only player-funded arenas collect personal deposits.

| Hosted contract | Address | Deployment |
| --- | --- | --- |
| RankArenaV7 implementation | [`0xf5FF663dB8bcD6F6613462173679b406b98e8de5`](https://sepolia.etherscan.io/address/0xf5FF663dB8bcD6F6613462173679b406b98e8de5) | [Block 12352131](https://sepolia.etherscan.io/tx/0xf9ab7d0db916cc33f4d1febfc0d3080af5b228881df09994c02f1d1bd2160095) |
| GameFactory | [`0xbcEF794e1F3993e6c2f8FEe8C65954A1d28dF7A2`](https://sepolia.etherscan.io/address/0xbcEF794e1F3993e6c2f8FEe8C65954A1d28dF7A2) | [Block 12352132](https://sepolia.etherscan.io/tx/0x1ea32b884e690feb97a5d28aa976fb345675bece4852133a399090767acc3bd7) |
| LinkCredits | [`0x8ab74aeFd8Bd902f41a2Ff1dD7C9365f576A5835`](https://sepolia.etherscan.io/address/0x8ab74aeFd8Bd902f41a2Ff1dD7C9365f576A5835) | [Block 12352134](https://sepolia.etherscan.io/tx/0x179fe408ed319fec91df5410a4f0511da67265e57c2c1a0c88ec70a39e7d8e54) |

These contracts are linked against a dedicated set of six shared v7 libraries (`RankBoard`, `RankSecrets`, `Settlement`, `RankCombat`, `RankAwards`, `RankEntry`) provisioned via [deploy-v7-contracts.mjs](ranked/deploy-v7-contracts.mjs) with zero preloaded matches. The contract tests below use mock FHE. The linked v4/v6 replays document earlier deployments.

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

For recovery tests, keep the last command's flags and temporary volumes. Replace only `check-lobby.mjs` with `check-publication-recovery.mjs`, `check-withdrawal-recovery.mjs` for v6 or `check-withdrawal-recovery.mjs --v7` for v7.

### Host matches on Sepolia

Use a dedicated sponsor funded with SepETH and an 18-decimal backing token. For a fresh test deployment, deploy the example [backing token](ranked/contracts/demo/TestBackingToken.sol) with 18 decimals, deploy the [ERC-7984 wrapper](ranked/contracts/demo/ShieldUnshieldProbe.sol) against it and mint test backing to the sponsor.

1. Copy [.env.example](.env.example) to `.env`. Set the sponsor, backing token, wrapper, gas budget and comma-separated organizer addresses. A human seat's registered wallet is its payout recipient.
2. Set `CIPHEX_KEEPER_FILE` to a local file containing the dedicated Sepolia signer's hex key. The container's `node` user needs read access. The Compose overlay mounts the file read-only. Keep the key and both match volumes private.
3. Run `docker compose -f compose.yaml -f compose.sepolia.yaml up --build`. In Player, connect an organizer wallet, create a regular room and sign the start terms. The first signed start provisions the shared contracts within the displayed gas cap. Play by Link becomes available once the factory is ready.

For optional encrypted Play by Link funding, deploy [LinkCredits](ranked/contracts/LinkCredits.sol) with your ERC-7984 wrapper, your v7 factory and your v4 factory (use the zero address if there is no v4 deployment). Set `CIPHEX_LINK_CREDITS` to that receiver and restart your app. Without this setting, the standalone app supports direct ZAMAMock conversion for Play by Link. Player-funded entries always use shielded credits.

The server checks the chain ID, the wrapper's underlying asset and conversion rate, and the funded amount in the confirmed transfer. The sponsor signs deployment, play, publication and settlement transactions. Its backing balance and reserved gas limit how many matches can start.

### Deploy on Google Cloud

The production Ranked v7 deployment runs on a single Compute Engine VM (`us-central1`) with Docker Compose, automatic Let's Encrypt HTTPS + per-IP API rate limiting via Caddy, RAM-only `tmpfs` Secret Manager key loading, IAP-only SSH, and scheduled AES-256 encrypted backups to Cloud Storage.

- Full architecture, cost breakdown, and Windows PowerShell `gcloud` runbook: [docs/google-cloud-deployment.md](docs/google-cloud-deployment.md)
- Reproducible scripts and Compose/Caddy/systemd templates: [deploy/gcp/](deploy/gcp)
- Standalone resumable Sepolia v7 + `LinkCredits` contract deployer (with `--dry-run` default): [ranked/deploy-v7-contracts.mjs](ranked/deploy-v7-contracts.mjs)

## Code and confidentiality

| Component | Responsibility |
| --- | --- |
| [Player and Jury PWA](ranked/public) | Renders public and authorized views, encrypts order amounts through the Zama SDK and signs orders through a session key. |
| [GameFactory](ranked/contracts/GameFactory.sol) | Creates arena clones, binds seat controllers and verifies session authorization. |
| [RankArena and libraries](ranked/contracts/RankArena.sol) | Enforce legal turns and capture, evaluate encrypted combat and puzzle rules, verify the public decryption proof and handle settlement. |
| [Ranked API](ranked/server.mjs) | Runs NPCs, requests permitted decryptions and public results, and publishes replay progress after a finish. |
| [Treasury](arena/treasury.mjs) | Serializes shared funding, journals Sepolia sends and enforces the gas budget. |

Routes and acting identities are public metadata. The host manages NPCs and reader wallets and can access the views assigned to those readers. A confirmed win opens the results screen while payouts and the replay are prepared. Jury reveals individual views and hidden map state after the match is complete. For player-funded cancellations after opening, the pool balance and earlier withdrawal amounts are publicly decrypted to calculate refunds. Completed match replays and payouts are public.

## License

Copyright (c) 2026 Claudiu Stirbei.

cipheX is licensed under the **Business Source License 1.1 (`BUSL-1.1`)** — see [LICENSE](LICENSE). Viewing, local testing, auditing, and non-commercial evaluation (including for the Zama Developer Program) are permitted. Public hosting, production deployment, or commercial operation of cipheX without prior written permission from the author is prohibited until the Change Date (`2030-12-17`), when the code converts to `AGPL-3.0-or-later`. The `cipheX` name and logo remain reserved.

The Solidity toolchain lockfile is derived from Zama's FHEVM Hardhat template. See its [license](LICENSES/Zama-Hardhat-template.txt).
