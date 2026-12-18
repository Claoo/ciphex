# Attack — planșe statice v4

Data: 18 decembrie 2026. Stare: Neevaluată de utilizator. Generare: ImageGen integrat, după fluxul aeVea Studio. Nu s-au produs video sau animații.

## Planșe

| Fișier | Scop |
|---|---|
| 01-attack-observer.png | Observator live: trei surse publice, Defence 2, fără forțe private |
| 02-attack-attacker.png | Același moment: propriul ordin ilustrativ A=3, B=4, C=2, total 9 |
| 03-attack-defender.png | Același moment: propria garnizoană ilustrativă 5 |
| 04-attack-directions.png | Exemple valide cu 1–6 surse consecutive; celelalte laturi protejate |
| 05-attack-defence3.png | Două surse consecutive, Defence 3; detalii de impact, tun comun și interceptor |
| 06-attack-motion.png | Elemente distincte și mișcări propuse, desenate în poziții succesive |

## Reguli păstrate

Un tun reprezintă un singur colț protejat; obiectul geometric comun este desenat o singură dată. Contribuie la toate sistemele eligibile incidente. Nu există tun pe nodul de proprietate mixtă. În planșele detaliate contează numai tunurile țintei; mașinăriile periferice sunt simplificate.

Trei surse atacante impun Defence ≤2. Două surse permit cel mult 3. Șase surse impun 0. Tabelul din planșa 04 arată maximele pentru surse consecutive, nu o regulă care ar face Defence să depindă exclusiv de câte surse trimit nave. Vecinii ostili care nu participă pot reduce suplimentar apărarea.

Navele apărătoare reprezintă lupta garnizoanei, nu punctele Defence. Pot apărea la Defence 0, când lipsesc scutul și tunurile țintei. Se folosește un reprezentant decorativ pe culoar activ în aceste desene; numărul, dimensiunea, frecvența focului și efectele nu codifică o valoare secretă.

Defence nu este viață consumabilă: o lovitură produce doar un puls local. Nu se decrementează cifra la fiecare impact și nu se inventează pierderi sau probabilități de victorie.

## Fișa scenei comune

Camera: ortografică ușor înclinată; orientare stabilă în toate cele trei roluri. Fără rotire automată care ar schimba direcțiile hărții. Coral desemnează aceeași facțiune atacantă în cele trei imagini, cyan aceeași facțiune apărătoare; în joc se folosesc culorile reale ale jucătorilor.

Decor: hexagoane metalice, sisteme solare, rețea de scut, noduri comune. Fără asteroizi sau text Encrypted. Personaje: niciun personaj uman. Dialog: absent. Sunet: nelivrat, în afara cererii.

Acțiune: fiecare sursă reală trimite un reprezentant de navă de-a lungul propriei laturi de intrare; interceptorul țintei îi întâmpină direcția; focul navelor și al tunurilor are origini și ținte separate. Rețeaua scutului pulsează la contact.

## Elemente reutilizabile și animații propuse

| Element | Părți separate | Mișcare | Limită |
|---|---|---|---|
| Navă atacantă | corp, arme, motoare, dâră, flash | deplasare pe traiectorie, orientare după tangentă, înclinare ușoară | aceeași siluetă și scară în toate rolurile |
| Interceptor | corp delta, arme, motoare, dâră | viraj scurt către culoarul de intrare, contraatac | rămâne local țintei; nu simulează un ordin nou din vecinii aliați |
| Tun comun | bază, cap, țevi, flash | bază fixă, cap orientabil, recul axial scurt | un singur cap nu țintește simultan două direcții; alternează ținta între salve |
| Alimentare | emițător pe bază, raze spre noduri | puls discret independent de orientarea armei | nu pornește din țevile care trag |
| Proiectil | flash, segment luminos, impact | muzzle → impact; culoare de facțiune | traiectorii concrete, fără fascicule lansate din spatele armei |
| Scut | noduri, muchii, fațete, unde locale | contact → undă locală → revenire | cifra Defence rămâne fixă până la o schimbare reală de stare |
| HUD | rol, valori permise, status | actualizare din view autorizat | valori numerice doar dacă există în vederea disponibilă |

Stare active: există referințe raster pentru siluete, poziții și efecte. Lipsesc încă piesele separate, unghiurile complete, geometria/rigul și animațiile implementate. Ghost-urile din planșa 06 sunt poziții succesive ale aceluiași obiect.

## Ritm propus pentru implementarea ulterioară

- 0–1,2 s: apropiere; mic decalaj între culoare determinat de indexul direcției, niciodată de forța ascunsă.
- 1,2–2,6 s: interceptare, salve scurte, orientarea tunurilor și impact local.
- Puls de impact: aproximativ 0,15 s creștere și 0,35 s stingere; valori propuse, încă nemăsurate.
- După secvența scurtă: stare discretă de așteptare dacă rezultatul nu a sosit. Nu se repetă distrugeri și nu se sugerează progres numeric.
- Rezultatul confirmat întrerupe așteptarea și declanșează scena corespunzătoare. Capturarea, schimbarea proprietarului și reconfigurarea tunurilor nu sunt anticipate vizual.
- Reduced motion: trasee și flash-uri statice scurte, fără viraje sau cameră mobilă.

## Date și verificare

Surse inspectate: `ranked/public/rules.mjs`, `ranked/public/game.mjs` și `ranked/server.mjs`.

Au fost enumerate cele 63 de măști ne-goale ale laturilor atacante; maximele calculate sunt 4,3,2,1,0,0. Ordinul ilustrativ din trei surse a trecut `validate()`; configurația cu două surse a returnat Defence 3. Nu s-au rulat suitele aplicației, fiindcă nu s-a modificat codul ei.

Atacatorul vede sumele propriului draft când acesta există și corespunde ordinului. Apărătorul vede propria balanță. Observatorul live primește doar traseul public după confirmarea ordinului. Replay-ul de după finalizarea meciului poate avea alte drepturi; nu este confundat cu observatorul live.

Prompturile, proveniența și revizia sunt în `generation.json`.
