#!/usr/bin/env bash
# Encrypted backup of /var/lib/ciphex/{matches,secrets} to private GCS bucket.
# Uses Cloud KMS (or a Secret Manager backup passphrase) so private reader wallets
# and contract manifests are never uploaded unencrypted.
set -euo pipefail

source /etc/ciphex/.env

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID in /etc/ciphex/.env}"
: "${CIPHEX_BACKUP_BUCKET:?Set CIPHEX_BACKUP_BUCKET in /etc/ciphex/.env}"
BACKUP_SECRET="${CIPHEX_BACKUP_PASSPHRASE_SECRET:-ciphex-backup-passphrase}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORK_DIR="$(mktemp -d /tmp/ciphex-backup.XXXXXX)"
trap 'rm -rf "${WORK_DIR}"' EXIT

PASS_FILE="${WORK_DIR}/pass"
ARCHIVE_ENC="${WORK_DIR}/ciphex-state-${STAMP}.tar.gz.enc"

gcloud secrets versions access latest --secret="${BACKUP_SECRET}" --project="${GCP_PROJECT_ID}" > "${PASS_FILE}"
chmod 0600 "${PASS_FILE}"

# Preserve numeric UID/GID (1000:1000) and file modes (0600/0700)
tar --numeric-owner -C /var/lib/ciphex -czf - matches secrets \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:${PASS_FILE}" -out "${ARCHIVE_ENC}"

gcloud storage cp "${ARCHIVE_ENC}" "gs://${CIPHEX_BACKUP_BUCKET}/state/ciphex-state-${STAMP}.tar.gz.enc" --quiet
echo "[backup] Uploaded encrypted snapshot state/ciphex-state-${STAMP}.tar.gz.enc"
