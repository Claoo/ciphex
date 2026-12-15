# cipheX · Seven NPC replays on Sepolia

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

Seven matches played on Sepolia with Zama Protocol. Each map used all NPC seats and a 15-round limit.

Open a **Jury replay**, select **Watch replay**, then choose **Observer** or an NPC from **Replay perspective**. The replay is public and opens without a wallet.

| Map | NPCs | Result | Moves | Jury replay | Sepolia evidence |
| --- | ---: | --- | ---: | --- | --- |
| Gemini | 2 | Ares | 27 | [Watch Gemini](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-9d39a84ef46d72d815e24750) | [Final transaction](https://sepolia.etherscan.io/tx/0x08c0669ea196b010047c2f52623add7d6ccd5fc95d0ba6274bd9e788e667c473) |
| Triangulum | 3 | Atlas | 42 | [Watch Triangulum](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-69ea366ae8fc773dd3d900fa) | [Final transaction](https://sepolia.etherscan.io/tx/0xf0448781c48c3738ed94d45c58a36a999b6e9f4bdb8a986dfdf3cbc401faad2c) |
| Crux | 4 | Mira | 49 | [Watch Crux](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-b8cadfa62a7ec2bf85f02ebc) | [Final transaction](https://sepolia.etherscan.io/tx/0xf548460fdb77dff3ba9796423b92165453d2b2e7e11934c81a58cabc805ac190) |
| Lyra | 5 | Round limit reached | 65 | [Watch Lyra](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-5b364949c7a875d4a13d28f9) | [Final transaction](https://sepolia.etherscan.io/tx/0xf23a4a70b2216501df637da4d96a94ce8888c42b6473e97ae3b5658f52f532e3) |
| Orion | 6 | Atlas | 64 | [Watch Orion](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-5541c8d849ba23b6baa905b6) | [Final transaction](https://sepolia.etherscan.io/tx/0x29934dd0aae9a06d108719408a3ad15e82fb25b3f16104734b4c043cab8665ab) |
| Pleiade | 7 | Mira | 81 | [Watch Pleiade](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-f431face9537dad6b4606e68) | [Final transaction](https://sepolia.etherscan.io/tx/0x4da24581e6c32873c636618571810dfa44401395fa3e45a4ebb099635b40d341) |
| Octans | 8 | Helios | 85 | [Watch Octans](https://delight-planet-pal-embedded.trycloudflare.com/jury?match=ranked-c4a69bdfb1a2e9bc5d188a9c) | [Final transaction](https://sepolia.etherscan.io/tx/0x7e1474f85d610386700a1d2a38d18e6bb44ab418f0e1ae713aca9b8ec405e4e9) |

## NPC attack audit

The audit reconstructed **413 orders** from the completed replays and matched each published NPC route. Of **383 attacks**, **27** were repelled. NPCs made **12** later attempts at a previously defended target still held by the same defender. All 12 succeeded in this series.

The replay links use the current temporary demo host. The Sepolia links record each match's final move. The [NPC memory fix](https://github.com/Claoo/ciphex/commit/6a32ffe8a3289ffccd45cd48084b7f1b25e0347d) preserves a known minimum garrison through a repelled counterattack.
