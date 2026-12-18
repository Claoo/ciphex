# Laborator backend local pentru replay

Model determinist cu date sintetice, API JSON și logică de timp pentru rendererul deținut de chatul principal. Fără pagină grafică, wallet, RPC extern sau deployment. Nu este un simulator complet Sepolia și nu măsoară latența FHE reală ori decontarea tokenurilor.

Din rădăcina proiectului:

```powershell
node --test design/local-replay-lab/model.test.mjs
node design/local-replay-lab/export.mjs
node design/local-replay-lab/server.mjs 8817
```

Ultima comandă pornește explicit serverul numai pe `127.0.0.1`; oprire cu Ctrl+C. Exportul scrie în directorul ignorat `artifacts/local-replay-backend/fixtures/`, câte un JSON pentru cele șapte hărți și un `index.json`.

Endpointuri GET:

- `/health`: stare și listă de endpointuri.
- `/api/profiles`: cele 21 combinații adaptive de locuri/runde/rezerve.
- `/api/simulate?seats=4&rounds=35&seed=42&profile=adaptive`: partida sintetică completă.

`POST /api/local` oferă un backend în memorie pentru integrarea cu grafica. Operații: `catalog`, `creationQuote` (cu `config`), `room` (cu cheia ofertei), `viewLobby`, `join`, `launch`, `replay` și `replayData`. Actorul implicit este `local-player`; nu este un cont wallet. `launch` generează o partidă sintetică, fără plată sau tranzacții. `replay` folosește proiecția și măștile autorizate din modulele aplicației; `replayData` oferă fixture-ul complet sintetizat.

Exemplu de configurație pentru ofertă:

```json
{"op":"creationQuote","config":{"humans":1,"npcs":7,"rounds":60,"rulesetId":"ranked-v9-adaptive-1","visibility":"private","funding":"maker"}}
```

Folosește `key` primit în `{"op":"room","key":"…"}`, apoi `id` în `launch` și `replayData`. La `replay`, `index:0` este începutul, `perspective:-1` este public, 0…n−1 este perspectiva unui participant, n este observatorul; filtrele `neutralUnits` și `fragments` sunt opționale. Endpointul acceptă numai hostul 127.0.0.1 și refuză POST din alt origin. Nu pornește automat servere și nu modifică starea aplicației reale.

## Date pentru integrare

`schema: 1`, `source: local-clear-synthetic-v9`. `config` include locuri, runde, seed, profil și rezervă. `map` include numele, celulele, capitalele, etichetele și vecinii. `frames[0]` este starea inițială, cu `move: null`; cadrele următoare sunt stările după fiecare mutare. Fiecare cadru păstrează proprietari, unități, rezerve, fragmente, conectivitate, perspective și evenimentul mutării. `summary` descrie rezultatul sintetic și numărul mutărilor.

Rendererul poate importa fixture-urile direct. API-ul nu servește fișiere grafice și nu configurează CORS general. Modelul poate fi importat prin `simulate()` într-un harness local.

Datele complete din aceste fixture-uri sunt **sintetice și omnisciente**. Adaptorul de producție trebuie să furnizeze separat numai datele autorizate pentru participant/cadrul istoric. Nu conecta acest endpoint la jocurile reale și nu considera filtrele vizuale mecanisme de autorizare.

`ReplayClock` pornește în pauză la poziția 0, suportă 0,5×…10×, seek, Play/Pause și oprire la final. Integrarea browserului trebuie să suspende ceasul la ascunderea tabului și să păstreze timpul la schimbarea filtrelor. Modulul nu implementează aceste evenimente DOM.

## Verificare și limite

Testele laboratorului acoperă matricea de 21 configurații la seed 42 și conservare, reproducibilitate/prioritate rezervă, moștenire K/X fără U, ceas, API și fluxul lobby→replay. Exportul include șapte partide la seed 42, modul Standard. Studiul separat în `artifacts/backend-implementation/study/` conține 2.100 partide adaptive și 700 legacy, seed-uri 0…99 și inițiativă rotită.

Modelul reutilizează topologia, validarea și politica NPC existente. Trei teste diferențiale pe Gemini, Crux și Octans compară tranzițiile în clar cu contractele FHE mock; acestea nu acoperă toate traseele posibile. Benchmark-ul combinat curent este în `artifacts/backend-implementation/hardhat/`, iar cel inițial în `artifacts/optimization-bench-20261218/`; măsurătorile lor nu provin din acest simulator.

Planul comun și delimitarea fișierelor: `docs/rounds-cdtd-unified-implementation-plan.md`, secțiunile 10–13. Grafica aparține chatului principal; acest director conține numai backend și logică de replay.

Validarea completă, din rădăcina proiectului:

```powershell
node --experimental-vm-modules --import ./tools/backend-register.mjs --test ranked/*.test.mjs design/local-replay-lab/*.test.mjs
node tools/build-adaptive.mjs
node tools/study-adaptive.mjs
```

În `artifacts/backend-implementation/hardhat`, `node hh.cjs test` compilează și rulează contractele numai pe chainId 31337 în procesul de test. Folosește dependențele deja instalate în benchmarkul inițial, prin junction-ul local `node_modules`; nu face install sau RPC extern. Suita curentă are 18 teste trecute, inclusiv fixture-ul economic stabilizat și verificările de izolare; logul anterior eșuat rămâne separat. Din rădăcină, `node tools/verify-withdrawal-fixture.mjs` confirmă păstrarea celor 120 de aserțiuni originale și a limitelor. Detalii în `docs/withdrawal-fixture-stabilization.md`.
