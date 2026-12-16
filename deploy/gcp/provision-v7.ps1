<#
.SYNOPSIS
  Provision fresh Ranked v7 core contracts + LinkCredits on Sepolia for this clean server (0 games created).
.DESCRIPTION
  Runs ranked/deploy-v7-contracts.mjs inside the VM's cipheX container over IAP SSH.
  Defaults to DRY RUN (zero transactions broadcast). Pass -Broadcast explicitly to deploy on Sepolia.
.EXAMPLE
  # Safe dry run (checks Sepolia balance, token wrapper, and estimates gas):
  .\deploy\gcp\provision-v7.ps1 -ProjectId "my-ciphex-project"

  # Live Sepolia broadcast (deploys all 8 Ranked v7 contracts + LinkCredits, then restarts ciphex.service):
  .\deploy\gcp\provision-v7.ps1 -ProjectId "my-ciphex-project" -Broadcast
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [string]$Zone = 'us-central1-a',
  [string]$InstanceName = 'ciphex-v7-live',
  [switch]$Broadcast,
  [switch]$SkipLinkCredits
)

$ErrorActionPreference = 'Stop'
$GcloudBin = if (Get-Command gcloud.cmd -ErrorAction SilentlyContinue) { 'gcloud.cmd' } else { 'gcloud' }

$flags = @()
if ($Broadcast) {
  Write-Host "WARNING: -Broadcast will send live Sepolia transactions from the VM's CIPHEX_SPONSOR keeper key." -ForegroundColor Yellow
  $confirm = Read-Host 'Type DEPLOY-V7 to confirm broadcasting fresh Ranked v7 smart contracts on Sepolia'
  if ($confirm -ne 'DEPLOY-V7') {
    Write-Host 'Aborted. No blockchain transactions were sent.' -ForegroundColor Red
    return
  }
  $flags += '--broadcast'
} else {
  $flags += '--dry-run'
}
if ($SkipLinkCredits) {
  $flags += '--skip-link-credits'
}

$flagString = $flags -join ' '
$remoteCmd = "sudo docker compose --env-file /etc/ciphex/.env -f /opt/ciphex/compose.yaml -f /opt/ciphex/compose.sepolia.yaml -f /opt/ciphex/deploy/gcp/compose.gcp.yaml exec -T app node deploy-v7-contracts.mjs $flagString"
if ($Broadcast) {
  $remoteCmd += " && sudo systemctl restart ciphex.service && echo '[ok] Restarted ciphex.service'"
}

Write-Host ("Running deploy-v7-contracts.mjs ($flagString) on $InstanceName...") -ForegroundColor Cyan
& $GcloudBin compute ssh $InstanceName --tunnel-through-iap "--zone=$Zone" "--project=$ProjectId" "--command=$remoteCmd"
if ($LASTEXITCODE -ne 0) {
  throw "Provisioning command failed with exit code $LASTEXITCODE"
}
