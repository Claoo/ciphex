# cipheX — lansarea completă adaptivă, 18 decembrie 2026

**Lansarea adaptivă este online și acceptarea publică a trecut.** Release
`20261218T103034Z-e1c15200` are status final
`adaptive-public-acceptance-verified`. Partida nouă reală de producție,
settlement-ul, replay-ul și verificările vizuale au trecut; limitele de
acoperire sunt păstrate explicit mai jos. Rezumatul browserului are timestamp
verificat `2026-12-18T10:40:07.373Z`. Finalizarea a actualizat numai metadata
release-ului, fără tranzacții sau schimbări de runtime.

## Versiunea concretă

- Imagine finală:
  `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf`.
- Build: `f1920696-bff1-40a7-b614-ba2cf2e0d1ca`, SUCCESS, 09:46:30 UTC.
- Regulile cerute: `ranked-v9-adaptive-1`, 21 configurații pe șapte hărți.
- Topologie comună:
  `334bade3fbd714e76247ada40ddfc714c43473fb857c5431c2db59b24c97ff71`.
- Catalog CDTD: 60 fișe / 99 relații; ancore backend 100–108.
- Diferența față de `9130…`: corecția progresului animației focus și testul ei.
  Contractele și backendul sunt identice. 29 regresii în container PASS.
- Dovezi build/surse/quote: `artifacts/release-candidate/camera-final/`.

## Matricea cerută pentru meciurile noi

| Hărți | Runde Blitz / Standard / Campaign | Rezerve corespunzătoare |
|---|---|---|
| Gemini, Triangulum | 20 / 30 / 45 | 15 / 20 / 25 |
| Crux, Lyra | 25 / 35 / 50 | 15 / 20 / 25 |
| Orion, Pleiade, Octans | 25 / 40 / 60 | 20 / 25 / 30 |

Quick Start: Crux Standard, 35 runde / rezervă 20. Configurația trebuie să fie
aceeași în meniu, quote, economie, NPC și contractul efectiv selectat.

## Dovezi staging și limite

| Probă | Stare | Dovezi / limită |
|---|---|---|
| Deployment adaptiv staging | PASS | 10 contracte, runtime/biblioteci și 21 profiluri verificate; nu sunt adresele producției |
| Gemini 20 / 15 | PASS | 83 / 83 decontat, 1.664 comparații replay, trei comenzi FHE |
| Crux 35 / 20 | PASS | 14 mutări / 15 cadre, 175 / 175, 9.000 comparații |
| Octans 60 / 30 | PASS, exit 0 | `ranked-b41c2e8f9e281cbd2dda845f`, 29 mutări / 30 cadre, opt retrageri, 389 / 389, 58.800 comparații, trei comenzi FHE |
| Play by Link / guest | PASS, exit 0 | `ranked-dc73095d50727e4f4e5ea7e1`, 24 mutări / 25 cadre, o retragere, 83 / 83, 5.200 comparații, trei comenzi FHE; atinge slot 40 = 20 runde |
| NPC real | PASS | `ranked-0f17351608098b20566d4730`, 18 mutări / 19 cadre, 14 mutări NPC, 3.952 comparații, trei comenzi FHE, o retragere, 83 / 83; privacy/replay verificate |
| Capacitate 10 / 11, imagine finală | PASS, fixtures izolate | `artifacts/release-candidate/adaptive-capacity/exact-image-final.json`: 10 admise, 11 refuzată, lobby plătit pus în coadă / admis ulterior; zero cereri rețea și zero semnări |
| Browser public pe imaginea finală | PASS, inclusiv replay-ul meciului nou | `adaptive-browser-live/acceptance.json`: 21 profiluri, 11 verificări rută/viewport, HTTP 200, zero erori/overflow la 1440 și 390 px; probă anonimă, fără wallet sau plată |

Corecție de raportare: runnerul guest anterior a emis constant `endedEarly:true`.
Pentru partida guest de mai sus, replay-ul indică atingerea limitei de runde.
Originalul rămâne păstrat; runnerul nou calculează terminarea, iar verificarea
finală staging derivă independent rezultatul și păstrează `legacyReportedEndedEarly`. Dovada este
`artifacts/release-candidate/camera-final/staging-upgrade.json`: guest
`finalSlot=40`, `slotLimit=40`, `endedEarly=false`. Toate cele cinci cazuri
terminate au fost păstrate la trecerea staging `9130…` → `96d2…`, fără schimbări
în starea privată sau nonce.
Nu se transformă această corecție într-o afirmație că Octans a parcurs 60 de runde.

## Porți de producție — dovezi executate și restanțe

| Poartă | Stare | Dovadă |
|---|---|---|
| Quote și deployment contractual | PASS | `camera-final/production-deploy.json`: quote proaspăt affordable, apoi `ADAPTIVE_DEPLOYMENT_VERIFIED`, 10 contracte / 21 profiluri |
| Oprire exclusivă și jurnal reconciliat | PASS înaintea operațiilor | `pre-production-state-audit.json`: pending false / queued 0; `post-production-state-audit.json`: aceeași stare idle, receipts 1.022 → 1.032 |
| Backup înaintea deployment-ului contractual | PASS | `20261218T102718Z-5137a069`, 44 fișiere, SHA256 `6196f42014dae645904a027a0e87d145fb039f9d986bc0b71fd6571a48dfb039`; consistent + restaurări local/GCS verificate |
| Manifest și bytecode de producție | PASS | `camera-final/production-manifest.json`, deployment `adaptive-live-20261218`, chain 11155111, hashuri de cod și cele 21 profiluri verificate |
| Backup înaintea activării și retragerii listelor vechi | PASS | `20261218T103034Z-e1c15200`, 48 fișiere, SHA256 `c0c8c8f89e194b8a775e3e7f0a858765a6d3d4fd25c108a898fa07772e3b407b`; consistent + restaurări local/GCS verificate |
| Activare imagine / manifest / capacitate 10 | PASS | Release `20261218T103034Z-e1c15200`; `production-runtime.json`: app healthy, zero restarturi, imagine `96d2…`, administratorul aprobat configurat |
| Toate ID-urile vechi retrase din liste | PASS | `production-activation.json`: 12 din 12 retrase; `retired-state-preservation.json`: 12 înregistrări și 15 fișiere păstrate identic cu backupul proaspăt; fără rambursări on-chain; listele publice vechi sunt goale |
| API public / CDTD / profiluri | PASS | `public-activated.json` la `2026-12-18T10:31:28.513Z`: ready/adaptiveReady true, ruleset adaptiv, 21 profiluri, limită 10, active 0/free 10 la acel instantaneu |
| Rute și formular Create public | PASS, anonim | `adaptive-browser-live/acceptance.json`, 21 profiluri și 11 verificări rută/viewport, zero erori; nu testează extensia wallet/plata |
| Proveniența camerei corectate | PASS | `adaptive-browser-live/production-board-provenance.json`: GET public fără override, SHA256 `041e1d49fe81c78ee29d53443e9716adf0124d39526adf1d06230ac3236c2d1d` identic cu modulul candidat; această probă nu simulează interacțiunile camerei |
| Partidă nouă de producție și rezultate/replay | PASS | `production-smoke-evidence.json`: Gemini `ranked-590ec7ff4f64e1961309c487`, 20 runde / rezervă 15, 7 mutări / 8 cadre, trei comenzi FHE, 1.664 comparații, 83 / 83, privacy/replay verificate |
| Metadata finală și raport | PASS | `production-completion.json`: status `adaptive-public-acceptance-verified`, metadataWritten true, runtimeChanged false, transactionsSent false; limitele sunt documentate mai jos |

Factory: `0x2f690be8c196c5800A7bB6A3976abc0DEf01E622`; model:
`0xAF2D58617024C0d073fcF119693Aa0466083DB7D`; checkout:
`0x2d2219614E24B0F96628Bb1Df443ed0FF2935015`. Bundle contractual:
`ba7df93dd75ecc00c6312eacc795de58f5b5fa64b98d2d9a75f95c972d5d706a`.
Dovezile de mai sus sunt în `artifacts/release-candidate/`; denumirile scurte
`camera-final/` și `adaptive-browser-live/` se raportează la acest director.

## Acceptarea finală în producție

`camera-final/production-smoke-evidence.json` confirmă un meci real prin API-ul
public, factory/model adaptive de producție și FHE Sepolia: creare/plată,
attack/transfer/reinforce criptate, retrageri controlate, settlement și replay.
Meciul `ranked-590ec7ff4f64e1961309c487` a încheiat după 7 mutări, înaintea
limitei de 20 runde; nu este o probă de anduranță integrală. Inițial, fiecare
jucător are rezerva 15. Conservarea este exactă: **83 / 83**, cu 1.664 comparații
numerice și opt cadre autorizate.

Browserul a citit direct producția HTTPS, fără override-uri, identitate injectată
sau tranzacții suplimentare. `adaptive-browser-live/production-summary.json` și
`ranked-590ec7ff4f64e1961309c487-replay.json` confirmă:

- replay de la **0 la 7**, **10×**, toate cele șapte evenimente traversate;
- filtrele și perspectiva schimbate în Play, fără oprire sau reset;
- focus **220%**, mouse wheel **173%**, Fit **100%**;
- scroll Match History păstrat **31 → 31 px** după selectare;
- ecran de 390 px fără overflow, zero erori sau resurse blocate.

Păstrarea datelor vechi a fost verificată prin comparație cu backupul de activare
restaurat privat: **12 meciuri și 15 fișiere identice byte-for-byte**;
13 intrări curente includ partida nouă de smoke. Inventarul comparat are SHA256
`d43c835e1768bbd1de9b5ea08a8cc1db46d7448d125397894a00ac93a2bca4b6`.
Dovada este `camera-final/retired-state-preservation.json`.

`camera-final/production-completion.json` consemnează finalizarea metadata pentru
release-ul exact, după probele externe și reverificarea live a celor 21 profiluri,
capacității 10, cadrelor publice complete și settlement-ului. Helperul are zece
teste locale trecute, validează schema publică prin `Release`, păstrează restul
metadata și sincronizează raportul sub lock-ul release-ului. Nu reactivează
aplicația, nu resetează datele și nu trimite tranzacții.

## Reconcilierea controlată înaintea deployment-ului

Opțiunea locală `--apply --drain` este verificată prin **18 teste Python și
4 teste JS offline**, inclusiv signerQueue vechi real și tranzacții semnate
cu ethers în test. Cere imaginea legacy `4b9…` exactă, app healthy, lock exclusiv
și absența ambelor containere helper. Trage imaginea candidat înainte de oprire,
păstrează o copie privată 0600 a jurnalului și permite numai reconcilierea
semnăturilor deja persistate, cu verificări de ID înregistrat, chain, expeditor,
hash, nonce și preflight. Nu creează semnături sau tranzacții de înlocuire.
Limita este 115 secunde în JS și 120 secunde pentru procesul exterior.

Un jurnal încă pending sau un helper rămas activ lasă workerul oprit pentru
recuperare explicită. După idle, backupul complet local/GCS este verificat
înaintea oricărei semnături adaptive. Aceste teste descriu garanțiile helperului;
nu înlocuiesc dovezile tranzacțiilor și backupurilor executate în producție.

## Păstrarea datelor și recuperarea

Eliminarea vechilor meciuri din listări înseamnă retirement administrativ după
backup. Nu se șterg cheile, statele, jurnalul sau evidența financiară și nu se
pretinde anularea blockchain-ului ori rambursarea automată a fondurilor blocate.

Deployment-ul contractual și activarea aplicației sunt două operații distincte,
cu backup verificat înaintea fiecăreia. Dacă rămân tranzacții pending ale
deployment-ului, workerul vechi rămâne oprit până la reconcilierea explicită a
acelui flux. După pornirea noii versiuni nu se restaurează automat starea veche.
Rollback-ul legacy după crearea jocurilor adaptive necesită o analiză separată
de compatibilitate; nu este garantat de backupul fișierelor.

## Afirmații care nu sunt acoperite de aceste probe

- Zece meciuri reale FHE simultane / debit susținut VM și RPC.
- Anduranță Octans prin toate cele 60 de runde.
- Toate combinațiile de extensii wallet, reconectare și dispozitive.
- FPS/memorie pe un set de dispozitive reale documentate.
- NPC studies din How to Play ca partide on-chain: sunt simulări publice,
  etichetate; tutorialul basic include un atac înregistrat, nu un sandbox liber.

Cauza release-ului parțial anterior și cronologia corecțiilor sunt păstrate în
[full-release-correction-2026-12-18.md](full-release-correction-2026-12-18.md).
