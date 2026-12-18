# cipheX Sector Lab

Direcția vizuală aprobată și deciziile care înlocuiesc propunerile vechi sunt consemnate în [memoria proiectului](../../MEMORY.md).

Sector funcțional de șapte hexagoane pentru verificarea prezentării Strategie / Board.
18 decembrie 2026. **Experimental; neconectat la jocul live.**

## Deschidere

```powershell
python -B design/board-probe/serve.py --port 8799
```

Deschide **http://127.0.0.1:8799/design/board-probe/**. Serverul ascultă exclusiv pe loopback și servește doar directorul probei și modulele publice necesare. Nu deschide `index.html` direct prin `file://`: modulele ES au nevoie de server HTTP.

## Ce poți încerca

1. Comută între Strategie 2D și Board. Selecția, proprietarii, Defence și ordinul în lucru se păstrează. Strategia este statică.
2. Selectează un sistem sau un tun. Nodul comun evidențiază toate sistemele protejate; există o singură instanță logică și un singur desen per viewport.
3. Pornește atacul. Vega, Aster și Talos trimit nave pe trei culoare către Nexus, care are Defence 2. Interceptoarele, razele, impacturile, orientarea tunurilor și reculul sunt animate separat.
4. Deschide Focus. Harta și focusul folosesc același timp și aceleași instanțe. Pauza îngheață prezentarea, nu împiedică aplicarea rezultatului din fixture.
5. Alege Cucerire sau Respins. Este un rezultat injectat explicit de laborator, nu calculul unei partide reale. Proprietatea și Defence se actualizează imediat; efectul de rezultat este separat.
6. Descoperă ultima piesă U. HUD-ul devine imediat 3/3; în Board, un panou arată alinierea și inserarea piesei. Poți închide animația.
7. Testează schimbarea 2/3 → 2/3. Identitățile pieselor se schimbă între măștile 011 și 110. Numărul de piese nu este folosit ca substitut pentru mască.
8. Folosește zoom, Mișcare redusă și Reset. Preferința sistemului pentru mișcare redusă este respectată la încărcare. Browserul ascuns nu continuă bucla de desen.

Board este modul inițial al laboratorului pentru evaluarea graficii. Acest lucru nu schimbă recomandarea de Strategie implicită pentru utilizatorii noi ai aplicației finale.

## Fișiere și arhitectură

`ranked/public/presentation/` conține modulele reutilizabile; `game.mjs` nu le importă încă:

- `geometry.mjs`: topologie, chei întregi pentru noduri comune, contribuții verificate față de `rules.mjs`, diferențe între măștile fragmentelor.
- `manifest.mjs`: catalog public generat, ancore CDTD și rețete pentru active.
- `assets.mjs`: piese SVG pentru tun, nave, U și materiale.
- `board-view.mjs`: același model proiectat plat sau în relief, viewport separat pentru focus, actualizări ale transformărilor la fiecare cadru.
- `timeline.mjs`: timp comun și pauză.
- `controller.mjs`: lifecycle, schimbare de mod, selecție, focus, fragment, reduced motion și eliminarea efectelor la schimbarea contextului.

`fixtures.mjs` și `probe.mjs` sunt doar pentru laborator. Snapshotul trimis rendererului are proprietari, ordinul vizibil, mască U și rezultat; nu primește wallet, ticket sau date secrete.

SVG-ul este reconstruit la schimbări de stare/prezentare, nu la fiecare cadru. Mișcarea modifică numai transformările, opacitățile și traseele pieselor animate. Pentru integrarea live viitoare trebuie adăugat adaptorul de date autorizate și validarea completă a evenimentelor/contextelor jocului.

## Legătura CDTD reală

Catalogul extinde proba anterioară cu modele pentru celulă, sistem, margine, navă atacantă și interceptor. `compile_catalog.py` verifică ancorele și toate rutele cu **consumatorul real din aeVea Studio**, pe exportul POV L2 fixat în arhitectură. Verifică și amprentele referințelor existente; o sursă modificată oprește compilarea.

```powershell
python -B design/board-probe/compile_catalog.py --studio-root E:/Projects/aeVea-Studio
```

Rezultat: **29 de fișe, 36 de relații validate**. Fișierele generate sunt `catalog.compiled.json` și `ranked/public/presentation/manifest.mjs`. `catalog.assets.json` conține rețetele grafice ale activelor. Browserul folosește manifestul inclus; nu necesită Python, Studio sau un server CDTD la rulare. Serverul Python de mai sus este doar serverul local de fișiere al probei.

Catalogul păstrează statutul experimental. Fișele și rutele validate nu constituie o aprobare automată a aspectului grafic. Înainte de livrarea publică se stabilește distribuirea/licența eventualului export CDTD inclus; proba citește exportul din checkout-ul local existent și livrează doar manifestul derivat.

## Verificări

```powershell
node --test design/board-probe/presentation.test.mjs
```

Cele șapte teste acoperă: toate cele 128 de distribuții binare ale proprietarilor în sector; unicitatea tunului comun și cele trei contribuții; 7.668 de comparații Defence pe cele șapte hărți reale; validitatea surselor de atac prin validatorul existent; rezultate injectate numai pentru ordin activ; identitatea biților U; timpul în pauză; rezolvarea modelelor și pieselor prin ancorele manifestului.

Verificări în browser: încărcare fără erori de consolă; atac și focus cu transformări identice; pauză; comutare în Strategie cu păstrarea selecției și ordinului; inspectarea unui tun cu trei sisteme; cucerire și respingere; U 2/3→3/3 și 011→110; reduced motion; zoom; afișare îngustă fără depășirea orizontală a paginii. Capturile sunt în `evidence/`.

## Limitele acestei probe

- Active vectoriale executabile, construite pe piese după referințe. Detaliul artistic nu reproduce încă integral imaginile conceptuale.
- Un sector, un ordin și familia U. K/X, cinematicile de început/final, celelalte comenzi și perspectiva privată a jucătorilor urmează după validarea acestui sector.
- Navele sunt decorative; numărul lor nu reprezintă efective reale sau secrete. Animația nu simulează rezultatul luptei.
- Verificarea celor 97 de celule din Octans este de logică/topologie. Nu este un benchmark de randare pe harta completă și nu există încă o promisiune de 60 FPS pe dispozitivele țintă.
- Fără motor 3D, WebGL sau WebGPU în codul probei. Browserul poate folosi accelerare internă pentru SVG/compoziție; nu pretindem execuție CPU-only garantată.
- Codul live, contractele, API-ul și deploymentul nu au fost modificate de această implementare.

Vezi [arhitectura CDTD](../cdtd-graphics-v6/ARCHITECTURE.md) și [planul de integrare](../fragments-and-renderer-v5/IMPLEMENTATION-PLAN.md).
