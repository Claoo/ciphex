# cipheX v9 + Visual Facelift — Plan Unificat de Implementare (Pas cu Pas)

## Obiectiv General
Acest plan unifică cele **două upgrade-uri majore** ale cipheX într-o singură foaie de parcurs coerentă, fără muncă dublă și fără ruperea meciurilor/replay-urilor istorice v7/v8:
1. **cipheX v9 — Redesign Reguli, FHEVM & Economie** (cu toate cele 6 decizii `Q1–Q6` blocate exact conform alegerilor tale).
2. **Visual Facelift & Performance Engine** (terminologie strictă `Attack` / `Defence`, perspectivă 3D „Masă de Go”, scuturi naturale de meteoriți pe sistemele limitrofe, scuturi energetice `Defence`, invazie animată a sistemului solar cu nave + arme Sci-Fi + drop-pods, descoperire & zbor fragmente în bara HUD, `No Link` vizual + History Scrubber live, cu **0% JS CPU în idle**).
3. **Tutorial Video 24fps Animat (*How to Play & Basic Strategies*)** — refăcut în aceeași identitate grafică AAA ca trailerul comercial, filmat direct pe interfața și regulile finale **v9 + Facelift**.

---

## 1. Deciziile Blocate (Q1–Q6 + Direcție Vizuală)

| # | Decizie | Alegere Blocată | Efect Tehnic Exact în **cipheX v9** |
| :--- | :--- | :--- | :--- |
| **Q1** | Remiză (`winner >= n`) & Victorie NPC | **Opțiunea B** | **Zero `stakeRefund` în orice scenariu** (`refundPrize = false`). Dacă câștigă un NPC sau expiră rundele fără câștigător, tot `Prize Pool` (`15 GC/seat`) merge la câștigător/Trezorerie. |
| **Q2** | Loot-ul câștigătorului | **Opțiunea A** | **Loot exact:** câștigătorul primește `Prize Pool (15 × N)` + propriile unități `Attack` protejate + `forfeitedPool` (toate unitățile `Attack` ale non-câștigătorilor fără `U=3/3` sau de pe sisteme `No Link`, plus `reserve` fără `U=3/3`) + toate unitățile `Attack` rămase pe sistemele neutre. Buffer-ul de neutrali nespawnați + fee `2.5 GC/seat` rămân la Sponsor/Trezorerie. |
| **Q3** | Acțiuni pe sisteme `No Link` | **Opțiunea A (`enclaveActive`)** | Sistemele `No Link` pot încă executa **Attack (`1`)** și **Transfer (`2`)** ca să se reconecteze la capitală; sunt blocate **Reinforce (`3`)**, contabilizarea fragmentelor (`K`, `X`, `U`) și protecția `Safe Retreat`. |
| **Q4** | Hangarul (`reserve[victim]`) la căderea capitalei | **Opțiunea B (Absorbție)** | La atac pe o capitală activă (`victim < 8`), apărarea efectivă este **`capital[dst] + reserve[victim] + defence`**. Dacă atacul câștigă (`win`), **`capital[dst] = target + reserve[victim] + total`** și **`reserve[victim] = 0`** (`+93k HCU`, conservare matematică 1:1 a fiecărei unități de `0.5 cZAMAMock`!). |
| **Q5** | `Safe Retreat Code` (`U1–U3`) la tăierea liniei | **Opțiunea A (Live-Linked)** | Contează **strict** piesele fizice `U1–U3` de pe sistemele conectate la capitală (atât pentru victorie, cât și pentru `Withdrawal` și `settle`). Conversia dublurilor `K → U` este complet eliminată. |
| **Q6** | Fragmentele moștenite la cucerirea capitalei | **Opțiunea A (Pe celula capitalei)** | Fragmentele sistemelor **legate activ** ale victimei se comasează în `m.cells[homes[victim]]` înainte de golirea `known[victim]`. Atacatorul le păstrează atâta timp cât menține `Link to Capital` către acea capitală cucerită (0 sloturi extra, 100% BFS-recalculabil). |
| **UI** | Terminologie & Grafică | **Strict `Attack` & `Defence`** | Zero `Troops` în UI (`ATK X`, `Attack Power`, `Defence`, `Fleet Reserve`); 3D Go-Table (`3D/2D` toggle); scuturi naturale de meteoriți pe laturile limitrofe; scuturi energetice; invazie solară completă; zbor fragmente în HUD (inclusiv dim/re-light la `No Link` / reconectare!); History Scrubber live. |

> [!IMPORTANT]
> **Notă despre Sepolia & Compatibilitate Retroactivă:**
> - **Nu** redesfășurăm `ZAMAMock`, `cZAMAMock` sau `LinkCredits` — creditele de joc existente rămân 100% valide!
> - **Nu** ștergem și nu stricăm niciun meci sau replay existent v7/v8 — `server.mjs`, `finance.mjs` și `game.mjs` tratează automat versiunile `<= 8` după regulile istorice și toate meciurile noi după **`version: 9`**!
> - **Aprobare necesară la pasul de Sepolia:** Provisioning-ul contractelor v9 (`RankArenaV9` + `GameFactoryV9` + `MatchCheckoutV9` + librării actualizate) va folosi gas din walletul Sponsor (`0xF8bEc...f18f`, care are sold SepETH pregătit).

---

## 2. Grafica Finală & Arhitectura Unificată

````carousel
![1. Invazie Sistem Solar + Scuturi Meteoriți + Attack & Defence](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_solar_system_invasion_ui_1797533291482.jpg)
<!-- slide -->
![2. Descoperire Fragment & Zbor Animat în HUD (inclusiv Re-Link)](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_fragment_discovery_ui_1797533299733.jpg)
<!-- slide -->
![3. Perspectivă 3D Masă de Go, Scuturi Defence, Embleme Owner & Turnuri Capital ★](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_ui_mockup_v2_1797531968860.jpg)
<!-- slide -->
![4. Timeline Scrubber & Jurnal Tactic Live în timpul așteptării](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_wait_turn_history_scrubber_v2_1797531968186.jpg)
````

```mermaid
flowchart TB
  subgraph Chain["On-Chain Sepolia (cipheX v9)"]
    RB["RankBoard.sol<br/>adjMask + BFS linkedMask (0 HCU)"]
    RS["RankSecrets.sol<br/>Packed euint64 (34k HCU merge)<br/>Strict U1-U3 (fără K->U)"]
    RC["RankCombat.sol<br/>Capital Def = capital + reserve<br/>Q4:B absorbție 1:1 la captură"]
    ST["Settlement.sol<br/>Safe Retreat doar pe linkedMask"]
    RW["RankAwards.sol<br/>Q1:B fără refund · Q2:A exact forfeitedPool + neutral loot"]
    RA["RankArenaV9 + GameFactoryV9 + MatchCheckoutV9"]
    RB --> RC --> RA
    RS --> RC
    RB --> RS
    RA --> ST
    RA --> RW
  end
  subgraph Server["GCP e2-micro Engine (0% overhead extra)"]
    SRV["server.mjs + rooms.mjs + provision.mjs<br/>snapshot() pe toți afectații · SeatAward per seat · FHE FIFO queue"]
    AI["tactics.mjs + simulate.mjs<br/>BFS linked, chokepoints, hangar def, Q4:B capital value"]
    SRV --> AI
  end
  subgraph Client["Browser Smooth Facelift (0% JS CPU în idle)"]
    GM["game.mjs + finance.mjs + style.css<br/>3D Go-Table · ATK/Defence · No Link muted<br/>Meteorite belts · History Scrubber live"]
    FX["fx.mjs (Single On-Demand 2D Canvas)<br/>Nave + Ion/Laser + Drop-Pods + Fragment Fly-In<br/>Auto-stop rAF după 2.8s · DPR <= 1.5"]
    GM --> FX
  end
  Chain <--> Server <--> Client
```

---

## 3. Planul Pas cu Pas & Estimarea de Timp

### Estimare Realistă de Timp

| Etapă | Ce livrează concret | Durată estimată | Când poți juca online? |
| :--- | :--- | :---: | :--- |
| **Pasul 1** | Smart Contracts **v9** (`RankBoard`, `RankSecrets` euint64, `RankCombat` Q4:B, `Settlement`, `RankAwards` Q1:B+Q2:A, `RankArenaV9`, `GameFactoryV9`, `MatchCheckoutV9`) | **18–22 min** | — |
| **Pasul 2** | Teste Hardhat FHEVM (`SupplyLine.cjs`, `HangarDefense.cjs`, worst-case HCU/gas `Octans` 97 celule, suitele existente) | **10–12 min** | — |
| **Pasul 3** | Engine, Reguli & AI **v9** (`rules.mjs`, `openings.mjs`, `server.mjs`, `rooms.mjs`, `provision.mjs`, `tactics.mjs`, `finance.mjs`) + teste Node & sweep Monte Carlo | **15–18 min** | — |
| **Pasul 4** | **Visual Facelift & Smooth FX Engine** (`fx.mjs`, `game.mjs`, `style.css`, `landing.mjs`, `directory.mjs`, `preview.mjs` — 3D Go-Table, `ATK`/`Defence`, Meteoriți, Scuturi, Invazie solară, Zbor fragmente HUD, `No Link` vizual, History Scrubber live) | **12–15 min** | — |
| **Pasul 5** | Build Docker + Teste complete + Headless Chrome FPS/Visual QA + Deploy Cloud Build + **Provisioning Sepolia v9** + verificare live HTTPS | **10–12 min** | **✅ GATA DE JUCAT LIVE (~65–80 min total!)** |
| **Pasul 6** | **Tutorial Video 24fps Animat (*How to Play & Basic Strategies — v9*)** filmat direct pe noua interfață 3D + regulile v9 → 1080p YouTube + 720p Web + deploy final | **12–15 min** | **✅ Tot pachetul complet live (~80–95 min total!)** |

> [!TIP]
> **Opțiune de livrare rapidă (dacă vrei să te joci mai repede!):**
> - **Varianta 1 (Recomandată — Un Singur Val Curat, ~65–80 min până joci):** Executăm Pașii `1 → 5` consecutiv și facem un singur deploy complet **v9 + Facelift** direct pe `https://ciphex-v7.duckdns.org`, urmat imediat de Pasul `6` (video tutorial 24fps).
> - **Varianta 2 (Preview Facelift în ~15–20 min):** Dacă preferi să joci interfața nouă 3D chiar în 15–20 min pe contractele v8 curente și abia apoi să adăugăm regulile v9 (~50 min) + video (~12 min), pot inversa ordinea (Pasul 4 → deploy rapid → Pașii 1–3 → deploy v9 → Pasul 6). *(Spune-mi doar dacă preferi Varianta 1 sau 2!)*

---

## 4. Modificări Detaliate pe Fișiere

### Componenta A — Smart Contracts v9 (`ranked/contracts/`)

#### [MODIFY] [RankBoard.sol](file:///E:/Projects/ciphex/ranked/contracts/RankBoard.sol)
- Adaugă `uint128[128] adjMask` precalculat o dată în `configure()` și `uint128[8] linkedMask`.
- Adaugă `computeLinked(Board storage b, uint8 seat, uint8 alive)` (BFS în clar din `homes[seat]` peste `owners[i] == seat` → **0 HCU**, `~10–40k` EVM gas).
- În `validate()`: pentru `kind == 3` (`Reinforce`), impune `(b.linkedMask[seat] & (uint128(1) << dst)) != 0` (`Q3:A` — `Attack` și `Transfer` rămân permise din enclave `No Link`).

#### [MODIFY] [RankSecrets.sol](file:///E:/Projects/ciphex/ranked/contracts/RankSecrets.sol)
- Împachetează `Set` într-un singur **`euint64`** (`[0..23] pad`, `[24..47] payload`, `[48..60] types`), scăzând costul unui `merge` de la `96k` la **`34k HCU`**.
- Extrage separat `euint32 types = FHE.asEuint32(FHE.shr(packed, 48))` înainte de `FHE.allow(types, reader)` (zero expunere ACL pe `pad`/`payload`).
- Elimină complet `X_KEY`, `captured`, și conversia dublurilor `K → U` (`Q5:A` strict `U1–U3` fizice).
- Adaugă `mergeMask()` (delta în `act()`, `34k HCU`) și `rebuildLinked()` (reducție în **arbore binar** în `publish()` pentru jucătorii care au pierdut legătura — max `~238k` adâncime HCU chiar la 97 celule pe `Octans`).
- La cucerirea unei capitale (`victim < 8`), execută `m.cells[homes[victim]] = merge(m.cells[homes[victim]], m.known[victim])` **înainte** de golirea `m.known[victim]` (`Q6:A`).

#### [MODIFY] [RankCombat.sol](file:///E:/Projects/ciphex/ranked/contracts/RankCombat.sol)
- În `resolveOrder()` (`kind == 1`), când `victim < 8`:
  - `euint16 defBase = FHE.add(target, m.reserve[victim]);`
  - `win = FHE.and(valid, FHE.gt(total, FHE.add(defBase, d)));`
  - **Q4:B (Absorbție 1:1):**
    - `euint16 absorbed = FHE.select(win, m.reserve[victim], zero);`
    - `m.capital[p.dst] = FHE.add(FHE.add(target, absorbed), FHE.select(valid, gain, zero));`
    - `m.reserve[victim] = FHE.select(win, zero, m.reserve[victim]);` *(cu `FHE.allowThis` și `FHE.allow(..., victimReader)`)*.
- Folosește delta `linkedMask` pentru actualizarea fragmentelor la captură/reconectare și verifică completitudinea `8191` (`6 K + 4 X + 3 U` strict pe `linkedMask`).

#### [MODIFY] [Settlement.sol](file:///E:/Projects/ciphex/ranked/contracts/Settlement.sol)
- La `Withdrawal` (`kind == 4`), verifică `U = 3/3` (`7168`) pe `known[seat]` (strict `linkedMask`, `Q5:A`), plătește doar `reserve[seat]` + `capital[i]` de pe celulele `linkedMask[seat]`, zeroizează celulele plătite, lasă **intacte** unitățile `Attack` de pe celulele `No Link` (care trec în neutre pentru loot-ul câștigătorului!) și resetează `linkedMask[seat] = 0`.

#### [MODIFY] [RankAwards.sol](file:///E:/Projects/ciphex/ranked/contracts/RankAwards.sol)
- **Q1:B:** Elimină complet `refundPrize` și `prizeRefund` (0 rambursare atât la victorie NPC, cât și la remiză).
- **Q2:A:** Adaugă în `Progress` acumulatorul `euint16 forfeitedPool` + flag-ul `winnerDeferred`:
  1. Iterează mai întâi toți **non-câștigătorii**: verifică dacă `alive && hasRetreat(linked)`. Dacă DA → plătește `reserve + linked capital` și adaugă în `forfeitedPool` celulele lor `No Link`. Dacă NU → plătește `0` și adaugă în `forfeitedPool` atât `reserve[seat]` cât și toate celulele deținute de `seat`.
  2. Apoi plătește **câștigătorul** (dacă `winner < n` și e om/wallet; dacă e NPC/remiză, suma rămâne în contract și trece în `SponsorSettlement`): calculează `neutralUnits = Σ capital[i]` pentru `owners[i] == n`, și transferă `Prize Pool (15 × N)` + propriile unități `Attack` protejate + `(forfeitedPool + neutralUnits) × UNIT`.
  3. Ultimul pas `SponsorSettlement` transferă soldul exact rămas (fee `2.5 × N` + buffer neutrali nespawnați + eventual câștig NPC / pot neridicat la remiză).

#### [NEW] [RankArenaV9.sol](file:///E:/Projects/ciphex/ranked/contracts/RankArenaV9.sol), [GameFactoryV9.sol](file:///E:/Projects/ciphex/ranked/contracts/GameFactoryV9.sol), [MatchCheckoutV9.sol](file:///E:/Projects/ciphex/ranked/contracts/MatchCheckoutV9.sol) + [deploy-v9-contracts.mjs](file:///E:/Projects/ciphex/ranked/deploy-v9-contracts.mjs) & [provision-v9.ps1](file:///E:/Projects/ciphex/deploy/gcp/provision-v9.ps1)
- `RankArenaV9` aplatizat (sub limita strictă de 24 KB / 16.77M deploy gas), 100% compatibil cu `LinkCredits`, `ZAMAMock` și `cZAMAMock`.
- Script idempotent `provision-v9.ps1` care publică contractele v9 pe Sepolia, actualizează `transactions.json` și configurează serverul live fără a șterge niciun meci existent.

---

### Componenta B — Engine, Reguli & Tactical AI v9 (`ranked/`)

#### [MODIFY] [rules.mjs](file:///E:/Projects/ciphex/ranked/public/rules.mjs) & [openings.mjs](file:///E:/Projects/ciphex/ranked/public/openings.mjs)
- Exportă `linkedSystems(m, owners, seat)` (BFS comun folosit de UI, server și AI) și `borderSides(m, i)` (pentru scuturile de meteoriți).
- Adaugă `version: 9` cu `{ strictRetreat: true, linkedSupply: true, hangarDefense: true, hangarAbsorb: true, winnerTakesFull: true, noDrawRefund: true }`.
- Actualizează `validate()` pentru `version >= 9`: interzice `kind === 3` (`Reinforce`) pe sisteme `No Link` (`Q3:A`).

#### [MODIFY] [server.mjs](file:///E:/Projects/ciphex/ranked/server.mjs), [rooms.mjs](file:///E:/Projects/ciphex/ranked/rooms.mjs), [provision.mjs](file:///E:/Projects/ciphex/ranked/provision.mjs), [preview.mjs](file:///E:/Projects/ciphex/ranked/preview.mjs)
- `server.mjs`:
  - Fix `snapshot()`: re-citește `stateOf(i)` pentru orice seat care a pierdut sisteme sau legătura cu capitala (`lostLink`) sau a fost eliminat (inclusiv zeroizarea `reserve[victim]` la `Q4:B`).
  - `confirmedAwards()`: mapează `SeatAward` după `args.seat` (pentru ordinea non-câștigători → câștigător) și expune breakdown complet v9 (`prize`, `protected`, `loot`, `forfeited`, `fee`).
  - Adaugă `fx\.mjs` în allowlist-ul static din `server.mjs:1154` și `preview.mjs:8`.
- `rooms.mjs`: actualizează `startMessage()` eliminând textul vechi despre conversia `XKey → Safe Retreat` și afișând regulile v9.

#### [MODIFY] [tactics.mjs](file:///E:/Projects/ciphex/ranked/tactics.mjs) & [finance.mjs](file:///E:/Projects/ciphex/ranked/public/finance.mjs)
- `tactics.mjs` (AI v9):
  1. `observe()`: resetează memoria pe fostele sisteme ale unui jucător eliminat (care devin neutre cu garnizoanele reale!) și urmărește estimarea `reserve` a adversarilor.
  2. `couldClose()` / `worth()`: fără conversie `K → U`; recalculează progresul exclusiv pe sistemele `linked` și prioritează piesele fizice `U1–U3`.
  3. `targetStats()`: calculează apărarea capitalei inamice ca `capital + estOppReserve + d` (evitând atacuri sinucigașe și valorificând bonusul Q4:B când poate cuceri o capitală slăbită!).
  4. `capitalGuard()`: include `reserve` în apărarea propriei capitale, elimină `Reinforce -> home` redundant, protejează punctele de strangulare (*articulation points* BFS) și prioritizază reconectarea enclavelor `No Link` sau tăierea liniilor inamice.
  5. `tactical()`: include `Prize Pool` + loot în `breakEven`, blochează `kind === 3` pe `No Link`.
- `finance.mjs`: calculează exact `finalStandings` și `seatFinances` pentru `version >= 9` (fără `stakeRefund`, afișând `Prize Pool`, `Protected Attack`, `Unclaimed & Neutral Loot`, `Game P/L`), păstrând calculele exacte vechi pentru replay-urile `version <= 8`.

---

### Componenta C — Visual Facelift, Animații Sci-Fi & Istoric Live (`ranked/public/`)

#### [NEW] [fx.mjs](file:///E:/Projects/ciphex/ranked/public/fx.mjs)
- Motor vanilla Canvas 2D ultra-ușor (~300 linii, zero dependențe):
  - **0% JS CPU în idle** (`rAF` pornește doar la ordin/impact/fragment și se oprește automat după 2.8s).
  - `dpr <= 1.5` (desktop) / `1.0` + 30fps cap (mobil / `Light FX`), pauză automată pe `visibilitychange`, object pool fix fără GC spikes.
  - **Invazie Sistem Solar (`Attack`):**
    - Faza 1 (`Encrypting`): Escadrile de **nave spațiale** pe traiectorii curbe + **raze ion/laser & salve de plasmă** + halou rotativ **FHEVM lock**.
    - Faza 2 (`Sepolia`): Reacția **scutului hexagonal energetic** + scântei și devieri pe **scutul natural de meteoriți** (pentru sistemele limitrofe).
    - Faza 3 (`Zama KMS`): **Landing de trupe (Drop-Pods)** coborând incandescent spre nucleul sistemului solar.
    - Faza 4 (`Impact`): Spargere scut în cioburi + undă de captură **SAU** flash auriu de respingere (`Repelled`).
  - **Transfer & Reinforce:** Convoi albastru de nave de transport / fascicule orbitale verzi din `Fleet Reserve`.
  - **Descoperire Fragment & Zbor spre HUD (`launchFragmentFlyIn`):** Cristal holografic pe hexagonul capturat + card plutitor (`+1 XKey · 4/6`, `+1 X · 2/4`, `+1 Safe Retreat Code · 2/3` — și efect special de re-iluminare când reconectezi un sistem `No Link`!) + traiectorie Bézier luminoasă direct în segmentul `.pieces i` din bara sticky HUD!

#### [MODIFY] [game.mjs](file:///E:/Projects/ciphex/ranked/public/game.mjs) & [style.css](file:///E:/Projects/ciphex/ranked/public/style.css)
- **Terminologie strictă `Attack` & `Defence`:** `ATK 10` pe hexagoane, `Attack Power`, `Defence`, `Fleet Reserve`, zero `Troops`.
- **Perspectivă 3D „Masă de Go” (`3D Table / 2D Flat` + `Full FX / Light FX`):** salvate în `localStorage` (`3D` implicit pe desktop `≥ 900px`, `2D` implicit pe mobil `< 900px`).
- **Grafică SVG îmbogățită pe hartă:**
  - Bevel 3D obsidian (`.hex-depth`).
  - **Scut natural de meteoriți** pe toate laturile exterioare (`m.links[i][k] < 0`) cu derivă CSS lentă GPU-only.
  - **Scuturi energetice hexagonale & pip-uri** pentru `defence(m, owners, i) > 0`.
  - **Sisteme `No Link` (v9):** nuanță ștearsă/desaturată, contur întrerupt, etichetă discretă **`NO LINK`**, buton `Reinforce` dezactivat cu explicație clară, iar pe **Capital `★`** se afișează **`ATK 10 + 20H`** (garnizoană + hangar defensiv!).
  - **Embleme Owner (`P1..P8`)** și **turnuri aurii `Capital ★`**.
- **Decuplare `#fx-canvas`:** re-atașat fără reset peste `#map-viewport` la `render()`, astfel încât animația de invazie curge neîntrerupt peste toate etapele FHEVM → Sepolia → KMS.
- **Wait-Turn Interactive History Scrubber:** bară `HISTORY REVIEW` sub hartă (`⏮ / ◀ / ▶ Play / ▶`, slider cu marcaje colorate, `↩ Return to Live`) + **Match History & Tactical Log** clicabil în sidebar + **auto-snap la Live** instant când devine rândul tău (`g.canAct`).
- **Ecran Final v9 (`resultsScreen`):** afișare clară a câștigătorului (Human/Guest/NPC), a `Prize Pool` câștigat (și a pierderii contribuției de 15 GC), a **Unclaimed & Neutral Attack Loot** și a `Game P/L` net verificabil 1:1 pe Etherscan.

#### [MODIFY] [landing.mjs](file:///E:/Projects/ciphex/ranked/public/landing.mjs), [directory.mjs](file:///E:/Projects/ciphex/ranked/public/directory.mjs), [tutorials.mjs](file:///E:/Projects/ciphex/ranked/public/tutorials.mjs)
- Aliniere la **RANKED V9**, terminologie `Attack`/`Defence`, descrierea regulilor v9 (fără conversia `K → U`, cu `Link to Capital` și apărare cu hangar) și conectarea noului tutorial video din Pasul 6.

---

### Componenta D — Tutorial Video 24fps Animat (*How to Play & Basic Strategies — v9*)
- Capturăm cadre reale `1920×1080` din **interfața nouă 3D + regulile v9 live** (`3D Table`, scuturi de meteoriți, `ATK`/`Defence`, invazie solară, `No Link`, apărare capitală cu hangar, zbor fragmente HUD, History Scrubber).
- Randăm noul tutorial video (~2 minute, `24fps`, `en-US-AndrewNeural` + muzică sci-fi stereo, 0 cadre statice, 0 filmări personale) → `1080p` YouTube master în `videos/tutorials/` + `720p` Web MP4 în `ranked/public/tutorials/` + thumbnail + actualizare `youtube-upload-pack.md` + deploy live.

---

## 5. Plan de Verificare

### Teste Automate
1. **Hardhat FHEVM Contracts (`ranked/`):**
   ```powershell
   docker run --rm --entrypoint /bin/sh ciphex-tests -c "npx hardhat test"
   ```
   - Toate suitele existente (`Ranked.cjs`, `Prizes.cjs`, `Retreat.cjs`, `Unified.cjs`) + 2 suite noi:
     - **`SupplyLine.cjs`:** `No Link` blochează `kind == 3` dar permite `Attack`/`Transfer` (`Q3:A`), fragmentele `No Link` nu se contabilizează (`Q5:A`), tăierea liniei recalculează `known[victim]`, cucerirea capitalei mută fragmentele legate pe `m.cells[homes[victim]]` (`Q6:A`), plus benchmark worst-case HCU/gas pe `Octans` (97 celule).
     - **`HangarDefense.cjs`:** apărare `capital + reserve + d`, absorbție exactă `Q4:B` (`capital[dst] = target + reserve + total`, `reserve[victim] = 0`), conversie rest sisteme în neutre cu garnizoane păstrate, și solvabilitatea exactă `RankAwards` (`Q1:B` fără refund la NPC/remiză + `Q2:A` exact `forfeitedPool` + neutre).
2. **Engine, AI, Economie & Lobby (Node):**
   ```powershell
   docker run --rm --entrypoint /bin/sh ciphex -c "node --test fhe-queue.test.mjs tactics.test.mjs turn-history.test.mjs finance.test.mjs openings.test.mjs rooms.test.mjs"
   docker run --rm --entrypoint /bin/sh -e ISOLATED_LOBBY_TEST=1 ciphex -c "node --experimental-test-module-mocks check-lobby.mjs"
   ```
   - Sweep Monte Carlo (`500+` seed-uri pe `Triangulum`, `Orion`, `Pleiade`) confirmând rată de victorie AI `>= 85%` pe 30 runde și `0` erori de conservare.
3. **Verificare Live HTTPS & Performanță Browser:**
   - Headless Chrome pe desktop (`1440×900`, `3D Table`) și mobil (`390×844`, `2D Flat`): `0` erori consolă, `fx.mjs` `200 OK`, `rAF` inactiv în idle (`0` callbacks/s), `206 Partial Content` pe noul video tutorial.

### Verificare Manuală (de către tine pe `https://ciphex-v7.duckdns.org`)
1. Deschizi un meci nou **Ranked v9** (ex. `Triangulum` 3p) în `/player`:
   - Verifici perspectiva `3D Table` ↔ `2D Flat`, scuturile naturale de meteoriți pe margine, scuturile `Defence`, etichetele `ATK` și `ATK 10 + 20H` pe capitală.
   - Lansezi un atac → urmărești animația completă de invazie (nave + arme Sci-Fi + landing pods + impact) + descoperirea de fragment cu zbor direct în bara HUD.
   - Cât mută NPC-ul, răsfoiești istoricul live din History Scrubber și verifici revenirea automată la Live când îți vine rândul.
   - Verifici o tăiere de linie (`No Link` desaturat + `Reinforce` blocat) și ecranul final v9 cu `Prize Pool`, `Unclaimed & Neutral Loot` și `Game P/L` exact.

---

## Confirmare pentru Start
Spune-mi doar dacă preferi:
- **Varianta 1 (Recomandată — ~65–80 min până joci v9 + Facelift complet):** implementăm Pașii `1 → 5` și facem un singur deploy complet v9 + Facelift pe Sepolia, urmat imediat de Pasul `6` (noul tutorial video 24fps), **SAU**
- **Varianta 2 (~15–20 min preview Facelift pe v8, apoi v9 + video):** urcăm întâi Facelift-ul vizual ca să-l joci rapid, apoi implementăm și provisionăm contractele v9 + tutorialul video.
