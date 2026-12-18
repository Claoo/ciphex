# Finalizarea graficii cipheX — plan comun

Actualizat: 18 decembrie 2026. Companion al `rounds-cdtd-unified-implementation-plan.md`; deciziile vizuale din `MEMORY.md` prevalează. Acest document definește livrabile locale, nu anunță integrarea sau deploymentul drept finalizate.

Planul curent pentru integrare, navigare nouă, tutorial și publicare este [online-release-plan.md](online-release-plan.md). Graficile locale includ acum și layout pătrat, recapitulare automată/manuală, conturul grupului legat de capitală și valori/etichete mărite. Montarea în clientul online rămâne de făcut.

## Actualizare locală — 18 decembrie 2026

`design/local-app` este acum conectat la contractele locale prin `design/local-contracts`, cu create→checkout→meci interactiv→rezultate→replay verificate în browser pe Gemini și Octans. Detaliile și limitele sunt în `design/local-app/README.md`. Aceasta nu înseamnă montarea rendererului în `ranked/public/game.mjs`.

**Ultima decizie a utilizatorului:** restabilim animația de integrare a fragmentelor într-un chenar DOM peste hartă, independent de zoom. Bara U/K/X se completează în paralel. Toate cele 13 piese și măștile autorizate sunt implementate; hydration/seek rămân silent. Navele și luptele/transferul/reinforcement-ul sunt integrate în SVG și urmează zoom-ul hărții, cu scutul detaliat din laboratorul hangarului. Nu se inventează tipuri sau cantități pentru valori necunoscute.

Tabelul de mai jos descrie loturile de integrare în produs; situația anterioară a probelor este păstrată pentru context. Coregrafia atac/transfer/reinforcement și apărarea exterioară a hangarului sunt acum conectate local. Rămân montarea în produs, intro/outro, CDTD comun și profilarea.

## Stare și responsabilități

| Lot | Stare | Responsabil / rezultat |
|---|---|---|
| G0 — navigare | Implementat în overview; click/Enter, wheel și reset verificate în browser | Chat principal: focus automat, wheel la cursor, drag, reset, reduced motion |
| G1 — contract date și host | Extensii backend livrate și prezență verificată în cod; conectarea rendererului rămâne de făcut | Side chat: business/adaptor/autorizare/host în game.mjs. Principal: consumator presentation |
| G2 — fragmente complete | Implementate local: toate măștile U/K/X, câștig/pierdere, HUD și chenar independent de zoom | Principal: integrarea aceleiași implementări în produs |
| G3 — renderer comun | Probe vizuale validate; portarea și eliminarea duplicării rămân de făcut | Principal: toate cele 7 topologii, 2D/Board/focus, CDTD, straturi persistente |
| G4 — operații și replay | Legate local la contracte Solidity/FHE mock, cu verificări browser; integrarea în Ranked online rămâne | Principal + side chat, pe schema de mai jos |
| G5 — intro/outro și polish | Planificat | Principal: scene native 2D comandate de starea reală de configurare/decontare |
| G6 — integrare și profilare | Planificat | Testare locală comună, regresie și raport de performanță măsurat |

Chatul principal deține `ranked/public/presentation/**`, `design/board-probe/**`, activele, CSS-ul și compilatorul CDTD. Side chatul deține backendul/business logic, inclusiv `server.mjs`, `rooms.mjs`, `directory.mjs`, `game.mjs`, `openings.mjs`, `tactics.mjs`, `profiles.mjs`, `replay.mjs`. Principalul nu modifică aceste fișiere comune. Nu lansăm agenți suplimentari pentru acest plan. Actualizările de progres vor indica lotul, ce este verificat și dependența următoare.

## G0 — camera și selecția

În `combat-lab/overview-app.mjs`, selectarea prin click sau tastatură păstrează inspectorul și centrează automat sistemul. Tranziția durează 280 ms; reduced motion aplică poziția direct. Zoomul manual mai mare este păstrat. Gemini focalizează la minimum 220%, Octans la minimum 350%; limita curentă este 400%.

Wheel face zoom în jurul punctului de sub cursor, fără a derula pagina când cursorul este pe hartă. Normalizează delta pentru mouse și trackpad. Ctrl+wheel rămâne browserului. Drag mută harta fără a selecta accidental la eliberare. Încadrează revine la 100%. Acestea sunt gesturi de cameră; nu modifică ordinul și nu opresc replay-ul. Schimbarea hărții resetează camera, schimbarea 2D/Board o păstrează.

Acceptare: selectare automată pe ambele hărți, wheel în ambele sensuri, ancoră stabilă la cursor, drag fără click accidental, reset, tastatură, reduced motion, lipsa unui salt după tab ascuns. Funcțiile pure sunt în `overview-camera.mjs`; comportamentul se transferă ulterior în controllerul comun.

Verificare efectuată: Octans click G6 →350%; wheel out →275%, wheel in →350%; Gemini Enter A5 →220%; Încadrează →100%; fără erori de consolă. Patru teste pure trecute pentru camera și topologiile overview. Reduced motion și întreruperea animației la tab ascuns sunt implementate, dar nu au fost testate prin schimbarea setărilor sistemului în această verificare.

## G1 — contractul de integrare convenit cu side chatul

Side chatul oferă `projectReplay(game,map,index,{perspective,filters})` și evenimentul `ciphex:replay` cu proiecția autorizată plus `clock {position,speed,playing}` și filtre. `position` este în mutări; 1 mutare durează 1,2 s la 1×. Rendererul nu își creează un al doilea ceas de replay.

Proiecția include `context {matchId,rulesetId,index,perspective}`, `owners`, `units[]`, `fragments[]`, `reserve`, `capabilities`, `event {id,seat,kind,target,sources,result,confirmed}`. Valorile necunoscute rămân `null`. Topologia și etichetele provin din catalogul comun, fără renumerotare.

Intenții către business logic: `ciphex:intent` cu `{type:'selectSystem',systemId}` sau `{type:'command',kind,target,parts}`. Handlerul side chatului validează și gestionează draftul; simpla intenție nu trimite ordinul. Confirmarea rămâne explicită în fluxul existent.

API-ul rendererului propus: `mount({host,topology,onIntent})`, `update(authorizedView)`, `setClock(clock)`, `setMode(mode)`, `setFilters(filters)`, `destroy()`. Hostul este persistent, în afara înlocuirilor `innerHTML` ale interfeței existente. Side chatul leagă hostul și evenimentele în `game.mjs`; principalul livrează exporturile și contractul de tipuri.

Extensii cerute inițial:

- Colecția proprie autorizată `collectionMasks {U,K,X}` sau `types` echivalent; `fragments[]` pe celule nu este implicit colecția globală.
- Capitala activă, conectivitatea și disponibilitatea efectelor. Rendererul nu deduce arbitrar dreptul la retragere/victorie.
- Delta câștig/pierdere și cauza/proveniența, dacă sunt cunoscute: discovery, reconnect, inheritance. Fără proveniență nu inventăm locul descoperirii.
- Starea live/draft/pending și actualizările live pe aceeași schemă; `ciphex:replay` acoperă în prezent numai replay-ul complet.
- Stările reale provisioning/settlement și semnalele ready/result pentru intro/outro.

Sincronizare ulterioară G1: side chatul a livrat `collectionMasks`, `collectionTypes`, `linked[seat]`, `capitals[{cell,seat,active}]` și `event.collectionChange` numai când ambele colecții sunt cunoscute. Cauza este `inheritance` sau `capture-or-connectivity` când informația nu permite distincția; nu o prezentăm automat ca „fragment descoperit”. `ciphex:state` livrează `{host,topology,state,lifecycle:{stage,ready,complete,result},selection,clock}`. `#presentation-host` este persistent și încă ascuns; rendererul nu este conectat. `ciphex:replay` include `events[]` pentru toate cadrele traversate în Play și `traversal {reason,from,to}`; reason `view` produce coadă goală la hidratare/seek/filtre. Listenerul `ciphex:intent` gestionează selecția și draftul fără trimitere. Prezența acestor câmpuri a fost verificată în cod; testarea integrată grafică rămâne în G2/G4.

La schimbarea meciului/contului/perspectivei golim derivatele private și coada de animații. La seek redesenăm instantaneu cadrul cerut; nu celebrăm toate descoperirile dintre două poziții. La redare continuă consumăm evenimentele în ordine, inclusiv când la 10× sunt traversate mai multe cadre între două actualizări; protocolul trebuie să livreze acele evenimente sau adaptorul să le parcurgă, nu doar ultimul index.

## G2 — grafica fragmentelor este livrabil obligatoriu

Referințe: `design/fragments-and-renderer-v5/01-u-fragment.png`, `02-k-fragment.png`, `03-x-fragment.png`, `04-fragment-ui.png` și `ARCHITECTURE.md`. Nu înlocuim formele validate cu contoare dreptunghiulare: cele din overview sunt temporare.

| Familie | Piese / identitate | Grafică și animație distinctă |
|---|---|---|
| U / Safe Retreat | 3, biți 10–12; mint | Braț stâng, punte, braț drept. Ridicare, aliniere laterală, fixare mecanică |
| K / XKey | 6, biți 0–5; violet | Inel hexagonal segmentat. Intrare pe arc, rotație scurtă, indexare, impuls pe inel |
| X | 4, biți 6–9; auriu | Patru brațe diagonale. Scanare/revelare, convergență diagonală, impuls pe brațe |

Piese separate pe straturi: locaș gol, corp metalic/PNG, contur SVG, mască și highlight; forme vectoriale pentru siluete, traiectorii și texte. Nu facem o singură imagine per număr: trebuie redate toate cele 8/64/16 măști. U=011 și U=110 înseamnă două configurații diferite, chiar dacă ambele au 2/3.

Trei locuri de utilizare, aceeași definiție a piesei:

1. Hartă: simbol compact al fragmentului numai dacă tipul/celula sunt autorizate. Identificatorul A1/B3 rămâne sub stea. Inspectorul explică piesa și proveniența cunoscută.
2. Colecția proprie: U/K/X cu locașuri individuale, goluri vizibile, progres și stare a efectului; în 2D reprezentare statică simplă.
3. Chenar rezervat **deasupra hărții**: piesa nouă intră în locașul ei, cu mișcarea specifică familiei. Nu este modal, nu blochează ordinele. Skip/închidere disponibile; datele autoritative sunt aplicate imediat, nu la sfârșitul efectului.

Reguli: `gained=next & ~previous`, `lost=previous & ~next`, numai cu ambele măști cunoscute și același context. `null→mask` este hidratare/revelare, nu o descoperire nouă. Duplicate fără bit nou nu umplu alt locaș. Moștenirea capitalei este numai K/X (`mask & 1023`), nu U. Reconectarea produce „piese recuperate”, dacă aceasta este cauza confirmată. U complet nu trimite retragere; X complet nu inventează victoria.

Player determinist cu timpi din ceasul comun: revelare → deplasare → inserare → stare stabilă. La 10× se comprimă efectul și se actualizează corect toate piesele; coada nu se acumulează nelimitat. Reduced motion arată starea finală cu highlight scurt. Schimbarea modului în Board nu reia evenimente vechi. Deduplicare pe meci/perspectivă/mutare/familie/bit.

Acceptare: toate măștile, 0→1, 2→3, 5→6, pierdere, schimbare 2/3→2/3, duplicate, moștenire K/X, link rupt/refăcut, necunoscut versus zero, skip, seek, schimbare perspectivă în Play, aceeași stare finală la 1× și 10×. Side chatul raportează reconstrucția istorică integrată local și verificată pe toate cadrele a șapte partide sintetice; acesta este input pentru verificarea integrată, nu validare vizuală deja făcută.

## G3 — active, CDTD și renderer comun

Consolidăm probele într-un singur renderer: hex/fețe laterale, stea, capitală, hangar exterior, tun unic la nod comun, scut modular, nave, fragmente, etichete și efecte. Structurile statice se reconstruiesc numai când se schimbă topologia; actualizările obișnuite schimbă proprietari/măști/transformări. La overview reducem detaliul, la focus reutilizăm aceleași piese.

Ancorele grafice actuale ocupă 2 și 4–31. La 18 decembrie, proba cu validatorul real Studio a acceptat 100–108 fără coliziuni sau puncte de transport rezervate: 38 fișe, 45 relații. Dovezi: `design/board-probe/backend-anchor-evidence.json`. Rezervare de coordonare: 100–106 pentru cele șapte map:* în ordinea Gemini…Octans; 107–108 pentru două ruleset:* ale backendului. Identitățile finale ruleset rămân de primit; manifestul public NU a fost recompilat cu sloturile temporare.

Actualizare: ID-urile finale primite sunt `107 → ruleset:ranked-v9-legacy` și `108 → ruleset:ranked-v9-adaptive-1`. Proba Studio a fost reluată cu aceste ID-uri finale; evidența înlocuiește sloturile temporare. Catalogul backend este `ranked/public/topology-catalog.mjs`. Integrarea în compilatorul și manifestul comun rămâne o operație separată în G3.

Principalul extinde catalogul pentru K/X, navele detaliate, stele, capitală/hangar și animații; verifică hashuri/proveniență, ancore unice și rute cu Studio. Backendul furnizează catalogul său, iar compilatorul unic îl validează înainte de includere. Nu declarăm noile PNG-uri deja compilate în CDTD.

## G4–G6 — închiderea faceliftului

- Atac din 1…6 surse permise: același spectacol pentru perspective, cifre proprii numai; rezultate win/loss exclusiv autoritative; pending nu expiră automat în victorie. Navele hangarului apără în exteriorul hărții, flota capitalei rămâne în hexagon.
- Transfer: surse proprii adiacente, minimum 1 rămas, total destinație ≤10. Reinforcement: rezervă, legătură cu capitala și limita destinației. Preview de total și contribuții înainte de confirmare și până la rezultat.
- Replay de la cadrul inițial, Play/Pause, seek, .5×…10×, filtre/perspectivă în timpul Play; nicio informație privată accesibilă doar prin schimbarea unui checkbox.
- Intro: scenă 2D cu sistemele care se activează cât timp configurarea reală continuă; stările întârziat/eșuat au ieșire clară. Outro: scenă finală cât timp statisticile se calculează; clasamentul apare numai când datele sunt gata. Skip nu anulează operațiile backend.
- Toate cele șapte hărți: aliniere board/focus, capitale în homes, hangare exterioare, etichete sub stele, D0 fără scut, tunuri comune neduplicate. Nu introducem asteroizi sau texte lungi pe hartă.
- Profilare pe Octans cu overview+focus+șase culoare+fragment, în 2D/Board și calitate redusă: frame time, long tasks, memorie și răspunsul selecției. Raportăm măsurători, nu promitem 60 FPS sau CPU-only. Browserul poate accelera intern SVG; fără motor 3D/WebGL/WebGPU în implementare.
- Integrare locală cu renderer activabil/reversibil; comparație cu interfața actuală și regresie legacy. Niciun deployment live în această etapă.

Ordinea concretă: închidem G0 → fixăm extensiile G1 → livrăm G2 în overview ca primă integrare vizuală → consolidăm G3 și conectăm G4 → intro/outro și verificarea G5/G6. Pachetul final include aplicație locală navigabilă, catalog validat, capturi și raport de verificare; nu este „terminat” cât timp overview folosește încă date sintetice.
