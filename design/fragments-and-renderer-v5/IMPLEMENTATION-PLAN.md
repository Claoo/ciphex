# Plan de implementare — Strategie 2D și Board animat

Data: 18 decembrie 2026. **Plan de lucru; codul aplicației nu a fost modificat.**

## 1. Decizia de produs

O singură partidă, două prezentări interschimbabile:

| Comportament | Strategie 2D | Board animat / 3D vizual |
|---|---|---|
| Hartă | hexagoane plate, proprietar, capitală, Defence lizibil | aceleași hexagoane în relief desenat, sisteme solare și scuturi |
| Informații și comenzi | toate cele autorizate, fără reducere funcțională | exact aceleași, cu prezentare mai bogată |
| Ordine în curs | săgeți statice, surse și status real | nave, contraatac, tunuri, impacturi și status real |
| Fragmente | sloturi reale și notificare textuală | aceleași sloturi plus inserarea piesei în chenar |
| Focus | detaliu static la cerere | focus sincronizat, automat opțional la propria comandă |
| Animație ambientală | oprită | microanimații controlate de nivelul de detaliu |
| Rezultat | actualizare imediată confirmată | aceeași actualizare, însoțită de efect vizual care poate fi sărit |

Recomandare: pentru un utilizator nou, Strategie 2D implicit; alegerea se păstrează local. Preferința existentă explicită de vedere poate fi migrată când Board devine disponibil. Butoanele principale sunt doar cele două moduri; calitatea și reduced motion sunt setări secundare.

Switch-ul este întotdeauna o acțiune de prezentare: nu trimite ordin, nu anulează ordin, nu modifică draftul, perspectiva autorizată, selecția sau progresul partidei. Nu cere reîncărcare.

„3D” desemnează aspectul de board; implementarea rămâne 2.5D cu SVG/Canvas 2D, fără WebGL/WebGPU sau motor 3D. Randarea internă a browserului nu poate fi garantată fără GPU doar prin codul paginii; pentru o probă CPU-only se controlează mediul de test.

## 2. Primul test: o felie completă, mică și reutilizabilă

**P0: șapte hexagoane, două moduri, un atac și un fragment U.**

Scopul nu este un joc demonstrativ nou. Este verificarea modulelor de prezentare destinate aplicației reale, alimentate temporar de date sintetice explicite.

### Ce trebuie să poată face utilizatorul în probă

1. Vede același sector în Strategie 2D și Board animat.
2. Selectează un sistem și păstrează selecția când schimbă modul.
3. Pornește scenariul valid cu trei surse consecutive și Defence 2.
4. Vede cele două tunuri ale țintei ca obiecte unice în nodurile comune, nave pe trei culoare, interceptoare și pulsuri de scut.
5. Deschide focusul: aceeași acțiune apare mărită, fără reluare sau al doilea calcul.
6. Comută în Strategie în timpul scenei: mișcarea dispare, ordinul și statusul rămân.
7. Injectează un rezultat confirmat din controalele de probă; datele se actualizează chiar dacă efectul este închis.
8. Rulează U 2/3→3/3: aceeași piesă intră în locașul lipsă, iar în 2D apare progresul și mesajul static.
9. Poate încerca separat U 011→110: numărul rămâne 2/3, dar slotul corect este înlocuit.
10. Revine la scenariul inițial folosind Reset de laborator, fără acces la API/wallet.

Rezultatul din probă este marcat drept **fixture**, nu rezultat blockchain. Acest control nu ajunge în jocul live.

Scena de șapte celule este o vecinătate de test, nu o nouă hartă competitivă. Loaderul de geometrie va putea încărca și cele șapte hărți reale, inclusiv 97 de celule, pentru măsurători.

### Ce nu intră în P0

Cinematicele de început/final, toate familiile de fragmente, toate nivelurile de detaliu ale flotelor, sunetul, toate tipurile de ordin și portarea live completă. În P0 avem o singură navă atacantă reutilizată pe culoare, un interceptor, un tun, un scut și U. K/X reutilizează mecanismul ulterior.

P0 nu înlocuiește ecranul live. Fișierele lui de producție pot exista neactivate sub `ranked/public/presentation/`, iar harnessul de test sub `design/board-probe/`. Harnessul importă exact acele module; nu se rescriu când trecem în joc.

## 3. Inventarul grafic și relațiile

| Element | Ce conține | Date care îl comandă | În Strategie 2D | În Board |
|---|---|---|---|---|
| Cell | față, laturi desenate, contur, umbră | cellId, coordonate, owner | hex plat | relief fix |
| System | soare, orbite, planete | variantă decorativă stabilă per cellId | omis sau punct simplu | piese separate, mișcare discretă |
| Capital | simbol capitală și, unde este permis, hangar | homes, versiune, view autorizat | simbol și valoare permisă | același semnal cu ornament |
| BoundaryEdge | contur alb-auriu exterior | latură fără vecin | linie distinctă | șină și barieră joasă |
| SharedNode | poziție unică, celule incidente | topologia hărții | reper la selecție, dacă este util | un singur ansamblu de tun activ |
| Turret | bază, cap, țevi, emițător, flash | nod eligibil, ținta vizuală curentă | contribuție explicabilă prin contur/Defence | rotație, recul, alimentare |
| Shield | noduri, muchii, fațete, impact local | Defence și tunurile care contribuie | număr și contur | densitate 0/1/2/3/4/6, fără scut la 0 |
| OrderRoute | sursă, țintă, traseu | draft propriu sau ordin public permis | săgeată statică | traseu de zbor |
| AttackShip | corp, armă, motor, dâră | culoar public/permis | omis | număr decorativ fix per culoar |
| Interceptor | corp, armă, motor, dâră | culoar atacant și țintă | omis | ieșire în întâmpinare; prezent și fără Defence |
| Beam/Impact | flash, fascicul/proiectil, puls | cronologie vizuală | feedback static | animație finită |
| Readout | Defence, owner, nume, valori permise | același VisualSnapshot | accent maxim pe strategie | text în planul ecranului, neînclinat |
| FragmentSocket/Piece | locaș și piesă distinctă | familia și bitul exact | sloturi reale | același activ animabil |
| FocusViewport | cameră locală și UI de închidere | targetId, surse, ceas comun | inspector/detaliu static | detaliu animat sincronizat |

**Relația fundamentală:** celula referă nodurile sale; nodul este proprietarul obiectului tun. Scutul celulei referă tunurile care contribuie. Tunul nu este copil duplicat în fiecare celulă.

Baza tunului conține emițătorul razelor de alimentare; capul și țevile se mișcă independent. Focul pornește din muzzle, nu din emițătorul scutului.

Toate activele folosesc același spațiu local, puncte de pivot și ancore declarate. Numele de fișier nu trebuie să encodeze proprietarul, Defence sau o cantitate secretă.

### Pachetul minim de active pentru P0

- un hex cu față și fețe laterale, contur normal/selectat și umbră;
- un soare și două planete reutilizabile, orbită ca traseu;
- un tun cu bază/cap/țevi separate și ancore de rotație, muzzle, alimentare;
- o navă atacantă și un interceptor, fiecare cu ancore pentru motor și armă;
- linii/fațete de scut și un puls local procedural;
- U cu o carcasă și trei piese separate;
- simboluri pentru capitală, selecție, Defence și No Link.

Planșele PNG sunt referințe. Pentru proba executabilă trebuie pregătite activele independente și pozițiile/direcțiile necesare. Primul criteriu vizual este o celulă real randată cu aceste active, comparată cu referința; o geometrie corectă cu artă provizorie nu echivalează cu aprobarea faceliftului.

## 4. Arhitectura

```mermaid
flowchart TD
    G["Joc existent: frame + view autorizat + draft"] --> A["Adaptor de prezentare"]
    A --> S["VisualSnapshot comun"]
    A --> E["Evenimente vizibile și confirmate"]
    H["Fixture din laborator"] -. "doar în probă" .-> S
    H -.-> E
    S --> T["Geometrie: celule, laturi, noduri unice"]
    S --> C["PresentationController"]
    E --> L["Timeline comun"]
    T --> C
    L --> C
    P["Preferință: Strategie / Board"] --> C
    C --> R2["Renderer Strategie SVG"]
    C --> RB["Renderer Board SVG + Canvas 2D"]
    C --> F["Focus"]
    C --> K["Panou U/K/X"]
    R2 --> I["Intent: selectare / focus"]
    RB --> I
    I --> G
```

Arhitectura separă patru lucruri:
- **starea reală**: rămâne în jocul existent;
- **ce are voie utilizatorul să vadă**: adaptor explicit;
- **starea interfeței**: selecție și camera, fără copie a mecanicii partidei;
- **progresul vizual**: timeline care poate fi sărit fără modificarea datelor.

Există un singur adaptor și un singur model vizibil pentru ambele renderere. Nu menținem două implementări pentru Defence, validare sau proprietate.

## 5. Organizare de cod propusă

```text
ranked/public/presentation/
  model.mjs                 # structura snapshotului și verificări de intrare
  geometry.mjs              # chei exacte, noduri comune, laturi
  projection.mjs            # world <-> screen, flat și board
  controller.mjs            # lifecycle, mod, camere, selecție
  timeline.mjs              # ceas/evenimente/deduplicare/anulare
  assets.mjs                # manifest, cache, pivoti, ancore
  strategy-view.mjs         # SVG simplu
  board-view.mjs            # SVG persistent + strat FX
  focus-view.mjs            # cameră secundară pe același snapshot
  fragments.mjs            # masks, piese, player U/K/X
  presentation.css
  art/                      # active exportate și manifest

ranked/public/
  game.mjs                  # integrare mică, fără mutarea mecanicii în renderer
  fx.mjs                    # refolosit, apoi adaptat controlat
  presentation-adapter.mjs  # traducerea structurilor cipheX

design/board-probe/
  index.html
  probe.mjs                 # fixture + controale de laborator
  fixtures.mjs
  evidence/                 # capturi și măsurători reale
```

Aceste căi sunt propuse. În această etapă s-a scris doar planul.

### Contractele esențiale

```js
// Schiță de API, nu implementare finală.
const presentation = createPresentation({
  host,
  onIntent: intent => existingUiController(intent)
});

presentation.update(visualSnapshot);
presentation.enqueue(visibleEvents);
presentation.setMode("strategy"); // sau "board"
presentation.setCamera({centerCellId, zoom});
presentation.openFocus({targetCellId, sourceCellIds});
presentation.closeFocus();
presentation.destroy();
```

`setMode()` nu are acces la API-ul de ordine. Emiterea comenzii rămâne în controllerul existent. Rendererul nu primește ticket, wallet, seed sau obiectul global de server.

```js
// Exemplu conceptual de date permise.
VisualSnapshot = {
  context: {matchId, perspectiveId, step, mode: "live|history|replay"},
  cells: [{
    id, q, r, ownerId, defence,
    capital, linked,
    visibleAttack, visibleHangar // omise când nu sunt autorizate
  }],
  selection: {cellId},
  order: {id, actorId, kind, sourceIds, targetId, phase},
  collection: {uMask, kMask, xMask} // absentă dacă perspectiva nu are acces
};
```

Sumele proprii ale draftului sunt câmpuri opționale autorizate, distincte de ruta publică. Elementele decorative nu deduc valori inexistente.

Evenimentele includ contextul și identificatorul ordinului/stepului. Exemplu pentru fragment:
```js
{
  type: "fragment-gained",
  contextKey, step, family: "U", pieceId: 2,
  beforeMask: 0b011, afterMask: 0b111,
  sourceCellId // numai dacă proveniența este cunoscută
}
```

Datele confirmate se actualizează imediat. Playerul poate reda tranziția before→after fără să întârzie valoarea reală a HUD-ului.

## 6. Geometrie comună fără erori de rotunjire

Pentru hexurile point-up ale jocului putem identifica vârfurile prin coordonate întregi:

```js
const cornerOffsets = [
  [0,-2], [1,-1], [1,1], [0,2], [-1,1], [-1,-1]
];
const X = 2*q + r + dx;
const Y = 3*r + dy;
const vertexKey = X + "," + Y;
```

Poziția plană înaintea proiecției este `x = sqrt(3)/2 * X`, `y = Y/2`. Două celule care referă același vertexKey folosesc același nod. Cheia nu depinde de zoom sau de dimensiunea ecranului.

O latură se identifică prin perechea ordonată canonic a cheilor capetelor. O latură incidentă unei singure celule este margine exterioară.

Un nod activ contribuie când toate celulele reale incidente au același owner, în acord cu regula existentă; exteriorul nu introduce un adversar. Defence afișat rămâne rezultatul funcției existente, iar noua geometrie trebuie verificată față de ea.

**Verificare executată pentru acest plan:** toate cele șapte hărți, starea inițială, aceeași proprietate peste tot și 16 distribuții deterministe pe hartă: 7.668 comparații, zero diferențe față de `defence()`. Numărul de noduri geometrice pentru harta de 97 celule este 240. Sectorul de șapte celule are 24 noduri; dintre ele șase sunt incidente celulei centrale. Nu confundăm numărul total al nodurilor cu numărul de tunuri active.

## 7. Lifecycle și comutarea modului

`PresentationController` deține containerul persistent, ceasul și activele comune. Rendererul activ are operații de mount/update/draw/dispose. Focusul este o cameră suplimentară, nu un consumator care golește separat coada de evenimente.

La Board→Strategie:
1. se păstrează contextul și intenția curentă;
2. se închid focusul cinematic și panoul animat, dacă sunt deschise;
3. se opresc buclele/efectele decorative și se eliberează resursele specifice nefolosite;
4. se afișează snapshotul curent și feedbackul static;
5. nu se apelează `clearOrder()`, validate/submit sau cancel.

La Strategie→Board: se desenează starea actuală. Un ordin aflat în curs poate fi reprezentat în faza curentă; fragmentele vechi nu sunt sărbătorite din nou. Nu acumulăm o coadă de cinematice cât timp utilizatorul joacă în 2D.

Schimbarea meciului, contului sau perspectivei oprește toate evenimentele vechi. Căutarea în history/replay reconstruiește starea vizibilă a momentului selectat; nu lasă efecte din live peste istoric.

Reduced motion are prioritate asupra ambientului și zborurilor. Board poate rămâne frumos, dar static. Strategie nu trebuie implementată doar ca FX Light: light este tot o variantă animată în codul actual.

## 8. Impact asupra codului actual

| Zonă | Impact planificat | Motiv |
|---|---|---|
| Contracte, combat, economie | niciunul | prezentarea nu schimbă regulile |
| Backend, API, autentificare, wallet | niciunul pentru această probă și integrarea vizuală inițială | folosim datele existente |
| `rules.mjs`, `openings.mjs` | consumate, nu înlocuite | sursa unică pentru geometrie/reguli |
| `game.mjs::mapSvg()` | extras/adaptat ca Strategy renderer | păstrăm semantica și selecția |
| `render()` | schimbare locală pentru scena persistentă | `root.innerHTML` nu trebuie să distrugă scena la fiecare refresh |
| `hexBox()`, zoom/pan | înlocuite treptat cu proiecția comună | SVG, Canvas și focus trebuie să coincidă |
| `syncFxOrder()`, `flushFxEvents()` | traducere către timeline | evităm două cozi independente |
| `recordFeedback()`, `bars()` | gain/loss pe biți și sloturi reale | necesar pentru piesele distincte |
| `fx.mjs` | refolosire a desenării, adaptarea lifecycle-ului | un ceas comun și cleanup explicit |
| CSS și preferințe | două moduri și migrare controlată | comutare clară, fără pierderea setărilor |
| Service worker | păstrăm politica existentă fără cache privat | cel actual interceptează doar navigarea; nu presupunem cache de assets existent |

Puncte concrete inspectate:
- [mapSvg](E:/Projects/ciphex/ranked/public/game.mjs:120)
- [syncFxOrder](E:/Projects/ciphex/ranked/public/game.mjs:733)
- [flushFxEvents](E:/Projects/ciphex/ranked/public/game.mjs:753)
- [render](E:/Projects/ciphex/ranked/public/game.mjs:778)
- [feedback fragmente](E:/Projects/ciphex/ranked/public/game.mjs:824)
- [switch existent](E:/Projects/ciphex/ranked/public/game.mjs:1076)
- [service worker](E:/Projects/ciphex/ranked/public/sw.js:1)

Atenție: handler-ele actuale de focus/overview apelează `clearOrder()`. Noua comutare de prezentare nu trebuie legată direct de ele. Acesta este un risc concret de regresie, nu doar o preferință de arhitectură.

Riscul principal este în lifecycle-ul frontendului, coordonate și păstrarea stării UI. Nu este necesară o schimbare blockchain.

## 9. Pași și criterii de acceptare

### P0-A — contracte, geometrie și schelet

Livrare: modelul vizibil, cheile geometrice, două proiectări și selectorul de mod cu hexuri simple.

Acceptare:
- toate hărțile păstrează ID-urile și vecinătățile;
- selectarea în cele două proiecții returnează același cellId;
- nodurile comune nu sunt duplicate;
- trecerea între moduri nu schimbă draftul sau valorile.

### P0-B — primul set de active

Livrare: o celulă în relief, un tun articulat și U cu piese separate, randate real în browser.

Acceptare:
- comparăm captura reală cu planșa aprobată;
- baza, țeava și razele au ancore corecte;
- 0 Defence nu are tun/scut, iar 2 Defence are contribuțiile corecte;
- nu aprobăm fidelitatea doar din faptul că pagina rulează.

### P0-C — atac, focus și fragment

Livrare: trei surse / Defence2, două tunuri comune, interceptoare, focus, U2→3 și comutare în mijlocul secvenței.

Acceptare:
- o singură cronologie, fără reluare la deschiderea focusului;
- rezultatul este injectat explicit de fixture, nu calculat din efecte;
- UI real nu este blocat de duratele scenelor;
- U011→110 schimbă sloturile deși totalul este identic;
- în Strategie nu rulează ambient, zbor sau cinematice.

### P0-D — stres și măsurători

Livrare: probe pe 97 celule, până la șase surse valide și contexte multiple.

Acceptare:
- 6 surse implică Defence0; 3 surse nu sunt desenate cu Defence3;
- straturile se aliniază la pan, zoom și resize;
- 20 de comutări nu dublează listeners, canvases, loops sau evenimente;
- reduced motion, tab ascuns, tastatură, ecran îngust și cleanup;
- toate datele private lipsesc din perspectiva live neautorizată;
- măsurăm frame time, long tasks și memorie, inclusiv fără accelerare dacă aceasta e cerința de acceptare;
- ținte inițiale: 30 FPS pe mediul modest de referință, 60 FPS în focus unde este fezabil; rezultate de măsurat, nu promisiuni deja demonstrate.

### P1 — integrare controlată în aplicație

Activăm printr-un feature flag intern. Legacy rămâne temporar disponibil pentru revenire tehnică, fără al treilea mod confuz în produs. Mai întâi montăm Strategy cu comportament echivalent, apoi Board. Nu trimitem comenzi din harness.

Testele relevante existente pentru integrare includ reguli v9, history și publication/recovery; se aleg după diff, fără a rula teste blockchain nelegate de o modificare exclusiv vizuală. Se adaugă probe pentru autorizarea snapshotului, lifecycle și intențiile UI.

### P2 — completarea produsului

K/X, transfer/reinforce, succese/eșecuri, stări No Link, capitală/hangar, toate scările și apoi cinematicele. Fiecare folosește infrastructura deja validată în P0/P1.

## 10. Când știm că proba merită continuată

Proba este reușită dacă:
- cele două moduri au aceleași date, reguli și acțiuni;
- arta real randată se apropie suficient de referințele aprobate;
- mișcările independente arată corect fără motor 3D;
- focusul și harta rămân sincronizate;
- varianta simplă este realmente simplă și nemișcată;
- măsurătorile pe mediul țintă sunt acceptabile;
- modulele probate se integrează fără a rescrie logica jocului.

Abia atunci merită pregătit întregul inventar artistic. Următoarea implementare concretă recomandată este **P0-A + P0-B**, urmată imediat de P0-C pentru a verifica întregul traseu.

## 11. Starea acestei livrări

S-a inspectat codul curent și s-a validat formula cheilor geometrice printr-un script de analiză. Nu s-au creat module de renderer, nu s-a lansat o nouă probă de browser și nu s-a schimbat jocul sau deploymentul.

Documentul anterior de arhitectură și planșele sunt în [fragments-and-renderer-v5](E:/Projects/ciphex/design/fragments-and-renderer-v5). Acest plan concretizează acea recomandare în contracte, active, pași și criterii.
