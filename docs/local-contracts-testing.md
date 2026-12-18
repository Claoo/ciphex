# Testarea aplicației pe contracte locale

## Pornire

Din `E:\Projects\ciphex`:

```powershell
node design/local-contracts/start.cjs 8820
```

Deschide `http://127.0.0.1:8820/`. Nodul EVM și serviciile FHE mock rulează în același proces local; nu este necesar un serviciu GCP, Sepolia, Docker online sau MetaMask. Contul fictiv începe cu 100.000 de tokenuri de test. FHE mock validează fluxurile și permisiunile în test, nu reproduce criptografia sau latența rețelei publice.

## Fluxul de test

1. Creează un lobby: alege harta, modul și seed-ul. Sunt disponibile cele șapte hărți și 21 combinații adaptive. Un om, restul NPC.
2. Verifică prețul afișat și apasă „Creează, plătește și pornește local”. Backendul execută aprobarea exactă, checkout, crearea și finanțarea arenei. Tranzacțiile au hashuri reale pe blockchainul local; tokenurile sunt fictive.
3. Selectează un sistem și trimite un atac, transfer, reinforcement, pas sau retragere. Ordinele se execută în contracte, apoi joacă NPC-urile. Există și mutare automată / rulare automată de test.
4. La final sunt afișate rezultatul, fondurile primite și conservarea exactă a finanțării, confirmate prin decontarea contractelor.
5. „Watch replay” pornește de la cadrul inițial; Play/Pause, viteze până la 10×, perspective și filtre pentru unități neutre și fragmente. Datele observatorului sunt disponibile numai după grant-ul contractual de la final.

Refresh păstrează partida cât serverul rulează. Oprirea serverului încheie rețeaua locală curentă; la repornire începe o rețea nouă. Partidele complete rămân ca replay în `artifacts/local-contracts/archives/`. Partidele neîncheiate nu se reiau după oprire. Nu se citesc configurația sau cheile producției.

## Dovezi backend

- `node design/local-contracts/start.cjs --smoke`: test integrat pe contracte, fără browser. Ultima execuție, după corecția privacy: Gemini a încheiat prin remiză după 40 de mutări și 92 de tranzacții, cu 83 de tokenuri conservate. Octans Campaign 60: retragere umană și continuare NPC, 260 de mutări, 545 de tranzacții, 389 de tokenuri conservate. Execuțiile precedente au acoperit și victorie umană/NPC. Numerele mutărilor pot varia între execuții deoarece jocul folosește aleatoriul mock obișnuit.
- Verificări: debit exact și checkout idempotent, refuz ordin invalid și revizie veche, ascunderea datelor private live, decontare exactă, replay autorizat din cadrul 0.
- `node design/local-contracts/http-check.mjs`: pagina servită local, header/origin obligatorii, sursele backend inaccesibile, politica browserului limitează conexiunile la aceeași origine, replay arhivat reîncărcat după o nouă sesiune. Opțiunea `--exercise` creează/plătește/pornește o partidă nouă și verifică prin HTTP că istoricul live nu conține sumele private ale comenzilor, perspective NPC sau date de observator. Această verificare a trecut pe serverul repornit cu versiunea corectată.
- Dovezi în `artifacts/local-contracts/smoke.json`, `artifacts/local-contracts/http-check.json`, loguri în `artifacts/backend-implementation/local-contracts-*.log`.

## Verificare browser confirmată de chatul principal

- Gemini: Create → plată → start, atac manual A5→A4 cu 9 unități, captură și fragmente U/K reflectate; refresh păstrează partida; datele adversarului ascunse. Final: 37 de mutări, 89 de tranzacții, 83 de tokenuri conservate.
- Watch replay pornește la cadrul 0; Play la 10×, filtre și perspectivă schimbate fără oprire/reset. 2D/Board, focus și wheel zoom verificate.
- Octans: creare și plată de 349 de tokenuri, retragere umană și continuare NPC; rezultatele au apărut prin polling după 177 de mutări și 385 de tranzacții, cu conservare exactă.
- După repornirea backendului: arhivele au rămas în listă, iar Octans s-a redeschis la rezultate și Watch replay 0/177. Consola browserului nu a raportat erori.
- Conform ultimei preferințe a utilizatorului, animația mare de fragmente a fost eliminată; se completează bara U/K/X. Patru teste UI-model au trecut.

Interfața este în `design/local-app/**`; detaliile vizuale sunt documentate de main chat în README-ul acelui director. Faceliftul final al producției nu este publicat prin această implementare locală. Serverul activ servește exclusiv varianta locală cu tokenuri fictive.
