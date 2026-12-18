# cipheX · Sepolia Jury Replays & NPC Audit

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

## Live Jury Replays (Google Cloud US-Central)

All active and completed matches on the public Ranked v8 server open directly in **Jury** without a wallet at [https://ciphex-v7.duckdns.org/jury](https://ciphex-v7.duckdns.org/jury). Select **Watch replay**, then switch between **Observer** and any player seat under **Replay perspective**.

| Map | Seats | Status | Moves | Live Jury replay |
| --- | ---: | --- | ---: | --- |
| Pleiade | 7 | Completed | 76 | [Watch Pleiade](https://ciphex-v7.duckdns.org/jury?match=ranked-aff09e032baa5e52a0a64d52) |
| Triangulum | 3 | Completed | 37 | [Watch Triangulum](https://ciphex-v7.duckdns.org/jury?match=ranked-dacc619c6a458ae705a57bbf) |

---

## Historical Seven-Map NPC Benchmark on Sepolia (v4)

Seven matches played on Ethereum Sepolia with Zama Protocol covering every map from Gemini (2 seats) to Octans (8 seats) with a 15-round limit. Their permanent on-chain settlement proofs remain verifiable on Sepolia Etherscan:

| Map | NPCs | Result | Moves | Sepolia evidence |
| --- | ---: | --- | ---: | --- |
| Gemini | 2 | Ares | 27 | [Final transaction](https://sepolia.etherscan.io/tx/0x08c0669ea196b010047c2f52623add7d6ccd5fc95d0ba6274bd9e788e667c473) |
| Triangulum | 3 | Atlas | 42 | [Final transaction](https://sepolia.etherscan.io/tx/0xf0448781c48c3738ed94d45c58a36a999b6e9f4bdb8a986dfdf3cbc401faad2c) |
| Crux | 4 | Mira | 49 | [Final transaction](https://sepolia.etherscan.io/tx/0xf548460fdb77dff3ba9796423b92165453d2b2e7e11934c81a58cabc805ac190) |
| Lyra | 5 | Round limit reached | 65 | [Final transaction](https://sepolia.etherscan.io/tx/0xf23a4a70b2216501df637da4d96a94ce8888c42b6473e97ae3b5658f52f532e3) |
| Orion | 6 | Atlas | 64 | [Final transaction](https://sepolia.etherscan.io/tx/0x29934dd0aae9a06d108719408a3ad15e82fb25b3f16104734b4c043cab8665ab) |
| Pleiade | 7 | Mira | 81 | [Final transaction](https://sepolia.etherscan.io/tx/0x4da24581e6c32873c636618571810dfa44401395fa3e45a4ebb099635b40d341) |
| Octans | 8 | Helios | 85 | [Final transaction](https://sepolia.etherscan.io/tx/0x7e1474f85d610386700a1d2a38d18e6bb44ab418f0e1ae713aca9b8ec405e4e9) |

## NPC attack audit

The audit reconstructed **413 orders** from the completed replays and matched each published NPC route. Of **383 attacks**, **27** were repelled. NPCs made **12** later attempts at a previously defended target still held by the same defender. All 12 succeeded in this series.

The [NPC memory fix](https://github.com/Claoo/ciphex/commit/6a32ffe8a3289ffccd45cd48084b7f1b25e0347d) preserves a known minimum garrison through a repelled counterattack, and Ranked v8 further upgrades NPCs with multi-source super-charge attacks, 2–3 turn active capital defense, and profit-first closing control.
