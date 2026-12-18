# cipheX — board 2.5D fără motor 3D și fragmente U/K/X

18 decembrie 2026. **Propunere de arhitectură și planșe statice, fără modificări în aplicație.**

## Recomandare

Evoluăm combinația existentă **JavaScript ES modules + SVG + Canvas 2D**, cu **Web Animations API/CSS** pentru tranziții de interfață. Nu este necesară migrarea la React, introducerea unui motor de joc sau schimbarea backendului.

Aspectul de board se obține din proiecție 2D fixă, fețe laterale desenate, contururi, umbre pregătite și active separate. Hartă mare, focus și panoul de fragmente folosesc același model vizual și aceeași cronologie.

**Fără motor 3D, WebGL și WebGPU este realizabil. Zero utilizare GPU de către browser nu este o garanție pe care o poate da aplicația.** Browserul decide intern stocarea/randarea unor suprafețe 2D. Standardul HTML explică alegerea CPU/GPU pentru Canvas; `willReadFrequently` este un semnal despre citirea pixelilor, nu un comutator pentru întregul compositor. Pentru o cerință absolută CPU-only trebuie controlat și verificat mediul browserului; aceasta nu se rezolvă prin alegerea SVG în cod. [HTML Standard](https://html.spec.whatwg.org/multipage/canvas.html#concept-canvas-will-read-frequently)

## Skilluri și profiluri aeVea găsite

Am căutat în proiectele aeVea din E:/Projects și în directoarele locale de skills. Sursele relevante sunt:

- [aevea-web-engineering](E:/Projects/aeVea-Band-Management/skills/aevea-web-engineering/SKILL.md): frontend, backend, arhitect/Tech Lead și QA.
- [senior_web_developer](E:/Projects/aeVea-Band-Management/bandcodex/agents/senior_web_developer.toml): profil cu specializări frontend și backend.
- [software_architect](E:/Projects/aeVea-Band-Management/bandcodex/agents/software_architect.toml): granițe, contracte, permisiuni și acceptare.
- [aevea-product-design](E:/Projects/aeVea-Band-Management/skills/aevea-product-design/SKILL.md): context păstrat, accesibilitate, reduced motion și identitate vizuală.
- Copii ale profilului de arhitect există și în workspace-urile Studio: `workspaces/band-management-identitate-v2/bandcodex/agents/software_architect.toml` și `workspaces/band-management-identity-handoff/bandcodex/agents/software_architect.toml`.

Acestea au fost consultate direct, fără pornirea unui runner sau a altui agent. Din ele se aplică separarea logicii de domeniu de prezentare, conservarea stackului existent și verificarea dovezilor. Instrucțiunile specifice produsului Band Management — React/Fastify/PostgreSQL, branding, roluri de trupă — nu sunt cerințe cipheX.

Pentru planșe s-au folosit fluxul Studio și ImageGen integrat; aprobarea lor rămâne a utilizatorului.

## Ce există în cipheX

| Sursă | Constatare | Consecință |
|---|---|---|
| [game.mjs:120](E:/Projects/ciphex/ranked/public/game.mjs:120) | `mapSvg()` desenează harta în SVG, cu coordonate axiale și o adâncime simplă | Geometria și selecția pot fi păstrate |
| [fx.mjs:146](E:/Projects/ciphex/ranked/public/fx.mjs:146) | `FxEngine` folosește Canvas 2D persistent, fără dependențe grafice externe | Efectele pot fi extinse, nu înlocuite cu un motor nou |
| [fx.mjs:226](E:/Projects/ciphex/ranked/public/fx.mjs:226) | Există limite de particule, DPR și interval de cadru, mod light și reduced motion | Există deja infrastructură de control al costului |
| [style.css:321](E:/Projects/ciphex/ranked/public/style.css:321) | Vederea actuală folosește CSS perspective/rotateX | Pentru proiecția stabilă propusă, relief și coordonate se calculează în 2D |
| [game.mjs:794](E:/Projects/ciphex/ranked/public/game.mjs:794) | Randarea înlocuiește conținutul root prin innerHTML | Scena persistentă și playerul de fragmente trebuie scoase din această reconstrucție |
| [game.mjs:733](E:/Projects/ciphex/ranked/public/game.mjs:733) | Există `syncFxOrder()` și `flushFxEvents()` | Sunt puncte de integrare pentru cronologia comună |
| [game.mjs:81](E:/Projects/ciphex/ranked/public/game.mjs:81) | Familiile au 3/6/4 sloturi și culori mint/violet/auriu | Propunerea respectă U/K/X și paleta existentă |
| [game.mjs:824](E:/Projects/ciphex/ranked/public/game.mjs:824) | Feedbackul fragmentelor compară numărul pieselor | Pentru locașuri individuale este necesară comparația biților |
| [fx.mjs:445](E:/Projects/ciphex/ranked/public/fx.mjs:445) | Toate familiile folosesc în prezent zborul generic al unui cristal și toast | Se înlocuiește prezentarea cu piese și mișcări distincte |
| [RankSecretsV9.sol:239](E:/Projects/ciphex/ranked/contracts/RankSecretsV9.sol:239) | Reconstruirea setului legat la capitală poate schimba identitatea pieselor disponibile | Animația trebuie să gestioneze și pierderea/restabilirea accesului |

Analiza este pe codul local și pe planșele generate/aprobate din această conversație. Nu reprezintă un audit al versiunii deployate în Google Cloud.

## De ce această tehnologie

| Variantă | Avantaj | Cost/limită | Decizie |
|---|---|---|---|
| SVG + Canvas 2D + animații native | Refolosește cipheX; elemente accesibile/selectabile; efecte dense în strat separat | Cere sincronizare bună între straturi | Recomandată |
| Numai SVG | Geometrie clară și piese independente | Mulți noduri, filtre sau particule pot crește costul | Bun pentru board și fragmente, nu pentru toate particulele |
| Numai Canvas 2D | Control asupra desenării și sprite-urilor | Hit testing, accesibilitate, text și selecție trebuie refăcute | Rezervă dacă măsurătorile justifică |
| HTML/CSS cu perspective peste tot | Înclină rapid o suprafață | Nu produce singur piesele reliefate; complică coordonatele și nu garantează CPU-only | Nu îl folosim drept bază a noului renderer |
| Video pentru fiecare fragment | Redare simplă pentru o secvență fixă | Nu reflectă bine identitățile, combinațiile și recuperările reale | Folosim un player de scenă 2D parametric |

SVG expune elementele grafice prin DOM. Web Animations API permite temporizarea și controlul animațiilor DOM. [SVG API](https://developer.mozilla.org/en-US/docs/Web/API/SVG_API), [Web Animations API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Animations_API)

## Cum obținem relieful fără motor 3D

1. Coordonatele hexagonale rămân cele din `layout()`. O proiecție afină 2D comprimă axa verticală a planului, în loc de CSS perspective pentru întreaga scenă.
2. Fiecare hex are față superioară, două/trei fețe laterale vizibile și umbră simplă, toate poligoane 2D.
3. Soarele, planetele, baza tunului, capul, țevile și scutul sunt obiecte independente. Etichetele rămân lizibile în planul ecranului.
4. Vertexurile și laturile sunt deduplicate geometric. Un tun comun este un singur obiect, referit de toate sistemele eligibile. Frontiera exterioară se desenează o singură dată.
5. Scutul are linii în spate, entități în mijloc și fațete/impacturi în față. Se folosesc ordine de desenare și măști locale, nu un volum 3D.
6. Navele și tunurile pot fi vectori cu fețe desenate sau sprite-uri cu direcții pregătite. Pentru un aspect metalic foarte apropiat planșelor, siluetele se pregătesc separat pe direcții; simpla rotire a unui decupaj oblic nu produce un unghi nou corect.
7. Lumina și bevel-ul stabile se pregătesc în activ. La runtime animăm poziția, unghiul în plan, scala, opacitatea, traseul luminos și câteva noduri.

Se poate păstra foarte fidel aspectul unei încadrări fixe folosind activele potrivite. Planșele actuale sunt imagini compozite: încă trebuie create masterele separate, transparențele, punctele de pivot și direcțiile necesare. Nu există o conversie automată a PNG-ului într-un tun articulat.

## Hartă la 100% și focus

La zoomul normal harta rămâne vie: orbită lentă simplificată, puls discret al nodurilor, schimbarea direcției tunurilor active și nave pe culoarele ordinului. Toate sistemele pot avea astfel de microanimații; densitatea vizuală se adaptează scării, nu se aprind toate efectele simultan.

Focusul este o a doua cameră 2D asupra țintei și surselor sale, din aceeași stare și același timp de animație. Emitentul comenzii îl poate primi automat; apărătorul și spectatorul păstrează harta și pot deschide detaliul fără mutarea forțată a camerei. La închidere se păstrează zoomul, selecția și poziția hărții mari. Pe telefon focusul poate folosi un panou compact, cu revenire imediată.

O animație comună are un identificator și un timp de început; overview și focus îi citesc progresul. Nu există două simulări și nu se calculează combatul în renderer. Ordinele încă private rămân numai la emitent, iar rutele publice apar celorlalți după confirmarea corespunzătoare.

Straturi propuse:
- fundal + fețe și contururi statice;
- baze și noduri comune;
- active mobile și capete de tun;
- Canvas 2D pentru foc, particule și impact;
- etichete/selectare accesibilă;
- interfață HTML pentru inspector, focus și panoul de fragmente.

SVG poate conține propriile grupuri spate/față pentru scuturi; canvasul efectelor nu trebuie să acopere necontrolat HUD-ul.

## Granițe de module propuse

- `visual-state.mjs`: construiește numai starea vizibilă autorizată din frame/view; nu importă date private globale.
- `board-geometry.mjs`: celule, laturi, noduri unice, proiecție, coordonate inverse pentru selecție.
- `scene-assets.mjs`: active și pivoti, variante de direcție, cache, scară și nivel de detaliu.
- `board-renderer.mjs`: scenă persistentă, actualizări pe ID, fără reconstruire la fiecare cadru.
- `scene-timeline.mjs`: evenimente, ceas, anulare, pause/skip, legătura cu FxEngine.
- `focus-view.mjs`: cameră secundară pe aceeași scenă.
- `fragment-collection.mjs`: măști, identități, gain/loss, prezentarea U/K/X.
- `fragment-player.mjs`: chenarul de integrare de deasupra hărții.

Denumirile sunt o propunere, nu fișiere implementate. Backendul, contractele și regulile rămân autoritatea. Schimbarea privește prezentarea și adaptarea datelor deja permise.

## Fragmente: aspect și mecanism

| Familie | Piese | Aspect | Mișcare distinctă |
|---|---:|---|---|
| U / Safe Retreat | 3 | braț stâng, punte inferioară, braț drept; mint | ridicare, aliniere laterală, fixare mecanică |
| K / XKey | 6 | inel hexagonal din șase segmente; violet | traseu arcuit, mică rotație în plan, indexare și impuls pe inel |
| X | 4 | patru brațe diagonale; auriu | revelare prin scanare, convergență diagonală, impuls de lumină pe brațe |

Planșele arată U 0..3, K 0..6 și X 0..4, folosind câte o ordine ilustrativă de acumulare. În joc piesele pot apărea în alte combinații: nu folosim o imagine unică pentru fiecare număr. Folosim fiecare piesă și locașul ei. Familiile admit 8, 64 și 16 măști de prezență.

Măști din vederea autorizată:
```js
const u = (types >>> 10) & 0b111;
const k = types & 0b111111;
const x = (types >>> 6) & 0b1111;
const gained = nextMask & ~previousMask;
const lost = previousMask & ~nextMask;
```

Exemplu verificat: U=011 și U=110 au ambele 2/3, dar diferă U1 și U3. Comparația numai a numărului nu identifică schimbarea. Au fost comparate cele 8192 de combinații ale celor 13 biți cu `progress()`: zero diferențe între numărătoarea pe familie și funcția existentă. Aceasta verifică interpretarea datelor, nu randarea unei interfețe încă neimplementate.

Dacă evenimentul disponibil indică doar refacerea legăturii, nu inventăm locul descoperirii. Folosim o prezentare de tip „piese recuperate”. Pentru găsire se folosește delta confirmată și proveniența cunoscută. Duplicate fără bit nou nu umplu un alt slot. Nu transformăm K duplicat în U în v9. Completarea U nu execută retragerea; completarea X nu proclamă automat câștigătorul.

## Mini-secvența deasupra hărții

Chenarul desenat este un player de scenă 2D în spațiu rezervat, nu un modal care blochează boardul. Exemplul K arată tranziția 5/6→6/6 după confirmare; HUD-ul poate afișa deja starea confirmată în timp ce secvența explică schimbarea.

Ritm propus, încă nemăsurat:
- 0–0,6 s: evidențierea sursei cunoscute și revelarea piesei;
- 0,6–1,5 s: deplasare și aliniere specifice familiei;
- 1,5–2,1 s: fixare și puls;
- 2,1–2,7 s: rezultat vizual stabil, apoi închidere/pliere.

Pentru mai multe piese se folosește o coadă compactă, cu skip și actualizare imediată a datelor reale. În reduced motion se arată starea finală și o evidențiere scurtă a locașului. Schimbarea contului, meciului sau perspectivei anulează evenimentele vechi. O cheie de deduplicare include meci, perspectivă, step, familie și bit. Reîncărcarea nu reface automat sărbătorirea vechilor fragmente.

## Performanță și limite

Recomand cache pentru active repetitive, desenarea separată a fondului și a obiectelor mobile, evitarea blur-urilor mari și DPR limitat pe dispozitive slabe. MDN recomandă cache/offscreen pentru desenări repetate, straturi separate și evitarea `shadowBlur` costisitor. [Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)

O hartă cu animație ambientală continuă are cost continuu: nu poate avea simultan „totul se mișcă” și „zero CPU în idle”. Bucla se poate opri când pagina este ascunsă sau când efectele și ambientul sunt oprite. Trebuie respectat reduced motion. [requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame), [Page Visibility](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)

Ținte propuse pentru proba următoare: 30 FPS pentru ambient/echipamente modeste, 60 FPS pentru focus unde dispozitivul permite; nu sunt rezultate măsurate. Proba trebuie să includă harta de 97 sisteme, toate tunurile unice relevante, șase culoare, overview+focus și inserarea unui fragment. Măsurăm frame time, long tasks, memorie, răspunsul selecției și alinierea straturilor, inclusiv într-un browser configurat pentru randare software dacă aceasta este condiția de acceptare.

## Integrare în pași verificabili

1. Extragem geometria și nodurile comune fără schimbarea regulilor; verificăm Defence pe toate hărțile.
2. Creăm o scenă persistentă pentru șapte celule de probă cu un set mic de active separate; verificăm relief, zoom și selecție.
3. Adăugăm un singur eveniment de atac sincronizat între overview și focus; apoi extindem la 1–6 surse.
4. Integrăm măștile U/K/X și panoul, inclusiv sloturi neconsecutive, schimbare 2/3→2/3, pierdere/restabilire link, duplicate și anularea evenimentelor.
5. Verificăm cele șapte hărți, mobile, tastatură, reduced motion, permisiunile per perspectivă și browserul fără accelerare.
6. După măsurători alegem dacă un strat SVG dens merită mutat în Canvas. Nu introducem anticipat alt framework.

## Livrare și ce nu a fost verificat

Patru PNG-uri finale: `01-u-fragment.png`, `02-k-fragment.png`, `03-x-fragment.png`, `04-fragment-ui.png`. Prompturile și revizia sunt în `generation.json`.

Verificat: surse locale, documentație primară web, forme/counturi din planșe și interpretarea celor 13 biți. Nu am măsurat FPS, consum GPU/CPU, telefon fizic sau randarea noilor active în browser; nu am implementat rendererul ori secvențele. Nu s-au modificat fișierele din ranked, contracte sau deployment.
