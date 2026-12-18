# Publicare cipheX — 18 decembrie 2026

**Release parțial legacy publicat și verificat:** https://ciphex-v7.duckdns.org/

Acest raport nu dovedește finalizarea actualizării complete cerute. Backendul
adaptiv nu a fost activat. Vezi [corecția de scop și relansarea](full-release-correction-2026-12-18.md).

Release `20261218T075302Z-2f7d5672`, finalizat la **07:53:18 UTC**.
App și preview rulează imaginea:
`us-central1-docker.pkg.dev/claoo-ciphex-v7/ciphex/app@sha256:fd923d5722657fb8fc1edb349064b9d985f5592f008fb44d2d42adb0669c489b`.
App este healthy, ambele servicii au restartCount0; Caddy a rămas pornit.
Adminul aprobat este configurat în container. Nu s-au înlocuit contractele online
și nu s-au activat profilurile adaptive pe Sepolia.

## Backup proaspăt, înainte de schimbare

- 38 fișiere: date persistente, identități, jurnal, configurație și unelte release.
- Local: `/var/lib/ciphex/releases/20261218T075302Z-2f7d5672.tar.gz.enc`.
- GCS: `gs://claoo-ciphex-v7-ciphex-state-backups/releases/20261218T075302Z-2f7d5672.tar.gz.enc`.
- SHA256: `737b7f829bc4617d1d8e23f166c0f8d8993b9108543ab159f8ec3459253eff12`.
- Restaurare locală și din copia GCS descărcată independent: PASS.
- Metadatele GCS `.tar.gz.enc.json` au fost recitite independent: healthy/synced,
  același hash, ambele restaurări confirmate.

Workerul a fost oprit controlat, cu pending=false/queued=0, pentru snapshot.
Imaginea/configurația s-au schimbat numai după verificarea backupului.

## Păstrarea meciurilor

Auditul compară local pe VM setările, identitățile, prefixul cadrelor istorice,
istoricul operațiilor și prefixul jurnalului confirmat. Referința rămâne root-only
în `/run/ciphex-release-match-baseline.json`; numai numărători și PASS sunt exportate.
Prima variantă a auditului a fost respinsă de verificarea automată deoarece
includea adrese în raport; a fost restrânsă înainte de execuție.

- **Toate cele 8 meciuri înregistrate sunt păstrate**: 5 complete, 1 activ,
  2 anulate anterior. Stările complete/anulate nu au fost schimbate.
- Toate cele 20 de fișiere persistente anterioare există în continuare.
- Toate cele **406 cadre istorice** și **962 înregistrări anterioare ale jurnalului**
  sunt păstrate, împreună cu setările și identitățile meciurilor.
- Jurnalul a avansat la964 înregistrări; istoricul operațiilor2583→2585.
  Două fișiere au avansat normal; nu s-a restaurat nicio stare veche.
- La verificarea finală: pending=false, queued=0.
- Lista publică include6 meciuri: cele5 terminate și Lyra activ. Cele2 anulate
  sunt păstrate pe disc și excluse de regula existentă `stage !== 'cancelled'`.
- Meciul Lyra `ranked-81f480ebfdd4433810aa7d99` se deschide la46 cadre,
  în etapa input, așteptând jucătorul uman. Nu s-a trimis un ordin în numele lui.

## Verificări după publicare

Chrome izolat, domeniul HTTPS real, fără profilul/walletul utilizatorului:

- Home, Create, Matches, Archives, How to play, Bugs & Features: HTTP200.
- Logo transparent și imaginea nouă încărcate.
- API public pentru toate cele6 meciuri vizibile: PASS; datele private ale
  meciului activ rămân ascunse, comenzile anonime nu sunt activate.
- Rezultate/replay pe un meci existent: începe la0, Play10× avansează.
- Harta meciului activ și mobil390px: fără overflow.
- Console/page/HTTP errors:0 în proba de acceptare.
- Toate5 filmele transparent-v3: play fără sunet, seek la mijloc, subtitrări
  engleze încărcate, fără erori media.
- Configurația adminului și digesturile app/preview verificate explicit.

Nu s-a creat o nouă partidă plătită în producție în timpul verificării și nu
s-au semnat ordine pentru jucători. Fluxul plătit wallet+guest/FHE real a fost
verificat separat pe staging înaintea release-ului. Ferestrele MetaMask,
încărcarea concurentă și expirarea reală a sesiunilor rămân limite de acoperire.

## Dovezi și revenire

În `artifacts/release-candidate/`:
`production-deployment.log`, `production-release.json`,
`production-matches-before.log`, `production-matches-final.log`,
`production-runtime.log`, `production-browser/acceptance.json`,
`production-browser/media.json` și capturile de ecran.

**Nu a fost necesar rollback.** Dacă este necesar ulterior, se folosește release-ul
`20261218T075302Z-2f7d5672` cu [procedura de rollback](release-operations.md).
Aceasta păstrează cele mai noi date/jurnal și face alt snapshot înainte de
revenirea codului. Nu restaura backupul vechi peste tranzacții confirmate ulterior.
Imaginea anterioară rămâne fixată la digestul `6e366881…` în metadatele release-ului.
