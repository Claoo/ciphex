# Interfața locală cipheX

Interfață navigabilă pentru backendul din `../local-contracts`, cu contractele Solidity executate pe EVM Hardhat 31337 și FHE mock. Un utilizator controlează locul 0; celelalte locuri sunt NPC-uri. Nu utilizează MetaMask, bani reali sau RPC extern.

Din rădăcina proiectului:

```powershell
node design/local-contracts/start.cjs 8820
```

Deschide http://127.0.0.1:8820/. Nu porni încă un proces dacă portul este deja ocupat de acest server.

1. Creează lobby; alege harta și modul. Costul fictiv este afișat înainte de confirmare.
2. „Creează, plătește și pornește local” execută checkout-ul și configurarea contractelor.
3. Selectează un sistem pentru focus automat. Rotița controlează zoom-ul; drag deplasează harta. Comută între 2D și Board.
4. Configurează atac, transfer sau reinforcement în panoul din dreapta; verifică totalul și contribuțiile înainte de confirmare. Sunt disponibile și pas/retragere.
5. „Mutare automată de test” execută o tură; autoplay poate fi oprit după tranzacția curentă.
6. La final sunt afișate rezultatele și decontarea. Watch replay începe la mutarea 0; Play/Pause, seek, .5×–10×, filtre și perspective autorizate.

Refresh păstrează partida cât timp serverul rulează. Restartul resetează blockchainul și partidele neîncheiate; arhivele partidelor complete rămân disponibile.

U/K/X au 13 piese distincte. Conform ultimei decizii a utilizatorului, colecția se completează în bara de jos și într-un chenar animat deasupra hărții, independent de zoom. Datele necunoscute nu sunt convertite în zero.

## Verificat în browser, 18 decembrie 2026

- Gemini: atac manual A5→A4 cu 9 unități, captură și U/K reflectate, adversar cu valori ascunse, refresh, autoplay, rezultate după 37 mutări / 89 tranzacții; conservare 83 tokenuri fictive.
- Watch replay: început la 0, Play la 10×, schimbarea perspectivei și filtrelor fără oprire/reset.
- Octans: creare și checkout de 349 tokenuri, start cu 8 locuri / 97 celule, 2D/Board, culori de jucător, focus 350%, wheel 275%, oprire autoplay după tura curentă.
- Retragere umană în Octans: NPC-urile continuă; polling-ul ajunge la rezultate după 177 mutări / 385 tranzacții; conservare 349 tokenuri.
- Eliminarea overlay-ului de fragmente verificată în DOM după reload. Bara de colecții rămâne prezentă.
- Fără erori sau avertismente în consola browserului în aceste probe.

Verificări locale:

```powershell
node --test design/local-app/ui-model.test.mjs
```

Patru teste: geometria tuturor celor șapte hărți, apărare și identitate neutră; toate măștile U/K/X; tranziții cunoscute/necunoscute și identitatea pieselor. Testele pentru delte sunt utilitare; nu implică existența unei animații mari în UI.

## Limite explicite

Aceasta este interfața locală de test, separată de montarea rendererului în aplicația de producție. Harta folosește proprietarii și valorile autorizate din contractele locale, nu `overviewModel()` sintetic. Scuturile, stelele, capitalele și hangarele reutilizează rendererul vizual existent.

Atacul, transferul, reinforcement-ul și apărarea exterioară a hangarului sunt conectate la cadrele autorizate în acest frontend. Intro/outro cinematice și catalogul CDTD comun recompilat rămân de integrat. Starea de așteptare este un indicator de tranzacție reală; nu inventează rezultatul. Nu este încă validată experiența multiplayer cu wallet-uri reale sau performanța FHE pe rețea.

## Actualizare UI — 18 decembrie 2026

Interfața vizibilă este acum în engleză. Sursele de flotă au rânduri individuale cu − / valoare / + / × zero / ✓ maxim; maximul pentru transfer ține cont de capacitatea comună a destinației. Panoul financiar și jucătorii sunt deasupra hărții. Istoricul este prezent și în live (read-only + Return to live), și în replay.

Selectarea în istoricul local păstrează elementele DOM ale listei. Verificat în browser: scrollTop 2361 înainte și după click; schimbarea frame-ului și Return to live funcționează, Play continuă la schimbarea filtrelor/perspectivei. Console fără erori. Nu s-au trimis ordine în aceste probe de UI.

Patch minimal și în `ranked/public/game.mjs`: păstrează scrollTop/scrollLeft și focusul fără scroll când lista este reconstruită. Testele execută funcția render reală pentru live și replay; nu s-a publicat schimbarea în producție.

```powershell
node --test design/local-app/ui-model.test.mjs design/local-app/history-scroll.test.mjs
```

Rezultat: 7 PASS. Funcțiile comenzilor, contractele și interfețele ciphex:state/replay/intents rămân neschimbate.

## Actualizare animații — 18 decembrie 2026

Ultima cerință restabilește chenarul de fragmente. `fragment-overlay.mjs` folosește un element DOM peste hartă, separat de viewBox; `world-effects.mjs` folosește SVG-ul hărții, aceleași nave PNG, geometrie de scut și CombatView ca laboratorul hangarului. Sunt vizibile și nave simbolice staționare, cu motoare și stele animate discret. Nu se codează cantități în numărul sprite-urilor.

Ordinele manuale pornesc animația pending; rezultatul este folosit doar după API. Cadrele confirmate (inclusiv NPC-uri) sunt prezentate în ordine, apoi comenzile sunt reactivate. Transfer/reinforce nu folosesc focuri. În replay, luptele urmează ceasul vizual și fragmentele autorizate au evenimente distincte; seek și schimbarea perspectivei nu inventează descoperiri.

Probe browser: atac live A5→A4, 3 sprite-uri atacatoare/2 defensive, U1/K1 confirmate; reinforcement din hangar cu 2 nave și zero fascicule de atac; replay transfer #36 și atac respins #17. Fără erori/avertismente în consolă. Chenarul a rămas 330×210 px la zoom 220% și 286%, și nu este descendent SVG. Testele geometrice verifică ieșirile hangarului pe toate cele șapte hărți, fără trecere în interiorul conturului, și confidențialitatea evenimentelor de fragmente.

Oprirea/pauza, seek, schimbarea perspectivei și trecerea în 2D curăță efectele tranzitorii; reduced motion dezactivează mișcarea. Aceste verificări nu reprezintă un benchmark FPS sau o validare criptografică pe rețea.

## No link și pierderea contribuției fragmentelor

Comparație read-only: http://127.0.0.1:8820/design/local-app/link-status.html . Folosește arhiva reală Gemini `6c9fe873-558b-4ad9-a2ee-8899d031a33e`, cadrele 18→19, perspectiva P1. C3 este capturat, D3 rămâne propriu dar deconectat; colecția pierde U3/K4/X1 (U3→2, K3→2, X2→1).

Markerul compact de lanț rupt și fragmentele inactive apar pe hartă; inspectorul explică NO LINK TO CAPITAL și indisponibilitatea reinforcement-ului. Nu este diminuată artificial apărarea și nu sunt eliminate navele locale. Pierderea pieselor folosește un chenar ambra cu ieșire/fade, lăsând locașurile exacte goale. Formularea este „Fragment unavailable”, nu distrugere.

Evenimentele sunt derivate din măști autorizate înainte/după. Observer-ul complet poate vedea atât câștigurile actorului, cât și pierderile victimei. Perspectiva publică, valorile necunoscute și seek nu produc evenimente private. La reconectare, contribuțiile redobândite folosesc animația de integrare existentă.

Verificat în browser în pagina comparativă și în replay-ul real, la mutarea 19: marker, inspector NO LINK și U3→2; console fără erori. 13 teste locale PASS, inclusiv 3 cazuri noi pentru conexiune, identitatea pieselor pierdute și privacy. Pagina comparativă nu emite comenzi și nu schimbă partida.


## Ecran pătrat și Recent moves

La 18 decembrie 2026, harta este un viewport 1:1, încadrat după înălțimea ferestrei. La 1280×720, proba browser arată hartă 500×500 și bara U/K/X în zona vizibilă. Finances și tranzacțiile sunt pliabile în sidebar; nu mai există player-strip sau transportul istoricului live. Selectează o mutare în Match History, apoi Return to live pentru a comanda. Controalele replay-ului complet sunt în sidebar.

Recent moves arată mutările publice de după ultima mutare proprie, automat la tura proprie și la revenirea în fereastră sau manual din buton. Sursele și țintele sunt evidențiate timp de 6 secunde. Rezumatul folosește o vedere de ansamblu temporară și restaurează zoom/pan la final; orice intervenție pe hartă oprește rezumatul. Pass/withdraw apar în listă fără a inventa un hexagon țintă. Sunt excluse rezervorul 255 și cantitățile private. Replay/history inspect nu declanșează automat rezumate live.

Etichetele sistemelor, simbolurile și valorile flotei/apărării sunt mărite și separate de stele. Filtrele și datele necunoscute rămân respectate.

Validare: 40 PASS cu `node --test design/local-app/*.test.mjs design/board-probe/combat-lab/*.test.mjs`. În browser, partida locală de test Crux bee22f8c-bcb7-415a-9588-182862be8241: o tură automată de test + NPC a produs recapitularea mutărilor #3–5 și 6 hexagoane evidențiate, fără comenzi pe partidele existente ale utilizatorului. Butonul manual și restaurarea exactă viewBox după expirare au fost verificate; history inspect/Return to live și replay 10× cu schimbare de perspectivă/filtru funcționează, fără erori console. Gate-ul pentru vizibilitate/focus și ture noi este testat separat. Testarea folosește contracte locale/FHE mock și tokenuri fictive.
