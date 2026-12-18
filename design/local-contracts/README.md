# cipheX — aplicație cu contracte locale

Backend separat, fără fișiere de configurare, chei sau RPC de producție. Rulează contractele adaptive reale pe EVM Hardhat în proces, chainId 31337, cu pluginul FHE mock. Browserul folosește un cont fictiv prin backend; nu se conectează la MetaMask și nu solicită bani reali. Un participant uman și 1–7 NPC, toate cele 21 profiluri adaptive.

Din rădăcina proiectului, după generarea artefactelor cu `node tools/build-adaptive.mjs`:

```powershell
node design/local-contracts/start.cjs 8820
```

Pagina este `http://127.0.0.1:8820/`. Interfața din `design/local-app/**` este deținută de chatul principal. Serverul ascultă exclusiv pe loopback și nu expune RPC arbitrar. Ctrl+C oprește sesiunea. Refresh păstrează partida; restart creează o rețea locală nouă și conturi alimentate din nou. Replay-urile încheiate rămân în `artifacts/local-contracts/archives/`; partidele neîncheiate nu se reiau după oprirea serverului.

Test integrat fără browser:

```powershell
node design/local-contracts/start.cjs --smoke
```

## API pentru interfața locală

POST `/api/local-contracts`, `Content-Type: application/json`, `X-Ciphex-Local: 1`. Răspuns `{ok:true,data}`; eroare HTTP 400 `{ok:false,error}`. GET `/api/local-contracts/health`. Toate cererile de mutație sunt serializate pentru compatibilitatea executorului FHE mock.

- `catalog` / `status`: profiluri, portofel fictiv, manifestul contractelor și sesiunea.
- `list`: același context plus `lobbies` curente și arhivate.
- `create`, `config:{seats:2..8,mode:'blitz'|'standard'|'campaign',seed:42}`: creează lobby-ul și oferta exactă. Nu plătește încă.
- `pay`, `id`: aprobă suma exactă și execută `MatchCheckoutV8.payWithBacking`; repetarea nu dublează plata.
- `start`, `id`: fabrică, transferul fondurilor, seed/open și mutările NPC până la tura umană. Interfața poate orchestra create→pay→start la un singur click după afișarea costului.
- `view`, `id`: starea autorizată. `revision` este necesară pentru trimiterea ordinelor. Refresh nu creează alt meci.
- `act`, `id`, `revision`, `order:{kind,target,parts:[[cellId,amount]]}`: 0 pass, 1 attack, 2 transfer, 3 reinforce, 4 withdraw. Pentru reinforce, sursa este 255. Pass/withdraw au target 0 și parts []. Ordinele trec prin GameAccount, semnături locale, input FHE, `act` și `publish`.
- `autoplay`, `id`, `revision`: exact o mutare umană aleasă de politica NPC, apoi mutările NPC necesare. Nu fabrică rezultatul partidei.
- `replay`, `id`, `index`, `perspective`, `filters`: numai după decontare. 0…n−1 reprezintă un loc, n observator, −1 public. Filtrele folosesc modulele replay existente.

DTO-ul jocului include id, revision, stage, busy, canAct, config, economy, quote, map, playerSeat, turn, game.frames, projection, transactions, wallet, results. `game.seat=0`; cadrele live conțin `private` și numai views[0], celelalte perspective fiind null. La final, datele observatorului sunt decriptate cu grant contractual și reconstruite istoric. Nicio decriptare de debugger nu este folosită de backend.

`results` include winner (null pentru remiză), stake, payouts, withdrawals, sponsorPaid, totalPaid, conserved, playerInvested și playerReceived. Creatorul fictiv finanțează întreaga partidă; investiția sa este stake, nu doar intrarea unui singur loc. NPC-urile nu au portofele personale: sumele lor sunt agregate la sponsor conform contractului.

Plățile, soldurile și decontarea sunt tranzacții reale în EVM-ul local, cu tokenuri fictive. FHE mock nu reproduce confidențialitatea criptografică și latența rețelei Zama. Nicio adresă sau stare a producției nu este modificată.
