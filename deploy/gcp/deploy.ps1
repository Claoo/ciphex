<#
.SYNOPSIS
  Build, push, and deploy cipheX Ranked v7 + Caddy onto the Google Cloud Compute Engine VM.
.DESCRIPTION
  Builds the cipheX app image (tagged with immutable git SHA) and custom Caddy rate-limit image
  via Cloud Build into Artifact Registry, bootstraps the VM if needed, uploads Compose/Caddy/systemd
  files via IAP, writes /etc/ciphex/.env & /etc/ciphex/preview-origin, and starts ciphex.service.
.EXAMPLE
  .\deploy\gcp\deploy.ps1 `
    -ProjectId "my-ciphex-project" `
    -Domain "ciphex.example.com" `
    -Sponsor "0x..." `
    -Organizers "0x..." `
    -SoloRpc "https://eth-sepolia.g.alchemy.com/v2/..."
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [Parameter(Mandatory = $true)]
  [string]$Domain,

  [Parameter(Mandatory = $true)]
  [string]$Sponsor,

  [Parameter(Mandatory = $true)]
  [string]$Organizers,

  [ValidatePattern('^$|^0x[0-9a-fA-F]{40}(,0x[0-9a-fA-F]{40})*$')]
  [string]$Maintainers = '',

  [string]$Backing = '0x9216F67a276B4bf1D883C4Ec24095C2bc53C2ef4',
  [string]$Wrapper = '0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB',
  [string]$LinkCredits = '',
  [string]$FactoryV8 = '',
  [string]$CheckoutV8 = '',
  [string]$FactoryV9 = '',
  # Deprecated compatibility argument: Ranked gas uses the sponsor's actual balance.
  [string]$MaxGasEth = '',
  [string]$SoloRpc = 'https://ethereum-sepolia-rpc.publicnode.com',

  [string]$Region = 'us-central1',
  [string]$Zone = 'us-central1-a',
  [string]$InstanceName = 'ciphex-v7-live',
  [string]$ArtifactRepo = 'ciphex',
  [string]$ReuseAppImage = '',
  [switch]$SkipCaddyBuild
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

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$GitSha = (& git -C $RepoRoot rev-parse --short HEAD).Trim()
if (-not $GitSha) { throw 'Could not determine git SHA.' }
$Stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss')
$ImageTag = "v7-$GitSha-$Stamp"

$RegistryBase = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepo"
$AppImage = if ($ReuseAppImage) { $ReuseAppImage } else { "$RegistryBase/app:$ImageTag" }
$CaddyImage = "$RegistryBase/caddy:2.9-ratelimit"
$BackupBucket = "$ProjectId-ciphex-state-backups"

Write-Host "=== Deploying cipheX Ranked v7 ($ImageTag) to $InstanceName ($Zone) ===" -ForegroundColor Cyan
Write-Host "Public Origin: https://$Domain"
Write-Host "App Image:     $AppImage"
Write-Host "Caddy Image:   $CaddyImage"

if (-not $ReuseAppImage) {
  Write-Host "`n[1/5] Building and pushing app image via Cloud Build..." -ForegroundColor Yellow
  Push-Location $RepoRoot
  try {
    Invoke-Gcloud @(
      'builds', 'submit', '.',
      "--region=$Region",
      "--tag=$AppImage",
      "--project=$ProjectId"
    )
  } finally {
    Pop-Location
  }
} else {
  Write-Host "`n[1/5] Reusing existing app image: $AppImage" -ForegroundColor DarkGray
}

if (-not $SkipCaddyBuild) {
  Write-Host "`n[2/5] Building custom Caddy (with caddy-ratelimit) via Cloud Build..." -ForegroundColor Yellow
  $caddyBuildDir = Join-Path $env:TEMP "ciphex-caddy-$GitSha"
  New-Item -ItemType Directory -Path $caddyBuildDir -Force | Out-Null
  try {
    Copy-Item (Join-Path $PSScriptRoot 'Dockerfile.caddy') (Join-Path $caddyBuildDir 'Dockerfile') -Force
    Invoke-Gcloud @(
      'builds', 'submit', $caddyBuildDir,
      "--region=$Region",
      "--tag=$CaddyImage",
      "--project=$ProjectId"
    )
  } finally {
    Remove-Item $caddyBuildDir -Recurse -Force -ErrorAction SilentlyContinue
  }
} else {
  Write-Host "`n[2/5] Skipping Caddy build (-SkipCaddyBuild set)." -ForegroundColor DarkGray
}

Write-Host "`n[3/5] Preparing staging bundle and uploading via IAP..." -ForegroundColor Yellow
$stageParent = Join-Path $env:TEMP "ciphex-stage-$Stamp"
$stageDir = Join-Path $stageParent 'ciphex-stage'
New-Item -ItemType Directory -Path (Join-Path $stageDir 'deploy\gcp') -Force | Out-Null
try {
  Copy-Item (Join-Path $RepoRoot 'compose.yaml') $stageDir
  Copy-Item (Join-Path $RepoRoot 'compose.sepolia.yaml') $stageDir
  foreach ($f in @('compose.gcp.yaml', 'Caddyfile', 'ciphex.service', 'vm-bootstrap.sh', 'backup-state.sh', 'ciphex-backup.service', 'ciphex-backup.timer')) {
    Copy-Item (Join-Path $PSScriptRoot $f) (Join-Path $stageDir "deploy\gcp\$f")
  }

  $envLines = @(
    "GCP_PROJECT_ID=$ProjectId"
    "GCP_REGION=$Region"
    "CIPHEX_DOMAIN=$Domain"
    "CIPHEX_IMAGE=$AppImage"
    "CADDY_IMAGE=$CaddyImage"
    "CIPHEX_SPONSOR=$Sponsor"
    "CIPHEX_BACKING=$Backing"
    "CIPHEX_WRAPPER=$Wrapper"
    "CIPHEX_LINK_CREDITS=$LinkCredits"
    "CIPHEX_FACTORY_V8=$FactoryV8"
    "CIPHEX_CHECKOUT_V8=$CheckoutV8"
    "CIPHEX_FACTORY_V9=$FactoryV9"
    "CIPHEX_ORGANIZERS=$Organizers"
    "CIPHEX_MAINTAINERS=$Maintainers"
    "SOLO_RPC=$SoloRpc"
    "CIPHEX_KEEPER_FILE=/run/ciphex/keeper"
    "CIPHEX_KEEPER_SECRET=ciphex-keeper-key"
    "CIPHEX_BACKUP_BUCKET=$BackupBucket"
    "CIPHEX_BACKUP_PASSPHRASE_SECRET=ciphex-backup-passphrase"
  )
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText((Join-Path $stageDir 'ciphex.env'), (($envLines -join "`n") + "`n"), $utf8NoBom)
  [System.IO.File]::WriteAllText((Join-Path $stageDir 'preview-origin'), "https://$Domain`n", $utf8NoBom)

  $installLines = @(
    '#!/usr/bin/env bash'
    'set -euo pipefail'
    'for f in /tmp/ciphex-stage/deploy/gcp/*.sh /tmp/ciphex-stage/deploy/gcp/*.service /tmp/ciphex-stage/deploy/gcp/*.timer /tmp/ciphex-stage/deploy/gcp/Caddyfile; do tr -d "\015" < "$f" > "$f.lf" && mv "$f.lf" "$f"; done'
    'sudo chmod +x /tmp/ciphex-stage/deploy/gcp/vm-bootstrap.sh /tmp/ciphex-stage/deploy/gcp/backup-state.sh'
    "sudo GCP_REGION=$Region /tmp/ciphex-stage/deploy/gcp/vm-bootstrap.sh"
    'sudo cp /tmp/ciphex-stage/compose.yaml /tmp/ciphex-stage/compose.sepolia.yaml /opt/ciphex/'
    'sudo cp /tmp/ciphex-stage/deploy/gcp/* /opt/ciphex/deploy/gcp/'
    'sudo cp /tmp/ciphex-stage/deploy/gcp/Caddyfile /etc/ciphex/Caddyfile'
    'sudo cp /tmp/ciphex-stage/ciphex.env /etc/ciphex/.env'
    'sudo cp /tmp/ciphex-stage/preview-origin /etc/ciphex/preview-origin'
    'sudo chmod 0600 /etc/ciphex/.env'
    'sudo chmod 0644 /etc/ciphex/Caddyfile /etc/ciphex/preview-origin'
    'sudo cp /opt/ciphex/deploy/gcp/ciphex.service /etc/systemd/system/ciphex.service'
    'sudo cp /opt/ciphex/deploy/gcp/ciphex-backup.service /etc/systemd/system/ciphex-backup.service'
    'sudo cp /opt/ciphex/deploy/gcp/ciphex-backup.timer /etc/systemd/system/ciphex-backup.timer'
    'sudo rm -rf /tmp/ciphex-stage'
    'sudo systemctl daemon-reload'
    'sudo systemctl enable ciphex.service ciphex-backup.timer'
    "sudo docker pull $AppImage"
    "sudo docker pull $CaddyImage"
    'sudo systemctl restart ciphex.service'
    'sudo systemctl start ciphex-backup.timer'
    'sudo docker ps --format "table {{.Names}}\t{{.Status}}"'
  )
  [System.IO.File]::WriteAllText((Join-Path $stageDir 'install.sh'), (($installLines -join "`n") + "`n"), $utf8NoBom)

  Invoke-Gcloud @(
    'compute', 'ssh', $InstanceName,
    '--tunnel-through-iap',
    "--zone=$Zone", "--project=$ProjectId",
    '--command=rm -rf /tmp/ciphex-stage'
  )
  Invoke-Gcloud @(
    'compute', 'scp', '--recurse', '--tunnel-through-iap',
    "--zone=$Zone", "--project=$ProjectId",
    "$stageDir", "${InstanceName}:/tmp/"
  )
} finally {
  Remove-Item $stageParent -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "`n[4/5] Bootstrapping VM, installing systemd units, and starting ciphex.service..." -ForegroundColor Yellow
Invoke-Gcloud @(
  'compute', 'ssh', $InstanceName,
  '--tunnel-through-iap',
  "--zone=$Zone", "--project=$ProjectId",
  '--command=bash /tmp/ciphex-stage/install.sh'
)

Write-Host "`n[5/5] Verifying live HTTPS endpoint..." -ForegroundColor Yellow
Start-Sleep -Seconds 5
try {
  $health = Invoke-WebRequest -Uri "https://$Domain/healthz" -UseBasicParsing -TimeoutSec 20
  Write-Host "HTTPS /healthz -> $($health.StatusCode) $($health.Content.Trim())" -ForegroundColor Green
} catch {
  Write-Warning "HTTPS /healthz check did not succeed yet (DNS or Let's Encrypt issuance may still be propagating): $_"
}

Write-Host "`nDeployment complete! Next step (for fresh Ranked v7 + LinkCredits contracts with 0 games):" -ForegroundColor Cyan
Write-Host "  .\deploy\gcp\provision-v7.ps1 -ProjectId $ProjectId"
Write-Host "Or to provision Ranked v8 (GameFactoryV8 + MatchCheckoutV8) on top of v7:" -ForegroundColor Cyan
Write-Host "  .\deploy\gcp\provision-v8.ps1 -ProjectId $ProjectId"
Write-Host "Or to provision Ranked v9 (RankArenaV9 + GameFactoryV9) on top of v8:" -ForegroundColor Cyan
Write-Host "  .\deploy\gcp\provision-v9.ps1 -ProjectId $ProjectId"
