<#
.SYNOPSIS
  Roll back cipheX Ranked v7 on Compute Engine to a previous immutable Artifact Registry SHA tag.
.DESCRIPTION
  Verifies that /var/lib/ciphex/matches/treasury/transactions.json has no pending in-flight
  transaction (unless -Force is passed), updates CIPHEX_IMAGE in /etc/ciphex/.env, restarts
  ciphex.service, and verifies container health.
.EXAMPLE
  .\deploy\gcp\rollback.ps1 -ProjectId "my-ciphex-project" -ImageTag "3d4d287"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [Parameter(Mandatory = $true)]
  [string]$ImageTag,

  [string]$Region = 'us-central1',
  [string]$Zone = 'us-central1-a',
  [string]$InstanceName = 'ciphex-v7-live',
  [string]$ArtifactRepo = 'ciphex',
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$GcloudBin = if (Get-Command gcloud.cmd -ErrorAction SilentlyContinue) { 'gcloud.cmd' } else { 'gcloud' }

$TargetImage = "$Region-docker.pkg.dev/$ProjectId/$ArtifactRepo/app:$ImageTag"
Write-Host "Rolling back $InstanceName to $TargetImage..." -ForegroundColor Yellow

$forceVal = if ($Force) { '1' } else { '0' }
$remoteCmd = "bash -ceu 'TX=/var/lib/ciphex/matches/treasury/transactions.json; if [ $forceVal != 1 ] && [ -f \$TX ]; then sudo python3 -c \"import json,sys; d=json.load(open(\x27/var/lib/ciphex/matches/treasury/transactions.json\x27)); sys.exit(0 if d.get(\x27pending\x27) is None else 1)\"; fi; sudo docker pull $TargetImage; sudo sed -i \"s|^CIPHEX_IMAGE=.*|CIPHEX_IMAGE=$TargetImage|\" /etc/ciphex/.env; sudo systemctl restart ciphex.service; sudo docker ps --format \"table {{.Names}}\\t{{.Status}}\"'"

& $GcloudBin compute ssh $InstanceName --tunnel-through-iap "--zone=$Zone" "--project=$ProjectId" "--command=$remoteCmd"
if ($LASTEXITCODE -ne 0) {
  throw "Rollback failed with exit code $LASTEXITCODE"
}
Write-Host "Rollback complete -> $TargetImage" -ForegroundColor Green
