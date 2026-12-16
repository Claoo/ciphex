<#
.SYNOPSIS
  Provision Google Cloud infrastructure for a clean cipheX Ranked v7 deployment in us-central1.
.DESCRIPTION
  Enables required APIs, creates a least-privilege VM service account, Artifact Registry repo,
  private GCS backup bucket, Secret Manager secret shells (never accepting private keys via CLI),
  firewall rules (80/443 public, 22 IAP-only), optional static IPv4, Persistent Disk, and GCE VM.
.EXAMPLE
  .\deploy\gcp\setup-gcp.ps1 -ProjectId "my-ciphex-project" -MachineType "e2-small" -ReserveStaticIp
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [string]$Region = 'us-central1',
  [string]$Zone = 'us-central1-a',
  [ValidateSet('e2-micro', 'e2-small', 'e2-medium')]
  [string]$MachineType = 'e2-small',
  [string]$InstanceName = 'ciphex-v7-live',
  [string]$ArtifactRepo = 'ciphex',
  [string]$DataDiskName = 'ciphex-v7-data',
  [int]$DataDiskSizeGb = 10,
  [ValidateSet('pd-standard', 'pd-balanced')]
  [string]$DataDiskType = 'pd-balanced',
  [string]$BillingAccount = '',
  [switch]$CreateProject,
  [switch]$ReserveStaticIp
)

$ErrorActionPreference = 'Stop'
$GcloudBin = if (Get-Command gcloud.cmd -ErrorAction SilentlyContinue) { 'gcloud.cmd' } else { 'gcloud' }

function Invoke-Gcloud {
  param([string[]]$Arguments)
  Write-Host ("$GcloudBin " + ($Arguments -join ' ')) -ForegroundColor DarkGray
  & $GcloudBin @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "gcloud command failed (exit $LASTEXITCODE): $GcloudBin $($Arguments -join ' ')"
  }
}

function Test-GcloudExists {
  param([string[]]$Arguments)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $GcloudBin @Arguments 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
  } finally {
    $ErrorActionPreference = $prev
  }
}

$SaName = 'ciphex-vm-sa'
$SaEmail = "$SaName@$ProjectId.iam.gserviceaccount.com"
$BackupBucket = "$ProjectId-ciphex-state-backups"
$KeeperSecret = 'ciphex-keeper-key'
$BackupSecret = 'ciphex-backup-passphrase'
$StaticIpName = "$InstanceName-ip"

Write-Host "=== cipheX Ranked v7 GCP Infrastructure Setup ===" -ForegroundColor Cyan
Write-Host "Project:      $ProjectId"
Write-Host "Region/Zone:  $Region / $Zone"
Write-Host "MachineType:  $MachineType"
if ($MachineType -eq 'e2-micro') {
  Write-Host "Data Disk:    (boot disk only — 20 GB pd-standard Always Free)"
} else {
  Write-Host "Data Disk:    $DataDiskName ($DataDiskSizeGb GB $DataDiskType)"
}
Write-Host "Backup GCS:   gs://$BackupBucket"
Write-Host "Static IPv4:  $($ReserveStaticIp.IsPresent)"

if (-not $PSCmdlet.ShouldProcess($ProjectId, 'Provision cipheX Ranked v7 GCP resources')) {
  return
}

if ($CreateProject -and -not (Test-GcloudExists @('projects', 'describe', $ProjectId))) {
  Write-Host "`n[0/8] Creating new GCP project ($ProjectId)..." -ForegroundColor Yellow
  Invoke-Gcloud @('projects', 'create', $ProjectId, '--name=cipheX Ranked v7')
}
if ($BillingAccount) {
  Write-Host "`n[0/8] Linking billing account ($BillingAccount) to $ProjectId..." -ForegroundColor Yellow
  Invoke-Gcloud @('billing', 'projects', 'link', $ProjectId, "--billing-account=$BillingAccount")
}

Invoke-Gcloud @('config', 'set', 'project', $ProjectId)

Write-Host "`n[1/8] Enabling required Google Cloud APIs..." -ForegroundColor Yellow
Invoke-Gcloud @(
  'services', 'enable',
  'compute.googleapis.com',
  'artifactregistry.googleapis.com',
  'cloudbuild.googleapis.com',
  'secretmanager.googleapis.com',
  'storage.googleapis.com',
  'logging.googleapis.com',
  'monitoring.googleapis.com',
  'iap.googleapis.com',
  "--project=$ProjectId"
)

Write-Host "`n[2/8] Creating least-privilege VM service account ($SaEmail)..." -ForegroundColor Yellow
if (-not (Test-GcloudExists @('iam', 'service-accounts', 'describe', $SaEmail, "--project=$ProjectId"))) {
  Invoke-Gcloud @(
    'iam', 'service-accounts', 'create', $SaName,
    '--display-name=cipheX Ranked v7 Live VM',
    "--project=$ProjectId"
  )
}

Write-Host "`n[3/8] Creating Artifact Registry repository ($ArtifactRepo in $Region)..." -ForegroundColor Yellow
if (-not (Test-GcloudExists @('artifacts', 'repositories', 'describe', $ArtifactRepo, "--location=$Region", "--project=$ProjectId"))) {
  Invoke-Gcloud @(
    'artifacts', 'repositories', 'create', $ArtifactRepo,
    '--repository-format=docker',
    "--location=$Region",
    '--description=cipheX Ranked v7 container images',
    "--project=$ProjectId"
  )
}
Invoke-Gcloud @(
  'artifacts', 'repositories', 'add-iam-policy-binding', $ArtifactRepo,
  "--location=$Region",
  "--member=serviceAccount:$SaEmail",
  '--role=roles/artifactregistry.reader',
  "--project=$ProjectId"
)

Write-Host "`n[4/8] Creating private encrypted-backup GCS bucket (gs://$BackupBucket)..." -ForegroundColor Yellow
if (-not (Test-GcloudExists @('storage', 'buckets', 'describe', "gs://$BackupBucket", "--project=$ProjectId"))) {
  Invoke-Gcloud @(
    'storage', 'buckets', 'create', "gs://$BackupBucket",
    "--location=$Region",
    '--uniform-bucket-level-access',
    '--public-access-prevention',
    "--project=$ProjectId"
  )
  $lifecycleFile = Join-Path $env:TEMP 'ciphex-backup-lifecycle.json'
  '{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}' | Set-Content -Path $lifecycleFile -Encoding ASCII
  Invoke-Gcloud @('storage', 'buckets', 'update', "gs://$BackupBucket", "--lifecycle-file=$lifecycleFile", "--project=$ProjectId")
  Remove-Item $lifecycleFile -Force -ErrorAction SilentlyContinue
}
Invoke-Gcloud @(
  'storage', 'buckets', 'add-iam-policy-binding', "gs://$BackupBucket",
  "--member=serviceAccount:$SaEmail",
  '--role=roles/storage.objectUser',
  "--project=$ProjectId"
)

Write-Host "`n[5/8] Creating Secret Manager secrets (shells only; no key material transmitted)..." -ForegroundColor Yellow
foreach ($sec in @($KeeperSecret, $BackupSecret)) {
  if (-not (Test-GcloudExists @('secrets', 'describe', $sec, "--project=$ProjectId"))) {
    Invoke-Gcloud @('secrets', 'create', $sec, '--replication-policy=automatic', "--project=$ProjectId")
  }
  Invoke-Gcloud @(
    'secrets', 'add-iam-policy-binding', $sec,
    "--member=serviceAccount:$SaEmail",
    '--role=roles/secretmanager.secretAccessor',
    "--project=$ProjectId"
  )
}

Write-Host "`n[6/8] Granting minimal logging/monitoring write roles..." -ForegroundColor Yellow
foreach ($role in @('roles/logging.logWriter', 'roles/monitoring.metricWriter')) {
  Invoke-Gcloud @(
    'projects', 'add-iam-policy-binding', $ProjectId,
    "--member=serviceAccount:$SaEmail",
    "--role=$role",
    '--condition=None'
  )
}

Write-Host "`n[7/8] Configuring VPC firewall rules (HTTP/HTTPS public, SSH IAP-only)..." -ForegroundColor Yellow
if (-not (Test-GcloudExists @('compute', 'firewall-rules', 'describe', 'ciphex-allow-web', "--project=$ProjectId"))) {
  Invoke-Gcloud @(
    'compute', 'firewall-rules', 'create', 'ciphex-allow-web',
    '--allow=tcp:80,tcp:443',
    '--target-tags=ciphex-live',
    '--source-ranges=0.0.0.0/0',
    '--description=Allow public HTTP/HTTPS to cipheX Caddy proxy',
    "--project=$ProjectId"
  )
}
if (-not (Test-GcloudExists @('compute', 'firewall-rules', 'describe', 'ciphex-allow-iap-ssh', "--project=$ProjectId"))) {
  Invoke-Gcloud @(
    'compute', 'firewall-rules', 'create', 'ciphex-allow-iap-ssh',
    '--allow=tcp:22',
    '--target-tags=ciphex-live',
    '--source-ranges=35.235.240.0/20',
    '--description=Allow SSH only via Google Cloud IAP',
    "--project=$ProjectId"
  )
}

$AddressArg = $null
if ($ReserveStaticIp) {
  if (-not (Test-GcloudExists @('compute', 'addresses', 'describe', $StaticIpName, "--region=$Region", "--project=$ProjectId"))) {
    Invoke-Gcloud @(
      'compute', 'addresses', 'create', $StaticIpName,
      "--region=$Region",
      '--network-tier=STANDARD',
      "--project=$ProjectId"
    )
  }
  $StaticIp = (& $GcloudBin compute addresses describe $StaticIpName "--region=$Region" "--project=$ProjectId" --format='value(address)').Trim()
  Write-Host "Reserved Static IPv4 (STANDARD tier): $StaticIp" -ForegroundColor Green
  $AddressArg = "--address=$StaticIp"
}

Write-Host "`n[8/8] Provisioning Persistent Disk and Compute Engine VM ($InstanceName)..." -ForegroundColor Yellow
if ($MachineType -ne 'e2-micro') {
  if (-not (Test-GcloudExists @('compute', 'disks', 'describe', $DataDiskName, "--zone=$Zone", "--project=$ProjectId"))) {
    Invoke-Gcloud @(
      'compute', 'disks', 'create', $DataDiskName,
      "--zone=$Zone",
      "--size=${DataDiskSizeGb}GB",
      "--type=$DataDiskType",
      "--project=$ProjectId"
    )
  }
}

if (-not (Test-GcloudExists @('compute', 'instances', 'describe', $InstanceName, "--zone=$Zone", "--project=$ProjectId"))) {
  $vmArgs = @(
    'compute', 'instances', 'create', $InstanceName,
    "--zone=$Zone",
    "--machine-type=$MachineType",
    '--image-family=debian-12',
    '--image-project=debian-cloud',
    '--boot-disk-size=20GB',
    '--boot-disk-type=pd-standard',
    '--network-tier=STANDARD',
    '--tags=ciphex-live',
    "--service-account=$SaEmail",
    '--scopes=https://www.googleapis.com/auth/cloud-platform',
    "--project=$ProjectId"
  )
  if ($AddressArg) { $vmArgs += $AddressArg }
  if ($MachineType -ne 'e2-micro') {
    $vmArgs += "--disk=name=$DataDiskName,device-name=ciphex-data,mode=rw,boot=no,auto-delete=no"
  }
  Invoke-Gcloud $vmArgs
}

$ExternalIp = (& $GcloudBin compute instances describe $InstanceName "--zone=$Zone" "--project=$ProjectId" --format='value(networkInterfaces[0].accessConfigs[0].natIP)').Trim()

Write-Host "`n=== Infrastructure Setup Complete ===" -ForegroundColor Green
Write-Host "VM External IP: $ExternalIp" -ForegroundColor Cyan
Write-Host ""
Write-Host "NEXT STEPS (run locally; NEVER paste keys into chat):" -ForegroundColor Yellow
Write-Host "1. Add your dedicated Sepolia keeper hex key file to Secret Manager:"
Write-Host "   gcloud secrets versions add $KeeperSecret --data-file=.\var\keeper.key --project=$ProjectId"
Write-Host "2. Generate and store a random backup encryption passphrase:"
Write-Host "   -join ((1..48) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) }) | Set-Content -NoNewline .\var\backup.pass"
Write-Host "   gcloud secrets versions add $BackupSecret --data-file=.\var\backup.pass --project=$ProjectId"
Write-Host "   Remove-Item .\var\backup.pass"
Write-Host "3. Point your DNS A record (or use ciphex.$($ExternalIp -replace '\.','-').sslip.io) to $ExternalIp"
Write-Host "4. Deploy the Ranked v7 application with .\deploy\gcp\deploy.ps1"
