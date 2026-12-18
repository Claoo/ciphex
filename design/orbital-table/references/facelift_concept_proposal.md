# cipheX · Propunere Vizuală de Facelift (Concept Mockups)

Înainte de a trece la planul tehnic de implementare și la refacerea tutorialului video *How to Play & Basic Strategies* în același stil animat 24fps ca trailerul comercial, iată propunerea vizuală în **3 concepte** — toate 100% realizabile curat în **SVG + CSS 3D + animații hardware-accelerated** direct în `ranked/public/` (fără WebGL greu, fără impact pe CPU-ul serverului `e2-micro`, fără modificări pe smart contracts și păstrând 100% compatibilitatea cu toate cele 7 hărți și cu mobilul).

---

## Galerie Concepte Vizuale

````carousel
![Concept 1 — Perspectivă 3D Masă de Go, Scuturi Defence și Capitale ★](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_ui_mockup_v2_1797531968860.jpg)
<!-- slide -->
![Concept 2 — Animație Live cu Nave & Criptare FHEVM direct în ecranul jocului](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_attack_fhe_ui_mockup_v3_1797532036136.jpg)
<!-- slide -->
![Concept 3 — Analiză Istoric & Timeline Scrubber cât aștepți rândul](C:/Users/stirb/.gemini/antigravity/brain/0e5bba3d-9cec-497c-9ba1-a11a01a24f0a/ciphex_wait_turn_history_scrubber_v2_1797531968186.jpg)
````

---

## Detalierea celor 4 Direcții de Facelift

### 1. Perspectivă „Masă de Go” 3D + Elemente Grafice de Scut & Owner *(Concept 1)*
- **Toggle instant `3D Table / 2D Flat`:** Harta se înclină subtil (~26°–30° `perspective` + `rotateX`) pe un cadru de tablă tactică întunecată cu adâncime extrudată a hexagoanelor, exact ca o masă de Go holografică; jucătorii pot comuta oricând cu 1 click între **3D Table** și **2D Flat** (pentru hărțile mari sau mobil).
- **Scuturi vizuale de `Defence` (0, 1, 2, 3+):**
  - În loc să citești doar cifra din codul `1-B3-2`, fiecare sistem cu `Defence > 0` primește un **dom/inel energetic hexagonal subtil + mini-pip-uri de scut** (1, 2 sau 3+ scuturi în marginea hexagonului) proporționale cu valoarea reală a `defence(m, owners, i)`.
- **Identitate vizuală de `Owner` și `Capital ★`:**
  - Teritoriul fiecărui jucător are **contur exterior luminos (frontieră de facțiune)**, un **badge/emblemă geometrică unică per seat (`P1`..`P8`)** și un glow subtil pe tile.
  - Sistemele **Capital `★`** au un **turn/emblemă aurie ridicată + halou orbital** care pulsează lent, fiind recunoscute instant pe toată tabla.
- **Panou lateral rafinat:** Cardul sistemului selectat afișează emblema facțiunii Owner, bara grafică de Defence Shield și trupele disponibile, păstrând toate butoanele reale ale cipheX (`Attack`, `Transfer`, `Reinforce`, `Pass`, `Withdraw`).

---

### 2. Animații Live direct în Ecranul Jocului în timpul Criptării FHE & Confirmării Sepolia *(Concept 2)*
Astăzi, după ce dai click pe **Attack / Transfer / Reinforce**, aștepți ~10–25s în fața unei săgeți statice până se termină criptarea FHEVM, tranzacția Sepolia și Zama KMS.

Cu facelift-ul propus, **exact în acel interval mort** tabla prinde viață direct în viewport-ul jocului:
- **Attack (inclusiv Multi-Sursă):** Escadrile de **nave spațiale luminoase** decolează din fiecare sistem sursă pe **traiectorii curbe cu jet de plasmă**, convergând asupra sistemului țintă; în jurul țintei pulsează **scutul hexagonal de Defence** și un **halou criptografic FHEVM (lacăt rotativ)**.
- **Transfer:** Convoaie albastre de nave de transport glisează fluent între sistemele tale.
- **Reinforce:** Fascicule orbitale / drop-pod-uri verzi coboară din rezervă pe sistemul întărit cu undă concentrică de scut.
- **Bară compactă de telemetrie în josul hărții:** `FHEVM Encrypting → Sepolia Tx → Zama KMS → Resolving` (cu stadiul curent iluminat în timp real).
- **Impact la confirmare:** Când sosește rezultatul din blockchain, sistemul țintă redă un efect clar:
  - **Captured:** undă de șoc + schimbarea culorii hexagonului + scânteie `✦` dacă ai descoperit un fragment;
  - **Repelled:** flash auriu/portocaliu pe scutul hexagonal + respingerea loviturii.
- **Inclusiv pentru mutările adversarilor/NPC-urilor:** Când `publicOrder` devine vizibil, vezi direct pe tablă atacul/mișcarea adversarului în desfășurare!

---

### 3. Istoric Interactiv & Analiză Strategică în Timpul Așteptării *(Concept 3)*
> [!NOTE]
> **Avantaj major de securitate verificat deja în cod (`ranked/server.mjs:735-738`):** Serverul trimite deja în `g.frames[0..N]` **întregul istoric al meciului** filtrat strict pe `views[seat]` (doar datele autorizate ale jucătorului curent). Nu există **niciun risc de scurgere a Fog of War** și **zero sarcină suplimentară pe server**!

- **Timeline Scrubber direct sub hartă (disponibil oricând în timpul meciului live):**
  - Cât aștepți după adversari sau NPC-uri, poți da `◀ / ▶ / Play` sau trage cursorul de la **Mutarea 0 până la mutarea curentă**.
  - Pe bară apar **marcaje colorate** pentru evenimentele cheie (capturi, atacuri respinse, sisteme pierdute/câștigate).
  - Pe hartă se vede **starea exactă din acea mutare** + **arcul holografic al mutării** (ex. `Ares → B5 · Repelled`) și un badge clar `HISTORY REVIEW · MOVE 14 / 22`.
  - În sidebar ai un **Match History & Tactical Log** clicabil (click pe orice mutare din listă sare direct la acel cadru pe hartă!).
- **Protecție anti-ratat-rândul:**
  - Buton vizibil **`↩ Return to Live`** în permanență.
  - În clipa în care îți vine rândul (`g.canAct === true`), jocul te **readuce automat la Live** (sau afișează un banner pulsant „⚡ Your Turn — Back to Live”) ca să poți comanda imediat.

---

### 4. Pasul Următor: Refacerea Tutorialului *How to Play & Basic Strategies*
Imediat după ce aprobăm și implementăm facelift-ul de mai sus (și îl urcăm live pe `https://ciphex-v7.duckdns.org`):
- Vom captura secvențe reale din **noua interfață 3D animată** (nave în zbor, scuturi Defence, scrubber de istoric, atacuri multi-sursă, Safe Retreat Code).
- Vom reface tutorialul video **How to Play & Basic Strategies** în exact aceeași identitate grafică **24fps animată + artă sci-fi + voce neurală + muzică ambient** ca trailerul comercial pe care tocmai l-am publicat!

---

## Întrebări rapide înainte să scriu Planul Tehnic de Implementare (`/plan`)

1. **Îți plac direcțiile din cele 3 imagini?** Ai vrea să ajustăm ceva (ex. unghiul 3D mai subtil sau mai pronunțat, modul implicit să fie `3D Table` sau `2D Flat`, intensitatea scuturilor/navelor)?
2. **Pentru modul 3D „masă de Go”:** vrei ca modul `3D Table` să fie activat **implicit pe desktop** (cu toggle rapid spre `2D Flat`, iar pe ecrane înguste de mobil să pornească curat în `2D Flat` dar cu opțiune de `3D`)?
3. **Pentru tutorialul video refăcut:** vrei să combinăm într-un singur video solid (~2 min) **How to Play + Basic Strategies** (sau să refacem separat `EP 01`–`EP 04`, începând cu episodul de gameplay & strategii)?
