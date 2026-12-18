# Verificare implementare — 18 decembrie 2026

> **Stare curentă: lansarea adaptivă este online și acceptarea publică a trecut.**
> Release `20261218T103034Z-e1c15200`, status `adaptive-public-acceptance-verified`:
> backend adaptiv, 21 profiluri, capacitate 10, meci nou real și replay verificate.
> [Raportul final, backupurile și limitele](adaptive-online-release-2026-12-18.md).
> Textul de mai jos este istoric; publicarea legacy parțială nu este confundată cu
> această lansare. [Cauza și corecția](full-release-correction-2026-12-18.md) rămân documentate.

## Pregătirea publicării — dovezi mai recente

Candidatul final este `candidate-a503aeef3cf2a2d5`, imaginea fixată prin digest
`fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b`.
Buildul și probele pe imaginile exacte vechi/noi au trecut. Backupul de producție
`20261218T071416Z-3fd8d99b` a fost restaurat/verificat separat din copia locală și
din GCS. Nu s-a schimbat imaginea aplicației publice.

Pe staging izolat, Sepolia/FHE real: creare, plată exactă, wallet + guest,
30 mutări, 31 cadre, settlement78/78 tokenuri și privacy/replay PASS.
În browser pe imaginea finală: pagini desktop/mobil fără erori/overflow,
replay0→30 la10×, filtre/perspectivă fără oprire, focus/wheel, scroll istoric păstrat.
Nu este o verificare a extensiei MetaMask sau un test de încărcare concurentă.
Statusul detaliat și ultimele probe rollback se află în
[release-preparation-2026-12-18.md](release-preparation-2026-12-18.md) și
[release-compatibility.md](release-compatibility.md); acestea prevalează asupra
numărului vechi de teste și porților marcate restante în secțiunea următoare.

## Status actual — integrarea candidatului public

Această secțiune înlocuiește concluziile istorice de mai jos despre host ascuns,
renderer separat și manifest 29/36. Nu declară deployment online.

- Rendererul canonic este `ranked/public/presentation/board.mjs`, montat vizibil
  în `game.mjs`. Clientul local și tutorialul reutilizează modulele publice.
- Hartă pătrată, focus/wheel/pan, 2D/Board, stele, nave/scuturi, hangar exterior,
  fragmente autorizate, No Link, contur capitală, recap și replay sunt integrate.
  Schimbarea în 2D anulează efectele active/cozile; seek rămâne fără celebrare.
- Rutele Create/Matches/Archives/How to play sunt servite public, alături de
  13 lecții, 7 studii NPC sintetice și cele 5 filme finale `transparent-v3`.
- Catalogul CDTD comun are **60 fișe / 99 relații**, inclusiv ancorele 100–108,
  verificat cu validatorul aeVea Studio și hashuri ale activelor publice.
- **195 teste Node PASS**, **16 teste Python release PASS**; separat, 6 probe
  PowerShell ale wrapperelor și 68 probe HTTP pentru media/rute trecute.
  Logul Node: `artifacts/release-candidate-node-tests.log`.
- Browser: clientul public real cu arhive locale în mod read-only; Gemini replay
  0→37 la 10×, filtre/perspectivă fără oprire, focus 215%, Octans 97 celule,
  desktop/mobil fără overflow și fără erori. Toate 13 lecțiile și 7 studiile
  încărcate; capitol video 29.916667 secunde, subtitrări și layout verificate.
- Intro/outro sunt scene SVG ușoare legate de lifecycle, cu Skip; nu sunt încă
  filme cinematice complete. Profilarea pe dispozitive lente rămâne deschisă.
- Modurile adaptive rămân **local-only**. Nu activăm contracte/profiluri adaptive
  pe Sepolia prin acest release de imagine.

Snapshot public izolat: `artifacts/release-candidate/candidate-3d18cc0270eb7a49`;
268 fișiere, 97.529.270 bytes, fără chei, date de meci sau backendul mock.
Buildul Cloud candidat a trecut: 67 contracte compilate și 32 teste în container.
Preflight Linux read-only a trecut, fără schimbarea aplicației live.
Staging wallet/guest/FHE real, compatibilitatea
rollback pe checkpoint și restaurarea copiei descărcate din GCS rămân porți de release.

## Istoric al verificărilor anterioare

Verificare a working tree-ului și teste rulate din chatul principal. Side chatul încă lucrează la backend; acesta este un instantaneu, nu declarația unei versiuni finalizate. Auditul nu modifică logica aplicației.

## Actualizare după audit

Aplicația locală contract-backed există acum în `design/local-app`, servită pe http://127.0.0.1:8820/ de `design/local-contracts`. Fluxul Create→plată fictivă→meci interactiv→rezultate→Watch replay a fost verificat în browser; Gemini 37 mutări/89 tranzacții, Octans 177 mutări/385 tranzacții după retragere. Sunt verificate refresh, focus/wheel, 2D/Board și replay 0→10× cu filtre/perspective schimbabile. Documentație: `design/local-app/README.md`.

Ultima cerință restabilește chenarul animat U/K/X peste hartă, independent de zoom, și păstrează bara de jos. Navele, scutul detaliat și coregrafia atac/transfer/reinforcement sunt conectate la datele autorizate în interfața locală. Sunt 41 de teste grafice/UI trecute și probe browser pentru atac, atac respins, transfer, reinforcement și dimensiunea constantă a chenarului (330×210 px la 220% și 286% zoom). Intro/outro, CDTD comun și montarea rendererului în produs rămân separate. Constatările de mai jos sunt instantaneul anterior construirii interfeței locale, nu statusul ei actual.

## Rezultat

Backendul și probele grafice sunt implementate local, dar faceliftul nu este conectat la aplicația de joc. `presentation-host` este creat cu `hidden=true`; game.mjs emite datele, însă noul overview nu consumă `ciphex:state`/`ciphex:replay` și pornește din `overviewModel()` sintetic. Nu există încă o partidă completă parcursă cu noua grafică și datele backendului.

| Componentă | Stare verificată |
|---|---|
| Hexuri, scuturi, tunuri comune, stele, nave | Implementate în probe locale, cu deciziile vizuale validate |
| Capitale și hangare | Poziții reale, hangare exterioare; navele hangarului apără în exterior |
| Gemini/Octans și navigare | Overview 25/97 sisteme, 2D/Board, culori naturale/identitate, focus automat, wheel și pan |
| Atac win/loss, transfer, reinforcement | Demonstrații locale și teste; încă separate de rendererul jocului real |
| Fragmente | U în proba veche; noul overview are încă indicatori HTML fixați; K/X și playerul complet lipsesc |
| Date pentru renderer | collectionMasks, schimbări, conectivitate, capitale, ceas, lifecycle și intenții UI există în cod |
| Replay | Logică Play/Pause/seek/.5×…10×, perspective, filtre și reconstruirea istoriei implementate local; noua grafică încă neconectată |
| Lobby/checkout | Controller și integrare locală Create→autorizare/plată; teste cu wallet/API izolate |
| Profiluri/topologii/contracte adaptive | Module și artefacte prezente; compatibilitate legacy și activare locală controlată |
| CDTD | Backend catalog cu 100–108 există; ancore validate Studio. Manifestul grafic are încă 29 fișe/36 relații, fără extensia comună |
| Intro/outro | Scenele faceliftului comandate de lifecycle nu sunt implementate; existența fișierelor video istorice nu înseamnă această integrare |
| Profilare și integrare finală | Lipsesc benchmarkul rendererului complet și verificarea end-to-end pe toate cele 7 hărți |

## Verificări efectuate acum

- `node --test design/board-probe/presentation.test.mjs design/board-probe/combat-lab/*.test.mjs`: **31 PASS, 0 FAIL**.
- `node --experimental-vm-modules --import ./tools/backend-register.mjs --test ranked/*.test.mjs design/local-replay-lab/*.test.mjs`: **117 PASS, 0 FAIL**.
- Raport Hardhat existent, citit, nu rerulat în acest audit: 21 verificări de topologie/configurație, 31 cazuri combat, 124 verificări ACL; FHE mock pe chainId 31337, nu performanță criptografică Sepolia.
- Studiu existent: 2.800 partide sintetice (2.100 adaptive + 700 legacy), seed-uri 0…99. Nu este dovadă de echivalență completă cu contractele.
- Actualizare verificată în log după încheiere: `AdaptiveDifferential` are **3 PASS** (47 s): Gemini 20 runde, până la 40 mutări; Crux 35 și Octans 60, câte 30 mutări, comparate cu tranzițiile contractelor FHE mock.
- Actualizare contractuală: noua execuție `contract-stable.log`, verificată direct în log, are **18 PASS** (2 min), inclusiv „Mixed withdrawals”, testele diferențiale și izolarea RNG. Aceasta înlocuiește rezultatul istoric 12 PASS / 1 FAIL din `contract-final.log`. Blocajul testului este închis pentru această execuție; verificarea integrată a aplicației rămâne separată.
- Rapoartele `backend-local-status.md` și `backend-local-implementation-report.md` au fost publicate ulterior de side chat; existența lor a fost verificată. Conțin detaliile backendului și economiile măsurate; nota inițială privind absența lor nu mai este actuală.

## Lucru rămas, în ordinea integrării

1. Consumatorul grafic al datelor autorizate și hostului persistent; păstrarea selecției/camerei și aceeași cronologie pentru hartă/focus/replay.
2. Cele 13 piese U/K/X și trei animații distincte, HUD și hartă, chenar deasupra hărții, unknown/gain/loss/inheritance/seek.
3. Renderer comun și catalog CDTD recompilat cu referințele backend și activele noi; înlocuirea variantelor grafice vechi și duplicate.
4. Toate operațiile și rezultatele legate la evenimente autoritative, pe toate cele 7 hărți.
5. Intro/outro legate la provisioning/settlement, apoi verificarea completă locală și profilarea.
6. Verificarea aplicației complete și, separat, pregătirea unei versiuni de lansare. Regresia contractuală locală are acum 18 PASS; nu s-a efectuat deployment în cadrul auditului.

Responsabilitățile și criteriile detaliate rămân în `graphics-finalization-plan.md` și `rounds-cdtd-unified-implementation-plan.md`.
