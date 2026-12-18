# Publicare cipheX — candidatul final și verificările rămase

> **Stare curentă: lansarea adaptivă este online și acceptarea publică a trecut.**
> Release `20261218T103034Z-e1c15200`, status `adaptive-public-acceptance-verified`:
> backend adaptiv, 21 profiluri, capacitate 10, meci nou real și replay verificate.
> [Raportul final, backupurile și limitele](adaptive-online-release-2026-12-18.md).
> Textul de mai jos este istoric; publicarea legacy parțială nu este confundată cu
> această lansare. [Cauza și corecția](full-release-correction-2026-12-18.md) rămân documentate.

> **Publicat ulterior la 07:53 UTC, 18 decembrie 2026.** Release
> `20261218T075302Z-2f7d5672`, backup proaspăt verificat, 8 meciuri păstrate,
> verificări HTTPS/browser/media trecute. Vezi
> [raportul de producție](production-release-2026-12-18.md).
> Secțiunile de mai jos păstrează dovezile pregătirii și nu mai descriu un deployment restant.

## Stare actuală — 18 decembrie 2026

Candidatul final este construit, iar probele de pregătire pentru publicarea
controlată au trecut, inclusiv meciul real Sepolia, browserul și rollback-ul
staging FINAL→OLD→FINAL. **Imaginea nouă nu a fost încă activată la domeniul public
în această evidență.** Rezultatele și limitele de acoperire sunt separate mai jos;
nu reprezintă o afirmație că toate scenariile posibile au fost testate.

- Snapshot: `artifacts/release-candidate/candidate-a503aeef3cf2a2d5`.
- SHA-256 surse: `a503aeef3cf2a2d5d59c40fff1b1a9ebc46da6cfab6beed50f3bbac2aecdd54a`.
- Context explicit: 268 fișiere, 97.529.075 bytes; fără chei, `.env`, date
  persistente sau backendul local mock.
- Tag: `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app:rc-a503aeef3cf2a2d5`.
- **Digest final:** `sha256:fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b`.
- Build `4d66542a-6857-45a5-af9e-daf263f19ad1`: **SUCCESS**, 67 fișiere Solidity
  compilate și 32 teste în container fără rețea trecute.
- Checkpoint old → final → old, build `53b0220d-b032-4004-ae53-29690240d8ed`:
  **SUCCESS** pentru fixture-uri sintetice v7/v8/v9, finalizate și în așteptarea
  jucătorului. Datele persistate și privacy publică au fost păstrate.
- Jurnal semnat old → final → old, build `4162b3a3-a516-44b1-adef-733c1f20f556`:
  **SUCCESS** cu implementarea reală signerQueue și semnături efemere reale,
  provider offline. Acoperă pending/queued, timeout/reluare, receipt deja confirmat,
  nonce, idempotency și respingerea jurnalului corupt; fără chei de producție.
- Comparație contracte, build `841849de-0c82-4c59-bfdf-0b5a2127b3c7`:
  **18 artefacte împachetate identice** între vechi și final. Nu este dovadă de
  egalitate a bytecode-ului on-chain și nici test FHE real.
- Backup `20261218T071416Z-3fd8d99b`: **35 fișiere**, restaurare locală și din copia
  GCS descărcată independent verificate; aplicația originală repornită healthy.
  SHA-256 arhivă: `51c6b485fb3642c418626c4fcf7201c1403ae07a75aefa5669aa323abae18a25`.
- Preflight final read-only: imaginea veche încă healthy, 962 receipts,
  pending=false, queued=0; planul maintainer pentru adminul aprobat este acceptat,
  fără aplicarea configurației sau schimbarea imaginii.
- VM-ul de producție a fost redimensionat la `c2d-standard-4` în afara acestui flux
  de release. Utilizatorul a confirmat că schimbarea a fost intenționată și că nu
  există alte modificări active.
  Preflight-ul final a trecut după redimensionare; capacitatea sub sarcină nu este
  validată doar prin această observație.
- Tooling de release: **42 teste Python**, **8 teste helper maintainer**, **4 probe
  wrapper offline** trecute. Schimbarea opțională de admin are snapshot înainte,
  undo privat exact, verificări hash și recuperare conservatoare. Metadata publică
  este sincronizată separat; un eșec după pornire nu declanșează rollback automat.
- Flux real Sepolia izolat **PASS**: 30 mutări, 31 cadre, stake 78 = paid 78,
  privacy și replay/proiecții verificate. Jurnalul aplicației: 75 receipts,
  pending=null, queued=0. Runnerul a afișat PASS, dar a păstrat handles deschise;
  după verificarea idle a fost oprit explicit. Exit 1 de la Docker stop nu este
  prezentat drept exit 0 al runnerului.
- Schimbarea staging-ului din candidatul inițial în cel final **PASS**: hashurile
  stării și nonce-ul keeperului neschimbate. Proiecțiile publice pentru config,
  economie, cadre și settlement sunt exact egale înainte/după.
- Rollback staging **FINAL→OLD→FINAL PASS**: fișierele și nonce-ul neschimbate;
  toate cele 8 hashuri publice egale între initial/final/old/restored. Interfața
  veche a încărcat rezultatele și replay-ul meciului real încheiat.
- Browser final **PASS**: rutele principale, desktop și mobil 390px fără overflow,
  `errors: []`; replay 0→30 la 10×, filtre/perspectivă schimbate în Play, focus
  220%, rotiță 173%, Fit 100%, scroll istoric păstrat la 905. Toate cele 30 de
  evenimente au fost observate exact o dată; `maxEventsPerTick: 1`, deci această
  probă nu pretinde validarea unui lot de mai multe evenimente în același tick.
- Fluxul plătit real a rulat pe backendul candidatului inițial. Diferența revizuită
  până la candidatul final este de 4 fișiere UI; nu se pretinde un al doilea meci
  plătit complet pe final. Proiecțiile, browserul și revenirea pe final au trecut.
- Review-ul independent de rollback nu a identificat un blocaj material nou
  pentru publicarea controlată.
- Perechea `release.py` + `maintainer_config.py` este acum instalată și verificată
  SHA-256 în `/opt/ciphex/deploy/gcp/`, helperul primul. Instalarea a copiat numai
  uneltele: fără restart app, fără aplicarea configurației, fără switch de imagine.
  Wrapperul real `upgrade.ps1` a trecut preflight read-only cu final/admin;
  imaginea veche rămâne healthy, 962 receipts, pending=false, queued=0.

Dovezi: `artifacts/release-candidate/final-{snapshot,build,checkpoint,journal,contracts}.json`,
logurile finale corespunzătoare, `backup-final-verified.json` și `final-preflight.log`.
Instalarea și verificarea actuală sunt în `installed-tool-hashes.log` și
`installed-preflight.log`.
Probele Sepolia/switch sunt în `staging-final-flow-status.log`,
`staging-full-flow.log`, `staging-switch-{final,old,restored}.log`,
`staging-public-{initial,final,old,restored}.json` și `staging-browser/`.
Versiunea `3d18cc0270eb7a49` / digestul `42906fc4…` este candidatul anterior, nu
ținta finală de publicare. Regulile adaptive rămân local-only; această publicare
nu activează contracte adaptive pe Sepolia.

## Pașii de execuție rămași

1. Preflight proaspăt, snapshot final cu worker oprit și pending/queued goale,
   apoi switch la digestul final cu uneltele deja instalate și verificate.
   Starea goală a cozii observată
   acum nu elimină verificarea obligatorie după oprire.
2. Verificările HTTPS, active/rute, health și smoke după switch la același URL;
   verificarea rolului admin configurat și a metadatelor de release sincronizate.
   Acestea sunt pași ai execuției, nu probe declarate deja trecute pe producție.

Limite documentate, fără a le transforma în cereri noi de aprobare: MetaMask
manual în browser nu a fost testat, nici sarcina concurentă/performanța pe noua
dimensiune VM sau expirarea reală în timp a sesiunii admin. Proba support a trecut
pentru roluri, acces privat, idempotency și update, dar nu a executat o cursă live
de retry. Un singur meci complet nu acoperă fiecare combinație de hartă și comandă.

Vezi `release-compatibility.md`, `release-operations.md` și `maintainer-release.md`
pentru limitele probelor și mecanismul de revenire. Nu se restaurează un jurnal
vechi peste tranzacții deja confirmate on-chain.

## Inventar și estimare inițiale (istoric)

## Dovezi read-only din 18 decembrie 2026

- Domeniu: https://ciphex-v7.duckdns.org/ — HTTP 200; pagina încă nu include noul logo.
- Proiect: `claoo-ciphex-v7`; VM `ciphex-v7-live`, zona `us-central1-a`, e2-micro,
  stare RUNNING. Acces gcloud/IAP funcțional.
- `ciphex-app-1`: healthy; `ciphex-preview-1` și `ciphex-caddy-1`: running.
- Imagine app/preview curentă:
  `us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app:v7-3accb59-20261217203930`.
- Digest app observat:
  `sha256:6e366881c7f17bb5a70c6bfd20ff6851f3c7b308b8cf97fdca95cc729a702e65`.
- Timerul de backup este activ. Ultimul serviciu raportat: Result=success,
  ExecMainStatus=0, 18 decembrie 2026 00:17:07 UTC (02:17:07 București).
  Aceasta confirmă ieșirea serviciului, nu un test de restaurare a arhivei.
- Nu s-au efectuat restart, backup nou, deployment, modificări de config live sau
  tranzacții. O comandă SSH multiline a returnat eroare de quoting după afișarea
  digestului; interogarea systemd a fost refăcută separat și a încheiat exit 0.

## Ce se schimbă pe server

| Componentă | Schimbare necesară |
|---|---|
| Imagine app | Client Ranked cu rendererul/layout-ul local integrat; pagini, CSS, active, logo, tutorial, catalog și filme finale |
| Backend Ranked/arena din aceeași imagine | Patch gas pe sold real, replay/proiecții, Matches/P&L, rapoarte și mentenanță, compatibilitate versiunilor istorice |
| Preview/proxy din aceeași imagine | Allowlist/rute/MIME pentru presentation, tutorial/studii, logo, filme și subtitrări |
| Configurație | Păstrarea valorilor live existente; adăugare explicită CIPHEX_MAINTAINERS și setări noi validate, fără rescriere din defaults |
| Contracte | Cele existente rămân pentru partidele existente. Dacă versiunea completă include profilurile adaptive, publicarea/verificarea manifestului nou este un lot separat, exclusiv pentru meciuri noi |
| Date persistente | Se păstrează matches, secrets, arhive, manifestele, identitățile, nonce-urile și jurnalul tranzacțiilor; raportarea adaugă propriul fișier |
| Domeniu/VM/TLS | Nu necesită înlocuire doar pentru această versiune; se verifică resursele și configurația efectivă |

Aplicația locală folosește un backend Hardhat/FHE mock și conturi de test; nu se
publică acel backend. Rendererul și controalele se conectează la clientul Ranked
cu wallet/guest și la operațiile reale existente. Grafica nu trebuie redesenată.

## Backup și revenire

Scriptul existent backup-state.sh arhivează criptat matches și secrets, fără
configurația completă a serviciului și fără coordonarea scrierilor. Pentru release:

1. Înregistrăm digests app/preview/Caddy și versiunile de manifest/config; păstrăm
   imaginile vechi disponibile, fără retag care le-ar suprascrie.
2. Pregătim un backup criptat al datelor și configurației (/etc/ciphex, Compose,
   unități systemd relevante), fără afișarea cheilor în loguri. Referințele Secret
   Manager se păstrează; nu copiem cheia keeper în pachetul public.
3. La schimbare, suspendăm admiterea/comenzile și drenăm coordonat workerii,
   verificând pending **și queued**, nonce și receipts. O tranzacție semnată nu se
   uită sau retrimite ca ordin nou. Facem snapshotul final când nu se mai scrie.
4. Verificăm integritatea și restaurarea în locație izolată. O copie de diagnostic
   nu pornește un al doilea signer cu aceleași chei pe aceleași meciuri.
5. În mod normal revenim la codul/configurația anterioară cu cele mai noi date
   compatibile. **Nu restaurăm orbește starea veche după tranzacții noi pe chain**:
   blockchain-ul nu revine odată cu fișierele. Reconcilierea jurnalului este obligatorie.

rollback.ps1 este doar un punct de pornire: verifică pending, schimbă imaginea și
repornește serviciul. Trebuie verificate quoting-ul PowerShell/SSH, coada queued,
compatibilitatea datelor/configurației și health-check-ul înainte de folosire.
deploy.ps1 rescrie astăzi .env și rulează bootstrap/restart; pentru upgrade se
pregătește o cale controlată care păstrează configurația live efectivă.

## Lucru și estimare de planificare

- Integrare renderer/layout/controale în clientul public: 4–8 ore.
- Packaging, tutorial/navigare/CDTD și materialele video finale: 2–4 ore.
- Backup/revenire, build reproductibil și config pentru upgrade: 2–3 ore.
- Staging wallet/guest/FHE real, regresii și corecții: 3–6 ore.
- Publicare și verificare: aproximativ 30–60 minute după validarea candidatului;
  fereastră țintă de mentenanță 5–15 minute după pregătire/prefetch/drain.

Buget orientativ: **12–24 ore de lucru, aproximativ 2–3 zile**, fără promisiune de
termen fix. Erorile FHE/relayer, contracte noi adaptive sau defectele de compatibilitate
pot extinde intervalul. Buildul/deployul singur este doar ultima etapă.

Staging-ul folosește fonduri/chei de test separate și nu dublează workerul live.
Probe obligatorii: create/plată/invitații, două sesiuni wallet/guest, tura/ordine,
refresh/reconectare, final/withdraw/replay, privacy, raportare/operator și toate
hărțile, cu accent pe Octans/mobil. Se păstrează linkurile existente.

Ordinea: integrare publică → candidat și backup verificabil → staging → snapshot
final consistent → switch la același URL → health și probe funcționale.
