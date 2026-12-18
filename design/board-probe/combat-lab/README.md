# Attack & Stars — confruntare comună, cifre private

18 decembrie 2026. [Deschide planșa și ordinul](http://127.0.0.1:8799/design/board-probe/combat-lab/#battle).
Prototip local; fără wallet, API de joc sau tranzacții. Server: `python -B design/board-probe/serve.py --port 8799`.

## Comportament

1. Pagina începe cu ordinul netrimis. În dreapta atacatorul ajustează contribuțiile F1–F6. Totalul și etichetele de pe flote se actualizează imediat. Rândurile arată soldul inițial și partea nealocată, nu promit un sold după luptă.
2. Confirmă atacul păstrează o copie a ordinului și blochează contribuțiile. Toate perspectivele văd apoi aceleași nave, direcții, tunuri, raze, bombe și impacturi. Numărul navelor simbolice, vitezele și ritmul focului nu depind de puterea privată.
3. Pe timpul calculului rămân vizibile totalul și toate contribuțiile confirmate ale atacatorului. Animația continuă fără a inventa un rezultat după un interval fix. Publică rezultatul simulat reprezintă, în laborator, sosirea evenimentului autoritativ.
4. Vezi confruntarea și Vezi rezultatul sunt scurtături de laborator. Ordin nou revine la editare. Focus țintă mărește confruntarea. Pauza, sliderul și capitolele permit verificarea cadrelor statice.
5. Simbolul și cifra apărării sunt la apexul scutului, unde se unesc pilonii; nu sub stea. Aceeași rețetă este folosită de Material Lab. Zero păstrează doar indicatorul informativ, fără geometrie de scut.
6. Aspectul natural este implicit. Comutatorul Natural / Culoare jucător este lângă planșă și în galeria de stele. Piticele sunt reduse, stelele obișnuite sunt medii, giganta rămâne mare. Fiecare jucător are și un simbol distinct pe inelul colorat. Dimensiunile sunt convenții de lizibilitate, nu raporturi fizice.

## Vizibilitate

| Rol | Confruntarea după trimitere | Cifre afișate |
| --- | --- | --- |
| Atacator | Toate flotele, direcțiile și efectele | Totalul și contribuția fiecărei flote proprii; apărarea publică |
| Apărător | Exact aceeași animație | Puterea flotei proprii; apărarea publică |
| Observator | Exact aceeași animație | Numai apărarea publică |

Înainte de trimitere, traseele planificate apar numai atacatorului. Browserul laboratorului conține toate fixture-urile ca să poată demonstra rolurile în paralel. Aceasta nu este o frontieră de securitate pentru producție: integrarea trebuie să furnizeze direct modelul autorizat, fără cifrele adverse. În schimb, direcțiile ordinului trimis fac parte din planul public (`Plan.sources` în contract și `visibleOrder` în UI).

## Lupta

Flotele atacatoare se apropie pe axele sistemelor sursă. Interceptoarele apărătorului le întâmpină pe culoare, cu manevre scurte și foc în ambele sensuri, fără patrulare circulară. Tunurile comune există o singură dată pe nod; capul orientat, reculul, flash-ul și raza sunt straturi independente.

Bombele urmează o curbă până la puncte calculate pe panourile existente. Unda locală este decupată cu clipPath pe panoul lovit, care se luminează temporar. La un singur pilon lovitura este pe arcul existent; la apărare zero nu există bombe/impacturi de scut, dar confruntarea flotelor continuă. Scutul exprimă protecția totală: efectele nu introduc blindaj direcțional, breșe, puncte de viață sau distrugeri de noduri în reguli.

La victorie se schimbă proprietarul, se recalculează contribuțiile publice și identitatea/scutul vechi se estompează. La înfrângere proprietarul rămâne, iar flotele atacatoare se retrag vizual. Sprite-urile sunt simboluri, nu o contabilizare a pierderilor sau a supraviețuitorilor. Cifrele ordinului încheiat rămân marcate ca atare, fără a fi prezentate ca noile solduri.

## Reguli verificate în proiect

- `ranked/public/rules.mjs::validate`: totalul este suma părților, sursele trebuie să fie vecine și proprii, iar fiecare contribuție este strict mai mică decât soldul sursei.
- `ranked/public/rules.mjs::defence`: protecția rezultă din vecinătăți. Pentru cele șase configurații consecutive ale laboratorului, apărarea este 4, 3, 2, 1, 0, 0. Selectarea unei contribuții zero elimină acea flotă din ordin, fără a schimba proprietarii sau apărarea.
- `RankCombatV9.resolveV9`: la ținta obișnuită, victoria cere strict `total > targetAttack + defence`. Contractul poate adăuga rezerva la apărarea unei capitale; proba folosește explicit o țintă necapitală (`RankBoardV9.victim`).
- Seturile Victorie / Înfrângere aleg valori de garnizoană pentru demonstrație. Dacă un total este prea mic pentru o victorie chiar și împotriva garnizoanei minime din fixture, UI indică acest lucru și rezultatul rămâne o înfrângere, nu contrazice regula.
- Costurile reale depind de rezultat; din acest motiv panoul numește diferența sold–contribuție «nealocat», nu «sold după luptă».

## Cod

- `model.mjs`: fixture, validatorul existent, copie de ordin confirmat, proiecții pe rol cu cifre strict separate.
- `battle-view.mjs`: `combatPlan` și `motionFrame` consumă numai geometria și comanda comună; rendererul adaugă separat cifrele autorizate. `renderer.mjs` reexportă noul renderer pentru compatibilitate.
- `app.mjs`: stările draft / pending / resolved, timpul vizual independent de publicarea rezultatului, editorul ordinului, schimbarea perspectivei, pauza și oprirea RAF în tab ascuns.
- `../material-lab/vault.mjs`: geometria scutului și indicatorul comun de apărare.
- `../material-lab/stars.mjs`: cele opt imagini, scala de prezentare, simbolul jucătorului și tratamentul cromatic opțional. PNG-urile originale nu au fost modificate; compoziția este SVG nativ.

Se folosesc HTML, SVG, PNG și requestAnimationFrame cu setările obișnuite ale browserului, fără motor 3D sau WebGL. Nu există un benchmark pe harta completă sau pe telefoane. Pentru integrarea live sunt încă necesare adaptorul de date autorizate, lifecycle-ul ordinului și validarea pe evenimentele reale. Starea de joc nu trebuie blocată de animații.

Noile rețete stelare sunt candidate pentru activul CDTD existent `asset:system`; nu au fost introduse în exportul/catalogul CDTD compilat. Geometria și activele comune păstrează modulele deja validate. Proveniența celor opt PNG-uri generate anterior cu built-in ImageGen și prompturile exacte sunt în `../material-lab/assets/stars/generation.json`.

## Verificare

Actualizare 18 decembrie 2026: varianta alb-albastră B de la indexul 4 este înlocuită vizual cu o stea Be cu disc de gaz, pentru o siluetă diferită de steaua albă A. Celelalte șapte variante rămân identice. `star-pair.html` compară cele două active mari și la scara componentei de hartă, în ambele moduri cromatice. PNG-ul vechi `blue-b.png` este păstrat; activul nou și promptul exact sunt în `../material-lab/assets/stars/be-disc.png` și `generation-be-disc.json`. Discul este o ilustrație cu luminozitate accentuată, separată de inelul de identificare al jucătorului. Referință: [CHARA — Be stars](https://chara.gsu.edu/science-highlights/be-stars).

`node --test design/board-probe/combat-lab/combat.test.mjs design/board-probe/presentation.test.mjs`

13 teste trecute: reguli pentru 1–6 surse, suma și păstrarea ordinului confirmat, draft privat, comanda comună după confirmare, egalitatea mișcărilor și a efectelor între roluri, absența influenței puterilor private asupra animației, rezultat nepublicat pe perioada pending, impacturi numai pe scut existent, plus testele anterioare de topologie/reguli/catalog.

Galeriile și capturile vechi reprezintă iterația precedentă. Capturile noi ale acestei versiuni au prefixul `../evidence/battle-v2-`.

Surse astronomice pentru ilustrațiile existente: [NASA — tipuri de stele](https://science.nasa.gov/universe/stars/types/), [NASA — clase spectrale](https://science.nasa.gov/exoplanets/stars/). Culoarea de jucător, textura detaliată, raporturile de mărime și fasciculele pulsarului sunt stilizări, nu observații astronomice literale.
