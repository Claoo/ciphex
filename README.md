# cipheX

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

cipheX is a turn-based hex strategy game for two to eight human or NPC players on Sepolia. The board and ownership are public. Troop counts, XKey fragments, X fragments and Safe Retreat Code progress remain encrypted on-chain during play.

In v5 and v6, claim systems to assemble XKey and decode X. A duplicate XKey fragment from a newly captured system fills a missing Safe Retreat Code piece. Victory requires both the correct X and the completed code. At settlement, the code protects eligible human players' remaining troops and reserve. The first confirmed winning publication opens the results screen while payouts and the replay are still being prepared.

## Review a completed game without a wallet

Open a Jury link, choose the replay, then switch between the player and observer views. Compare the information each player had before a contested move with the outcome recorded on Sepolia. The host reconstructs the earlier observer balances from the final board and recorded player views.

- [Seven NPC replays on Sepolia](docs/jury-replays.md)
- [Orion v6 replay and results](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-61bfae2cbdb3f5837f51f5aa) · [Final move on Sepolia](https://sepolia.etherscan.io/tx/0xcc2ac1e98057b0ad2881ddbac4e5830642906aaaf71848548b32879d1f9d99f1)
- [Player preview](https://delight-planet-pal-embedded.trycloudflare.com/player)
- [Completed Crux v4 replay and results](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-6f3f71017251570b078a4dba)
- [Crux's final result transaction](https://sepolia.etherscan.io/tx/0x04a93ebc067aaece76b79f62be983763ee9e2365f09efc7c8f08069482c5a898)

The hosted preview uses v4 for sponsored games and v6 for player-funded games. This standalone source creates v5 sponsored games and v6 player-funded games. The v4 replay uses the earlier victory rule without the Safe Retreat Code requirement. Only configured organizers can create and start rooms. Guests can join an available seat or use an invitation. The hosted demo uses a temporary URL. Select a system to center the board and view its available actions. Attack targets an opposing or neutral system, Transfer moves troops from your neighboring systems, and Reinforce draws from your reserve.

## Run the app

Docker with Compose builds the browser bundle, API and contracts directly from this repository.

```sh
docker compose up --build
```

Open [Player](http://127.0.0.1:18869/player) or [Jury](http://127.0.0.1:18869/jury). The app starts with an empty lobby and no signer. Hosted Sepolia matches and their replays belong to the server that created them.

## Verify locally

```sh
docker build --target tests -t ciphex-tests .
docker run --rm --network none ciphex-tests npx --no-install hardhat --config hardhat.config.cjs test --no-compile
docker run --rm --network none ciphex-tests node --test "*.test.mjs"
docker build -t ciphex .
docker run --rm --network none --tmpfs /matches:mode=1777 --tmpfs /secrets:mode=1777 -e ISOLATED_LOBBY_TEST=1 ciphex check-lobby.mjs
```

To exercise the publication and withdrawal recovery scripts, replace the final command's script name with `--experimental-test-module-mocks check-publication-recovery.mjs` or `--experimental-test-module-mocks check-withdrawal-recovery.mjs`. Keep the temporary volumes and network isolation.

The first build fetches pinned npm packages and the Solidity compiler. The test runs have no network access. The contract suite exercises encrypted order binding, all seat splits, duplicate handling, victory requirements and terminal payouts. The lobby test uses disposable signers and intercepts the transaction queue.

## Host sponsored matches on Sepolia

To start a new match, use a dedicated Sepolia sponsor funded with test ETH and an 18-decimal backing token. Example [backing token](ranked/contracts/demo/TestBackingToken.sol) and [ERC-7984 wrapper](ranked/contracts/demo/ShieldUnshieldProbe.sol) contracts are included. For a fresh test deployment, deploy the backing token with 18 decimals, deploy the wrapper against its address and mint test backing to the sponsor.

1. Copy [.env.example](.env.example) to `.env` and set the sponsor, backing token, wrapper and comma-separated organizer addresses. A human seat's registered wallet is the payout recipient.
2. Set `CIPHEX_KEEPER_FILE` to a local file that contains the dedicated Sepolia signer's hex key and is readable by the container's `node` user. The Compose overlay mounts it read-only. Keep the signer and match volumes private.
3. Use `docker compose -f compose.yaml -f compose.sepolia.yaml up --build`. In Player, connect an organizer wallet to create a lobby, invite the other humans and sign the start terms. The first signed start includes any required contract deployments under the displayed gas cap.

The server validates the chain ID, the wrapper's underlying asset and conversion rate, and the funded amount in the confirmed transfer. The sponsor signs deployment, play, publication and settlement transactions. Its backing balance and reserved gas limit how many matches can start.

### Player-funded matches

Select **Player-funded** when creating the lobby. A 30-round seat costs 32.5 cZAMAMock: 15 for the initial troops and reserve, 15 for the prize pool and 2.5 for the game fee. The sponsor funds NPC seats, neutral garrisons and move gas. Each human signs their own confidential escrow deposit and pays its Sepolia transaction gas. Use the same test wrapper as the game and shield backing tokens to your registered wallet before depositing.

The arena accepts the exact entry amount once from each registered player. It verifies all human deposits before opening the map. A human winner receives the prize pool. An NPC victory or a finish without a winner returns each human's own prize contribution. Withdrawals with a complete Safe Retreat Code pay immediately. Before play, cancelled entries are refunded. After play starts, a unanimous cancellation sets each refund's cap to the original deposit minus any withdrawal already paid. An insufficient balance is shared in proportion to those caps, rounded down to the wrapper's smallest unit. Incomplete funding can expire after one hour.

### Game Credits on Sepolia

Open **Game Credits** in Player and enter a credit amount. **Shield and get credits** converts ZAMAMock to cZAMAMock 1:1, directly into your connected wallet. MetaMask requests an exact ERC-20 approval if needed, followed by the wrapper transaction. The conversion and any approval use SepETH for gas. The [Zama Sepolia mock pair](https://github.com/zama-ai/protocol-registry/blob/main/testnet.md#mock-tokens) also exposes **Claim test ZAMAMock** when the deployment is configured with that pair. For a custom test asset, use the test asset issuer to fund wallets. Credit receipts can be checked in the game and on a Sepolia explorer.

## Code and confidentiality

| Component | Responsibility |
|---|---|
| [Player and Jury PWA](ranked/public) | Renders the public board and authorized views. Encrypts order amounts through the Zama SDK and signs orders through a wallet-authorized session. |
| [GameFactory](ranked/contracts/GameFactory.sol) | Creates an arena clone, binds seat controllers and verifies session authorization. |
| [RankArena and libraries](ranked/contracts/RankArena.sol) | Enforce legal turns and capture, evaluate encrypted combat and puzzle rules, verify the public decryption proof and handle settlement. |
| [Ranked API](ranked/server.mjs) | Runs NPCs, invokes Zama decryption for permitted views and public results, and publishes replay progress after a finish. |
| [Treasury](arena/treasury.mjs) | Serializes shared funding, journals Sepolia sends and enforces the gas budget. |

Routes and acting identities are public metadata. The host manages the NPCs and reader wallets and can access the views assigned to those readers. The public Jury view reveals individual views and hidden map state only after the match is complete. Sponsored games use sponsor credits. In v6 each human pays the listed entry in test credits and pays Sepolia gas for their own deposit. At cancellation after opening, the pool balance and earlier withdrawal amounts are publicly decrypted to calculate refunds. Completed match replays and payouts are public. The token is an ERC-7984 test wrapper over a mock asset.

The Solidity toolchain lockfile is derived from Zama's FHEVM Hardhat template. See its [license](LICENSES/Zama-Hardhat-template.txt).
