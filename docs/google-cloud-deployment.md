# cipheX Ranked v8 / v7 · Google Cloud Deployment Guide (`us-central1`)

> This project is not audited, endorsed or operated by Zama. Use at your own risk.

This guide deploys a **clean Ranked v7 / v8** instance of cipheX on Google Cloud (`us-central1`) with:
- A stable public HTTPS URL independent of your local PC.
- **Zero migrated games** (clean empty `/matches` and `/secrets` volumes on Persistent Disk).
- **Fresh, isolated Sepolia Ranked v7 smart contracts** (all 8 core contracts + `LinkCredits`) and optional **Ranked v8 contracts** (`GameFactoryV8` + `MatchCheckoutV8` reusing `RankArenaV7`) provisioned without creating a dummy match.
- Hardened non-root containers, Google Secret Manager (`tmpfs`-only keeper key), per-IP API rate limiting, encrypted GCS backups, and reproducible Windows PowerShell `gcloud` scripts.

---

## 1. Architecture Overview

cipheX's backend (`arena/server.mjs` + `ranked/server.mjs`) is a **strictly single-writer, stateful coordinator**:
- `writeRecord()` (`arena/chain.mjs`) writes `<file>.tmp` with `mode: 0o600` and commits via POSIX atomic `rename()`, requiring a real POSIX filesystem (ext4 Persistent Disk — **never** Cloud Storage FUSE).
- `signerQueue()` serializes Sepolia EOA nonces via `/matches/treasury/transactions.json` (`slots = 5`). Running multiple instances would corrupt nonces and double-sign transactions.
- Background timers continuously poll Sepolia, Zama KMS/Relayer, and Play by Link payment activation (`setInterval(..., 6000)`), and auth tickets live in process memory.

Therefore, cipheX runs on a **single always-on Compute Engine VM** in `us-central1` behind **Caddy** (automatic Let's Encrypt TLS + per-IP rate limiting) and `ranked/preview.mjs`:

```mermaid
flowchart LR
  User["Players & Judges (HTTPS /, /player, /jury)"]
  Sepolia["Ethereum Sepolia RPC (SOLO_RPC)"]
  Zama["Zama FHEVM KMS & Relayer"]

  subgraph GCP["Google Cloud (us-central1)"]
    subgraph GCE["Single Compute Engine VM (e2-small or e2-micro)"]
      Caddy["Caddy :443/:80 (Auto HTTPS + Rate Limit)"]
      Preview["preview.mjs :8080 (Origin / Host / Size Guard)"]
      App["cipheX v7 app :8082 (Single Writer, read_only, cap_drop ALL)"]
      PD["ext4 Persistent Disk (/var/lib/ciphex/{matches,secrets})"]
      TmpSec["RAM tmpfs /run/ciphex/keeper (0400)"]
    end
    SM["Secret Manager (ciphex-keeper-key + backup passphrase)"]
    AR["Cloud Build + Artifact Registry"]
    GCS["Private GCS Bucket (Encrypted Backups)"]
  end

  User -->|"HTTPS"| Caddy
  Caddy -->|"Origin + X-Ranked + Rate Limit"| Preview
  Preview -->|"Host=127.0.0.1:18869 + X-Ranked-Preview"| App
  App <-->|"POSIX atomic writeRecord()"| PD
  SM -->|"Boot fetch via ciphex-vm-sa"| TmpSec
  TmpSec -.->|"ro bind /run/secrets/keeper"| App
  AR -->|"Pull immutable SHA image"| GCE
  App <-->|"EIP-1559 txs / reads"| Sepolia
  App <-->|"FHE Decrypt"| Zama
  GCE -->|"Every 6h encrypted tarball"| GCS
```

### Estimated Monthly Cost (`us-central1`)

| Tier | Compute | Disk & Backups | Networking / TLS | Est. Monthly Total |
| --- | --- | --- | --- | --- |
| **Competition Demo (Lean)** | `e2-micro` Always Free ($0.00) | 20 GB `pd-standard` Always Free ($0.00) | Ephemeral IP + free DNS ($0.00) or Static IPv4 ($3.65) | **\$0.05 – \$3.70 / mo** |
| **Small Public (Recommended)** | `e2-small` 2 GB RAM ($12.23) | 20 GB OS `pd-standard` + 10 GB `pd-balanced` ($1.80) | In-use Static IPv4 ($3.65), Caddy TLS ($0.00) | **\$17.73 / mo** |
| **Future Production-Ready** | `e2-medium` 4 GB RAM ($24.46) | 50 GB `pd-balanced` + daily snapshots ($6.30) | Global ALB + Cloud Armor WAF ($25–$35) + paid RPC | **\$59 – \$131 / mo** |

*Artifact Registry (~$0.05/mo after 0.5 GB Always Free), Secret Manager (6 versions free), Cloud Build (2,500 min/mo free), Cloud Storage (5 GB free in `us-central1`), and Cloud Logging (50 GiB/mo free) stay near $0/mo.*

---

## 2. Prerequisites (Windows PowerShell)

1. **Install Google Cloud SDK (`gcloud`)** if not already installed:
   ```powershell
   winget install Google.CloudSDK
   ```
   Restart PowerShell, then authenticate and select your billing-enabled project:
   ```powershell
   gcloud auth login
   gcloud config set project YOUR_GCP_PROJECT_ID
   ```
2. **Prepare a dedicated Sepolia sponsor wallet:**
   - Fund the sponsor address (`CIPHEX_SPONSOR`) with at least **0.05–0.10 SepETH** (covers deploying all 9 fresh v7 contracts + initial match gas reserves).
   - Keep the sponsor private key in a local file outside Git (e.g., `.\var\keeper.key`, single line `0x...` hex key). **Never commit this file or paste it into chat.**
   - Recommended token pair (enables the in-app **Claim test ZAMAMock** button):
     - `CIPHEX_BACKING=0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4`
     - `CIPHEX_WRAPPER=0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB`
   - Obtain a free dedicated Sepolia RPC URL (`SOLO_RPC`, e.g. Alchemy, Infura, or QuickNode) to avoid public RPC rate limits.
3. **Domain name (or free hostname):**
   - Custom domain: point an `A` record (TTL 60–300s) to the VM's external IP printed by `setup-gcp.ps1`.
   - Zero-cost option: use `ciphex.<IP-WITH-DASHES>.sslip.io` or a free DuckDNS domain (`<name>.duckdns.org`).

---

## 3. Step-by-Step Deployment

### Step 1 — Provision Google Cloud Infrastructure (`us-central1`)

Preview first with `-WhatIf`, then run without `-WhatIf`:

```powershell
# Recommended (e2-small, 2 GB RAM, 10 GB pd-balanced data disk, reserved static IPv4):
.\deploy\gcp\setup-gcp.ps1 `
  -ProjectId "YOUR_GCP_PROJECT_ID" `
  -Region "us-central1" `
  -Zone "us-central1-a" `
  -MachineType "e2-small" `
  -ReserveStaticIp `
  -WhatIf
```

*(For the Always Free lean tier, pass `-MachineType "e2-micro"` and omit `-ReserveStaticIp` if using DuckDNS/ephemeral IP.)*

`setup-gcp.ps1` creates:
- Least-privilege service account `ciphex-vm-sa` (`artifactregistry.reader`, scoped `secretmanager.secretAccessor`, backup bucket `storage.objectCreator`, `logging.logWriter`, `monitoring.metricWriter`).
- Artifact Registry repository `ciphex` in `us-central1`.
- Private GCS backup bucket `gs://<PROJECT>-ciphex-state-backups` (public access prevention enforced, 30-day lifecycle).
- Secret Manager shells `ciphex-keeper-key` and `ciphex-backup-passphrase`.
- Firewall rules: TCP `80`/`443` from `0.0.0.0/0`; TCP `22` **only** from Google IAP (`35.235.240.0/20`). Port `8082` is never exposed externally.
- GCE VM (`debian-12`, `STANDARD` network tier) and persistent data disk (`auto-delete=no`).

### Step 2 — Load Secrets Locally into Google Secret Manager

Run directly on your PC (never paste secrets in chat):

```powershell
# 1. Upload dedicated Sepolia keeper private key
gcloud secrets versions add ciphex-keeper-key `
  --data-file=.\var\keeper.key `
  --project=YOUR_GCP_PROJECT_ID

# 2. Generate and upload a random passphrase for encrypted GCS state backups
New-Item -ItemType Directory -Path .\var -Force | Out-Null
-join ((1..48) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) }) | Set-Content -NoNewline .\var\backup.pass
gcloud secrets versions add ciphex-backup-passphrase `
  --data-file=.\var\backup.pass `
  --project=YOUR_GCP_PROJECT_ID
Remove-Item .\var\backup.pass -Force
```

### Step 3 — Configure DNS, Build Images & Deploy Ranked

Point your domain's `A` record to the VM external IP printed in Step 1, then deploy:

```powershell
.\deploy\gcp\deploy.ps1 `
  -ProjectId "YOUR_GCP_PROJECT_ID" `
  -Domain "ciphex.yourdomain.com" `
  -Sponsor "0xYOUR_SPONSOR_ADDRESS" `
  -Organizers "0xYOUR_ORGANIZER_WALLET" `
  -SoloRpc "https://eth-sepolia.g.alchemy.com/v2/YOUR_KEY"
```

*(Optional: pass `-FactoryV8 "0x..."` and `-CheckoutV8 "0x..."` if pinning pre-deployed `GameFactoryV8` and `MatchCheckoutV8` addresses in `/etc/ciphex/.env` via `CIPHEX_FACTORY_V8` and `CIPHEX_CHECKOUT_V8` instead of reading `/secrets/ranked-v8-deployment.json`.)*

What `deploy.ps1` does:
1. Submits `.` to Cloud Build (`.gcloudignore` automatically excludes `.git/`, `.env*`, `var/`, and local `*.mp4` files) and pushes `app:<GIT_SHA>` to Artifact Registry.
2. Builds and pushes the custom Caddy image with `caddy-ratelimit`.
3. Uploads Compose, Caddyfile, and systemd units over IAP SSH, formats/mounts `/var/lib/ciphex` (UID `1000:1000`), fetches `ciphex-keeper-key` into RAM-only `tmpfs` `/run/ciphex/keeper` (`0400`), starts `ciphex.service` and `ciphex-backup.timer`, and probes `https://<DOMAIN>/healthz`.

### Step 4 — Deploy Fresh Ranked v7 & `LinkCredits` Smart Contracts (0 Games Created)

Run a **safe dry run** first to check your sponsor SepETH balance, verify `ZAMAMock`/`cZAMAMock`, and estimate gas:

```powershell
.\deploy\gcp\provision-v7.ps1 -ProjectId "YOUR_GCP_PROJECT_ID"
```

Once the dry-run summary looks good, broadcast the **9 fresh Sepolia contracts** (`RankBoard`, `RankSecrets`, `Settlement`, `RankCombat`, `RankAwards`, `RankEntry`, `RankArenaV7`, `GameFactory`, and `LinkCredits`):

```powershell
.\deploy\gcp\provision-v7.ps1 -ProjectId "YOUR_GCP_PROJECT_ID" -Broadcast
```

This writes `/var/lib/ciphex/secrets/ranked-v7-deployment.json` and `/var/lib/ciphex/secrets/ranked-link-credits.json` and restarts `ciphex.service`. The server comes up immediately with:
- `ready: true`, `creditChoice: true`, `rankedVersion: 7`
- **0 games and 0 rooms** (completely clean lobby)
- **Sponsored**, **Player-funded**, and encrypted **Play by Link** all enabled immediately.

### Step 5 — Upgrade to Ranked v8 (`GameFactoryV8` + `MatchCheckoutV8`)

Ranked v8 reuses your deployed `RankArenaV7` implementation and six v7 libraries from `/var/lib/ciphex/secrets/ranked-v7-deployment.json`, adding:
- **1-click checkout (`MatchCheckoutV8`)**: Game Makers fund SepETH gas prepayment and the entire match stake (`cZAMAMock` or `ZAMAMock`) in a single checkout transaction, with automatic on-chain decline recovery and transaction-hash verification.
- **Mixed multiplayer seats (`GameFactoryV8`)**: Supports solo guest, all-guest multiplayer, and mixed registered-wallet + browser-guest rooms (plus wallet-only 1-click maker funding).

Run a **safe dry run** first (checks sponsor SepETH balance, `RankArenaV7` model, `signerQueue` nonce sync, and gas estimates without broadcasting):

```powershell
.\deploy\gcp\provision-v8.ps1 -ProjectId "YOUR_GCP_PROJECT_ID"
```

Once verified, broadcast `GameFactoryV8` and `MatchCheckoutV8` (prompts for `DEPLOY-V8`, stops `ciphex-app-1` briefly so `/matches/treasury/transactions.json` has a single writer, writes `/var/lib/ciphex/secrets/ranked-v8-deployment.json`, and restarts `ciphex.service`):

```powershell
.\deploy\gcp\provision-v8.ps1 -ProjectId "YOUR_GCP_PROJECT_ID" -Broadcast
```

Once provisioned (or configured via `CIPHEX_FACTORY_V8` and `CIPHEX_CHECKOUT_V8`), `/api` reports `rankedVersion: 8`, `v8Ready: true`, `factoryV8`, and `checkoutV8`.

*(Reference Sepolia v8 contracts verified `exact_match`: `GameFactoryV8` [`0xF0dfc929e62D8c9dcBBf5dAb36970F4C1816C1fF`](https://sepolia.etherscan.io/address/0xF0dfc929e62D8c9dcBBf5dAb36970F4C1816C1fF) and `MatchCheckoutV8` [`0x674B1BD5C9655f88b96badFcbC59dC1693d283F9`](https://sepolia.etherscan.io/address/0x674B1BD5C9655f88b96badFcbC59dC1693d283F9).)*

---

## 4. Health Checks, Monitoring & Billing Alerts

1. **Container health check:** `deploy/gcp/compose.gcp.yaml` probes `http://127.0.0.1:8082/` using `node:http` with `Host: 127.0.0.1:18869` every 30s (`preview` waits for `app` to become healthy).
2. **External HTTPS uptime check:** Create a Cloud Monitoring Uptime Check targeting `https://<DOMAIN>/healthz` (expecting HTTP `200` and body `ok`).
3. **Billing budget alerts:** In **Google Cloud Console -> Billing -> Budgets & alerts**, create alerts at **\$5**, **\$15**, and **\$25** per month.
4. **Inspect VM logs safely via IAP:**
   ```powershell
   gcloud compute ssh ciphex-v7-live --tunnel-through-iap --zone=us-central1-a --project=YOUR_GCP_PROJECT_ID --command="sudo docker compose -f /opt/ciphex/compose.yaml -f /opt/ciphex/compose.sepolia.yaml -f /opt/ciphex/deploy/gcp/compose.gcp.yaml logs --tail=100"
   ```

---

## 5. Backups & Disaster Recovery

- `ciphex-backup.timer` runs `/opt/ciphex/deploy/gcp/backup-state.sh` every 6 hours, creating an AES-256-CBC PBKDF2-encrypted tarball of `/var/lib/ciphex/{matches,secrets}` (preserving UID `1000:1000` and `0600`/`0700` permissions) and uploading it to `gs://<PROJECT>-ciphex-state-backups/state/`.
- **Manual restore onto a replacement VM:**
  ```bash
  sudo systemctl stop ciphex.service
  gcloud secrets versions access latest --secret=ciphex-backup-passphrase --project="$GCP_PROJECT_ID" > /tmp/pass
  gcloud storage cp "gs://${CIPHEX_BACKUP_BUCKET}/state/ciphex-state-<STAMP>.tar.gz.enc" /tmp/state.enc
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass file:/tmp/pass -in /tmp/state.enc \
    | sudo tar --numeric-owner -C /var/lib/ciphex -xzf -
  rm -f /tmp/pass /tmp/state.enc
  sudo systemctl start ciphex.service
  ```

---

## 6. Rollback Procedure

Every deployment is tagged with its immutable Git SHA in Artifact Registry. To roll back safely:

```powershell
# Lists available app image tags:
gcloud artifacts docker tags list us-central1-docker.pkg.dev/YOUR_GCP_PROJECT_ID/ciphex/app

# Roll back (verifies transactions.json has pending == null before restarting):
.\deploy\gcp\rollback.ps1 -ProjectId "YOUR_GCP_PROJECT_ID" -ImageTag "<PREVIOUS_GIT_SHA>"
```

---

## 7. Post-Deployment Validation Checklist

```powershell
# 1. Verify HTTPS health and security headers
curl.exe -I "https://YOUR_DOMAIN/healthz"

# 2. Verify /, /player, and /jury return HTTP 200
curl.exe -s -o NUL -w "root:%{http_code} " "https://YOUR_DOMAIN/"
curl.exe -s -o NUL -w "player:%{http_code} " "https://YOUR_DOMAIN/player"
curl.exe -s -o NUL -w "jury:%{http_code}`n" "https://YOUR_DOMAIN/jury"

# 3. Verify spoofed Origin is rejected with 403
curl.exe -s -o NUL -w "spoofed_origin:%{http_code}`n" -X POST "https://YOUR_DOMAIN/api" `
  -H "Origin: https://evil.example" -H "X-Ranked: 1" -H "Content-Type: application/json" `
  -d '{"op":"list","scope":"jury"}'

# 4. Verify clean API state (ready: true, creditChoice: true, rankedVersion: 8 when v8 is active, games: [])
curl.exe -s -X POST "https://YOUR_DOMAIN/api" `
  -H "Origin: https://YOUR_DOMAIN" -H "X-Ranked: 1" -H "Content-Type: application/json" `
  -d '{"op":"list","scope":"jury"}'
```

Also verify in a browser (desktop + mobile):
- `/` shows the Ranked showcase (`RANKED V8` when v8 is provisioned), prominent **Play cipheX** and **Watch Jury Replays** buttons, FHEVM explanation, GitHub link, and verbatim Zama disclaimer.
- `/player` connects MetaMask on Sepolia (`11155111`) with prompt `cipheX · Lobby · https://YOUR_DOMAIN`.
- Controlled restart (`sudo systemctl restart ciphex.service`) preserves `/var/lib/ciphex/secrets/ranked-v7-deployment.json`, `ranked-v8-deployment.json`, `ranked-link-credits.json`, and all match state.
