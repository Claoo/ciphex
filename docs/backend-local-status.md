# Monitor backend și business logic frontend

Actualizat: 18 decembrie 2026. Numai implementare locală. Nu s-au lansat subagenți: acest side chat nu permite delegarea. Responsabil backend/business: asistentul din side chat; responsabil grafică: chatul principal.

| Lot | Responsabil | Stare verificată | Ce mai rămâne |
|---|---|---|---|
| Profiluri/economie/catalog | Side chat | 21 profiluri, legacy separat, generare Solidity/JS și referințe CDTD | Integrarea celor 9 referințe în manifestul grafic comun |
| Contracte adaptive/FHE | Side chat | Suita completă: 18 trecute, 0 eșuate; benchmark 21 topologii, 31 scenarii, 124 verificări ACL | Validare wallet/FHE reală în mediu separat |
| Fixture Mixed withdrawals | Side chat | Reparat; 120/120 aserțiuni originale păstrate, limite neschimbate; repetare + izolare: 3 trecute | Închis pentru această reparație locală |
| Diferențial model–contract | Side chat | 3 teste trecute, Gemini/Crux/Octans, până la 100 mutări cumulate | Acoperirea nu este dovada tuturor traseelor posibile |
| Node/business/replay/checkout | Side chat | 117 teste trecute, 0 eșuate | Verificare cu rendererul final și wallet real într-un mediu separat |
| Studiu de durată | Side chat | 2.100 adaptive +700 legacy; conservare și ledger rezervă | Interpretare de produs; rezultatele NPC nu sunt echilibrare umană demonstrată |
| Replay istoric | Side chat | Reconstrucție per mutare; date lipsă null; v9 vechi proiectat fără rescriere | Verificare vizuală și arhive reale într-un mediu de test |
| Create lobby/plată | Side chat | Controller testat: plată directă, autorizare doar când lipsește, oprire la cost schimbat/refuz | Wallet real; confirmările wallet-ului rămân obligatorii |
| API local sintetic | Side chat | Flux ofertă→lobby→simulare→replay testat | Rendererul aparține chatului principal |
| Aplicație pe contracte locale | Side chat + main chat UI | HTTP 8820 activ; browser: Gemini 37 mutări/89 tx, Octans 177 mutări/385 tx, conservare exactă; replay 0–10×, filtre/perspective și refresh verificate | Fluxul local cerut este disponibil; un om + NPC, FHE mock |
| Privacy după repornire | Side chat | Partidă nouă cu mutări NPC: fără sume private în move și fără perspective NPC/observer live; arhive păstrate | Închis pentru această versiune locală |
| Grafică | Chat principal | G0 focus/zoom; G1 host/schema; ancore100–108 validate Studio | G2 colecții complete, G3 catalog compilat, renderer final și animații |
| Producție | Niciun responsabil activ | Neatinsă | Lansarea este în afara acestei implementări locale |

Suita contractuală curentă a dat 18 trecute și 0 eșuate, incluzând cele trei teste diferențiale. „Mixed withdrawals” are aleatoriu reproductibil și trasee de captură explicite, fără relaxarea verificărilor. Cele două teste noi confirmă restaurarea sursei aleatoare mock inclusiv la eroare. Repetarea în altă ordine a dat 3 trecute. Eșecul anterior este păstrat ca istoric în contract-final.log; dovada curentă este contract-stable.log. Detalii: [stabilizarea fixture-ului](withdrawal-fixture-stabilization.md).

Sincronizare cu chatul principal: acesta deține design/local-app/** pentru interfața locală navigabilă, acum scrisă, precum și rendererul. Side chat deține design/local-contracts/**: backend EVM Hardhat în proces, FHE mock, portofel fictiv, API și arhive. Acesta nu folosește modelul sintetic pentru mutări sau rezultate. Instrucțiuni: [contracte locale](../design/local-contracts/README.md). G2/G3 și montarea rendererului în aplicația de producție rămân separate. Nu declarăm wallet-ul real validat prin testele locale.

Raport: [implementare și economii](backend-local-implementation-report.md). Probe: `artifacts/backend-implementation/`. Durata rămasă pentru integrarea grafică nu este estimată aici; nu prezentăm un procent artificial de progres.
