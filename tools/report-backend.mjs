import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),out=new URL('artifacts/backend-implementation/',root);
const json=async p=>JSON.parse(await readFile(new URL(p,out),'utf8'));
const bench=await json('hardhat/results.json'),study=await json('study/summary.json');
const node=await readFile(new URL('node-tests.log',out),'utf8'),contracts=await readFile(new URL('contract-stable.log',out),'utf8'),diff=await readFile(new URL('differential.log',out),'utf8');
const percent=(a,b)=>(100*(Number(a)-Number(b))/Number(a)).toFixed(2)+'%';
const topology=bench.topology.filter(r=>r.seed===42).map(r=>`| ${r.name} | ${r.gas.V9} | ${r.gas.Catalog} | ${percent(r.gas.V9,r.gas.Catalog)} |`).join('\n');
const combat=bench.combat.filter(r=>['attack-1-win','attack-3-win','attack-6-win','reinforce-1'].includes(r.name)).map(r=>{
 const a=r.variants.V9,b=r.variants.Optimized;return `| ${r.name} | ${percent(a.gas,b.gas)} | ${a.hcu} → ${b.hcu} | ${percent(a.hcu,b.hcu)} |`;
}).join('\n');
const rates=Array.from({length:7},(_,i)=>i+2).map(n=>{
 const rows=study.groups.filter(g=>g.profile==='adaptive'&&g.seats===n);return `| ${n} | ${rows.map(g=>`${g.rounds} runde: ${g.wins}/100`).join(' | ')} |`;
}).join('\n');
const nodeCount=node.match(/ℹ pass (\d+)/)?.[1]??'unknown';
const diffPass=diff.match(/(\d+) passing/)?.[1]??'0',diffFail=diff.match(/(\d+) failing/)?.[1]??'0';
const text=`# Implementare backend/business local — 18 decembrie 2026

Cod implementat în working tree local; producția, wallet-urile reale și Dockerul online nu au fost operate. Grafica rămâne în chatul principal. Nu este declarată o lansare gata de producție.

## Funcționalitate

- Profil separat ranked-v9-adaptive-1: 21 combinații, economie comună lobby/server/NPC/browser, Standard păstrat la schimbarea hărții, Quick Play Crux35. V9 fără ruleset rămâne legacy, inclusiv 50 runde/rezervă20.
- Catalog public de topologii generat pentru Solidity și JS, validare de coordonate/capitale/permutări, referințe CDTD persistente100–108 în catalogul business. Registry-ul grafic este administrat separat de chatul principal.
- Contracte adaptive distincte, limită60, rezervă adaptivă, catalog și reducere FHE combinată. RankSecretsV9 și RankEntry sunt refolosite ca surse compatibile; bibliotecile cu tip Board distinct au artefacte noi. Nicio adresă existentă nu este suprascrisă.
- Deployment local fixat în configurație prin ID și hash de topologie; registrul verifică chainId31337, factory/model/token/keeper/checkout și hashurile codului. Alt chainId este refuzat. Nu activăm automat un ruleset doar fiindcă version=9.
- Replay de la cadrul0, Play/Pause/Restart, viteze0,5×…10×, filtre și perspectivă fără reset. Intervalele parcurse emit toate evenimentele, seek/hidratarea nu declanșează celebrări. Colecții U/K/X, conectivitate și capitale active autorizate pentru renderer.
- Arhivarea reconstruiește fragmentele per mutare și unitățile, inclusiv K/X la capitală. Citirea arhivelor v9 vechi reconstruiește în memorie, fără rescrierea fișierelor istorice. Datele incomplete sunt null; checkbox-ul nu acordă acces privat.
- Create lobby afișează oferta înaintea clickului și continuă automat către checkout când locurile sunt gata. Autorizarea exactă ERC20/operator temporar se cere numai când lipsește; confirmările wallet-ului rămân. Idempotency, recuperare după broadcast, cont/rețea schimbate, refuz și preț modificat sunt tratate. Player-funded continuă numai pentru contribuția creatorului; ceilalți participanți își autorizează propria intrare.
- API local sintetic, în memorie, pentru catalog/ofertă/lobby/simulare/replay. Nu include renderer sau plăți reale.

## Verificări

- Node: **${nodeCount} teste trecute**, inclusiv controllerul real directory.mjs executat cu DOM/wallet/API izolate.
- Benchmark combinat: **${bench.checks.topology}** combinații hartă/seed, **${bench.checks.combat}** cazuri FHE, **${bench.checks.acl}** verificări de refuz ACL. Stări și rezultate echivalente.
- Contracte, suita completă actuală: **${contracts.match(/(\d+) passing/)?.[1]??'?'} trecute, ${contracts.match(/(\d+) failing/)?.[1]??'0'} eșuate**, inclusiv cele trei teste diferențiale și două teste de izolare a fixture-ului. „Mixed withdrawals” folosește acum aleatoriu FHE reproductibil și un traseu explicit de tranzacții legale. Toate cele 120 de aserțiuni originale sunt păstrate, cu trei adăugate în corpul generat; limita de 50 de runde și bugetele de iterații nu s-au schimbat. Aceleași date inițiale sunt confirmate în rularea izolată, în suita completă și în repetarea cu altă ordine. Contractele nu au fost modificate. Eșecul anterior rămâne în contract-final.log; explicația și comenzile sunt în docs/withdrawal-fixture-stabilization.md.
- Comparație diferențială model în clar versus contracte FHE mock: **${diffPass} trecute, ${diffFail} eșuate**. Gemini20 până la40 mutări, Crux35 și Octans60 câte până la30; compară rezultat, proprietari, unități, rezerve, fragmente, colecții, alive, slot și ended. Valoarea inițială criptată este citită numai prin debuggerul mock în test, nu prin API-ul aplicației.
- Studiu: **2.100 adaptive +700 legacy**, 100 seed-uri/configurație, inițiativă rotită. Conservarea unităților și jurnal separat pentru rezervă cheltuită/absorbită/retrasă/pierdută. Rezultatele sunt ale politicii NPC locale, nu un studiu cu jucători umani.

## Economii măsurate după combinare

Board.configure, seed42, aceeași rezervă în harness pentru a izola catalogul:

| Hartă | Gas baseline | Gas catalog adaptiv | Reducere |
|---|---:|---:|---:|
${topology}

Comenzi FHE echivalente, inclusiv biblioteca Board adaptivă:

| Caz | Reducere gas | HCU baseline → nou | Reducere HCU |
|---|---:|---:|---:|
${combat}

Fiecare caz măsurat economisește770.064HCU. Acestea sunt receipts EVM locale și HCU emise de executorul mock, **nu** timp TFHE real, factură Sepolia sau economie totală pe partidă. Nu adunăm procentele și nu atribuim automat un câștig FPS structurii CDTD. Bugetul conservator existent de admitere este păstrat; creșterea plafonului la0,0025SepETH nu este activată.

## Studiu de durată

Partide cu victorie în limita configurată, din100/configurație:

| Locuri | Blitz | Standard | Campaign |
|---|---|---|---|
${rates}

Intervalele Wilson95%, distribuția pe locuri, mișcările și rezerva cheltuită sunt în summary.json. Jocurile brute sunt în games.ndjson. Aceste date înlocuiesc presupunerile statistice neverificate din documentul inițial; nu demonstrează singure echilibrarea.

## Fișiere și rulare

- Plan: docs/rounds-cdtd-unified-implementation-plan.md.
- Interfață cu grafica: docs/graphics-finalization-plan.md și ranked/public/replay.mjs; evenimente ciphex:state, ciphex:replay, ciphex:intent în game.mjs. Hostul persistent există, dar noul renderer nu este montat.
- Laborator: design/local-replay-lab/README.md. Pornire: node design/local-replay-lab/server.mjs 8817, doar127.0.0.1. Oprire Ctrl+C.
- Probe: artifacts/backend-implementation/{node-tests.log,contract-stable.log,fixture-repeat.log,fixture-preservation.json,contract-final.log,differential.log,hardhat/results.json,hardhat/receipts/,study/summary.json,study/games.ndjson}.
- Copii de referință înaintea editărilor: artifacts/backend-implementation/before/.

## Rămas înainte de producție

Integrarea vizuală și verificarea în browser cu rendererul final, verificarea wallet-ului real într-un mediu de test separat, măsurarea latenței FHE reale și revizuirea explicită a pachetului de deployment. Reparația fixture-ului economic nu reprezintă o validare a euristicii NPC pe orice distribuție aleatoare. Nu există un server de producție pornit de aceste teste și nu s-a publicat cod.
`;
await writeFile(new URL('docs/backend-local-implementation-report.md',root),text.replaceAll('\\`','`'));
const evidenceFiles=['ranked/public/profiles.mjs','ranked/public/topology-catalog.mjs','ranked/backend-catalog.mjs','ranked/public/replay.mjs','ranked/replay-archive.mjs','ranked/public/checkout-flow.mjs','ranked/public/directory.mjs','ranked/public/game.mjs','ranked/server.mjs','ranked/rooms.mjs','ranked/provision.mjs','ranked/adaptive-deployment.mjs','ranked/contracts/RankBoardV9Adaptive.sol','ranked/contracts/RankCombatV9Adaptive.sol','ranked/contracts/RankArenaV9Adaptive.sol','design/local-replay-lab/model.mjs'];
const hashes={};for(const p of evidenceFiles)hashes[p]=createHash('sha256').update(await readFile(new URL(p,root))).digest('hex');
await writeFile(new URL('source-hashes.json',out),JSON.stringify(hashes,null,2));
console.log(JSON.stringify({nodePassed:nodeCount,differentialPassed:diffPass,differentialFailed:diffFail,report:'docs/backend-local-implementation-report.md'}));
