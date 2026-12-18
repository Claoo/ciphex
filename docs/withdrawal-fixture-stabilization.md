# Stabilizarea locală a testului Mixed withdrawals

18 decembrie 2026. Suita contractuală completă: **18 trecute, 0 eșuate**, exit 0. Repetarea testului reparat urmată de cele două teste de izolare: **3 trecute, 0 eșuate**, exit 0. Nu s-au modificat contractele jocului sau producția.

## Cauza și schimbarea

Seed-ul 42 fixează permutarea publică a hărții, dar executorul FHE mock generează separat trupe și orientări ale fragmentelor. Testul economic cerea colectarea U și victoria X+U printr-o euristică, într-o limită fixă. Euristica putea extinde enclava deconectată, ale cărei fragmente nu intră în colecție; după retragere putea ataca repetat enclava neutră presupunând maximum două trupe, deși aceasta păstrează trupele acumulate.

Fixture-ul fixează numai intrările aleatoare FheRand în timpul seed/open, folosind SHA-256 cu domeniul `ciphex/mixed-withdrawals/v1`. Sunt 142 extrageri, cu hashul transcriptului `5762bc54044378b7461e5c675040798f4d8ea95fc3ac0f2b7808ded0805ca4a1`, verificat prin aserțiune. Restul suitei folosește aleatoriul mock obișnuit. Adaptorul refuză rețele diferite de Hardhat în proces, chainId diferit de 31337 și suprapunerea intervalelor; restaurează sursa în `finally`, inclusiv la eroare. Nu scrie în dependențele instalate și nu schimbă aleatoriul Solidity.

Scenariul economic folosește două trasee explicite pe Crux: patru capturi pentru U, zece pentru puzzle. Toate trec prin conturile jocului, ordine criptate, publicarea rezultatului și ACL existente. La fiecare pas se verifică adiacența, proprietarul sursei, minimum o unitate rămasă, captura efectivă și proprietarul rezultat. Nu sunt injectate stări, rezultate sau plăți. Testul nu folosește decriptarea de debugger pentru executarea traseului.

Enclava rămâne izolată la retragerea jucătorului 1. Traseul victoriei evită enclava devenită neutră și vârful de atac advers; astfel unitățile lor trebuie contabilizate la decontare. Aceasta este o configurație de regresie economică, nu o demonstrație a calității NPC pe orice hartă aleatoare.

## Verificări păstrate

- **120/120 aserțiuni originale** ale suitei SupplyLine sunt păstrate; trei sunt adăugate în corpul generat, plus verificările fiecărei capturi din helper.
- Limita de **50 de runde**, bugetele originale de 30 și 90 de iterații, verificările de retragere, victorie, acces și conservare exactă sunt neschimbate. Nu există skip, only sau retry pentru testul eșuat.
- Hashurile surselor Board, Combat și Arena adaptive coincid cu cele dinaintea reparației.
- Două teste noi verifică repetabilitatea și limitele numerice ale entropiei, restaurarea după succes/eroare și refuzul intervalelor suprapuse.
- Fixture-ul are același hash în rularea izolată, în suita completă și în repetarea cu ordinea SupplyLine → izolare.

## Fișiere și reproducere

Surse: `ranked/test/deterministic-fhe-fixture.cjs`, `ranked/test/mixed-withdrawals-fixture.cjs`, `ranked/test/DeterministicFixture.cjs`. Generator: `tools/build-adaptive.mjs`. Verificare AST a aserțiunilor originale: `tools/verify-withdrawal-fixture.mjs`. Testul adaptiv generat rămâne în laboratorul Hardhat izolat; testele baseline și probele lor nu sunt suprascrise.

Din rădăcina proiectului:

```powershell
node tools/build-adaptive.mjs
node tools/verify-withdrawal-fixture.mjs
```

Din `artifacts/backend-implementation/hardhat`:

```powershell
node hh.cjs test
node hh.cjs test test/SupplyLineV9.adaptive.cjs test/DeterministicFixture.cjs --grep 'Mixed withdrawals|local FHE fixture isolation'
```

Probe în `artifacts/backend-implementation/`: `contract-stable.log`, `fixture-repeat.log`, `fixture-preservation.json`, `mixed-fixture-scripted.log`. Eșecul anterior este păstrat în `contract-final.log`; nu a fost șters sau reclasificat drept succes.

Integrarea grafică rămâne în ownership-ul chatului principal, inclusiv noul adaptor `design/local-app/**`. Reparația nu schimbă schema evenimentelor `ciphex:state`, `ciphex:replay`, `ciphex:intent` și nu interferează cu previewul local al graficii.
