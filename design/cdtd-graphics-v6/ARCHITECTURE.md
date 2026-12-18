# CDTD pentru grafica cipheX

18 decembrie 2026 · Propunere de arhitectură și probă de compatibilitate. Jocul live nu a fost modificat.

## Decizia recomandată

Folosim integrarea CDTD existentă în aeVea pentru catalogul grafic: obiecte, piese, reprezentări, animații, reguli, referințe și dependențe. Un compilator transformă partea necesară din catalog într-un manifest mic pentru client. Prezentarea rămâne cea din planul anterior: Strategie 2D și Board cu aspect 3D, SVG/Canvas 2D, aceeași partidă și aceleași informații autorizate.

CDTD oferă aici ancore stabile pe un purtător real, trasee orientate și organizarea explicită a relațiilor. Proba de mai jos verifică această integrare. Nu am măsurat vreun câștig de FPS, memorie sau calitate produs de CDTD și nu presupun unul.

## Ce am găsit în proiectele aeVea

| Sursă locală | Ce putem reutiliza |
|---|---|
| `aeVea-Studio/docs/cdtd.md` și `studio/project_space.py` | Registru semantic, ancore unice, export POV fixat prin revizie și SHA-256, verificarea rutelor orientate |
| `aeVea-Studio/studio/graph.py` | Validarea identităților și relațiilor, traversare semantică, citirea exportului POV |
| `aeVea-VR-Vision/docs/cdtd.md` și `vr_memory/engine.py` | Consumator local independent, verificarea surselor modificate, identificarea dependențelor afectate |
| `aeVea-Studio/.../skills/cdtd-mathematician/SKILL.md` | Disciplina sursei canonice și separarea construcțiilor native de convențiile aplicației |
| `aeVea-Studiu-CDTD/.agents/skills/gavianu-memorie-studiu/SKILL.md` | Referințe precise, continuitatea memoriei, revizii explicite |
| `aeVea-Studiu-CDTD/.agents/skills/python-senior-engineer/SKILL.md` | Separarea nucleului, I/O, vizualizării și validării |

Skillul matematic este în `aeVea-Studio/workspaces/coherent-information-space-rh-bn/skills/cdtd-mathematician/`. Acesta indică `hexaflow-lab/cdtd_the_theory/` drept sursă canonică actuală și cere indexarea teoriei pentru cercetări asupra operatorilor. Analiza prezentă consumă exportul deja fixat de aplicații; nu propune operatori noi și nu reprezintă un audit al întregii teorii actuale. Skillurile de Hilbert, Markov și geometrie fractală există și ele în proiectul de studiu, dar nu sunt necesare pentru acest prim consumator grafic.

Studio și VR-Vision folosesc același export, cu SHA-256 verificat local:

```text
variantă: POV · N=2 · nivel de ancorare: L2
revizie: 8d1f43050cbda666a6926fc4ce7b92f39195eefb
sha256: 927c712683f422d0ace2acec3388d7ec28516608b5252f8ddb9a17d94bc9ab06
L1: 19 celule geometrice / 186 noduri / 798 arce orientate
L2: 169 celule geometrice / 1566 noduri / 7098 arce orientate
```

Aceasta este revizia de integrare verificată, fără afirmația că ar fi ultima revizie a cercetării CDTD. HexaFlow și ContextKernel sunt integrări opționale în Studio; prima probă cipheX nu are nevoie de un serviciu nou sau de instalarea lor.

## Arhitectura propusă

```mermaid
flowchart TD
  R[Referințe vizuale și reguli] --> C[Catalog grafic cu ancore CDTD]
  P[Purtător POV fixat prin revizie și hash] --> V[Validare catalog și trasee]
  C --> V
  V --> B[Compilator de manifest grafic]
  B --> M[Manifest public versionat]
  G[Stare și evenimente autorizate ale jocului] --> A[Adaptor de prezentare]
  A --> S[Instanțe de scenă și cronologie comună]
  M --> S
  S --> D[Strategie 2D]
  S --> E[Board animat]
  S --> F[Focus asupra aceleiași acțiuni]
```

Există trei identități care trebuie păstrate separat:

1. **Joc:** `cellId`, coordonate axiale, vecini, proprietari, ordine și rezultatele confirmate.
2. **Catalog CDTD:** ID stabil de model/piesă/regulă, ancoră pe purtător, relații semantice și proveniență.
3. **Scenă:** instanțe temporare sau persistente, de exemplu un tun la un anumit vârf și o flotă pe un anumit traseu.

Faptul că harta a fost inspirată din CDTD nu demonstrează o corespondență între ID-urile actuale ale celulelor și indicii exportului POV. O asemenea corespondență cere o analiză geometrică separată. Catalogul propus funcționează cu toate hărțile actuale fără renumerotarea celulelor sau schimbarea contractelor.

## Cum organizăm elementele

| Fișă | Relații / proprietăți | Utilizare |
|---|---|---|
| `asset:turret` | conține bază, cap, țeavă, emițător; are reprezentări și animații; depinde de regula Defence | Un model reutilizabil pentru toate tunurile |
| `part:turret/head` | pivot local, puncte de montaj, geometrie desenabilă | Orientare independentă |
| `part:turret/barrel` | transformare locală față de cap | Recul fără deplasarea bazei |
| `part:turret/emitter` | punct de ieșire al razei, efect luminos | Flash și fascicul sincronizate |
| `asset:shield` | regula Defence, geometrie alimentată de nodurile eligibile | Intensitate și impacturi locale |
| `asset:boundary` | laturi fără vecin, material și etichetă explicativă | Protecția marginii fără asteroizi |
| `asset:attacker` / `asset:interceptor` | piese, trasee, animații și nivel de detaliu | Lupte pe până la șase direcții valide |
| `asset:fragment/U` | trei piese, trei sloturi, mască și animație | Inserare mecanică în U |
| `asset:fragment/K` | șase piese și șase sloturi | Completarea inelului segmentat |
| `asset:fragment/X` | patru piese și patru sloturi | Inserarea brațelor diagonale |
| `scene:fragment-panel` | folosește familia, slotul și evenimentul autorizat | Chenar deasupra hărții, fără blocarea jocului |
| `scene:match-intro/outro` | active, cronologie, condiție reală de încheiere | Ulterior: animație în timpul configurării/calculării statisticilor |

În registru păstrăm tipuri explicite de relații: `contains`, `has-representation`, `has-animation`, `animates`, `governed-by`, `visual-reference`, `uses`. Există separat relații de dependență pentru raportul de impact. O apropiere în purtător nu atribuie singură un sens semantic.

La implementare, fiecare piesă desenabilă primește `pivot`, `localTransform`, `mountPoints`, `geometryRef` și `bounds`. Fișele de animație declară piesele țintă și canalele permise: rotație, translație, opacitate, culoare și progres de traseu. Animatorul nu va căuta piese după poziția lor într-un PNG.

Imaginile aprobate sunt referințe de aspect. Pentru microanimații trebuie realizate piese SVG sau sprite-uri separate cu transparență și puncte de montaj; imaginile compozite existente nu conțin automat aceste componente editabile. Fidelitatea se va verifica pe primul tun și primul U implementate.

### Un singur tun comun

Catalogul păstrează o singură definiție `asset:turret`. Scena creează o instanță per vârf geometric eligibil, folosind cheia întreagă din planul anterior. Exemplu de fixture, cu coordonate axiale:

```json
{
  "id": "turret@1,-1",
  "assetId": "asset:turret",
  "vertexKey": "1,-1",
  "incidentCells": [[0,0],[1,-1],[1,0]],
  "servesCells": [[0,0],[1,-1],[1,0]],
  "owner": 0
}
```

În acest exemplu toate cele trei celule au proprietarul 0. `servesCells` se calculează din starea curentă și regula reală, nu se salvează ca adevăr permanent în catalog. Instanța este desenată o dată; scuturile sistemelor referă același `id`. Focusul poate desena aceeași instanță într-un alt viewport, cu același timp de animație, fără a crea alt obiect logic sau altă contribuție Defence.

Vârfurile exterioare folosesc aceeași regulă actuală pentru vecinii lipsă. Linia aurie de margine explică vizual această protecție; nu adaugă un bonus separat. „Aliat” în această integrare înseamnă condiția implementată de joc, egalitatea proprietarilor, fără inventarea unei mecanici de alianțe.

### Straturi, zoom și CDTD

Ordinea vizuală propusă: fundal → relief hexagon → sisteme → baze de tun → nave/tunuri mobile → scuturi și fascicule → etichete → panouri UI. Piesele care se suprapun cer și o ordine după poziția proiectată; un singur `z-index` global pentru toate navele nu rezolvă toate ocluziunile.

Aceste straturi sunt proprietăți de randare. L1/L2 sunt rezoluții ale purtătorului CDTD. `overview/board/focus` sunt reprezentări și niveluri de detaliu ale aplicației. Nu echivalăm automat cele trei clasificări. Pentru prima integrare, fișele se ancorează în L2, exact ca în consumatorii existenți.

## Contracte de cod și execuție

Modulele de mai jos sunt propuse, nu create în aplicație:

```text
design/graphics-catalog/             registru, ancore persistate, surse și revizii
tools/graphics/validate_catalog.py   verificare structură, surse, ancore și rute
tools/graphics/compile_catalog.py    export determinist al datelor publice
ranked/public/presentation/
  catalog.mjs                       citire manifest și rezolvare assetId
  scene-model.mjs                   instanțe și referințe comune
  game-adapter.mjs                  stare autorizată → prezentare
  timeline.mjs                      un timp comun pentru hartă și focus
  strategy-view.mjs                 forme și indicatori statici
  board-view.mjs                    compoziție SVG/Canvas și microanimații
  focus-view.mjs                    viewport asupra aceleiași scene
  controller.mjs                    update / setMode / openFocus / destroy
```

Interfețe conceptuale, implementabile în modulele `.mjs` actuale cu JSDoc:

```js
resolveAsset(manifest, assetId, { mode, detail });
deriveScene(authorizedSnapshot, mapTopology, manifest);
applyPresentationEvent(scene, authorizedEvent);
render(viewport, scene, timelineTime);
controller.setMode('strategy'); // păstrează selecția și ordinul în lucru
```

`authorizedSnapshot` trebuie produs prin filtrarea informației pentru jucător/observator înainte de a ajunge în scene-model. Catalogul public nu include starea privată a unei partide. În Board, numărul decorativ de nave nu codifică o valoare secretă. Rezultatul vizual pornește dintr-un eveniment confirmat; durata animației nu decide rezultatul și nu întârzie aplicarea lui.

Validarea rutelor CDTD se face la verificarea/compilarea catalogului. Browserul consumă un manifest și indici direcți. Nu traversăm cei 1.566 de noduri la fiecare cadru. Python și checkout-ul Studio sunt necesare numai pentru proba locală prezentă; clientul final nu le va necesita.

Ancorele catalogului persistă între revizii. Adăugarea unei piese alocă o ancoră liberă; nu renumerotează toate fișele. Într-un catalog local cu rezervările Studio rămân 1.557 de ancore disponibile în L2. Acestea aparțin definițiilor, nu fiecărei nave sau particule din fiecare partidă. Dacă se depășește capacitatea, se definește explicit o extensie de profil/domeniu și o migrare; nu se reutilizează tacit aceeași ancoră pentru două fișe. O ancoră este calificată prin proiect, revizie, variantă și nivel.

Compilatorul trebuie să verifice și ceea ce simpla rută CDTD nu dovedește: tipurile relațiilor, existența pieselor și fișierelor, absența ciclurilor de proprietate în `contains`, compatibilitatea animațiilor, lipsa referințelor private, câmpurile obligatorii și statutul de livrare. O fișă accesibilă pe purtător poate fi încă greșită din punct de vedere vizual sau al jocului.

Modificarea unui emițător trebuie să arate ce reprezentări, animații și scene îl folosesc, prin relațiile de dependență. Exportul final primește propria versiune și amprentă. Un asset cu referințe schimbate este semnalat pentru revizuire; hash-ul observat nu înseamnă aprobare automată.

## Proba executată în acest director

`probe.py` importă consumatorul real `studio.project_space.ProjectSpace` și `studio.graph.Graph`, citește exportul existent și nu scrie în proiectul Studio. Fișierele produse sunt exclusiv în acest director.

- 24 de fișe propuse: tun/piese/reprezentări/animație, scut și U/piese/panou/reguli/referințe.
- 31 de relații: toate au traseu orientat pe purtătorul verificat.
- Ancore explicite, distincte, care evită nodurile rezervate de Studio.
- Cazurile negative cu ancoră duplicată și hash fals au fost respinse de consumator.
- Sursele locale folosite sunt identificate și amprentate în registrul de probă.

Fișiere: `registry.proposed.json`, `probe-evidence.json`, `probe.py`. Atribuirea ancorelor din acest fixture este explicită și stabilă, fără pretenția unei optimizări semantice. Asocierea U stânga/bază/dreapta cu biții 10/11/12 este o convenție vizuală propusă; offsetul și numărul biților provin din joc. Pozițiile vizuale exacte trebuie fixate în canonul grafic.

```powershell
python -B design/cdtd-graphics-v6/probe.py --studio-root E:/Projects/aeVea-Studio
```

Această probă demonstrează compatibilitatea registrului cu integrarea CDTD existentă. Nu implementează compilatorul, rendererul, atlasul, animațiile sau validarea completă a schemei grafice. Nu măsoară performanța browserului.

## Impact asupra jocului actual și pasul următor

Contractele, calculele Defence, hărțile, API-ul și rezultatele partidei își păstrează autoritatea. Schimbarea necesară în client este separarea scenei persistente de rerandarea generală prin `innerHTML`, deja identificată în planul anterior. Controllerul trebuie să poată fi dezactivat, iar modul Strategie să rămână disponibil dacă un asset nu se încarcă.

Ordinea de implementare recomandată:

1. **P0a — catalog mic utilizabil:** transformăm fixture-ul în schemă validată, adăugăm un tun pe piese și U pe sloturi, producem manifestul public. Păstrăm sursa carrierului și proveniența; stabilim distribuirea sa locală cu licența sursei verificată înainte de includerea în pachet.
2. **P0b — sector de șapte hexagoane:** folosim manifestul în aceleași module destinate aplicației; două moduri, un tun comun, margine, trei surse de atac cu Defence 2, hartă și focus sincronizate, U 2/3→3/3 și U 011→110.
3. **P0c — verificare pe hărțile reale:** egalitate Defence cu `rules.mjs`, o singură instanță per vârf, comutare fără pierderea ordinului, lipsa informațiilor private și măsurarea timpului de cadru pe harta de 97 de sisteme. Nu promitem 60 FPS înainte de măsurare.
4. **P1 — integrare controlată în ecranul de joc:** conectăm adaptorul la evenimente reale, păstrăm opțiunea Strategie, apoi extindem K/X, toate ordinele și cinematicele de așteptare. Încărcarea și statisticile rămân procese reale, iar scenele se încheie când acestea sunt gata.

Scenariul cu trei direcții și Defence 3 rămâne exclus: nu corespunde regulilor analizate. Nivelurile de Defence reprezentabile sunt 0/1/2/3/4/6, cu nimic desenat ca scut la 0. Diferențele dintre atacator, apărător și observator sunt datele autorizate și focalizarea, folosind aceeași bibliotecă grafică.

Această propunere adaugă organizarea CDTD la [planul de implementare anterior](../fragments-and-renderer-v5/IMPLEMENTATION-PLAN.md). Următorul livrabil util este P0a+P0b: un mic sector funcțional, realizat din componentele care vor intra în joc, cu un catalog CDTD verificabil.
