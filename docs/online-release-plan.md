# cipheX — plan pentru versiunea online nouă

> **Stare curentă: lansarea adaptivă este online și acceptarea publică a trecut.**
> Release `20261218T103034Z-e1c15200`, status `adaptive-public-acceptance-verified`:
> backend adaptiv, 21 profiluri, capacitate 10, meci nou real și replay verificate.
> [Raportul final, backupurile și limitele](adaptive-online-release-2026-12-18.md).
> Textul de mai jos este istoric; publicarea legacy parțială nu este confundată cu
> această lansare. [Cauza și corecția](full-release-correction-2026-12-18.md) rămân documentate.

## Pregătire executată ulterior

Build final `fd923d57…` gata; backup criptat verificat prin restaurare locală și
din GCS; compatibilitate checkpoint/jurnal/18 artefacte contractuale verificată
pe imaginile exacte. Pe Sepolia izolat s-a încheiat o partidă reală wallet+guest
cu30mutări și plăți78/78; interfața finală și replayul au trecut în Chrome izolat.
Procedura și dovezile curente sunt în
[release-preparation-2026-12-18.md](release-preparation-2026-12-18.md).

La publicare se păstrează contractele și datele online existente, se aplică numai
imaginea nouă și administratorul aprobat în configurația app, după un backup nou
consistent. Proba manuală MetaMask și verificările pe domeniul public sunt
distincte de testul API cu walletul dedicat. Nu declarăm testate toate combinațiile
wallet/reconectare/retragere ori încărcarea cu partide concurente.
VM-ul este acum c2d-standard-4 prin schimbarea confirmată separat de utilizator;
imaginea publică încă este cea veche. Nu s-a publicat candidatul.

## Actualizare de execuție — 18 decembrie 2026

Integrarea rendererului public, navigarea, tutorialul, filmele finale și catalogul
CDTD comun sunt implementate. Tabelul inițial de mai jos este păstrat ca istoric;
afirmațiile despre `presentation-host` ascuns și lipsa rutelor nu mai sunt actuale.
Status verificat: [implementation-status-2026-12-18.md](implementation-status-2026-12-18.md).

Release-ul inițial păstrează regulile/contractele online existente v7/v8/v9;
profilurile adaptive noi rămân dezactivate pe Sepolia. Nu publicăm backendul
Hardhat local. Scenele lifecycle sunt SVG, nu filme cinematice finale.

Ordinea rămasă:

1. Build candidat din snapshot public izolat, compile Solidity și teste în container.
2. Compatibilitate cu imaginea live exactă și date reprezentative; staging cu
   identități separate pentru wallet/guest/FHE, fără al doilea signer live.
3. Config patch explicit pentru `CIPHEX_MAINTAINERS`, absent din Compose live;
   nu se rescrie `.env` cu defaults. Testarea raportării și autorizării operatorului.
4. Instalarea/verificarea toolului release, preflight Linux, backup complet criptat
   și testul restaurării copiei GCS. Procedura verifică pending **și** queued.
5. Switch pe digest numai după aceste probe, apoi verificarea domeniului și a
   partidelor existente. Rollback de cod păstrează starea actuală compatibilă.

Procedura nouă: [release-operations.md](release-operations.md). Vechiul `deploy.ps1`
nu este calea de upgrade. Nicio schimbare live nu s-a făcut în această etapă.

## Plan inițial și cerințe păstrate

Actualizat: 18 decembrie 2026. Cerințe confirmate de utilizator, audit de cod local.
Acest document nu reprezintă un deployment și nici o verificare a serverului live.
Prevalează asupra tabelelor istorice din auditul grafic anterior.

## 1. Ce avem și ce nu este încă publicabil

| Componentă | Stare verificată | Lucru rămas |
|---|---|---|
| Interfață nouă: 2D/Board, hartă pătrată, selecție/zoom, nave/scuturi, U/K/X, No Link, contur capitală, recapitulare | Implementată și verificată local în `design/local-app` | Montare în clientul online, folosind aceeași implementare grafică |
| Comenzi, plăți și replay local | Contracte Solidity pe Hardhat/FHE mock; un om + NPC; verificări browser | Wallet, invitații și multiplayer real prin clientul Ranked; FHE/relayer pe Sepolia separat |
| Clientul online | `game.mjs` livrează proiecții și intenții; `presentation-host` încă ascuns | Activarea noului renderer; adoptarea layout-ului, controalelor și recapitulării validate |
| Gas după soldul sponsorului | Patch local; 119 teste backend trecute | Build, aplicare pe server și confirmarea reluării meciului blocat |
| Filme pe landing | Trailer + 4 clipuri și thumbnails există în `ranked/public/tutorials` | Noua organizare a primei pagini și verificarea fișierelor/rutelor în imaginea publicată |
| Matches / Create lobby | Operațiile și mare parte din filtrare există în directory/server | Navigare comună și două secțiuni clare, fără vechiul meniu Player |
| How to play | Basic local cu 13 lecții, selecție/cameră/atac ghidat și quiz; 7 studii NPC sintetice comentate, 949 mutări verificate, același LocalBoard | Packaging/ruta publică și legarea în landing; sandbox complet de exerciții suplimentare, dacă îl extindem |
| CDTD | Ancore backend validate separat; manifest public încă experimental, 29 fișe / 36 relații | Catalog comun recompilat cu activele finale și ancorele 100–108 |
| Intro/outro | Ecran pending local existent; scenele finale cerute nu sunt integrate | Scene legate de lifecycle real, Skip, erori și rezultate confirmate |
| Performanță / distribuție | Probe locale funcționale; nu există benchmark final pe dispozitive | Profilare Octans, mod simplu, build/container și staging |

## 2. Navigarea cerută

Meniul principal: **Create lobby · Matches**. Sigla cipheX revine la prima pagină.
Identitatea/contul sunt un control separat, nu încă o secțiune numită Player.
Toată interfața rămâne în engleză.

Rute propuse pentru implementare, încă neactivate:

| Rută | Conținut |
|---|---|
| `/` | Trailer, filmele existente și butoanele **How to play**, **Create lobby**, **Matches** |
| `/create` | Formularul existent de creare, cost/finanțare, locuri/invitații; continuarea spre plată după configurare |
| `/matches` | **Your active matches** și **Open to join**; invitațiile eligibile sunt vizibile explicit |
| `/how-to-play` | Tutorial practic, ghidat pas cu pas, fără autentificare, wallet sau gas |

`/player`, `/jury` și URL-urile existente cu match/invite/guest/credits continuă
să funcționeze. Nu schimbăm identitatea partidelor ori accesul la replay. Jury
rămâne accesibil ca destinație secundară pentru spectatori/juriu.

### Matches

- **Your active matches:** partidele în care identitatea curentă are un loc,
  inclusiv locul guest din browser. „Your turn”, „Waiting”, „Resume” și starea
  de pregătire/plată sunt afișate corect. Organizatorul poate vedea separat
  lobby-urile pe care le-a creat; faptul că le finanțează nu îi acordă perspectiva
  privată a altui jucător.
- **Open to join:** lobby-uri publice cu loc disponibil, invitații pentru contul
  curent și locuri guest încă libere. Un meci început nu devine înscriibil dacă
  regulile/backendul nu permit acel tip de loc. Etichete distincte pentru
  intrare plătită și guest finanțat.
- Fără wallet: lista publică este vizibilă; pentru lista proprie oferim conectare
  sau recunoaștem sesiunea guest. Conectarea nu este impusă pentru filme/tutorial.
- La schimbarea contului/sesiunii, lista proprie și proiecțiile private se
  invalidează. Un loc ocupat între afișare și click este respins de backend și
  lista se actualizează, fără o plată dublă.
- Partidele încheiate/replay-urile rămân accesibile printr-o secțiune secundară
  **Completed & replays**, fără a aglomera lista activă.

### Prima pagină

Trailerul și clipurile existente sunt în prim-plan, cu poster și redare la
cerere. Nu pornim simultan toate clipurile și nu cerem wallet. How to play este
o acțiune vizibilă lângă trailer. Textele filmelor și explicațiile din pagină
trebuie verificate față de regulile versiunii lansate; materialul despre o
versiune veche nu trebuie prezentat ca regulă actuală.

## 3. Tutorial practic: How to play

Implementarea locală basic și cele șapte studii sunt acum disponibile în
`design/local-app/how-to-play.html`; vezi [how-to-play-local.md](how-to-play-local.md).
Tabelul de mai jos rămâne ținta pentru un sandbox de antrenament complet.
Basic-ul actual folosește un atac înregistrat validat și întrebări pentru
celelalte reguli; nu pretinde simularea liberă a tuturor comenzilor.

Tutorialul folosește o tablă de antrenament și aceleași controale, simboluri,
camera și animații ca jocul. Este etichetat **Training**. Nu trimite ordine pe
chain și nu pretinde că simulează criptografia FHE reală în browser.

| Pas | Acțiunea jucătorului și ceea ce învață |
|---|---|
| 1 — Read the board | Identifică propria capitală, hangarul, sistemul, flota și scutul; ce este public versus privat |
| 2 — Explore | Selectează un sistem, folosește focus/zoom și trece între 2D și Board |
| 3 — Prepare an attack | Alege sursa, ajustează contribuția cu −/+ și verifică totalul înainte de Confirm |
| 4 — Capture / repelled | Execută două situații legale și învață comparația strictă atac–apărare; rezultatul nu este prezis din cifre private necunoscute |
| 5 — Several sources | Combină surse adiacente; lasă minimum o unitate în fiecare sursă; numărul surselor este dat de topologia reală |
| 6 — Defence | Observă contribuția vecinilor și a marginii, tunurile comune și scutul modular; valoarea vine din reguli, nu din decor |
| 7 — Transfer | Mută din surse proprii adiacente, respectând plafonul total al destinației |
| 8 — Reinforce / capital | Folosește rezerva pe un sistem propriu conectat; vede contribuția hangarului la apărarea capitalei și navele sale exterioare |
| 9 — Fragments | Descoperă piese U/K/X distincte și urmărește locașurile exacte și chenarul independent de zoom |
| 10 — Link / No Link | Pierde și reface legătura cu capitala; observă conturul, indisponibilitatea reinforcement-ului și pierderea/revenirea contribuției fragmentelor |
| 11 — Finish / withdrawal | Înțelege condiția reală de victorie, rolul U și diferența dintre retragere, rezultat și decontare |
| 12 — Review | Folosește Recent moves, Match History și un replay de antrenament; continuă spre Create lobby sau Matches |

Conținutul se fixează pe ruleset-ul online validat. Pentru v9, U are 3 piese
fizice, K 6, X 4; nu predăm conversia veche K→U. Moștenirea, conectivitatea,
rezerva capitalei, comparația de luptă și decontarea se verifică în regulile și
contractele corespunzătoare, nu prin animații fictive.

Fiecare pas are obiectiv, element evidențiat, acțiune validată și explicație
scurtă. Sunt disponibile Back, Restart step, Skip și Exit; progresul de
antrenament poate fi salvat local, separat de sesiunile/cheile jocului.
Pașii critici cer acțiunea, nu doar apăsarea succesivă a unui buton Next.

Arhitectură propusă:

- Catalog de lecții cu `id`, `rulesetId`, scenariu inițial, obiectiv, ancore UI,
  validator al acțiunii și tranziție deterministă verificată.
- Controller de tutorial care limitează acțiunile la pasul curent și explică
  încercările invalide. Nu duplică formulele regulilor în textul lecțiilor.
- Același renderer public folosit de live, replay, laboratorul local și tutorial.
  Adaptorul de antrenament nu are acces la signer/wallet/API-ul de tranzacții.

## 4. Ordinea de implementare până la publicare

1. **Consolidare renderer și active publice.** Mutăm componentele validate din
   `design/local-app`/`design/board-probe` în pachetul public comun și actualizăm
   laboratorul să importe același cod. Închidem manifestul CDTD. Eliminăm
   dependențele runtime ale produsului de directoarele de laborator.
2. **Montare în clientul Ranked.** Consumăm proiecțiile autorizate și ceasul
   existent prin G1; selecția și drafturile merg către business logic. Păstrăm
   autentificarea, confirmarea ordinului, wallet/guest, recuperarea și arhivele.
   Conectăm layout-ul compact, history/recap, fragmentele și intro/outro reale.
3. **Navigare și Matches.** Un singur shell comun landing/lobby/meci/tutorial.
   Refolosim API-urile de listare/join și filtrarea autorizată; testăm schimbarea
   contului, invitații, locuri epuizate și deep-link-uri istorice.
4. **How to play.** Implementăm lecțiile în rendererul comun, cu scenarii
   verificate și pași utilizabili pe desktop/mobil și tastatură.
5. **Pachet publicabil și staging.** Build din checkout-ul exact, verificare
   rute/active/CSP/video, execuție cap-coadă cu wallet și FHE real pe un mediu
   separat, fără atingerea meciurilor live existente. Profilare 2–8 jucători,
   cu accent pe Octans, focus, animații și replay 10×.
6. **Publicare controlată.** Imagine identificabilă și versiunea anterioară
   disponibile pentru revenire; păstrăm volumele, sesiunile, cheile, nonce-urile,
   arhivele și datele meciurilor. După actualizare verificăm reluarea meciului
   Lyra blocat, o partidă nouă și replay-urile vechi.

Patchul de gas poate fi publicat separat, înainte de facelift/tutorial, pentru
a nu condiționa reluarea partidei existente de finalizarea noilor ecrane.
Nu a fost publicat prin acest plan.

## 5. Contracte și date existente

Faceliftul, navigarea și tutorialul nu cer singure contracte noi. Meciurile v9
existente continuă pe contractele și regulile lor; proiecția respectă versiunea
istorică. Dacă lansarea include profilurile adaptive și optimizările contractuale,
acestea cer propriul manifest/deployment verificat și sunt folosite exclusiv
pentru meciuri noi. Testele FHE mock nu sunt o verificare pe Sepolia.

Nu publicăm serverul `design/local-contracts` ca backend online: folosește conturi
de test, FHE mock și stare EVM locală. Publicăm clientul integrat cu backendul
Ranked existent și versiunile de contract aprobate pentru acea lansare.

## 6. Blocaje de packaging confirmate în audit

- Docker copiază `ranked` și `arena`, nu `design`; noul renderer încă importă
  module/PNG-uri din `design/board-probe`. Acestea trebuie consolidate public.
- Allowlist-ul static din `ranked/server.mjs` nu servește încă module/active
  `presentation/**` și rutele noi. Extinderea va fi limitată la fișierele publice
  necesare, fără expunerea întregului workspace.
- `presentation-host.hidden=true` și controllerul public experimental nu sunt
  rendererul final aprobat din aplicația locală.
- În audit am corectat `COPY` din etapa Docker de teste pentru a include noul
  `arena/gas-policy.mjs`. Buildul complet al imaginii nu a fost rulat aici.

## 7. Condiții de închidere

- Aceleași vizuale și controale validate sunt disponibile în clientul public,
  iar toate asset-urile se încarcă din imaginea construită.
- Home → tutorial / creare / lista proprie / înscriere sunt utilizabile și fără
  link-uri către pagini inexistente. Texte și mesaje în engleză.
- Create → plată → joc → final → replay este verificat cu wallet/guest, două
  sesiuni independente și date private autorizate, inclusiv reconectare.
- Nu se retrimit mutări confirmate după refresh/restart; variația de gas nu
  reintroduce plafonul vechi; lipsa reală de fonduri are reluare după alimentare.
- Legacy și adaptive nu sunt amestecate. Tutorialul predă regulile versiunii
  active, iar meciurile existente și replay-urile nu sunt migrate arbitrar.
- Raportul de test și performanță identifică exact buildul candidat; publicarea
  este raportată numai după verificarea serverului care rulează acel build.

## 8. Progres local — Matches și mentenanță, 18 decembrie 2026

Implementate în portalul local 8822: Home/Matches/Archives, culori și etichete de
stare, date, P/L decontat, favorite, arhivare/restaurare, căutare după setări,
participanți/wallet și câștigător, acces la retragerea cu confirmare, Bugs & Features
cu rapoarte persistente și diagnostic. Portalul refolosește backendul 8820 fără
restart. Tutorialul de 13 lecții și cele 7 studii NPC sintetice există local.

Codul Ranked include lista actualizată, secțiunea Play by link imediat sub trailer,
raportarea și recuperarea controlată, precum și allowlist-urile statice necesare.
Aceste modificări NU sunt publicate. Operatorii trebuie configurați explicit prin
CIPHEX_MAINTAINERS. Retragerea respectă regulile/tura existente; arhivarea nu oprește
meciul. Runtime-ul local nu oferă încă locuri publice pentru guest multiplayer.

Rămân staging-ul wallet/guest/operator, integrarea rendererului public și celelalte
condiții de mai sus. Detalii și dovezi: `docs/match-library-maintenance.md`.
