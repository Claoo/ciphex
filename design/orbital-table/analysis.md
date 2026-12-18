# cipheX — Orbital Table, propunere executabilă 01

Stare: **propunere, neevaluată de utilizator**. Analiză și prototip realizate la 17 decembrie 2026. Nu este integrat în jocul live.

## Concluzia

Recomand un facelift **SVG + perspectivă CSS 2.5D**, cu sistemele solare desenate în fiecare celulă, capitale distincte, HUD compact și efecte care folosesc aceleași coordonate ca harta. Pentru începutul și finalul meciului recomand secvențe animate în browser, construite din arta deja folosită în trailer. Aceste secvențe pot aștepta oricât confirmarea serverului.

Aspectul propus este implementat în fișierele acestei demonstrații. Nu este o imagine generată care ar trebui ulterior reprodusă aproximativ. Capturile din `evidence/` provin din browser. Identitatea vizuală și animațiile pot fi portate din aceleași surse; integrarea cu stările reale, autorizarea, istoricul și reconnect-ul rămâne o etapă separată, de verificat.

**Limita precisă:** harta este 2.5D, fără cameră liberă, modele 3D sau ocluzie volumetrică reală. Planetele și navele de pe hartă sunt vectoriale. Intro/outro sunt artă existentă cu mișcare de cameră CSS și straturi animate, fără sunet, nu filme 3D noi și nu exporturi MP4. Aceasta este chiar forma care rulează în preview.

## Ce am analizat

- Aplicația live: pagina Player existentă, un meci Gemini, runda 5/15, zoom 180%, FX Light. Inspecție vizuală, fără trimiterea vreunei comenzi.
- `ranked/public/game.mjs`: `mapSvg`, `pickFrame`, `view`, `syncFxOrder`, `flushFxEvents`, `recordFeedback`, `resultsScreen`, zoom/pan și istoricul existent.
- `ranked/public/style.css`, `fx.mjs`, `rules.mjs`, `maps.mjs`, `openings.mjs`, `finance.mjs`, catalogul `tutorials.mjs` și rutele statice din `ranked/preview.mjs`.
- Cele trei documente Antigravity din `C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/`: `facelift_concept_proposal.md`, `facelift_implementation_plan.md`, `v9_facelift_master_plan.md`.
- Imaginile referite de aceste documente: masa de Go și invazia sistemului solar; celelalte două referințe sunt arhivate alături de documente pentru revizie.
- Trailerul local `videos/tutorials/00-ciphex-commercial-trailer.mp4`: inspecția cadrelor de la 26s (capitală) și 35s (atac), arta sursă `art-capital.jpg`, `art-battle.jpg`, `art-fhe.jpg`, plus storyboardul vocal și timeline-ul. Nu am urmărit sau evaluat fiecare cadru și pista audio integrală.
- aeVea Studio local: `E:/Projects/aeVea-Studio/AGENTS.md`, `docs/productie.md`, `docs/memorie-cdtd.md`, memoria proiectului; am rulat `python -m studio memorie --sector identitate`. Am aplicat metoda de proveniență, reutilizare a activelor, prototip verificabil și statut explicit al aprobării. Nu a fost apelat un serviciu extern sau un agent autonom aeVea și nu am produs o scenă Blender.

Documentul tehnic numește mockup-urile „aprobate”, iar cererea utilizatorului confirmă existența unor propuneri acceptate. Folosesc acest lucru drept referință de direcție; nu pretind verificarea unui jurnal complet al aprobărilor.

## De ce implementarea arată diferit de propunere

| Zonă | Referința vizuală | Ce există în implementare | Schimbarea propusă |
|---|---|---|---|
| Compoziție | Harta domină ecranul | Finanțe, jucători și recap ocupă mai multe rânduri înaintea hărții | HUD compact, hartă în prima zonă a ecranului, panou de comandă îngust |
| Celule | Sisteme solare și piese de obsidian | Suprafețe colorate transparente cu coduri mari | Fețe cu muchii, umbră, orbite, stea, planete; etichete secundare |
| Capitală | Fortăreață cu volum | Simbol geometric mic și stea | Siluetă vectorială de stație cu turn central și halou auriu |
| Defence | Dome și scuturi | Poligon interior și pip-uri | Dom stilizat pe sistemele deținute; pip-uri exacte pe toate; cifra exactă în inspector |
| Margini | Brâu de meteoriți | Arce și poligoane foarte mici | Meteoriți grupați pe laturile reale de frontieră |
| Atac | Flote, salve, reacție la rezultat | Canvas are deja nave, fascicule, pods și impact | Păstrarea logicii evenimentelor, rafinarea stilului și a lizibilității; demo-ul SVG dovedește compoziția |
| Fragment | Cristal care ajunge în progres | Fly-in există deja | Accent vizual unic și țintă HUD clară; trei tipuri selectabile |
| Început/final | Cerința nouă | Nu am găsit folosirea `video-intro.mp4` / `video-outro.mp4` în clientul inspectat | Intro/outro din activele trailerului, terminate prin starea reală |

Imaginile inițiale includ nave picturale, domuri dense și lumină randată care nu rezultă automat din `rotateX(27deg)`. Afirmarea că acel artwork poate fi obținut identic doar prin câteva forme SVG era prea puternică. Prototipul definește un nivel de detaliu vectorial concret și verificabil.

„0% CPU” și „zero cost pe server” nu sunt garanții tehnice corecte. Efectele finite pot opri bucla JavaScript în idle, dar browserul compune și desenează, iar serverul servește fișiere. În motorul existent, ordinul activ păstrează lucru în bucla de efecte; limita de 2,8 secunde din plan nu descrie toate stările actuale. Nu am măsurat consumul CPU/GPU sau consumul bateriei.

## Ce poți încerca acum

Deschide `http://127.0.0.1:18881/`. Dacă serverul nu rulează:

```powershell
cd E:\Projects\ciphex
node design/orbital-table/server.mjs
```

1. Selectează constelația. Sunt folosite direct hărțile existente: Gemini 25, Triangulum 36, Crux 49, Lyra 61, Orion 73, Pleiade 85, Octans 97 sisteme.
2. Comută între **2D Flat / 3D Table**. Pe ecran îngust, o încărcare nouă pornește în 2D.
3. Click pe sistem pentru inspector. `+` focalizează selecția; drag deplasează harta; dublu click sau Enter pe sistem comută zoom-ul. Interval 100–320%.
4. **Preview attack / transfer / reinforce** redau scenarii fixe, indicate în panou. Selecția liberă a hărții este pentru inspecție; prototipul nu este un motor de ordine legale.
5. Butoanele **01 / 02 / 03** redau separat captură, respingere și fragment. Selectorul fragmentului acoperă XKey, X și Safe Retreat. Butoanele de rezultat reprezintă un eveniment confirmat simulat, nu o predicție.
6. **04 / 05** deschid intro/outro. Butonul „Simulează…” reprezintă semnalul serverului că jocul sau statisticile sunt gata. `✕` / Escape permite revenirea; efectul nu blochează progresul real.

## Fișa animațiilor

| ID | Durată demo | Imagine și mișcare | Declanșator de producție |
|---|---|---|---|
| A1 Attack | 4,4s, apoi așteptare | Două surse, traiectorii curbe, nave, fascicule, inel criptografic; fără rezultat automat | `draftOrder` pentru propriul ordin; `publicOrder` numai când este public |
| A2 Transfer | 4,4s | Convoi albastru între sisteme proprii | Ordin de transfer autorizat |
| A3 Reinforce | 4,4s | Fascicule verzi și capsule care coboară din rezervă | Ordin de întărire autorizat |
| R1 Captură | 2,4s | Undă cyan, fragmente luminoase, culoarea noului owner | Cadru nou confirmat, cu captură reală |
| R2 Respingere | 2,4s | Scut auriu care ține, ricoșeuri; owner-ul nu trece la atacator | Rezultat valid de atac respins; un ordin invalid trebuie tratat distinct |
| R3 Fragment | 2,4s + 0,9s | Cristal ridicat din sistem, zbor la segmentul HUD, puls la sosire | Delta pozitivă a progresului autorizat |
| C1 Intro | 0–3,6s sosire; 3,6–8,5s criptare; apoi buclă | Arta capitalei, apropiere lentă, nave și telemetrie; se păstrează încadrarea scenei | Pregătirea meciului; ieșire când arena și vederea necesară sunt disponibile |
| C2 Outro | 0–3,6s rezoluție; 3,6–8,5s arhivă; apoi buclă | Arta FHE, retragere lentă a camerei, cristal auriu, mesaj de așteptare | Rezultat final confirmat; ieșire când statisticile necesare sunt disponibile |

Toate duratele de progres din demo sunt demonstrative. În producție, stadiile `encrypt`, `act`, `kms`, `publish`, `private`, `settle`, `archive` trebuie legate de starea reală, nu de un timer sau de procente inventate. Animația inițială nu trebuie să oblige jucătorul să aștepte 8,5s dacă pregătirea s-a terminat mai repede.

Secvențele C1/C2 folosesc cadre artistice existente cu pan/zoom și straturi animate. Nu promit că navele pictate în JPEG primesc animație 3D independentă. Navele vectoriale suprapuse sunt elementele care se deplasează independent.

## Integrare concretă

| Componentă | Loc actual | Integrarea propusă |
|---|---|---|
| Hartă și coordonate | `game.mjs::mapSvg`, `rules.mjs::layout`, `defence`, `borderSides` | Portarea rendererului `renderCell` / `solarSystem`, păstrând indicii reali, etichetele, selecția, capitalele și regulile |
| Vedere privată | `view()`, `pickFrame()` | Rendererul primește numai vederea autorizată, niciodată cheia, seed-ul, observer-ul unui meci live sau date globale secrete |
| Efecte de ordin | `syncFxOrder`, `hexBox`, `fx.mjs::syncOrder` | Același contract vizual ca demo-ul; alegerea unui singur strat persistent de efecte. SVG-ul demo evită desincronizarea de coordonate la zoom/perspectivă |
| Rezultat | `recordFeedback`, `flushFxEvents` | Deduplificare după meci/pas/tip/țintă; păstrarea diferenței capturat / respins / invalid |
| Fragment | `progress`, `pendingFlyIns`, `launchFragmentFlyIn` | Reutilizarea delta-urilor existente; zbor la segmentul real din HUD; No Link / reconectare și pierderile rămân distincte |
| Intro | `g.stage`, lipsa cadrelor inițiale | Controller persistent în afara `root.innerHTML`, conectat la starea reală; nu repornește la fiecare poll |
| Outro | `ended()`, `resultsScreen`, `g.complete` | Afișează rezultatul deja confirmat când există; așteaptă statisticile fără a confunda „winner known”, „stats ready” și „payout verified” |
| Statistici | `finalStandings`, `seatFinances`, `finishProgress` | Folosește calculele existente pe versiune; exemplele numerice din demo nu se copiază |
| Fișiere statice | allowlist în `server.mjs` și `preview.mjs` | Adaugă explicit modulul/stilul și cele două imagini sub o rută dedicată; nu deschide generic directoare private |

### Pași de implementare

1. Rendererul și compoziția paginii, cu layout-ul și vederea existente. Păstrează accesul la finanțe, lista jucătorilor, recap, istoric, retragere și tranzacții; compactează-le în zone secundare, fără eliminare.
2. Portarea stilului de efecte și a feedback-ului pe evenimentele reale. Verifică primul ordin, adversarii, refresh-ul, reconnect-ul, replay-ul și map zoom/pan în timpul unui efect.
3. Controller intro/outro cu `start`, `setStage`, `ready`, `fail`, `dismiss`, `dispose`. Preview-ul demonstrează stările vizuale; controllerul complet de producție nu este implementat aici.
4. Validare pe 2–8 locuri, v7/v8/v9, mobil, reduced motion și rețea lentă. Deployment-ul este o operațiune ulterioară, nu parte din această propunere.

Integrarea are dificultate mică–medie pentru grafica statică și medie pentru sincronizarea cu lifecycle-ul real. Nu recomand o promisiune de implementare completă într-un număr arbitrar de minute. Partea sensibilă este sincronizarea și păstrarea regulilor, nu desenarea hexagoanelor.

## Reguli care trebuie păstrate

- Planul inițial descrie duplicate XKey → Safe Retreat, iar planul v9 elimină conversia și folosește U1–U3 conectate la capitală. Textele și condițiile trebuie alese după versiunea meciului. Preview-ul afișează tipul fragmentului fără a afirma conversia.
- Nu anima descoperirea unui fragment doar pentru că un sistem a fost cucerit; confirmă delta autorizată. Nu arăta progresul secret al adversarilor.
- Numărul navelor decorative este fix. Nu îl deriva din Attack-ul ascuns al inamicului.
- În v9, `No Link` și hangarul capitalei cer semnale distincte. Inspectorul prototipului ilustrează informațiile de bază; afișarea completă a frontierelor și a tuturor cazurilor No Link rămâne de portat din jocul existent.
- Nu arăta „victorie” unui jucător doar pentru că meciul s-a terminat. Outro-ul propus este neutru până există un rezultat confirmat și o perspectivă cunoscută.
- Nu bloca interfața sau statisticile în spatele unui film care trebuie vizionat integral. Permite skip; la eroare afișează status/retry real, fără o buclă eternă care ascunde problema.
- Respectă `prefers-reduced-motion`, suspendă efectele când pagina nu este vizibilă și limitează lucrul la evenimente active. Reduced Motion oferă feedback simplificat.

## Verificare și revizie

Verdict: **prototipul vizual rulează și acoperă scenele cerute; integrarea în producție nu este încă verificată**.

Câștig: harta ajunge mai sus, toate scenele sunt inspectabile în codul care le produce, iar cinematicele refolosesc activele trailerului. Cost: renderer SVG mai detaliat, două imagini statice pentru cinematice și o etapă separată de integrare a evenimentelor.

Verificări efectuate:

- `node --check` pentru modulele noi.
- Verificare Node pe toate cele șapte hărți: număr corect de celule, coordonate finite, fără `NaN`; un view fără balances nu randează Attack numeric, iar o balanță autorizată este redată.
- Verificare în browser pentru selecția tuturor hărților: 25 / 36 / 49 / 61 / 73 / 85 / 97 celule.
- Desktop 1440 × 1000, hartă și zoom; captură și respingere; intro/outro cu butoane de readiness. Selecția și inspectorul actualizează owner-ul și Defence-ul după captură.
- Ecran îngust solicitat 390 × 844; lățimea utilă raportată 375px cu scrollbar, `scrollWidth === clientWidth`; reîncărcarea pornește în 2D.
- Fragment XKey: HUD 3/6 → 4/6 după animație, verificat în DOM.
- Transfer și Reinforce: secvența ajunge la confirmarea simulată. Safe Retreat: 1/3 → 2/3. X în modul Reduced Motion: 1/4 → 2/4. HUD-ul sticky verificat după revizie.
- Jurnalul desktop consultat nu a raportat erori. Jurnalul testului îngust a inclus mesaje de tip browser-extension „asynchronous response / message channel closed”; codul prototipului nu folosește acel canal. Nu le raportez ca „zero erori globale”.

Nu am măsurat FPS, consumul GPU, timpii de rasterizare pe telefon fizic sau tranzacții reale. Nu am rulat suitele de contracte deoarece nu am modificat contractele sau aplicația de producție.

| ID | Constatare | Stare |
|---|---|---|
| V01 | Root URL și modulele relative necesitau redirect către directorul demo | Rezolvat, verificat în browser |
| V02 | Datele outro erau inițial fixate la Octans | Rezolvat: provin din constelația selectată |
| V03 | HUD putea ieși din ecran la scroll, în timpul zborului fragmentului | Rezolvat: bară sticky, verificată vizual și în DOM după revizie |
| V04 | 97 de sisteme pe un telefon nu permit citirea comodă a tuturor etichetelor la 100% | Limită explicită: overview + zoom și inspector |
| V05 | Capturile ilustrează cadre; nu dovedesc singure continuitatea animației | Demonstrația interactivă este livrabilul principal |

Starea aprobării vizuale: **Neevaluată de utilizator**. Nu am acordat un scor numeric de fidelitate și nu echivalez verificarea tehnică cu acceptarea designului.

## Fișiere

- `index.html`, `orbital.css`: compoziție și aspect.
- `orbital.mjs`: celule, sisteme, nave, efecte finite și scena cinematică.
- `preview.mjs`: fixtures și butoane de demonstrație; nu se copiază ca logică de joc.
- `server.mjs`, `start.ps1`: server local fără dependențe externe, legat numai la 127.0.0.1.
- `reference.html`: trailerul și activele originale, separate explicit de capturile prototipului.
- `references/`, `provenance.json`: documentele și referințele arhivate, cu amprente.
- `evidence/`: capturi reale ale demonstrației.

Nu au fost schimbate fișierele existente în `ranked/`, smart contractele, configurația Google Cloud, portofelul sau meciul live. Lucrul livrat se află în `design/orbital-table/`.
