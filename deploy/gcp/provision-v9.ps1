<#
.SYNOPSIS
  Provision Ranked v9 contracts (RankBoardV9, RankSecretsV9, SettlementV9, RankCombatV9, RankAwardsV9, RankArenaV9, and GameFactoryV9) on Sepolia on top of existing RankEntry, MatchCheckoutV8, LinkCredits, ZAMAMock, and cZAMAMock.
.DESCRIPTION
  Runs ranked/deploy-v9-contracts.mjs inside the VM's cipheX container over IAP SSH.
  Defaults to DRY RUN (zero transactions broadcast). Pass -Broadcast explicitly to deploy on Sepolia.
  When -Broadcast is set, stops ciphex-app-1 briefly so only one writer updates /matches/treasury/transactions.json,
  runs deploy-v9-contracts.mjs --broadcast, and restarts ciphex.service.
.EXAMPLE
  # Safe dry run (checks Sepolia balance, reused RankEntry, nonce sync, and estimates gas):
  .\deploy\gcp\provision-v9.ps1 -ProjectId "my-ciphex-project"

  # Live Sepolia broadcast (deploys Ranked v9 libraries, RankArenaV9, and GameFactoryV9, then restarts ciphex.service):
  .\deploy\gcp\provision-v9.ps1 -ProjectId "my-ciphex-project" -Broadcast
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$ProjectId,

  [string]$Zone = 'us-central1-a',
  [string]$InstanceName = 'ciphex-v7-live',
  [switch]$Broadcast
)

$ErrorActionPreference = 'Stop'
$GcloudBin = if (Get-Command gcloud.cmd -ErrorAction SilentlyContinue) { 'gcloud.cmd' } else { 'gcloud' }
$dc = 'sudo docker compose --env-file /etc/ciphex/.env -f /opt/ciphex/compose.yaml -f /opt/ciphex/compose.sepolia.yaml -f /opt/ciphex/deploy/gcp/compose.gcp.yaml'

if ($Broadcast) {
  Write-Host "WARNING: -Broadcast will stop ciphex-app-1 briefly and send live Sepolia transactions from the VM's CIPHEX_SPONSOR keeper key." -ForegroundColor Yellow
  $confirm = Read-Host 'Type DEPLOY-V9 to confirm broadcasting Ranked v9 smart contracts on Sepolia'
  if ($confirm -ne 'DEPLOY-V9') {
    Write-Host 'Aborted. No blockchain transactions were sent.' -ForegroundColor Red
    return
  }
  $modeLabel = '--broadcast'
  $remoteCmd = "set -e; sudo test -s /run/ciphex/keeper || { echo '[error] /run/ciphex/keeper is missing; ensure ciphex.service is active before provisioning.' >&2; exit 1; }; trap 'sudo systemctl restart ciphex.service || true' EXIT; $dc stop app; $dc run --rm --no-deps -T --entrypoint node app deploy-v9-contracts.mjs --broadcast; trap - EXIT; sudo systemctl restart ciphex.service; echo '[ok] Restarted ciphex.service'"
} else {
  $modeLabel = '--dry-run'
  $remoteCmd = "if sudo docker ps -q --filter name=ciphex-app-1 --filter status=running | grep -q .; then $dc exec -T app node deploy-v9-contracts.mjs --dry-run; else $dc run --rm --no-deps -T --entrypoint node app deploy-v9-contracts.mjs --dry-run; fi"
}

Write-Host ("Running deploy-v9-contracts.mjs ($modeLabel) on $InstanceName...") -ForegroundColor Cyan
& $GcloudBin compute ssh $InstanceName --tunnel-through-iap "--zone=$Zone" "--project=$ProjectId" "--command=$remoteCmd"
if ($LASTEXITCODE -ne 0) {
  throw "Provisioning command failed with exit code $LASTEXITCODE"
}
