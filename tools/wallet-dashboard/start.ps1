<#
.SYNOPSIS
  Start the local-only cipheX Admin & Sponsor Wallet Dashboard on http://127.0.0.1:18880.
#>
param(
  [string]$AdminAddress = '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E',
  [string]$SoloRpc = 'https://ethereum-sepolia-rpc.publicnode.com',
  [int]$Port = 18880
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$KeeperPath = Join-Path $RepoRoot 'var\keeper.key'
if (-not (Test-Path $KeeperPath)) {
  throw "Keeper key file not found at $KeeperPath"
}

Write-Host "Starting local wallet dashboard at http://127.0.0.1:$Port ..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray

& docker run --rm `
  --name ciphex-wallet-dashboard `
  -p "127.0.0.1:${Port}:${Port}" `
  -e "WALLET_PORT=$Port" `
  -e "CIPHEX_ADMIN=$AdminAddress" `
  -e "SOLO_RPC=$SoloRpc" `
  -v "${PSScriptRoot}:/runner/dashboard:ro" `
  -v "${KeeperPath}:/run/secrets/keeper:ro" `
  ciphex /runner/dashboard/server.mjs
