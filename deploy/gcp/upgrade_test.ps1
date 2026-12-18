# Offline wrapper tests. Fake gcloud is a PowerShell function; no remote command runs.
$ErrorActionPreference = 'Stop'
$global:CiphexTestGcloudCalls = [System.Collections.Generic.List[object]]::new()
function global:gcloud.cmd {
  $global:CiphexTestGcloudCalls.Add([string[]]$args)
  $global:LASTEXITCODE = 0
}
function Assert-True([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw $Message }
}
$wrapper = Join-Path $PSScriptRoot 'upgrade.ps1'
$image = 'us-central1-docker.pkg.dev/test-project/ciphex/app@sha256:' + ('b' * 64)
$admin = '0x9A055E45b4Ea63A05B5092d78e613F6A881De36E'
try {
  & $wrapper -ProjectId test-project -Image $image -Maintainer $admin
  $command = [string]($global:CiphexTestGcloudCalls[-1] | Where-Object { $_ -like '--command=*' })
  Assert-True ($command -like "* upgrade --image $image --maintainer $admin") 'Read-only maintainer plan was not forwarded exactly.'
  Assert-True ($command -notlike '*--apply*') 'Read-only plan unexpectedly applied.'
  & $wrapper -ProjectId test-project -Image $image -Maintainer $admin -Apply -CompatibleState
  $command = [string]($global:CiphexTestGcloudCalls[-1] | Where-Object { $_ -like '--command=*' })
  Assert-True ($command -like '*--apply --compatible-state') 'Explicit apply flags were not forwarded.'
  $count = $global:CiphexTestGcloudCalls.Count
  $rejected = $false
  try { & $wrapper -ProjectId test-project -RollbackRelease '20261218T100000Z-12345678' -Maintainer $admin } catch { $rejected = $true }
  Assert-True $rejected 'Maintainer was accepted on rollback.'
  Assert-True ($global:CiphexTestGcloudCalls.Count -eq $count) 'Rejected invocation reached gcloud.'
  & $wrapper -ProjectId test-project -RollbackRelease '20261218T100000Z-12345678'
  $command = [string]($global:CiphexTestGcloudCalls[-1] | Where-Object { $_ -like '--command=*' })
  Assert-True ($command -like '* rollback --release /var/lib/ciphex/releases/20261218T100000Z-12345678.json') 'Rollback record was not forwarded.'
  Assert-True ($command -notlike '*--maintainer*') 'Rollback assigned a new maintainer.'
  Write-Output 'PASS: four offline wrapper scenarios; no remote calls.'
} finally {
  Remove-Item Function:\gcloud.cmd
}
