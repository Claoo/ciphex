# Implementare backend/business local — 18 decembrie 2026

Cod implementat în working tree local; producția, wallet-urile reale și Dockerul online nu au fost operate. Grafica rămâne în chatul principal. Nu este declarată o lansare gata de producție.

## Funcționalitate

- Profil separat ranked-v9-adaptive-1: 21 combinații, economie comună lobby/server/NPC/browser, Standard păstrat la schimbarea hărții, Quick Play Crux35. V9 fără ruleset rămâne legacy, inclusiv 50 runde/rezervă20.
- Catalog public de topologii generat pentru Solidity și JS, validare de coordonate/capitale/permutări, referințe CDTD persistente100–108 în catalogul business. Registry-ul grafic este administrat separat de chatul principal.
- Contracte adaptive distincte, limită60, rezervă adaptivă, catalog și reducere FHE combinată. RankSecretsV9 și RankEntry sunt refolosite ca surse compatibile; bibliotecile cu tip Board distinct au artefacte noi. Nicio adresă existentă nu este suprascrisă.
- Deployment local fixat în configurație prin ID și hash de topologie; registrul verifică chainId31337, factory/model/token/keeper/checkout și hashurile codului. Alt chainId este refuzat. Nu activăm automat un ruleset doar fiindcă version=9.
- Replay de la cadrul0, Play/Pause/Restart, viteze0,5×…10×, filtre și perspectivă fără reset. Intervalele parcurse emit toate evenimentele, seek/hidratarea nu declanșează celebrări. Colecții U/K/X, conectivitate și capitale active autorizate pentru renderer.
- Arhivarea reconstruiește fragmentele per mutare și unitățile, inclusiv K/X la capitală. Citirea arhivelor v9 vechi reconstruiește în memorie, fără rescrierea fișierelor istorice. Datele incomplete sunt null; checkbox-ul nu acordă acces privat.
- Create lobby afișează oferta înaintea clickului și continuă automat către checkout când locurile sunt gata. Autorizarea exactă ERC20/operator temporar se cere numai când lipsește; confirmările wallet-ului rămân. Idempotency, recuperare după broadcast, cont/rețea schimbate, refuz și preț modificat sunt tratate. Player-funded continuă numai pentru contribuția creatorului; ceilalți participanți își autorizează propria intrare.
- API local sintetic, în memorie, pentru catalog/ofertă/lobby/simulare/replay. Nu include renderer sau plăți reale.

## Verificări

- Node: **117 teste trecute**, inclusiv controllerul real directory.mjs executat cu DOM/wallet/API izolate.
- Benchmark combinat: **21** combinații hartă/seed, **31** cazuri FHE, **124** verificări de refuz ACL. Stări și rezultate echivalente.
- Contracte, suita completă actuală: **18 trecute, 0 eșuate**, inclusiv cele trei teste diferențiale și două teste de izolare a fixture-ului. „Mixed withdrawals” folosește acum aleatoriu FHE reproductibil și un traseu explicit de tranzacții legale. Toate cele 120 de aserțiuni originale sunt păstrate, cu trei adăugate în corpul generat; limita de 50 de runde și bugetele de iterații nu s-au schimbat. Aceleași date inițiale sunt confirmate în rularea izolată, în suita completă și în repetarea cu altă ordine. Contractele nu au fost modificate. Eșecul anterior rămâne în contract-final.log; explicația și comenzile sunt în docs/withdrawal-fixture-stabilization.md.
- Comparație diferențială model în clar versus contracte FHE mock: **3 trecute, 0 eșuate**. Gemini20 până la40 mutări, Crux35 și Octans60 câte până la30; compară rezultat, proprietari, unități, rezerve, fragmente, colecții, alive, slot și ended. Valoarea inițială criptată este citită numai prin debuggerul mock în test, nu prin API-ul aplicației.
- Studiu: **2.100 adaptive +700 legacy**, 100 seed-uri/configurație, inițiativă rotită. Conservarea unităților și jurnal separat pentru rezervă cheltuită/absorbită/retrasă/pierdută. Rezultatele sunt ale politicii NPC locale, nu un studiu cu jucători umani.

## Economii măsurate după combinare

Board.configure, seed42, aceeași rezervă în harness pentru a izola catalogul:

| Hartă | Gas baseline | Gas catalog adaptiv | Reducere |
|---|---:|---:|---:|
| Gemini | 1122578 | 800243 | 28.71% |
| Triangulum | 1865410 | 1128263 | 39.52% |
| Crux | 2872313 | 1433548 | 50.09% |
| Lyra | 4001049 | 1710260 | 57.25% |
| Orion | 5367247 | 2028942 | 62.20% |
| Pleiade | 6909913 | 2328925 | 66.30% |
| Octans | 8645272 | 2627739 | 69.60% |

Comenzi FHE echivalente, inclusiv biblioteca Board adaptivă:

| Caz | Reducere gas | HCU baseline → nou | Reducere HCU |
|---|---:|---:|---:|
| attack-1-win | 3.78% | 2148384 → 1378320 | 35.84% |
| attack-3-win | 2.51% | 3118384 → 2348320 | 24.69% |
| attack-6-win | 1.58% | 4573384 → 3803320 | 16.84% |
| reinforce-1 | 6.38% | 1533288 → 763224 | 50.22% |

Fiecare caz măsurat economisește770.064HCU. Acestea sunt receipts EVM locale și HCU emise de executorul mock, **nu** timp TFHE real, factură Sepolia sau economie totală pe partidă. Nu adunăm procentele și nu atribuim automat un câștig FPS structurii CDTD. Bugetul conservator existent de admitere este păstrat; creșterea plafonului la0,0025SepETH nu este activată.

## Studiu de durată

Partide cu victorie în limita configurată, din100/configurație:

| Locuri | Blitz | Standard | Campaign |
|---|---|---|---|
| 2 | 20 runde: 58/100 | 30 runde: 84/100 | 45 runde: 98/100 |
| 3 | 20 runde: 40/100 | 30 runde: 67/100 | 45 runde: 91/100 |
| 4 | 25 runde: 58/100 | 35 runde: 83/100 | 50 runde: 100/100 |
| 5 | 25 runde: 66/100 | 35 runde: 86/100 | 50 runde: 98/100 |
| 6 | 25 runde: 67/100 | 40 runde: 95/100 | 60 runde: 97/100 |
| 7 | 25 runde: 73/100 | 40 runde: 91/100 | 60 runde: 97/100 |
| 8 | 25 runde: 77/100 | 40 runde: 95/100 | 60 runde: 97/100 |

Intervalele Wilson95%, distribuția pe locuri, mișcările și rezerva cheltuită sunt în summary.json. Jocurile brute sunt în games.ndjson. Aceste date înlocuiesc presupunerile statistice neverificate din documentul inițial; nu demonstrează singure echilibrarea.

## Fișiere și rulare

- Plan: docs/rounds-cdtd-unified-implementation-plan.md.
- Interfață cu grafica: docs/graphics-finalization-plan.md și ranked/public/replay.mjs; evenimente ciphex:state, ciphex:replay, ciphex:intent în game.mjs. Hostul persistent există, dar noul renderer nu este montat.
- Laborator: design/local-replay-lab/README.md. Pornire: node design/local-replay-lab/server.mjs 8817, doar127.0.0.1. Oprire Ctrl+C.
- Probe: artifacts/backend-implementation/{node-tests.log,contract-stable.log,fixture-repeat.log,fixture-preservation.json,contract-final.log,differential.log,hardhat/results.json,hardhat/receipts/,study/summary.json,study/games.ndjson}.
- Copii de referință înaintea editărilor: artifacts/backend-implementation/before/.

## Rămas înainte de producție

Integrarea vizuală și verificarea în browser cu rendererul final, verificarea wallet-ului real într-un mediu de test separat, măsurarea latenței FHE reale și revizuirea explicită a pachetului de deployment. Reparația fixture-ului economic nu reprezintă o validare a euristicii NPC pe orice distribuție aleatoare. Nu există un server de producție pornit de aceste teste și nu s-a publicat cod.
