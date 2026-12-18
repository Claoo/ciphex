# Corecția publicării și criteriile versiunii complete

> **Stare finală: versiunea adaptivă este online și acceptarea publică a trecut.**
> Release `20261218T103034Z-e1c15200`, status `adaptive-public-acceptance-verified`.
> [Raportul final și limitele testării](adaptive-online-release-2026-12-18.md).
> Secțiunile următoare păstrează cauza erorii și cronologia, inclusiv stările intermediare.

Responsabilitate: coordonarea release-ului a restrâns greșit obiectivul complet
la o imagine compatibilă cu regulile legacy. Planurile inițiale includeau deja
contractele adaptive, turele/rezervele recalibrate, optimizările FHE și CDTD.
Nu a existat o renunțare a utilizatorului la aceste cerințe.

## Dovezi pentru cauză

- Planul comun `rounds-cdtd-unified-implementation-plan.md` include activarea
  manifestului nou și verificarea online în P5.
- Documentele ulterioare de execuție au introdus greșit „adaptive local-only”
  ca limită a publicării și apoi au folosit formulări generale de finalizare.
- Testul `tools/staging-prep/full-flow.mjs` cerea explicit `!adaptiveReady`
  și crea un meci legacy de 15 runde. Rezultatele sale rămân reale, dar probează
  compatibilitatea legacy, nu livrarea backendului adaptiv.
- Browserul a verificat Matches fără lista populată a unui utilizator.
  Astfel a fost ratată colapsarea coloanei de text a cardurilor; proba nouă
  folosește liste populate la cinci rezoluții.

Compilarea contractelor adaptive nu înseamnă deployment sau folosirea lor.
Catalogul CDTD grafic există, dar nu dovedește traseul contractual adaptiv online.

## Obiectiv confirmat ulterior de utilizator

Versiune nouă completă, reguli adaptive pentru toate meciurile noi, zece meciuri
simultane, eliminarea meciurilor vechi din listele active după backup. Datele
financiare, cheile, tranzacțiile și contractele blockchain nu se șterg.
O partidă retrasă din liste nu se declară automat decontată sau rambursată.

## Monitor verificabil

| Cerință | Stare la deschiderea acestei corecții | Dovada necesară pentru închidere |
|---|---|---|
| Backend adaptiv Sepolia | Implementare locală; online legacy | Manifest verificat, bytecode, factory/model/checkout și ruleset online |
| 21 profiluri | Matrice locală existentă | Meniu, quote, economie și contract cu aceleași rounds/reserve/entry |
| CDTD și optimizări | Catalog și surse locale | Hash comun și legarea efectivă a bibliotecilor adaptive |
| Reproducibilitate | Verificare nouă PASS | Generare identică din surse versionate, verificată și în build |
| 10 meciuri | Teste locale PASS | Configurație runtime 10, admiterea a 10 rezervări și refuz/queue la 11 |
| Gas pe sold real | Patch existent, teste PASS | Runtime nou și garda pending, fără plafonul nominal al vechiului quote |
| Carduri Matches | Fix local, cinci rezoluții PASS | Aceeași verificare pe site cu listă populată |
| Reset liste | Autorizat; încă neexecutat | Backup restaurat local/GCS, jurnal reconciliat, toate ID-urile vechi retrase |
| Traseu complet | Doar probe legacy publicate anterior | Meciuri adaptive reale pe tieruri, fonduri/settlement/replay verificate |

## Regula de finalizare

Fiecare cerință se leagă de configurația/contractul efectiv online și de o probă.
Testele pe mock, staging și producție sunt raportate separat. Orice diferență de
scop rămâne explicit restantă; nu se închide prin schimbarea criteriului de test.
După primele mutări adaptive, rollback la backendul legacy nu este declarat
compatibil: restaurarea backupului nu poate anula tranzacțiile blockchain.

## Progres verificat — 18 decembrie, 09:05 UTC

- Producție: numai hotfix CSS, release `20261218T083808Z-5dc435b0`;
  cele 9 partide existente rămân vizibile. Detalii în `css-hotfix-2026-12-18.md`.
- Candidatul complet `sha256:cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d`
  este compilat și rulează pe staging izolat. Cele 10 contracte Sepolia,
  bytecode-ul/bibliotecile, hashul CDTD și toate cele 21 profiluri sunt verificate.
- API staging: `adaptiveReady=true`, `ranked-v9-adaptive-1`, capacitate 10.
  Acest rezultat nu dovedește încă activarea pe domeniul public.
- Gemini: PASS pe contracte reale, 20 runde / rezervă 15, trei tipuri de ordine
  FHE, decontare 83/83, 1.664 comparații numerice de replay. Chrome: frame 0,
  10×, filtre/perspectivă în Play, scroll păstrat, focus/zoom și desktop/mobil PASS.
- Crux: 35 runde / rezervă 20 verificate pentru toate cele patru locuri;
  cele trei ordine FHE confirmate; decontare confirmată, autorizarea arhivei
  încă în curs. Octans, Play by Link și NPC rămân de executat.
- Quote de deployment producție, strict read-only: plafon estimat
  `277055770770488 wei`, sold `2281155552991971444 wei`, accesibil în limitele
  revizuite. Nicio tranzacție de deployment adaptiv în producție încă.

Probele contractuale folosesc retrageri controlate pentru a verifica întregul
traseu până la decontare/replay. Nu sunt prezentate ca anduranță până la ultima
rundă. Proba de capacitate 10/11 trebuie de asemenea separată de debitul a zece
partide FHE jucate simultan.

## Blocaj găsit de proba Octans — 09:12 UTC

Crux a încheiat PASS (14 mutări, 15 cadre, 9.000 comparații, 175/175 decontat).
Octans a oprit **înainte de semnarea `create`**: estimarea cu marja de 25% era
19.619.103 gas, peste plafonul local obișnuit 16.777.216. Plata confirmată și
checkpoint-ul sunt păstrate; nu se creează o a doua plată pentru reluare.

Corecția extinde plafonul de 30 milioane numai la eticheta exactă
`ranked-<id>:create`, ținta nenulă și selectorul ABI `createV8` (`0xa982347b`).
Ținta este aleasă/verificată de traseul existent factory/model/keeper; funcția
de clasificare a plafonului nu este prezentată ca registru de adrese autorizate.
Ordinele obișnuite, soldul disponibil, rezervările pending și limita nonce
rămân neschimbate. 11 teste locale PASS, review independent PASS.

Imagine corectată:
`sha256:81b1302af4891fbf2f678dd5a9574e221510cfdabf801a0092c21594ef9b5198`,
Cloud Build `a0790f19-dd6e-42c5-9c6b-c0c1717bcd75` SUCCESS.
Este derivată din candidatul `cd4733…`, cu numai `arena/gas-policy.mjs`,
`arena/chain.mjs` și testul asociat schimbate. Artefactele Solidity, bundle-ul
și grafica sunt identice. Contextul reproductibil și hashurile sunt în
`artifacts/release-candidate/octans-gas-hotfix/`.

Confirmarea reală Octans rămâne obligatorie; testele locale nu înlocuiesc
acceptarea tranzacției de rețea. Producția rămâne pe hotfixul CSS în acest timp.

## Politica finală de gas — 09:26 UTC

Crearea Octans s-a confirmat (`0xe7f3c1df42baa4129ef3a00ef69db6f28c4191b923353b5b76918c2dfaf7ee57`,
15.315.318 gas consumați). Prima inițializare `seed 0` a identificat aceeași
limită fixă, înainte de semnare. Prima tranșă era deja minimă și inițializează
rezervele tuturor jucătorilor; micșorarea lotului nu rezolvă acest cost.

Excepția temporară pe selector este înlocuită cu `networkGasCeiling: true`
exclusiv în treasury Ranked. Limita tehnică vine din ultimul bloc RPC valid;
soldul real, toate costurile pending, nonce-ul și garda meciului rămân obligatorii.
Se păstrează marja estimării cât încape în bloc; estimarea însăși peste limita
blocului se refuză. Jurnalul include numărul/hashul blocului și limita observată.
Instrumentele standalone păstrează limitele fixe și bugetele explicite.

13 teste focalizate PASS, inclusiv semnare ethers offline pentru creare, seed,
open, act, settle și grant, precum și refuz înaintea semnării/scrierii jurnalului
pentru lipsă de fonduri, bloc RPC invalid și meciuri retrase/neînregistrate.
Imaginea `sha256:9130faf5454a688eb55c48c98be2a48f2c1f6dfae7b308586211edcb84629967`
are Cloud Build `0bd0d266-8b43-4e4e-8c1f-2888a4a3281a` SUCCESS.
Este derivată din `cd4733…`; contractele și grafica rămân identice.
Proba reală Octans trebuie continuată înaintea activării publice.


## Progres verificat — 18 decembrie, după proba Octans

Candidatul final este acum
`sha256:96d2b347a098be3dc0d63f5acbe9181f9d386f9084a58024cf9cad934d46ecdf`.
Cloud Build `f1920696-bff1-40a7-b614-ba2cf2e0d1ca` a încheiat SUCCESS la
09:46:30 UTC. Este derivat din `9130…` și adaugă numai corecția limitării
progresului animației de focus în `board.mjs` și testul asociat. Backendul,
contractele și bundle-ul contractual sunt neschimbate față de `9130…`.
Cele 29 de regresii din container au trecut; fixture-ul local de reexport a
fost montat read-only. Dovezi build și surse:
`artifacts/release-candidate/camera-final/`.

Proba reală Sepolia Octans a încheiat **PASS, exit 0** pe politica de gas nouă:

- Meci `ranked-b41c2e8f9e281cbd2dda845f`, 8 locuri, **60 runde / rezervă 30**.
- 29 mutări, 30 cadre; trei tipuri de comenzi criptate executate.
- Opt retrageri controlate; decontare **389 / 389** și conservare verificate.
- **58.800 comparații numerice** ale replay-ului trecute.

Aceasta validează traseul până la rezultate și arhivă pentru profilul mare;
partida s-a încheiat prin retragerile de test, nu prin parcurgerea tuturor celor
60 de runde. Confirmarea Octans aparține imaginii `9130…`; diferența până la
`96d2…` este exclusiv camera și testul ei, nu o altă execuție contractuală.

La acest instantaneu, proba guest este activă pe staging în
`ranked-dc73095d50727e4f4e5ea7e1`; proba cu NPC urmează. Mai sunt de închis:

1. Play by Link/guest și NPC real, cu rezultatele/settlement/replay aferente.
2. Verificarea în browser a imaginii finale efectiv servite, inclusiv camera
   corectată, desktop/mobil și traseul public.
3. Deployment-ul contractelor adaptive pentru sponsorul de producție, după
   quote proaspăt, oprire exclusivă și backup verificat local/GCS.
4. Un nou backup înaintea activării: manifestul de producție, capacitatea 10
   și retragerea ID-urilor vechi din liste, păstrând evidența financiară.
5. Verificări la domeniul public: ruleset/profiluri/contracte/CDTD, admitere
   10 și refuzul rezervării 11, liste curate, partidă nouă și interfață/replay.

Quote-ul read-only pentru imaginea finală există în
`artifacts/release-candidate/camera-final/production-quote.json`:
`spentWei=0`, plafon estimat rămas `63448306163536 wei`, sold observat
`2281155552991971444 wei`. Nu este o confirmare a deployment-ului în producție.
Producția rămâne pe hotfixul CSS până la activarea explicită a versiunii complete.

Backupul de dinaintea deployment-ului contractual și cel de dinaintea activării
au scopuri diferite și nu se substituie. După tranzacții adaptive, revenirea
la backendul legacy nu este declarată compatibilă. Nu se reface un jurnal vechi
și nu se declară fondurile partidelor retrase drept rambursate automat.


## Progres și corecție de raportare — 18 decembrie, după proba guest

Proba reală **Play by Link / guest** a încheiat PASS, exit 0:
`ranked-dc73095d50727e4f4e5ea7e1`, 24 mutări / 25 cadre, trei tipuri de comenzi
FHE, o retragere, decontare **83 / 83** și **5.200 comparații numerice** trecute.
Partida a ajuns la **slot 40**, limita profilului Gemini de **20 runde**.
Numărul de mutări confirmate nu este același lucru cu sloturile consumate:
locurile inactive sunt sărite conform regulilor.

Corecție explicită: vechiul runner a emis `endedEarly: true` pentru acest caz,
dar câmpul era o etichetă constantă greșită, nu rezultatul calculării terminării.
Ieșirea originală rămâne păstrată. Runnerul nou calculează această valoare;
verificarea finală de staging derivă separat terminarea din replay-ul public
și păstrează vechea raportare în `legacyReported`. Afirmația generală anterioară
că probele se termină toate înainte de limită nu se aplică acestui caz guest.
Gemini/Crux/Octans cu retrageri controlate nu sunt reclasificate prin această
corecție, iar guest Gemini nu dovedește anduranța Octans la 60 de runde.

Proba NPC este pornită pe imaginea `9130…`; rezultatul ei
este încă **pending** în acest instantaneu. Contractele/backendul sunt identice
cu finalul `96d2…`, care adaugă numai corecția camerei și testul asociat.

Proba de capacitate pe **imaginea finală `96d2…`** este PASS:
`artifacts/release-candidate/adaptive-capacity/exact-image-final.json`.
Dispatcherul/admission din pachet au primit 11 cereri concurente: **10 admise,
1 refuzată** cu `All match slots are in use.`; activarea unui lobby plătit
rămâne în coadă când toate locurile sunt ocupate și continuă după eliberare.
Retragerea administrativă din liste păstrează obligația financiară și garda
workerului. Testul folosește fixtures izolate, fără rețea sau signer; nu
reprezintă zece partide FHE reale simultane și nu măsoară debitul VM/RPC.

Raportul de lansare cu porțile încă neînchise este
[adaptive-online-release-2026-12-18.md](adaptive-online-release-2026-12-18.md).
Activarea adaptivă în producție și verificările pe domeniul public rămân
restante până la completarea dovezilor din acel raport.

Corecție a marcajelor de timp: orele estimate anterior pentru aceste
checkpoint-uri și pornirea NPC au fost eliminate; nu erau probe de execuție.
Timestamp-uri verificate în cadrele publice: guest primul `1797587684422`,
ultimul `1797588074572`; NPC primul `1797588488501`. Datele build-urilor se
păstrează numai ca metadate ale dovezilor Cloud Build.

## Activarea online confirmată — probe HTTP din 18 decembrie, 10:31–10:32 UTC

Versiunea adaptivă este acum activă pe domeniul public. **Nu declarăm încă
finalizarea integrală**: smoke-ul noii partide de producție
`ranked-590ec7ff4f64e1961309c487`, rezultatele și replay-ul final sunt în lucru.
Stările anterioare „online legacy” din acest document descriu etapele istorice.

- Deployment `adaptive-live-20261218`: **10 contracte și 21 profiluri** verificate,
  imagine finală `96d2…`, ruleset `ranked-v9-adaptive-1` și topologie comună CDTD.
- Backup înaintea contractelor: `20261218T102718Z-5137a069`, 44 fișiere,
  SHA256 `6196f42014dae645904a027a0e87d145fb039f9d986bc0b71fd6571a48dfb039`.
- Activare: release `20261218T103034Z-e1c15200`, app healthy fără restarturi;
  backup separat de 48 fișiere, SHA256
  `c0c8c8f89e194b8a775e3e7f0a858765a6d3d4fd25c108a898fa07772e3b407b`.
  Ambele backupuri au consistența și restaurarea verificate local și după
  descărcarea din GCS.
- **12 ID-uri vechi retrase** din aplicația activă/listări. Starea, cheile și
  evidența financiară sunt păstrate; nu s-au pretins/executat rambursări automate.
- API public la `2026-12-18T10:31:28.513Z`: ready/adaptiveReady true,
  **limită 10**, 21 profiluri și liste vechi goale. Active 0/free 10 descriu
  acel instantaneu anterior noii partide de verificare.
- Browser public anonim: **21 profiluri, 11 verificări rută/viewport**, zero erori
  sau overflow la 1440/390 px. Formularul afișează rounds/reserve/entry corecte;
  această probă nu exercită walletul, plata sau o partidă completă.
- Modulul `presentation/board.mjs` servit efectiv are SHA256
  `041e1d49fe81c78ee29d53443e9716adf0124d39526adf1d06230ac3236c2d1d`, identic
  cu candidatul; proveniența modulului nu substituie testarea interacțiunilor.

Toate cele cinci cazuri reale de staging sunt terminate și conservate în
`adaptive-staging-evidence.json`. NPC: `ranked-0f17351608098b20566d4730`,
18 mutări / 19 cadre, 14 mutări NPC, **3.952 comparații**, trei comenzi FHE și
83 / 83 decontat, privacy și replay verificate. `camera-final/staging-upgrade.json`
confirmă păstrarea stării private și nonce-ului la imaginea finală și corectează
separat metadata guest: finalSlot 40 / limită 40, **endedEarly false**; valoarea
istorică greșită rămâne vizibilă ca `legacyReportedEndedEarly`.

Fallback-ul de drain este testat local: **18 Python + 4 JS PASS**. Reconcilierea
este limitată la semnăturile existente din jurnal, fără semnături noi sau
replacement, 115 s intern / 120 s exterior, imagine veche exactă și worker oprit.
Pending sau helper supraviețuit lasă workerul oprit. Backupul verificat precedă
semnarea deployment-ului nou. Nu se elimină și nu se rescrie istoricul semnat.

Dovezi: `artifacts/release-candidate/camera-final/{production-deploy,
production-activation,production-runtime,public-activated,production-manifest,
staging-upgrade,pre-production-state-audit,post-production-state-audit}.json` și
`artifacts/release-candidate/adaptive-browser-live/{acceptance,
production-board-provenance}.json`. Raportul curent detaliat este
[adaptive-online-release-2026-12-18.md](adaptive-online-release-2026-12-18.md).
Limitele anterioare rămân: nu există o probă de zece partide reale concurente,
anduranță Octans 60 runde sau acoperire universală wallet/dispozitive.

## Închiderea verificată a acceptării publice

Release `20261218T103034Z-e1c15200` are acum status
**`adaptive-public-acceptance-verified`**, conform
`artifacts/release-candidate/camera-final/production-completion.json`.
Actualizarea finală a metadata a încheiat fără tranzacții și fără modificări de
runtime; nu a repetat activarea, retirement-ul sau deployment-ul contractual.

Partida nouă reală `ranked-590ec7ff4f64e1961309c487` a trecut: profil Gemini
**20 runde / rezervă 15**, 7 mutări / 8 cadre, trei tipuri de comenzi FHE,
**1.664 comparații**, privacy/replay și conservare exactă **83 / 83**.
Dovadă: `camera-final/production-smoke-evidence.json`. Retragerile controlate au
încheiat partida înaintea limitei; nu se pretinde parcurgerea tuturor rundelor.

Acceptarea vizuală pe HTTPS real și Chrome izolat este PASS la
`2026-12-18T10:40:07.373Z`: replay **0 → 7 la 10×**, toate cele șapte evenimente,
filtre și perspectivă schimbate fără oprire/reset, focus **220%**, wheel **173%**,
Fit **100%**, Match History **31 → 31 px**, mobil 390 px fără overflow, zero erori.
Dovezi: `adaptive-browser-live/production-summary.json` și
`adaptive-browser-live/ranked-590ec7ff4f64e1961309c487-replay.json`.

`camera-final/retired-state-preservation.json` verifică **12 meciuri vechi și
15 fișiere identice byte-for-byte** cu backupul de activare proaspăt; cele 13
intrări curente includ smoke-ul nou. Ascunderea din liste nu a șters datele și
nu reprezintă rambursare on-chain. Backupurile și avertismentul de compatibilitate
pentru rollback la legacy rămân valabile.

Aceste probe închid lansarea cerută și verificările ei concrete. Nu extind
acoperirea la zece meciuri FHE reale simultane, Octans cu toate cele 60 de runde,
toate extensiile wallet sau performanța tuturor dispozitivelor. Cauza erorii
inițiale rămâne consemnată; criteriile au fost îndeplinite prin dovezi, nu eliminate.
