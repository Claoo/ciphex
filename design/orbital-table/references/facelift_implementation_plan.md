# cipheX · Plan Tehnic de Implementare: Facelift Grafic, Animații Sci-Fi, Istoric Live & Tutorial Video 24fps

## Obiectiv General
Transformarea interfeței live **cipheX** (`/player` și `/jury`) într-o experiență tactică Sci-Fi fluidă și expresivă, păstrând **100% compatibilitatea cu smart contractele Ranked v8/v7, cu regulile FHEVM și cu bugetul de resurse al serverului GCP `e2-micro`**, urmată imediat de refacerea tutorialului video **How to Play & Basic Strategies** în exact aceeași identitate grafică animată 24fps ca trailerul comercial.

---

## 1. Grafica Finală (Concept Mockups Aprobate)

````carousel
![1. Invazie Sistem Solar + Scuturi Naturale de Meteoriți pe sistemele limitrofe + strict Attack & Defence](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_solar_system_invasion_ui_1797533291482.jpg)
<!-- slide -->
![2. Descoperire Fragment (XKey / X / Safe Retreat Code) + Zbor animat direct în bara HUD](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_fragment_discovery_ui_1797533299733.jpg)
<!-- slide -->
![3. Perspectivă 3D „Masă de Go”, Scuturi Defence, Embleme Owner & Turnuri Capital ★](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_ui_mockup_v2_1797531968860.jpg)
<!-- slide -->
![4. Timeline Scrubber & Jurnal Tactic clicabil în timpul așteptării rândului](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_wait_turn_history_scrubber_v2_1797531968186.jpg)
````

---

## 2. Arhitectura de Performanță — „Smooth fără să omorâm device-ul”

> [!IMPORTANT]
> **Regulă de aur:** **0% CPU JavaScript în idle** și **0% sarcină extra pe serverul `e2-micro`**. Tot facelift-ul rulează 100% în browser fără WebGL/Three.js, folosind exclusiv **SVG ușor + CSS GPU-composited (`transform` / `opacity`) + un singur `<canvas class="fx-layer">` on-demand**.

```mermaid
flowchart LR
  A["server.mjs (neschimbat logic)"] -->|"frames[0..N] + pendingOrder + publicOrder"| B["game.mjs (State & SVG Board)"]
  B -->|"Static SVG + GPU CSS 3D"| C["3D Go-Table / 2D Flat Board"]
  B -->|"Doar când există Ordin / Impact / Fragment"| D["fx.mjs (Single 2D Canvas Overlay)"]
  D -->|"rAF activ max 30/60fps → STOP automat după 2.8s"| E["0% JS CPU în idle"]
  B -->|"g.frames[0..N] deja autorizate"| F["Wait-Turn History Scrubber"]
```

### Măsuri Concrete Anti-Lag & Anti-Battery-Drain
1. **Zero WebGL / Zero Biblioteci Externe:** Fără Three.js / PixiJS (`0 KB` bundle extern în plus; `fx.mjs` are ~9–11 KB vanilla ESM).
2. **Loop `requestAnimationFrame` strict On-Demand (`fx.mjs`):**
   - Când nu există un ordin în desfășurare, un impact recent sau un fragment descoperit, **`rAF` este complet oprit (`0 ms/frame`, `0%` CPU)**.
   - În timpul unei invazii active (doar 1 sistem țintă la un moment dat!), bugetul strict de particule este limitat la:
     - **Desktop (`Full FX`):** max `60fps`, `devicePixelRatio` plafonat la **`1.5`**, max **6 nave + 4 drop-pods + 40 particule** (recycle din object pool — zero garbage collection spikes!).
     - **Mobil / `Light FX`:** throttling automat la **`30fps`**, `dpr = 1`, max **3 nave + 2 drop-pods + 18 particule**.
   - **`document.visibilitychange`:** Dacă tab-ul este în background, animațiile și efectele CSS se pun instant pe pauză.
3. **Decuplare DOM a stratului FX (`#fx-stage` persistent):**
   - În prezent, `game.mjs` apelează `root.innerHTML = ...` la fiecare schimbare de stare (ex. `Encrypting` → `Sepolia` → `KMS`).
   - Vom păstra elementul `<canvas id="fx-canvas">` într-un layer decuplat / re-atașat peste `#map-viewport` fără a distruge starea particulelor, astfel încât **invazia rulează complet cursiv** de la click până la explozia de captură/respingere, fără niciun sacadat sau reset!
4. **Implicit inteligent & Controale de confort:**
   - **Desktop (`≥ 900px`):** pornește implicit în **`3D Table`** + **`Full FX`**.
   - **Mobil (`< 900px`):** pornește implicit în **`2D Flat`** + **`Light FX`** (cu toggle instant `3D Table` disponibil cu 1 click!).
   - Respectă automat setarea OS **`prefers-reduced-motion: reduce`** (dezactivează animațiile continue, păstrând doar feedback-ul static clar).
   - Preferințele `3D/2D` și `Full/Light FX` se salvează în `localStorage`.

---

## 3. Specificația Completă a Graficii & Animațiilor

### A. Terminologie Unificată: Strict `Attack` & `Defence` (fără `Troops`)
- **Pe fiecare hexagon:** în loc de `T 10`, afișăm clar **`ATK 10`** (cu iconiță subtilă de atac sau culoare crisp alb-cyan) și indicator vizual de **`Defence`**.
- **În panoul lateral, HUD și comenzi:**
  - `Troops` → **`Attack`** (ex. `Attack Power`, `Send Attack from reserve`, `Move Attack from neighbouring systems`, `Choose Attack power`, `Attack · 17`).
  - `Reserve` → **`Fleet Reserve`** (păstrând termenul scurt `Reserve` în metricele înguste).
  - `Guaranteed capture with X troops at Defence D` → **`Guaranteed capture with X Attack at Defence D`**.
- *Notă de siguranță:* `ranked/tactics.mjs` (mesajele interne ale NPC-urilor verificate de `tactics.test.mjs`) și smart contractele rămân neatinse — toate testele existente vor trece 100%.

### B. Perspectivă 3D „Masă de Go”, Scuturi de Meteoriți, Scuturi Energetice & Embleme Owner
1. **Tabla 3D „Masă de Go” (`.map-stage.mode-3d`):**
   - Cadru tactic întunecat cu `perspective(1200px) rotateX(27deg)` + umbră ambientală subtilă dedesubt + bevel 3D pe fiecare hexagon (strat `<polygon class="hex-depth">` decalat ușor pe Y) astfel încât hexagoanele să pară piese tactile de obsidian iluminate pe o masă de Go.
   - Toate coordonatele de click/tap/zoom/pan rămân 100% exacte nativ în browser (CSS 3D păstrează hit-testing-ul precis pe SVG!).
2. **Scut Natural de Meteoriți pentru Sistemele Limitrofe (`m.links[i][k] < 0`):**
   - Formula reală a jocului (`rules.mjs:19-22`): un sistem câștigă `Defence` de la fiecare pereche adiacentă de laturi protejate — fie **marginea hărții (`m.links[i][k] < 0`)**, fie **vecin aliat (`owners[j] === owners[i]`)**.
   - Pe fiecare latură exterioară (`m.links[i][k] < 0`) a sistemelor limitrofe desenăm un **brâu natural de meteoriți/asteroizi** (fragmente stâncoase/metalice stilizate + arc gravitațional cald-auriu/cenușiu cu derivă orbitală lentă GPU-only CSS!).
   - Astfel jucătorii **văd intuitiv de ce sistemele de margine și colțurile au `Defence` natural mai mare**!
3. **Scuturi Energetice Hexagonale de `Defence` (`defence(m, owners, i) > 0`):**
   - Sistemele cu `Defence > 0` primesc un **scut energetic hexagonal translucid** pe perimetrul protejat + **pip-uri vizuale de scut (`1..6`)** pe marginea de jos/colțurile protejate.
   - În panoul lateral, `Defence` are atât cifra exactă (`0..6`), cât și o bară segmentată cu iconiță de scut (diferențiind protecția naturală de meteoriți față de cea din vecini aliați).
4. **Identitate Vizuală de `Owner` & `Capital ★`:**
   - Contur luminos de frontieră pe granița exterioară a fiecărui imperiu + **emblemă geometrică unică per jucător (`P1..P8`)** în colțul hexagonului/panou.
   - Sistemele **Capital `★`** primesc un **turn/coroană aurie stilizată + halou orbital** care pulsează lin.

### C. Animația de Invazie a Sistemului Solar (Direct în Ecranul Jocului în Timpul FHE / Sepolia)
Rulează automat pe `#fx-canvas` de îndată ce jucătorul emite un ordin (`draftOrder` / `pendingOrder`) SAU când un ordin al adversarului/NPC-ului este confirmat pe lanț (`publicOrder`):

| Stadiu Live (`game.mjs`) | Ce se întâmplă pe tabla de joc (`fx.mjs`) |
| :--- | :--- |
| **1. `Encrypting in browser · Zama`** | **Decolarea Flotei:** Escadrile de **nave spațiale** (3–6 nave) decolează din fiecare hexagon sursă pe traiectorii curbe cu jet de plasmă + **arme Sci-Fi (fascicule ion/laser pulsate & salve de plasmă)** trase spre sistemul țintă. Deasupra țintei se aprinde **haloul criptografic FHEVM (lacăt hexagonal rotativ)**. |
| **2. `Checking on Sepolia` / `act`** | **Asediul Scutului & Meteoriților:** Scutul hexagonal energetic al țintei **și** scutul natural de meteoriți (dacă sistemul e limitrof) reacționează cu **unde de șoc, scântei și devieri de asteroizi** la impactul razelor ion/laser; rachete/torpile luminoase lovesc perimetrul. |
| **3. `Zama KMS · verifying` / `publish`** | **Landing de Trupe (Drop-Pods):** Din navele orbitale se desprind **capsule de debarcare / nave de landing** cu urme incandescente de intrare atmosferică care coboară direct spre nucleul sistemului solar țintă! |
| **4. Rezultat Confirmat (`recordFeedback`)** | **CAPTURED:** Scutul se sparge în cioburi hexagonale luminoase, o undă de șoc colorează sistemul în culoarea cuceritorului și explodează un halo de victorie.<br>**REPELLED:** Scutul + meteoriții luminează puternic auriu-portocaliu și resping valul de atac spre exterior cu scântei de ricoșeu! |
| **Transfer / Reinforce** | **Transfer:** Convoi albastru luminos de nave de transport între sistemele tale.<br>**Reinforce:** Fascicule orbitale verde-emerald + capsule de întărire coborând din `Fleet Reserve` cu inel concentric de scut. |

Sub hartă (în interiorul viewport-ului, non-blocking) apare o **bară compactă de telemetrie** cu 4 noduri animate:
`FHEVM Encrypting → Sepolia Tx → Zama KMS → Invasion Impact`.

### D. Grafica de Descoperire Fragment & Zbor spre HUD (`XKey`, `X`, `Safe Retreat Code`)
- La fiecare cadru nou primit (`recordFeedback` în `game.mjs`), comparăm `progress(prevPrivate.types)` cu `progress(freshPrivate.types)` → `[Δretreat, Δxkey, Δx]`:
  - Dacă **`Δxkey > 0`** → **`+1 XKey Fragment Discovered · X / 6`** (cristal cyan-auriu).
  - Dacă **`Δx > 0`** → **`+1 X Fragment Discovered · X / 4`** (cristal albastru-electric).
  - Dacă **`Δretreat > 0`** → **`Duplicate XKey → +1 Safe Retreat Code · X / 3`** (cristal auriu regal — explicând vizual pe loc mecanica cheie a jocului!).
- **Secvența animată (~2.6s, non-blocking):**
  1. Un **cristal holografic 3D stilizat** se ridică din hexagonul proaspăt capturat însoțit de un card compact plutitor (cu tipul fragmentului și noul scor).
  2. Un **glob/traiectorie curbă luminoasă (curbă Bézier cu particule)** zboară din coordonatele ecranului ale hexagonului capturat **exact în segmentul `.pieces i` nou deblocat din bara sticky HUD de sus** (`getBoundingClientRect()`).
  3. La sosire, segmentul respectiv din HUD **pulsează și se aprinde permanent**!

### E. Istoric Interactiv & Analiză Strategică în Timpul Așteptării (Live History Scrubber)
- **Activ în orice meci live** (pentru jucători în `/player` și spectatori în `/jury`, chiar înainte ca meciul să se termine!):
  - Variabila nouă `inspectStep` (`-1` = Live; `0 .. g.frames.length - 1` = analiză istoric).
  - **`pickFrame()`** folosește `inspectStep` când jucătorul răsfoiește istoricul în timpul meciului; `acting()` devine automat `false` doar cât timp e pe un cadru vechi (prevenind comenzi accidentale pe o hartă din trecut!).
  - **Bară compactă `HISTORY REVIEW`** ancorată sub hartă: butoane `⏮ / ◀ / ▶ Play / ▶`, slider cu **marcaje colorate** pentru capturi/respingeri și buton luminos **`↩ Return to Live`**.
  - **Arc holografic al mutării inspectate** (arată exact sursele → ținta și rezultatul `Captured` / `Repelled`) păstrând **strict Fog of War-ul autorizat** (`f.private` al jucătorului curent).
  - **Jurnal Tactic clicabil (`Match History & Tactical Log`)** în panoul lateral: click pe orice mutare sare instant la acel cadru pe tablă.
  - **Auto-Snap la rândul tău:** În clipa în care devine rândul jucătorului (`g.canAct` trece din `false` în `true`), `inspectStep` revine automat la `-1` (Live) și afișează un toast discret `"⚡ Your turn — returned to live board"`.

---

## 4. Planul Modificărilor pe Fișiere

### Faza 1 — Facelift UI, Animații & Istoric Live

#### [NEW] [fx.mjs](file:///E:/Projects/ciphex/ranked/public/fx.mjs)
- Motor vanilla Canvas 2D ultra-ușor (~300 linii, zero dependențe) cu:
  - `FxEngine` montat pe `#fx-canvas` (redimensionare prin `ResizeObserver`, `dpr` capped la `1.5` desktop / `1.0` mobil, pauză automată pe `visibilitychange`).
  - Object pool fix (fără alocări per frame) pentru: **nave spațiale**, **raze ion/laser & proiectile plasmă**, **drop-pods de landing**, **scântei de scut & cioburi de meteoriți**, **explozie de captură / respingere**.
  - Metoda `launchFragmentFlyIn({ fromRect, toRect, kind, count, total, isDuplicate })`: randare cristal + traiectorie Bézier luminoasă direct în slotul `.pieces i` din HUD + trigger CSS `.slot-just-lit`.
  - Auto-stop garantat al `requestAnimationFrame` când nu mai există efecte active.

#### [MODIFY] [game.mjs](file:///E:/Projects/ciphex/ranked/public/game.mjs)
- Terminologie actualizată integral la **`Attack` (`ATK`)** și **`Defence`** (păstrând neatinse cheile API/ABI și structurile de date).
- Stări noi persistate: `view3d` (`localStorage`, implicit `true` pe desktop `≥ 900px`, `false` pe mobil), `fxQuality` (`'full'` / `'light'`), `inspectStep` (`-1` = Live), `historyPlaying` (autoplay istoric).
- `mapSvg()`:
  - Strat bevel 3D (`.hex-depth`), **scuturi naturale de meteoriți** pe toate laturile limitrofe (`m.links[i][k] < 0`), **scuturi energetice hexagonale & pip-uri** pentru `defence(m, owners, i) > 0`, **embleme Owner** (`P1..P8`) și **turnuri aurii Capital `★`**.
  - Afișare `ATK X` pe hexagoanele proprii (și `?` discret pe inamici/neutri în Fog of War).
  - Arc holografic de replay pentru mutarea inspectată când `inspectStep >= 0`.
- `recordFeedback(previous, fresh)`:
  - Declanșează impactul de invazie (`capture` / `repel`) în `fxEngine`.
  - Calculează delta `progress(view.types)` și declanșează `launchFragmentFlyIn(...)` + cardul plutitor de descoperire fragment!
- Bara de unelte a hărții: butoane compacte **`3D Table / 2D Flat`** și **`FX: Full / Light`**.
- **Wait-Turn History Scrubber** sub hartă + **Match History & Tactical Log** clicabil în sidebar + auto-snap la Live când `g.canAct` devine `true`.
- Re-atașare fără reset a `#fx-canvas` la fiecare `render()` astfel încât animațiile să curgă neîntrerupt peste etapele FHEVM → Sepolia → KMS.

#### [MODIFY] [style.css](file:///E:/Projects/ciphex/ranked/public/style.css)
- Stiluri `.map-stage.mode-3d` (perspectivă 3D Go-table, ramă obsidian cu glow subtil, păstrând 100% zoom/pan și touch).
- Stiluri SVG pentru bevel 3D, scuturi naturale de meteoriți (animație CSS GPU-only lentă + `prefers-reduced-motion`), scuturi energetice hexagonale, turnuri Capital `★`.
- Stiluri pentru bara de telemetrie `FHEVM → Sepolia → KMS → Impact`, overlay-ul `#fx-canvas`, cardul plutitor **Fragment Discovered**, animația `.pieces i.slot-just-lit`, bara **History Scrubber** și **Tactical Move Log**.

#### [MODIFY] [server.mjs](file:///E:/Projects/ciphex/ranked/server.mjs) & [preview.mjs](file:///E:/Projects/ciphex/ranked/preview.mjs)
- Adăugarea `fx\.mjs` în regex-ul static allowlist din [server.mjs](file:///E:/Projects/ciphex/ranked/server.mjs#L1154) și [preview.mjs](file:///E:/Projects/ciphex/ranked/preview.mjs#L8). Zero modificări de logică blockchain/FHE!

#### [MODIFY] [landing.mjs](file:///E:/Projects/ciphex/ranked/public/landing.mjs) & [tutorials.mjs](file:///E:/Projects/ciphex/ranked/public/tutorials.mjs)
- Alinierea copy-ului public la terminologia `Attack` / `Defence` și conectarea noului tutorial video animat 24fps din Faza 2.

---

### Faza 2 — Refacerea Tutorialului Video *How to Play & Basic Strategies* (24fps Animat, Identitate Identică cu Trailerul Comercial)
Imediat după deploy-ul și verificarea live a Fazei 1:
1. **Capturăm secvențe reale 1920×1080 din NOUA interfață 3D facelift** live de pe `https://ciphex-v7.duckdns.org`:
   - Tabla 3D Go-table cu scuturi de meteoriți, scuturi Defence, Capital `★`, `ATK`/`Defence`, animația completă de invazie, descoperirea unui fragment + fly-in în HUD, și History Scrubber în acțiune!
2. **Producem noul tutorial animat 24fps (~2 minute)** în exact aceeași identitate grafică AAA ca trailerul comercial (`en-US-AndrewNeural` + muzică ambient sci-fi stereo + cadre dinamice Canvas 24fps, 0 slide-uri statice, fără nicio înregistrare personală):
   - **Capitol 1:** Cum citești tabla 3D (`Owner`, coordonate, `ATK`, `Defence` — scuturi naturale de meteoriți vs. scuturi aliate, `Capital ★`).
   - **Capitol 2:** Cum execuți comenzi (`Attack` simplu și multi-sursă, `Transfer`, `Reinforce` din `Fleet Reserve`) + ce se întâmplă în timpul criptării FHEVM / Sepolia.
   - **Capitol 3:** Obiectivul și fragmentele (`6 XKey`, `4 X`, duplicate `XKey` → `3 Safe Retreat Code`) + protecția la settlement.
   - **Capitol 4:** Strategii de bază câștigătoare (capturi garantate în deschidere, formula `ATK > Defence + garrisons`, cum folosești sistemele limitrofe cu meteoriți ca zid defensiv, cum analizezi istoricul cât aștepți rândul și cum contracarezi NPC-urile tactice v8).
3. Encodăm **1080p YouTube master** (`videos/tutorials/`) + **720p web MP4** (`ranked/public/tutorials/`) + thumbnail nou + actualizăm `youtube-upload-pack.md` și facem deploy live!

---

## 5. Plan de Verificare

### Teste Automate
1. `docker build -t ciphex .`
2. `docker run --rm --entrypoint /bin/sh ciphex -c "node --test fhe-queue.test.mjs tactics.test.mjs turn-history.test.mjs"`
3. `docker run --rm --entrypoint /bin/sh -e ISOLATED_LOBBY_TEST=1 ciphex -c "node --experimental-test-module-mocks check-lobby.mjs"`
4. Verificare statică + headless Chrome pe meci live / replay de pe `https://ciphex-v7.duckdns.org`:
   - Zero erori în consola browserului;
   - Verificare `fx.mjs` returnează `200 OK` (`application/javascript`);
   - Verificare FPS fluent + `rAF` inactiv (`0` callbacks/sec) când nu rulează o animație activă;
   - Verificare layout Desktop (`1440×900`, `3D Table`) și Mobil (`390×844`, `2D Flat`);
   - Verificare HTTP `206 Partial Content` pe noul tutorial video animat 24fps.

### Verificare Manuală (după deploy live)
- Deschizi un meci în `/player` sau un replay în `/jury` pe `https://ciphex-v7.duckdns.org`:
  - Comuți `3D Table` ↔ `2D Flat` și `Full FX` ↔ `Light FX`;
  - Verifici scuturile naturale de meteoriți pe marginea hărții, scuturile hexagonale `Defence` și etichetele `ATK` (fără `Troops`);
  - Trimiți un atac și urmărești animația completă de invazie (nave + raze Sci-Fi + landing pods + impact) + descoperirea de fragment cu zbor spre bara HUD;
  - Răsfoiești istoricul meciului cât aștepți tura NPC-ului și verifici revenirea automată la Live când îți vine rândul!

---

## Aprobare
Dacă acest plan tehnic + cele 4 concepte vizuale arată exact cum îți dorești, dă-mi OK-ul (sau apasă **Proceed**) și pornesc implementarea Fazei 1 (Facelift + Animații + Istoric Live + deploy), urmată imediat de Faza 2 (refacerea tutorialului *How to Play & Basic Strategies* în același stil animat 24fps)!
