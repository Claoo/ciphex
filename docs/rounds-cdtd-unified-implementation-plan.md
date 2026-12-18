# cipheX — plan unificat: ritmuri de joc, backend CDTD și grafică

18 decembrie 2026. Livrabil de analiză și planificare. Nu activează modificări în aplicație și nu autorizează prin el însuși tranzacții sau deployment în producție.

## 1. Rezultatul urmărit

Implementăm matricea de runde și rezerve din documentul Antigravity, catalogul de topologii măsurat local, optimizările FHE și o integrare CDTD comună pentru backend și frontend. O partidă are aceleași reguli și aceleași informații autorizate în Strategie 2D, Board cu aspect 3D și focus/zoom.

CDTD organizează definițiile hărților, regulilor, pieselor grafice și animațiilor, împreună cu relațiile și proveniența lor. Un compilator produce pachetele compacte consumate de contracte, server și browser. Vecinătatea competitivă a hărții rămâne explicită și identică celei actuale; nu înlocuim muchiile jocului cu muchiile purtătorului CDTD.

Sunt trei versiuni independente: **profilul regulilor**, **topologia**, **pachetul grafic**. Schimbarea aspectului unui tun nu cere o tranzacție sau recalcularea economiei.

## 2. Surse și constatări

- [Planul Antigravity analizat](/C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/rounds_15_30_50_100_plan.md).
- [Scriptul studiului de echilibrare](/C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/scratch/v9_math_study.mjs).
- [Benchmarkul local al contractelor](../artifacts/optimization-bench-20261218/REPORT.md), cu receipts, surse și verificări de echivalență.
- [Arhitectura CDTD pentru grafică](../design/cdtd-graphics-v6/ARCHITECTURE.md) și [planul rendererului](../design/fragments-and-renderer-v5/IMPLEMENTATION-PLAN.md).
- Prototipul deja existent în `ranked/public/presentation/`, compilatorul `design/board-probe/compile_catalog.py` și manifestul experimental de 29 fișe / 36 relații.

### Corecții necesare în planul inițial

1. **Numele fișierului nu este matricea finală.** Conținutul propune 20/30/45, 25/35/50 și 25/40/60, nu 15/30/50/100. Urmăm conținutul. 100 rămâne un scenariu de cercetare locală, nu o opțiune publică.
2. **Compatibilitatea include și partidele v9 existente.** O condiție `version >= 9` care schimbă global rezerva ar reinterpreta configurațiile/replay-urile v9 anterioare. Introducem un profil distinct; versiunea 9 singură nu îl activează.
3. **Rezerva simulatorului și cea estimată de NPC pot diferi.** Studiul setează `m.initialReserve`, dar `observe()` prioritizează `openingReserve(opts.rounds)`. Proba locală, fără modificarea fișierelor: Octans/60, rezervă 30 → `memory._initReserve=20`, `oppReserves[1]=20`. Rezervele variate în studiu nu sunt deci reflectate consecvent în estimările adversarului.
4. **Moștenirea fragmentelor diferă între simulator și contract.** Studiul aplică `cellPieces[j] |= victimLinkedMask`, inclusiv U. Contractul folosește `PACKED_PUZZLE_MASK=0x03FFFFFFFFFFFFFF`: masca tipurilor moștenite este 1023, adică K/X; biții U sunt eliminați. Simulatorul trebuie aliniat contractului, fără introducerea unei reguli noi de moștenire U.
5. **Procentele studiului cer reverificare.** Scriptul găsit conține două sweep-uri cu orizonturi 150/100; nu conține matricea finală de 21 configurații descrisă ca 2.100 de partide. Nu am identificat în materialele inspectate setul complet de rezultate brute care susține toate procentele. În plus, rata „victorie până la runda 30” într-o simulare cu limită 150 nu înlocuiește un experiment cu limită 30: NPC-ul folosește timpul rămas în decizii.
6. **Utilizarea rezervei trebuie contabilizată separat.** `reserve0 - reserveFinal` include și rezerva absorbită la eliminarea victimei; nu măsoară numai rezerva cheltuită prin Reinforce. Raportăm separat cheltuirea, absorbția, retragerea și soldul.
7. **Estimările matematice nu sunt limite demonstrate.** Media necesarului de fragmente nu este o limită minimă universală. Distribuția pieselor este corelată pe perechi, iar moștenirea K/X poate aduce mai multe piese printr-o captură. Nu publicăm afirmația „5 runde este matematic imposibil” ca teoremă generală fără o demonstrație care acoperă aceste reguli.
8. **„0% CPU” și „0% overhead” devin criterii măsurabile.** Oprim buclele de animație când nu există lucru vizual; nu promitem utilizare zero a procesorului întregii pagini sau serverului. Prototipul actual programează continuu rAF în modul Board, deci această parte necesită implementare.

Matricea propusă rămâne ținta de produs. Cifrele de victorie/utilizare din document sunt ipoteze de validat, nu rezultate confirmate de această analiză.

## 3. Ce se schimbă în joc

Valorile din fiecare celulă sunt **runde / rezervă inițială / intrare per jucător** în cZAMAMock, pentru profilul nou player-funded. Modurile sponsored/maker păstrează cine finanțează suma, nu inventează altă economie.

| Hărți | Blitz | Standard, implicit | Campaign |
|---|---|---|---|
| Gemini, Triangulum | 20 / 15 / 30 | 30 / 20 / 32,5 | 45 / 25 / 35 |
| Crux, Lyra | 25 / 15 / 30 | 35 / 20 / 32,5 | 50 / 25 / 35 |
| Orion, Pleiade, Octans | 25 / 20 / 32,5 | 40 / 25 / 35 | 60 / 30 / 37,5 |

Formula propusă: bază 10 pentru T≤15, 15 pentru T≤25, 20 pentru T≤40, altfel 25; plus 5 dacă n≥6 și T≥20. Intervalul ≤15 rămâne util pentru fixtures/control intern; nu apare în meniul public al profilului adaptiv.

Intrarea este `(10 + reserve) × 0,5 + 15 + 2,5`. Finanțarea totală păstrează tamponul de 2 unități pentru fiecare sistem neutru. Contractele și testele folosesc unități întregi ale tokenului; afișarea zecimală nu este sursă de adevăr.

Quick Play devine Crux / Standard / 35 runde / rezervă 20. La schimbarea hărții păstrăm intenția Blitz/Standard/Campaign și recalculăm rundele, nu păstrăm accidental un număr care înseamnă alt mod.

Rezerva mai mare schimbă deliberat apărarea inițială a capitalei, cantitatea absorbită la capturarea ei și suma finanțată. Exemplu: Octans Campaign are Capital 10 + Reserve 30, înaintea bonusului Defence. Capitala nu pornește cu 40 Attack pe celulă.

## 4. Ce rămâne la fel

- Cele șapte forme de hartă, numărul celulelor, vecinătățile, direcțiile, capitalele și etichetele.
- Permutarea celulelor neutre după seed, ordinea perechilor și distribuția K/X/U; catalogul remapează exact indicii existenți.
- Capital 10, neutrali inițiali 0/1/2 cu distribuția actuală, minimum o unitate păstrată în sursă și plafonul 10 pentru Transfer/Reinforce. Captura poate crea o stivă peste 10, ca acum.
- Q1–Q6 implementate: regulile premiilor, conservarea unităților, atacul și transferul din enclave, restricțiile No Link, Hangar Defense și absorbția 1:1, U fizic fără conversie K→U, moștenirea K/X conform măștii contractului.
- Formatul packed `euint64`, permisiunile FHE, verificarea rezultatului și fluxul act → decrypt/verify → publish. Animația nu decide victoria.
- Tokenurile, creditele și soldurile existente; partidele vechi continuă cu contractele și regulile lor.
- În 2D, Board și focus sunt disponibile aceleași comenzi și aceleași valori autorizate. Numărul decorativ de nave nu dezvăluie Attack secret.

## 5. Profiluri și compatibilitate

Propunere de identificatori: `ranked-v9-legacy` și `ranked-v9-adaptive-1`. Numele sunt de implementare, nu etichete necesare jucătorului.

Configurațiile noi fixează `rulesetId`, `topologyId`, `topologyRevision`, `topologyHash` și `deploymentId`. Pachetul grafic are separat `presentationRevision`. Sumele/semnăturile existente se păstrează pentru vechile fluxuri; noul flux trebuie să lege oferta și acordul jucătorului de parametrii economici și de factory-ul concret.

Pentru o partidă existentă fără `rulesetId`, profilul se rezolvă din configurația istorică și factory/model-ul ei. Absența câmpului nu înseamnă „cel mai nou profil”. Nu rescriem arhivele pentru a le transforma în adaptive.

Noul model poate expune un identificator constant al profilului fără să modifice layout-ul stării. Serverul verifică profilul și implementarea cunoscută; nu acceptă arbitrar eticheta trimisă de client. UI afișează noile opțiuni numai când există un deployment compatibil, nu doar când `v9Ready=true`.

Meniul public admite exact cele trei combinații ale tierului. Limita joasă a contractului poate rămâne 1…60, ca în document, pentru fixtures și control intern; validarea lobby/quote/factory trebuie să împiedice folosirea combinațiilor nepublice în fluxul Ranked obișnuit. Testele vechi cu 50 runde și rezervă 20 rămân teste legacy; cele adaptive au așteptări noi, nu assertions ignorate.

## 6. CDTD comun: autorare, compilare și execuție

```mermaid
flowchart TD
  S[Catalog comun: hărți, reguli, active, animații] --> V[Validare CDTD, scheme, surse și dependențe]
  V --> T[Topologie canonică și catalog Solidity]
  V --> B[Manifest backend: profiluri și indici publici]
  V --> F[Manifest frontend: piese și reprezentări]
  T --> C[Contracte și rezultat verificat]
  B --> A[Server: stare filtrată pentru fiecare participant]
  C --> A
  A --> E[Evenimente și snapshot autorizat]
  F --> R[Scenă persistentă și cronologie comună]
  E --> R
  R --> D[Strategie 2D]
  R --> G[Board și focus]
```

Reutilizăm exportul CDTD POV/N=2/L2 deja verificat de Studio, revizia `8d1f43050cbda666a6926fc4ce7b92f39195eefb`, hash `927c712683f422d0ace2acec3388d7ec28516608b5252f8ddb9a17d94bc9ab06`. Nu îl prezentăm drept o versiune universal „cea mai nouă”.

Registrul adaugă definiții `map:*`, `ruleset:*`, `rule:*`, `asset:*`, `part:*`, `motion:*`, cu relații tipizate și ancore persistente. Extindem compilatorul existent; nu construim un al doilea registru incompatibil. Ancorele nu se realocă după ordinea fișierelor și nu se confundă cu `cellId`, ID-ul scenei sau cheia unui vârf.

Validările includ hash/revizie ale purtătorului, unicitatea ancorelor, rute, existența surselor, tipuri de relații, cicluri de compoziție, pivoturi, puncte de montaj, canale de animație și eliminarea referințelor private din exportul public. Rutele CDTD valide nu demonstrează singure corectitudinea regulilor sau a desenului.

Backend-ul și browserul încarcă manifestele compilate și folosesc indici direcți. Nu traversăm cei 1.566 de noduri ai purtătorului la fiecare comandă sau cadru. Nu instalăm un serviciu Python/Studio pe server pentru a putea juca.

### Backend și contracte

1. `TopologyCatalog` conține coordonatele și vecinii canonici ai celor șapte hărți. Configurarea validează apartenența, unicitatea și permutarea după seed, apoi produce aceleași `adjMask`. Rămâne stocarea compactă `uint128`; BFS și interpretarea Defence nu sunt înlocuite cu un algoritm CDTD experimental.
2. Manifestul backend furnizează profilurile, vecinii, laturile și nodurile comune, plus proveniența. Geometria publică se cache-uiește după hash. Derivatele proprietății se invalidează la schimbarea proprietarului; conectivitatea poate afecta o componentă întreagă, nu doar celula capturată.
3. Regulile economice sunt rezolvate din profil înainte de AI, lobby, ofertă și provisioning. `observe()` prioritizează rezerva explicită a profilului; estimările rămân estimări, fără a da NPC-ului acces la rezerva privată reală a adversarului.
4. Integrăm reducerea FHE echilibrată și codificarea flagurilor cu shift/OR. Reducerile OR ale fragmentelor, deja echilibrate, rămân. Nu schimbăm executorul Zama cu un backend TFHE propriu.
5. Cache-urile cu date autorizate sunt separate după partidă, participant/perspectivă și revizie de stare. Catalogul comun nu conține fragmentele secrete sau chei. Coada SDK rămâne conservatoare până la o măsurare distinctă de RAM/concurență.

### Frontend și grafică

1. Continuăm modulele `presentation/geometry.mjs`, `manifest.mjs`, `assets.mjs`, `timeline.mjs`, `board-view.mjs`, `controller.mjs`. Adăugăm adaptorul de joc și separăm scena persistentă de rerandarea generală a panourilor prin `innerHTML`.
2. Strategie 2D și Board 2.5D folosesc aceeași geometrie și stare. „3D” în această etapă este relief/perspectivă SVG/Canvas, nu geometrie 3D navigabilă cu motor WebGL. Focusul este un alt viewport al aceleiași acțiuni și aceluiași ceas.
3. Harta se adaptează spațiului disponibil: fit-to-map, zoom/pan, etichete lizibile, transformări inversabile pentru selecție. Înlocuim proiecția fixă a probei. Desktopul folosește lățimea disponibilă; dimensiunile de telefon sunt numai viewporturi de test izolate, nu o setare aplicată paginii live.
4. Un singur tun logic per vârf eligibil; celulele și scuturile îl referă. Defence 0/1/2/3/4/6 vine din regulile existente. Nu inventăm Defence 5, bonusuri de scut sau deteriorare direcțională. Aspectul vault/igloo din propunerea v7 este încă propunere vizuală și trebuie verificat în renderer, nu tratat drept activ deja aprobat.
5. Trei secvențe distincte: captură reușită, atac respins și fragment descoperit. Captura poate fi urmată de fragment; nu sunt rezultate mutual exclusive. Animațiile reflectă numai evenimente confirmate și vizibile participantului. Fragmentul intră în slotul bitului exact; 011→110 nu este confundat cu „tot 2/3”.
6. Transfer, Reinforce și comenzile în așteptare au reprezentări proprii. Un ordin încă în curs poate arăta mobilizare/asalt neutru, fără a anunța succesul înainte de confirmare. Navigarea în istoric nu retrimite ordine și nu dublează notificările.
7. Intro-ul are segment de intrare și o porțiune repetabilă cât timp configurarea/seed/open sunt în curs. Outro-ul urmează stările reale de settle/grant/statistici. Sunt scene realizate cu aceleași active; exportul video este opțional. Skip și reduced motion oferă imediat starea textuală reală. Nu afișăm procente de progres inventate și nu blocăm jocul după ce este gata.
8. Schedulerul de animații rulează numai pentru mișcare activă; mediul ascuns este suspendat. Calitate/LOD și număr de particule limitate. Măsurăm cadrele și memoria, nu doar durata funcției `draw()`. 60 FPS desktop și 30 FPS mobil sunt ținte pe hardware documentat, nu rezultate deja obținute.

Pachetul grafic se testează mai întâi pe o celulă și un sector de șapte celule, apoi pe toate hărțile. Imaginile de referință nu înlocuiesc activele pe piese cu pivot/muzzle/ancore. Livrabilul vizual de verificat este rendererul real care va intra în aplicație.

## 7. Beneficii demonstrate și beneficii de verificat

| Schimbare | Ce știm acum | Ce nu pretindem |
|---|---|---|
| Catalog topologic | Gas local Board.configure: −28,96% Gemini până la −69,70% Octans; 21 combinații hartă/seed echivalente | Nu este economia întregii partide și nu este un efect matematic exclusiv CDTD |
| Rescriere FHE | În atacurile obișnuite testate: −1,58…3,78% gas local și −16,84…35,84% HCU | Nu este benchmark TFHE real sau speedup al runtime-ului HyperLattice |
| Catalog CDTD comun | Consumator existent, manifest experimental și validări de ancore/rute | Nu există încă economie de FPS/RAM măsurată datorită CDTD |
| Scenă persistentă, obiecte partajate, LOD | Mecanisme concrete pentru evitarea reconstrucțiilor și duplicării | Mărimea câștigului se stabilește prin profilare |
| Runde/rezerve adaptive | Formule explicite și intrări calculabile | Procentele Monte Carlo originale nu sunt încă validate pentru simulatorul corectat |

Măsurătorile economice se repetă după combinarea modificărilor. Rezerva nouă, 60 de runde și noile trasee de inițializare pot schimba distribuția reală a comenzilor; nu adunăm mecanic procentele existente.

## 8. Ordinea de implementare și criterii de încheiere

### P0 — Referință verificabilă și simulator aliniat

Izolăm lucrul într-un checkout/director local dedicat, pornind de la o copie care include modificările existente ale utilizatorului. Fixăm hashurile surselor, regulilor și fixture-urilor. Nu resetăm working tree-ul curent și nu folosim configurația/cheile de producție în laborator.

Corectăm prioritatea rezervei NPC, masca de moștenire K/X, contabilizarea utilizării rezervei și verificăm celelalte tranziții ale simulatorului față de contract. Reproducem scenariul de colectare a fragmentelor care a eșuat în baseline; separăm testele deterministe de conservare de testele euristice „NPC găsește toate piesele în X pași”. Nu relaxăm assertions pentru a obține verde.

**Gata când:** aceleași acțiuni/fixtures dau aceleași rezultate între modelul de referință și contract; raportăm separat neconcordanțele politicii NPC. Rulăm matricea reală 7 hărți × 3 moduri × minimum 100 seed-uri, cu configurații vechi de control și inițiativă variată. Salvăm configurația fiecărei partide, seed, hashuri, rezultate brute și intervale de incertitudine. Numărul de simulări nu dovedește singur calitatea echilibrării.

### P1 — Profil adaptiv și CDTD comun

Introducem rezolvarea profilului în economie, lobby, AI, client și server. Extindem registrul/compilatorul CDTD existent pentru definițiile backend. Generăm manifestele și catalogul canonic din aceleași date validate.

Fișiere principale: `ranked/public/openings.mjs`, `ranked/rooms.mjs`, `ranked/tactics.mjs`, `ranked/public/directory.mjs`, noul modul de profiluri, registrul CDTD și compilatorul din `design/board-probe/`. Separăm utilitarele de compilare de harnessul vizual când devin componente reutilizabile.

**Gata când:** 21 configurații au aceeași rezervă/intrare/stake în toate straturile; partidele legacy v7/v8/v9 își păstrează rezultatele; un export repetat produce același hash; UI menține modul ales la schimbarea hărții.

### P2 — Contracte adaptive, catalog și FHE

Construim artefacte distincte pentru release, de exemplu `RankBoardV9Adaptive`, `RankCombatV9Adaptive`, `SettlementV9Adaptive`, `RankArenaV9Adaptive`, plus `TopologyCatalog`. Păstrăm vechiul profil testabil. Limita noii variante devine 60, rezerva este calculată după aceeași formulă, iar lupta folosește rescrierile măsurate.

Păstrăm `RankSecretsV9`, `RankAwardsV9` și `RankEntry` unde layout-ul, referințele de linking și bytecode-ul verificat permit. Lista din document nu este suficientă pentru a presupune reutilizarea unei adrese. Refolosim implementarea factory compatibilă: în proiect, „GameFactoryV9” este o înregistrare pentru `GameFactoryV8` construit cu modelul v9, nu presupunem existența unui alt fișier Solidity.

**Gata când:** teste pe toate cele 21 configurații, respingere 61, permutări de seed și capitale, conectivitate/Defence identice, captură și tăiere/reconectare, U strict, moștenire K/X, acces FHE, toate formele de funding/checkout și conservare/decontare. Măsurăm receipts, HCU total/adâncime, dimensiuni bytecode și deploy complet. Repetăm cazurile cu 1…6 surse pe versiunea combinată.

### P3 — Backend, bugete și compatibilitate operațională

Conectăm manifestul backend și deployment-ul profilului nou în `server.mjs`, `provision.mjs`, `rooms.mjs`, `admission.mjs`, scripturile de deployment și citirea istoricului. Arhivăm deployment-urile prin înregistrări imuabile; un singur câmp „adresa curentă” nu este suficient pentru replay-uri.

Recalculăm bugetele pentru creare, seed, act, publish, settle și grant. Plafonul 0,0025 SepETH propus în document rămâne o politică pentru profilul nou care trebuie verificată cu aceste măsurători și scenarii de fee; nu garantează admiterea când fondurile/sloturile sunt insuficiente. Păstrăm rezervările și autorizările bugetare existente.

**Gata când:** reluarea după restart nu schimbă profilul/factory-ul, nu dublează tranzacții și nu amestecă adrese; refuzurile de buget sunt reproductibile; datele private nu intră în manifest, cache public sau evenimentele altui participant.

### P4 — Frontend executabil, în două trepte

**P4a:** catalog grafic complet validat, active pe piese, o celulă și sectorul de șapte celule, Strategie/Board/focus sincronizate, tun comun, scut, atac reușit/respins și U. Extindem proba existentă; nu o rescriem într-o tehnologie separată de aplicație.

**P4b:** toate hărțile până la 97 celule, fit/zoom/pan, scene persistente, U/K/X și pierdere/reconectare, Transfer/Reinforce, istoric, intro/outro, fallback Strategie și accesibilitate. Legăm animațiile de stările reale, cu identificatori de eveniment care previn dublarea la refresh/reconectare.

**Gata când:** fidelitatea vizuală este verificată pe componentele reale, toate controalele funcționează în ambele moduri, desktopul rămâne fluid pe lățimea disponibilă, nu există informații secrete în efecte, memoria nu crește continuu la comutări/replay și frame-time/CPU/încărcarea sunt raportate pe dispozitive documentate. Nu folosim scorul de desenare al probei ca substitut pentru FPS-ul paginii.

### P5 — Pachet local integrat și lansare separată

Livrăm întâi versiunea locală completă, demo-uri reproductibile, raportul economic actualizat și planul exact al tranzacțiilor/adreselor noi. Testăm replay-uri de referință v7/v8/v9, funding/withdrawal și o partidă nouă pentru fiecare tier.

Deploymentul live este un pas separat, după revizuirea versiunii concrete. Nu rulăm acum comenzile `--broadcast`, `-Broadcast` sau scripturile GCP din documentul analizat. La lansare, oprim admiterea noilor partide pe fluxul afectat, lăsăm jurnalul tranzacțiilor să ajungă într-o stare sigură, publicăm manifestul nou și activăm profilul numai pentru partide noi. Partidele vechi își păstrează workerul/ABI-ul și contractele compatibile.

Rollback-ul dezactivează crearea de partide adaptive și/sau noul renderer; nu șterge date și nu mută înapoi partidele deja create pe contractele noi. Pentru acestea trebuie păstrat suportul de execuție și decontare până la încheiere.

## 9. Primul lot de lucru recomandat

P0 și P1, urmate de P2 local, în timp ce grafica începe cu P4a după fixarea schemei comune. Integrarea completă urmează numai după verificarea contractelor și a primei celule reale randate. În acest fel, schimbările economice și aspectul vizual sunt verificabile separat, dar consumă aceleași profiluri și aceeași topologie.

Acest plan nu estimează durate de ordinul minutelor pentru întregul facelift și nu promite procente de performanță neobservate. Definește livrabile care pot fi verificate înainte de activarea lor în aplicația live.

## 10. Cerințe adăugate: Watch replay și etichetele hărții

### Replay de la început, controlabil în timpul redării

- Watch replay deschide începutul partidei, în pauză, înaintea primei mutări. Prima apăsare Play execută vizual mutarea 1; nu deschide implicit ultima stare.
- Play/Pause, revenire la început, pas înainte/înapoi, slider pentru mutări și viteze 0,5×, 1×, 2×, 4×, 6×, 8×, 10×. La final se oprește; o nouă apăsare Play poate relua de la început.
- Viteza, perspectiva și straturile vizibile pot fi schimbate în timpul redării fără restart, pierderea poziției sau modificarea partidei.
- Straturi independente: nume, unități, unități neutre, Defence prin simboluri, fragmente K/X/U și traiectorii. Inspectorul și legenda sunt în afara hărții.
- Ceasul replay-ului comandă și animațiile. La 10× comprimăm efectele, fără să omitem aplicarea mutărilor. Selecția și filtrele nu alterează ceasul. Ascunderea tabului suspendă redarea, fără un salt neașteptat la revenire.
- Perspectiva completă este disponibilă în simularea locală cu date sintetice. În replay-ul real, datele neutrilor și fragmentele sunt disponibile numai după finalizarea autorizării/decriptării pentru observator, conform fluxului jocului. Un checkbox nu creează o permisiune FHE și nu deschide informația într-o partidă activă.
- `SettlementV9.grant` permite deja observatorului valorile finale și tipurile fragmentelor. Totuși, `server.mjs` folosește acum același array final `fragments` pentru toate cadrele istorice. Înainte de lansarea filtrelor reconstructăm tipurile per mutare, inclusiv moștenirea K/X la capitală; nu afișăm retroactiv starea finală în mutarea 1. Verificăm și reconstrucția unităților după retragere și absorbția hangarului.
- Arhivele incomplete marchează stratul indisponibil; nu inventează valori. Distincția „ce știa jucătorul atunci” versus „vedere completă după încheiere” rămâne explicită în selectorul de perspectivă.

### Etichete compacte obligatorii

Păstrăm identificatorii alfanumerici existenți, precum A1, B3, C7, calculați din coordonate ca acum. Nu renumerotăm sistemele când se schimbă proprietarul, seed-ul, perspectiva sau zoom-ul. Denumirea este afișată **sub steaua sistemului**, lizibilă în ambele moduri.

Pe hartă nu apar cuvintele „Flotă/Fleet”, „Defence”, „Attack” sau alte etichete lungi. Folosim numai identificatorul scurt, cifre, simboluri și piese K/X/U. Explicațiile complete sunt în panoul lateral/legendă și în etichetele de accesibilitate, nu suprapuse pe hartă. Această cerință înlocuiește textele lungi din mockup-uri și din proba grafică anterioară.

### Mediul de lucru

Prima implementare a replay-ului este într-un laborator local separat, cu simulare deterministă și fără conexiuni la wallet, RPC extern sau API-ul producției. Reutilizează topologia, etichetele, validatorul și politica NPC existente; corecțiile modelului sunt locale și explicit documentate.

Avem deja Hardhat local, chainId 31337, cu pluginul Zama mock în `artifacts/optimization-bench-20261218`. Acesta verifică Solidity/FHEVM și costurile locale, fără SepETH; nu reproduce latența coprocessorilor/KMS Sepolia. Simulatorul vizual nu este prezentat drept execuție blockchain sau dovadă de echilibrare.

Nu implementăm/testăm direct în Dockerul online. Ordinea este: simulator și replay local → teste pe contractele Hardhat → pachet/container de test separat → integrare live revizuită. Nu este necesar să clonăm întreaga rețea Sepolia pentru a verifica acest UI.

**Acceptare:** prima mutare apare corect; viteza 10× ajunge la aceeași stare finală ca redarea pas cu pas; filtrele funcționează în timpul Play; unitățile și fragmentele sunt cele ale cadrului curent; numele rămân sub stea; niciun text lung nu este desenat pe hartă; producția și pagina live nu sunt atinse de laborator.

## 11. Create lobby include autorizarea plății

**Cerință:** după click pe „Create lobby”, fluxul continuă automat către autorizarea și plata costului afișat. Eliminăm a doua confirmare din aplicație pentru aceeași taxă. Asta nu înseamnă aprobarea automată a dialogurilor wallet-ului sau permisiune generală pentru plăți viitoare.

### Situația verificată în cod

În `ranked/public/directory.mjs`, acțiunea `create` creează camera și o afișează; checkout-ul este separat prin `checkoutV8`. Pentru maker-funded v8/v9, `runCheckoutV8` poate combina stake și gas preplătit într-o tranzacție `payWithBacking` sau `payWithCredits`. Dacă lipsește allowance/operator, codul cere mai întâi o tranzacție de autorizare, apoi plata. În celelalte fluxuri există etape distincte de quote/start/deposit; nu presupunem că toate au deja checkout atomic.

### Flux propus

1. În formularul de creare afișăm profilul, harta, rundele, sursa fondurilor, cine plătește, contribuția proprie și totalul datorat, separat de gas-ul de rețea. Obținem o ofertă cu expirare și o legăm de configurația exactă, actor, chainId, contract/deployment, token și sumă/plafon explicit. Dacă oferta exactă necesită o cameră, backend-ul folosește o rezervare de ofertă fără plată, nu inventează un total.
2. Click pe „Create lobby” creează camera și înregistrează intenția pentru **acel** lobby și cost. Controllerul continuă către wallet fără un nou buton „Approve fee” în aplicație. Nu crește automat suma și nu schimbă tokenul ori plătitorul.
3. Pentru un lobby gata de lansare, continuă imediat pe checkout-ul compatibil. Refolosește allowance/operator existent numai dacă este valid pentru wallet-ul și contractul concrete. Nu emite o nouă autorizare dacă nu este necesară.
4. Dacă autorizarea tokenului lipsește, wallet-ul o cere în același flux, după care urmează plata. Obiectivul obligatoriu este **un singur click în aplicație**; „un singur dialog în wallet, inclusiv prima utilizare” este un obiectiv separat, condiționat de suport verificat pentru gruparea operațiilor ori autorizare prin semnătură în wallet și token. Nu îl promitem pentru integrarea actuală. Nu introducem allowance nelimitat doar pentru a elimina un click; autorizările largi existente sunt documentate separat de intenția pentru acest lobby.
5. Pentru lobby-uri care așteaptă alți jucători, păstrăm intenția și continuăm când condițiile sunt îndeplinite, cât timp pagina și sesiunea sunt active și oferta rămâne validă. Nu plătim în avans printr-un flux care nu definește anularea/rambursarea. După închiderea paginii sau expirare, reluarea este explicită; nu trimitem cereri wallet surpriză în fundal. Configurația economică schimbată invalidează intenția veche.
6. În player-funded, fiecare wallet autorizează numai propria contribuție; creatorul nu poate accepta în numele celorlalți. În sponsor-funded nu cerem creatorului o plată care aparține sponsorului. `Create lobby` nu schimbă modelul de finanțare ales.
7. Controllerul urmărește stările ofertă → cameră → autorizare token, dacă e necesară → plată trimisă → confirmare → configurare joc. Respingerile wallet-ului opresc fluxul; eroarea, fondurile insuficiente sau oferta modificată se explică în același ecran. Nu reîncepe automat după refuz.

### Corectitudine și integrare

Intenția are cheie de idempotency și este legată de revizia camerei. Serverul verifică tranzacția, destinatarul, tokenul, valoarea și receipt-ul înainte de a considera plata finalizată. După un timeout sau refresh se recuperează hash-ul existent; un nou click nu debitează din nou. Schimbarea contului/rețelei invalidează operația pregătită. Recuperarea unei tranzacții deja trimise rămâne posibilă fără retrimitere.

Business logic este extrasă într-un controller testabil de checkout; integrarea în `directory.mjs`, `rooms.mjs` și `server.mjs` are un singur responsabil. Chatul principal decide numai prezentarea vizuală a stărilor și costurilor. Contractele legacy rămân deservite de adaptorul lor.

**Acceptare:** cu allowance valid, click Create lobby ajunge direct la cererea de plată în wallet, fără a doua confirmare în aplicație; fără allowance, autorizarea și plata continuă în aceeași operație UI; cont/rețea schimbate, quote expirat, refuz, dublu-click, refresh după broadcast și receipt eșuat nu produc plată duplicată sau pornire falsă. Testăm separat maker/players/sponsor și lobby imediat versus lobby cu invitați. Nicio tranzacție reală nu este trimisă pentru a valida acest plan local.

## 12. Responsabilități și implementare cu agenți în paralel

Delimitare cerută de utilizator: acest flux de lucru acoperă **backend-ul și business logic frontend**. Chatul principal deține **grafica, rendererul, activele, CSS-ul și compoziția vizuală**. Secțiunile grafice de mai sus rămân cerințe de integrare pentru proprietarul lor; nu reprezintă sarcini de editare concurentă în side chat. Deciziile vizuale actualizate din `MEMORY.md` prevalează asupra propunerilor istorice, inclusiv scuturile/navele acceptate și hangarul exterior încă în verificare.

### Contractul dintre business logic și renderer

- Topologie statică: ID-uri de celule, coordonate, vecini, capitale, etichete și hash/revizie. Etichetele nu sunt ID-uri CDTD și nu sunt regenerate de renderer.
- Stare autorizată: matchId, rulesetId, revizie, index de mutare, perspectivă și capabilități pentru straturi. Valorile necunoscute sunt `null`/indisponibile, niciodată zero inventat. Cache-urile separă participantul și perspectiva; schimbarea perspectivei golește derivatele private anterioare.
- Evenimente: ID stabil, tip, autor, surse, țintă, stare în așteptare/confirmată și rezultat autoritativ; cantități numai când sunt autorizate. Draftul rămâne privat. După trimitere, traseele și navele simbolice pot fi comune perspectivelor conform deciziei vizuale curente, fără codificarea cantităților secrete în efecte.
- Business logic deține selecția, validarea ordinelor, plățile, profilurile, filtrarea datelor, perspectiva și ceasul replay. Rendererul consumă datele și timpul, emite intenții de interacțiune și nu decide rezultate sau permisiuni.
- Filtrele de replay schimbă vizibilitatea datelor deja autorizate, nu acordă acces. Intro/outro consumă stările reale de provisioning/settlement. Adaptorul pentru fixture sintetic este separat de filtrarea replay-ului real.

### Echipa propusă, fără lansare de agenți în acest side chat

Maximum patru roluri simultane în firul de implementare: coordonator + trei agenți. Munca grafică deja desfășurată în chatul principal trebuie luată în calcul la disponibilitatea efectivă a sloturilor, nu presupunem patru sloturi libere suplimentare.

| Rol | Responsabilitate și fișiere deținute | Livrabil verificabil |
|---|---|---|
| A — Contracte | Artefacte adaptive noi în `ranked/contracts/`, catalog Solidity generat, teste contractuale și benchmark izolat | Echivalență de topologie/reguli, 21 configurații, ACL, conservare, receipts/HCU și bytecode |
| B — Profiluri și simulare | Modul nou de profiluri, `ranked/public/openings.mjs`, `ranked/tactics.mjs`, laboratorul local și testele economice | Aceleași runde/rezerve/intrări în toate straturile; legacy păstrat; matrice Monte Carlo reproductibilă |
| C — Replay și business logic client | Module noi pentru reconstrucție/proiecție replay, ceas/filtre/perspectivă și controller checkout; teste proprii | Istoric corect per mutare, acces filtrat, Play până la 10× și Create lobby fără confirmarea UI redundantă |
| Coordonator — Integrare | `ranked/server.mjs`, `rooms.mjs`, `provision.mjs`, `admission.mjs`, `ranked/public/directory.mjs`, `game.mjs`, deployment routing și documentație | Leagă modulele agenților, verifică compatibilitatea, elimină conflictele și livrează versiunea locală integrată |
| Chat principal — Grafică | `ranked/public/presentation/**`, `design/board-probe/**`, active și CSS | Rendererul real, aceleași date/ceas, aprobare vizuală și profilare |

Compilatorul CDTD existent este în zona deținută de chatul principal. Schema comună și generarea manifestului backend se stabilesc împreună; un singur proprietar modifică acel compilator. Agenții nu creează în paralel cataloage incompatibile. Niciun agent nu resetează modificările altuia; fiecare livrează numai fișierele atribuite și documentează interfețele.

### Ordinea paralelă

1. **Pregătire comună:** fixăm schemele profil/topologie/replay/checkout, lista fișierelor deținute, referința legacy și fixture-urile. Inventariem working tree-ul existent; nu îl curățăm sau suprascriem. Coordonatorul rezolvă identificatorii și limitele de interfață înainte de ramificarea implementărilor.
2. **Valul independent:** A lucrează la Solidity/FHE, B la profiluri/simulator, C la modulele replay/checkout. Chatul principal poate continua grafica folosind fixture-urile sintetice. Se partajează schema fixată și rezultate scurte; modificările de interfață se aprobă tehnic de coordonator și se propagă tuturor consumatorilor.
3. **Integrare serializată:** coordonatorul conectează modulele în fișierele comune; aliniază quote-ul, contractul, istoricul și adaptorul grafic. Repetă benchmark-ul numai pe versiunea combinată. Rezolvă defectul de fragmente istorice înainte de a activa vederea completă a replay-ului.
4. **Verificare încrucișată:** agenții își verifică reciproc invariabilele și cazurile de eroare, apoi rulează regresia locală integrată, compatibilitatea arhivelor și testele checkout fără wallet real. Grafică și date sunt verificate împreună pe toate hărțile.
5. **Livrare:** versiune locală navigabilă, raport de economii măsurate, limitări și pachet de lansare concret pentru revizuire. Producția rămâne neatinsă în această etapă.

Paralelizarea scurtează implementarea modulelor independente; schema, integrarea și verificarea finală rămân dependențe reale. Nu promitem o accelerare liniară de 3× sau un termen înainte de măsurarea lucrului rămas.

## 13. Laborator backend disponibil local

`design/local-replay-lab/` conține modelul determinist în clar, API-ul JSON local, ceasul replay independent de grafică, exportul fixture-urilor și testele. Documentație: `design/local-replay-lab/README.md`.

Verificare efectuată: 5 teste trecute, incluzând toate cele 21 configurații adaptive la seed 42, conservarea unităților, reproducibilitatea, moștenirea K/X fără U, cronologia 1×/10× și API-ul local. Au fost exportate șapte partide sintetice, câte una pentru fiecare hartă, în `artifacts/local-replay-backend/fixtures/`. Acestea sunt suport pentru integrare, nu studiul statistic de minimum 2.100 partide și nici dovadă de echivalență completă cu contractele.

Nu există UI grafic în acest laborator, execuție FHE, wallet, tranzacții, decontare token sau conexiune la Sepolia. JSON-ul sintetic conține intenționat starea completă; nu se publică drept răspuns API pentru partide reale. Următorii pași sunt validarea diferențială contra Hardhat, implementarea modulelor de producție în copie locală și conectarea rendererului de către chatul principal.

## 14. Implementare locală autorizată — 18 decembrie 2026

Utilizatorul a autorizat implementarea backend-ului și a logicii frontend, exclusiv local. Starea actualizată și probele sunt în `docs/backend-local-status.md` și `docs/backend-local-implementation-report.md`; acestea înlocuiesc descrierea laboratorului inițial de la secțiunea 13 pentru lucrul deja realizat. Direcția și ownership-ul grafic sunt detaliate separat în [planul chatului principal](graphics-finalization-plan.md).

Subagenții nu pot fi lansați în acest side chat conform regulilor mediului. Implementarea business este făcută direct aici, cu compilarea/testele independente executate concomitent; chatul principal lucrează separat la grafică. Tabelul de monitorizare numește responsabilii reali, fără a prezenta procesele de test drept agenți.

Profilul adaptiv are artefacte Solidity distincte și un registru local de deployment verificat prin chainId, identitatea factory/model/checkout și hashuri de bytecode. Activarea este refuzată în afara chainId 31337. Nu s-au rulat comenzi de deployment Sepolia/GCP sau Docker online. Codul pentru viitoarea integrare este în working tree-ul local; nu reprezintă o versiune publicată.
