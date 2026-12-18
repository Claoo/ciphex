# Hangar în acțiune — prototip local

Deschide `http://127.0.0.1:8799/design/board-probe/combat-lab/hangar.html` după pornirea serverului din `design/board-probe/serve.py`.

Propunere vizuală în așteptarea evaluării utilizatorului. Capitala ocupă un `home` real al hărții Triangulum; hangarul este în exterior. Geometria folosește harta completă pentru vecinătăți și Defence. Etichetele A8/B7 sunt sub stele, explicațiile lungi sunt în panoul lateral.

Actualizare: demonstrația a fost acceptată de utilizator, cu apărarea hangarului repoziționată integral în exteriorul hexagonului capitalei. Navele ies, trag și revin pe trasee aflate în afara conturului hărții. Acest lucru nu schimbă regulile contribuției rezervei. Testul nou verifică separarea inclusiv pentru sprite și oscilațiile animației. Aplicația completă pentru Gemini/Octans poate fi previzualizată în `overview.html?players=2` și `overview.html?players=8`; datele sunt sintetice.

## Cele două scene

- Reinforcement: două nave simbolice pleacă din deschiderea hangarului spre B7, sistem propriu conectat. Ordinul de 4 este validat cu regulile existente: destinație 4→8, rezervă 18→14. Soldurile se modifică numai când laboratorul publică rezultatul. În așteptare navele nu se integrează automat și nu trag. Cantitățile pot fi ajustate înainte de trimitere; 4+7 depășește limita și blochează confirmarea.
- Apărarea capitalei: exact două surse adiacente reale, atac 7+6. Flota locală interceptează, navele din hangar se alătură culoarelor, tunurile răspund și scutul primește impacturi. Apărare la confruntare: 6+18+3=27. Rezultatul simulat este respingerea atacului; regula V9 crește flota capitalei la 7, rezerva rămâne 18. Ieșirea defensivă nu este un ordin Reinforcement și nu consumă rezerva.

Proprietarul vede flota și rezerva proprie; atacatorul vede numai contribuțiile sale și scutul public; observatorul nu vede cantități private. Geometria, numărul navelor și cadența sunt identice pentru toate perspectivele. Sortia este o reprezentare simbolică a apărării capitalei, inclusiv atunci când rezerva privată ar fi zero: prezența ei nu probează existența unei rezerve secrete.

## Implementare și integrare

- `capital-assets.mjs`: clădiri comune și ancora de ieșire din hangar.
- `hangar-model.mjs`: fixture local, validare, ordin înghețat și proiecții pe perspective.
- `hangar-motion.mjs`: trasee cubice, interceptare, așteptare și revenire; fără cantități private.
- `hangar-view.mjs`: SVG + PNG și reutilizarea rendererului de luptă.
- `hangar-app.mjs`: comenzi de laborator, Play/Pause, timeline, publicarea rezultatului și reduced motion.

Interfața de integrare rămâne un view autorizat cu scena publică, ordinul public după trimitere, numerele private permise perspectivei și un rezultat autoritativ separat. Rendererul nu primește fixture-uri omnisciente din producție și nu decide rezultatul după durată. Backendul, replay-ul, economia și adaptorul de autorizare rămân separate de aceste fișiere grafice. Noile fixture-uri sintetice din `artifacts/local-replay-backend/fixtures/` nu sunt încă integrate aici.

Fără modificări la jocul live, contracte sau deployment. Active PNG existente și animații SVG native; nu există motor 3D/WebGL/WebGPU. Browserul poate folosi accelerarea sa internă. Nu s-a efectuat un benchmark complet și această mostră acoperă numai apărarea reușită a capitalei, nu capturarea și absorbția sa.

## Verificare

26 de teste trecute: `hangar.test.mjs`, `capital-layout.test.mjs`, `combat.test.mjs`, `supply.test.mjs` și `../presentation.test.mjs`. În browser: cele trei perspective, ieșirea din hangar, Play/Pause, apărare și reinforcement confirmate, active încărcate, fără erori de consolă. Capturi în `../evidence/`.
