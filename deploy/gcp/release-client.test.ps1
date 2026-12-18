# Standalone tests: both gcloud names are intercepted in this process only.
$ErrorActionPreference = 'Stop'
$global:ReleaseTestCalls = [System.Collections.Generic.List[object]]::new()
$global:ReleaseTestExit = 0
function global:gcloud.cmd { $global:ReleaseTestCalls.Add(@($args)); $global:LASTEXITCODE = $global:ReleaseTestExit }
function global:gcloud { $global:ReleaseTestCalls.Add(@($args)); $global:LASTEXITCODE = $global:ReleaseTestExit }
function Assert-Release($condition, $message) { if (-not $condition) { throw $message } }
try {
  $upgrade = Join-Path $PSScriptRoot 'upgrade.ps1'
  $rollback = Join-Path $PSScriptRoot 'rollback.ps1'
  $image = 'us-central1-docker.pkg.dev/test-project/ciphex/app@sha256:' + ('a' * 64)
  & $upgrade -ProjectId test-project -Image $image
  $command = $global:ReleaseTestCalls[0] | Where-Object { $_ -like '--command=*' }
  Assert-Release ($command -eq "--command=sudo python3 /opt/ciphex/deploy/gcp/release.py upgrade --image $image") 'Default must not apply or split SSH command.'
  & $upgrade -ProjectId test-project -Image $image -Apply -CompatibleState
  $command = $global:ReleaseTestCalls[1] | Where-Object { $_ -like '--command=*' }
  Assert-Release ($command.EndsWith('--apply --compatible-state')) 'Explicit apply missing.'
  & $rollback -ProjectId test-project -ReleaseId 20261218T120000Z-1234abcd
  $command = $global:ReleaseTestCalls[2] | Where-Object { $_ -like '--command=*' }
  Assert-Release ($command -eq '--command=sudo python3 /opt/ciphex/deploy/gcp/release.py rollback --release /var/lib/ciphex/releases/20261218T120000Z-1234abcd.json') 'Rollback must default to preflight and use fixed record directory.'
  $count = $global:ReleaseTestCalls.Count
  $rejected = $false
  try { & $upgrade -ProjectId test-project -Image $image -Apply } catch { $rejected = $true }
  Assert-Release ($rejected -and $global:ReleaseTestCalls.Count -eq $count) 'Apply without compatibility must not reach gcloud.'
  $rejected = $false
  try { & $upgrade -ProjectId 'project; echo unsafe' -Image $image } catch { $rejected = $true }
  Assert-Release ($rejected -and $global:ReleaseTestCalls.Count -eq $count) 'Project shell injection must be rejected.'
  $global:ReleaseTestExit = 9
  $rejected = $false
  try { & $upgrade -ProjectId test-project } catch { $rejected = $true }
  Assert-Release $rejected 'Remote failure must not report success.'
  Write-Host '6 release-client checks passed; no external commands executed.'
} finally {
  Remove-Item Function:\gcloud.cmd -ErrorAction SilentlyContinue
  Remove-Item Function:\gcloud -ErrorAction SilentlyContinue
  Remove-Variable ReleaseTestCalls,ReleaseTestExit -Scope Global -ErrorAction SilentlyContinue
}
