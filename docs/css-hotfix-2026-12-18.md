# Corecția CSS publicată separat

Publicat pe https://ciphex-v7.duckdns.org/ la 08:38:24 UTC, 18 decembrie 2026.
Release `20261218T083808Z-5dc435b0`, imagine
`sha256:4b9bba06e8b1d5d8e94bde2275bc3a220aa7c13dd12e1b0a9fe8ca53465afa8e`.
Schimbarea de sursă față de imaginea anterioară este exclusiv `ranked/public/directory.css`.

Cardurile Matches aveau coloana text redusă la zero de coloana automată cu
acțiuni. Acțiunile sunt acum pe un rând separat flexibil, iar textul primește
lățime disponibilă. Nu s-au schimbat contractele, regulile sau configurația adaptive.

Backup: 39 fișiere, copie criptată locală și
`gs://claoo-ciphex-v7-ciphex-state-backups/releases/20261218T083808Z-5dc435b0.tar.gz.enc`.
SHA256 `ea47dbd81d1f4cdfb5e30d04b9ef40af95a5e862d6e2361bc7aac24d52f07c9c`.
Ambele restaurări, inclusiv copia descărcată independent din GCS, PASS.

Audit după publicare: 9 meciuri, 410 cadre istorice, 985 receipts și toate cele
21 de fișiere persistente păstrate; zero fișiere persistente modificate în probă,
zero meciuri retrase, pending=false/queued=0.

Chrome izolat cu CSS-ul real publicat și carduri populate din rezumate publice:
2896/1440/1024/768/390 px PASS, zero page errors și zero overflow. Fixture-ul
simulează numai lista utilizatorului în browser; nu autentifică walletul și nu
trimite ordine. Dovezi: `artifacts/release-candidate/match-layout/live.json`,
`live-*.png`, `production-deployment.log`, `production-after.log`.

Aceasta nu finalizează actualizarea adaptivă. Imaginea completă
`cd4733ccedbd323c97195e3b833ddaf4d3e0b85d01d2668467fef9626aa6d94d`
este pe staging izolat, cu manifestul adaptiv și 21 profiluri verificate;
acceptance-ul real de joc rămâne în lucru înainte de schimbarea producției.
