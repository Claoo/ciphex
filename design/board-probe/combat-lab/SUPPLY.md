# Nave detaliate, transfer și reinforcement

Mostră locală: `http://127.0.0.1:8799/design/board-probe/combat-lab/supply.html`.
Navele detaliate sunt folosite și în confruntarea existentă din `index.html`. Traiectoriile, interceptările, bombardamentul scutului și regulile luptei sunt păstrate; dimensiunile simbolurilor sunt ajustate ușor pentru lizibilitate.

## Active și straturi

- `../material-lab/assets/ships/frigate.png`: corp metalic al navei de atac/deplasare.
- `../material-lab/assets/ships/interceptor.png`: corp cu aripi curbate pentru apărare.
- `../material-lab/assets/ships/generation.json`: prompturile exacte, referința tunului și proveniența built-in ImageGen, cu transparența originală păstrată.
- `ships.mjs`: aceeași funcție de compoziție pentru luptă și aprovizionare. Imaginea corpului, marcajele de echipă, propulsia și flash-ul armelor sunt straturi independente. Focul este oprit la transfer/reinforcement.

Acestea sunt roluri vizuale, nu clase noi de unități. Două nave simbolice pe sursă la transfer; numărul, viteza și durata nu depind de cantitățile private. La scara hărții se disting siluetele; detaliile fine se citesc în focus și în galeria mărită. Tehnologie: PNG în SVG, transformări native și requestAnimationFrame. Fără WebGL, motor 3D sau setări speciale ale browserului; browserul poate folosi accelerarea hardware implicită.

## Reguli verificate în codul existent

`ranked/public/rules.mjs::validate`, `RankBoardV9.validate` și `RankCombatV9.resolveV9`:

- Transfer: între sisteme proprii, din 1–6 vecini distincți ai destinației. Fiecare contribuție este un întreg pozitiv și lasă minimum 1 în sursă.
- Capacitate comună: soldul inițial al destinației + suma contribuțiilor ≤ 10. Exemplul inițial: 4 + șase contribuții de 1 = 10. Creșterea oricăreia la 2 blochează confirmarea, chiar dacă sursa poate plăti.
- Reinforcement: sursa specială 255 / Fleet Reserve, cantitate ≤ rezervă, aceeași capacitate de 10, plus Link to Capital în V9. Nu este transfer de la un vecin. Intrarea de sus este convenție vizuală; nu introduce mecanici noi.
- Transferul și reinforcement-ul nu schimbă proprietarul, vecinătățile sau Defence. Nu activează tunurile și nu lovesc scutul.

## Perspective și lifecycle

`supply-model.mjs` folosește validatorul real, apoi produce un payload separat pentru fiecare perspectivă. Autorul primește contribuții, total, solduri inițiale și previzionate. Ceilalți primesc numai sursele și destinația ordinului trimis; draftul este privat. La publicarea rezultatului, soldurile confirmate sunt afișate doar autorului. Planul public nu conține cantități.

`supply-view.mjs` compune harta existentă și traseele de sosire. `supplyPlan` și `supplyMotion` primesc numai geometrie publică. Flotele converg și așteaptă înainte de integrare; nu repetă la nesfârșit o sosire care ar sugera acumulare. În pending, propulsia pulsează, iar cantitățile confirmate rămân vizibile. Rezultatul este publicat explicit din controlul laboratorului, niciodată dedus din trecerea timpului.

`supply-app.mjs` ține separat draftul de copia confirmată. Limitele individuale ale inputurilor țin cont de locul ocupat de celelalte contribuții; validatorul verifică suma completă și blochează inclusiv valori introduse manual peste limită. Sunt disponibile pauză, scrubbing, focus, schimbarea perspectivei și reduced motion.

## Limite și integrare

Datele sunt fixture local, nu stare din rețea și nu se trimite nicio tranzacție. Pentru integrarea live sunt necesare adaptorul de date autorizate, evenimentele reale de rezultat/rejectare și păstrarea stării după reconectare. O respingere reală trebuie să lase soldurile neschimbate; această mostră are doar rezultatul valid simulat. Nu este un benchmark pe o hartă completă.

Activele noi rămân variante candidate ale activelor CDTD existente de flotă; exportul compilat nu a fost modificat. Producția și contractele nu au fost modificate de această iterație.

## Verificare

`node --test design/board-probe/combat-lab/supply.test.mjs design/board-probe/combat-lab/combat.test.mjs design/board-probe/presentation.test.mjs`

18 teste: capacitate agregată și limite la sursă, reinforcement/rezervă/link, copia confirmată, absența cifrelor din payload-ul public, egalitatea mișcărilor între perspective și independența de cantități, plus testele existente de luptă și geometrie.

Verificări în browser: încărcarea ambelor PNG-uri, blocarea la 11/10, șase direcții la 10/10, ascunderea cifrelor pentru ceilalți, actualizarea după confirmare, reinforcement și navele detaliate în focus-ul luptei. Capturi în `../evidence/ships-detailed.jpg`, `transfer-six-owner.jpg`, `transfer-six-others.jpg`, `reinforcement-owner.jpg`, `battle-detailed-ships.jpg`.
