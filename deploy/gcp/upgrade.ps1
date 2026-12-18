<#
.SYNOPSIS
  Preflight or apply a state-preserving cipheX image upgrade over IAP.
.DESCRIPTION
  Default is read-only. Install release.py separately (see docs/release-operations.md).
  -Apply stops only app, verifies pending+queued, creates and verifies an encrypted
  full snapshot, preserves .env except CIPHEX_IMAGE, then replaces app and preview.
  No secrets or state files are transferred to this workstation.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-z][a-z0-9-]{4,62}$')][string]$ProjectId,
  [ValidatePattern('^[a-z0-9][a-z0-9./_-]+@sha256:[a-f0-9]{64}$')][string]$Image = '',
  [ValidatePattern('^\d{8}T\d{6}Z-[a-f0-9]{8}$')][string]$RollbackRelease = '',
  [ValidateSet('0x9A055E45b4Ea63A05B5092d78e613F6A881De36E')][string]$Maintainer = '',
  [ValidatePattern('^[a-z][a-z0-9-]+$')][string]$Zone = 'us-central1-a',
  [ValidatePattern('^[a-z][a-z0-9-]+$')][string]$InstanceName = 'ciphex-v7-live',
  [switch]$Apply,
  [switch]$CompatibleState
)
$ErrorActionPreference = 'Stop'
if ($Image -and $RollbackRelease) { throw 'Choose Image or RollbackRelease, not both.' }
if ($Maintainer -and (-not $Image -or $RollbackRelease)) { throw 'Maintainer requires an upgrade Image and cannot be combined with rollback.' }
if ($Apply -and (-not $CompatibleState -or (-not $Image -and -not $RollbackRelease))) {
  throw 'Apply requires a target and -CompatibleState after compatibility validation.'
}
$GcloudBin = if (Get-Command gcloud.cmd -ErrorAction SilentlyContinue) { 'gcloud.cmd' } else { 'gcloud' }
if (-not (Get-Command $GcloudBin -ErrorAction SilentlyContinue)) {
  $UserSdk = Join-Path $env:LOCALAPPDATA 'Google\Cloud SDK\google-cloud-sdk\bin\gcloud.cmd'
  if (-not (Test-Path -LiteralPath $UserSdk)) { throw 'Google Cloud SDK is not available.' }
  $GcloudBin = $UserSdk
}
# Values are validated; no multiline cmd.exe argument or secrets are used.
$RemoteCommand = 'sudo python3 /opt/ciphex/deploy/gcp/release.py'
if ($RollbackRelease) {
  $RemoteCommand += " rollback --release /var/lib/ciphex/releases/$RollbackRelease.json"
} elseif ($Image) {
  $RemoteCommand += " upgrade --image $Image"
} else { $RemoteCommand += ' preflight' }
if ($Maintainer) { $RemoteCommand += " --maintainer $Maintainer" }
if ($Apply) { $RemoteCommand += ' --apply --compatible-state' }
Write-Host $(if ($Apply) { 'Executing controlled release; app downtime is expected.' } else { 'Read-only release preflight; no services will be stopped.' })
& $GcloudBin compute ssh $InstanceName --tunnel-through-iap "--zone=$Zone" "--project=$ProjectId" "--command=$RemoteCommand" --quiet
if ($LASTEXITCODE -ne 0) { throw "Release command stopped (exit $LASTEXITCODE). Inspect restricted operator state; do not retry blindly." }
