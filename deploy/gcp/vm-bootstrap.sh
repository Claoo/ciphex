#!/usr/bin/env bash
# Idempotent GCE VM bootstrap script for cipheX Ranked v7 (Ubuntu/Debian).
# Installs Docker + Compose plugin, formats/mounts the dedicated Persistent Disk
# at /var/lib/ciphex, sets UID 1000:1000 ownership for container non-root node user,
# and configures Artifact Registry Docker authentication.
set -euo pipefail

DATA_DISK_DEV="${DATA_DISK_DEV:-/dev/disk/by-id/google-ciphex-data}"
MOUNT_POINT="/var/lib/ciphex"
REGION="${GCP_REGION:-us-central1}"

echo "[bootstrap] Ensuring 2 GB swapfile for e2-micro memory headroom..."
if ! swapon --show | grep -q '/swapfile'; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 0600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10 >/dev/null 2>&1 || true
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-ciphex-swap.conf
fi

echo "[bootstrap] Ensuring base packages and Docker Engine..."
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg openssl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
  systemctl enable --now docker
fi

echo "[bootstrap] Configuring dedicated Persistent Disk (${DATA_DISK_DEV})..."
mkdir -p "${MOUNT_POINT}"
if [[ -b "${DATA_DISK_DEV}" ]]; then
  if ! blkid "${DATA_DISK_DEV}" >/dev/null 2>&1; then
    echo "[bootstrap] Formatting unformatted data disk as ext4..."
    mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "${DATA_DISK_DEV}"
  fi
  UUID="$(blkid -s UUID -o value "${DATA_DISK_DEV}")"
  if ! grep -q "UUID=${UUID}" /etc/fstab; then
    echo "UUID=${UUID} ${MOUNT_POINT} ext4 discard,defaults,nofail 0 2" >> /etc/fstab
  fi
  mountpoint -q "${MOUNT_POINT}" || mount "${MOUNT_POINT}"
else
  echo "[bootstrap] No separate data disk detected at ${DATA_DISK_DEV}; using root filesystem at ${MOUNT_POINT}."
fi

echo "[bootstrap] Preparing clean /var/lib/ciphex/{matches,secrets} for UID 1000 (node)..."
mkdir -p "${MOUNT_POINT}/matches" "${MOUNT_POINT}/secrets" /opt/ciphex/deploy/gcp /etc/ciphex
chown -R 1000:1000 "${MOUNT_POINT}/matches" "${MOUNT_POINT}/secrets"
chmod 0750 "${MOUNT_POINT}/matches"
chmod 0700 "${MOUNT_POINT}/secrets"
chmod 0750 /etc/ciphex

echo "[bootstrap] Configuring Docker Artifact Registry auth for ${REGION}-docker.pkg.dev..."
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet

echo "[bootstrap] VM bootstrap complete."
