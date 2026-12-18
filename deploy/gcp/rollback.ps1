<#
.SYNOPSIS
  Inspect or execute a code-only rollback using a verified release record.
.DESCRIPTION
  Default is read-only. Current state and transaction journals are retained.
  No Force bypass exists. The previous registry digest is taken from the record;
  pending and queued transactions, snapshot and health checks still apply.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-z][a-z0-9-]{4,62}$')][string]$ProjectId,
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^\d{8}T\d{6}Z-[a-f0-9]{8}$')][string]$ReleaseId,
  [ValidatePattern('^[a-z][a-z0-9-]+$')][string]$Zone = 'us-central1-a',
  [ValidatePattern('^[a-z][a-z0-9-]+$')][string]$InstanceName = 'ciphex-v7-live',
  [switch]$Apply,
  [switch]$CompatibleState
)
& (Join-Path $PSScriptRoot 'upgrade.ps1') -ProjectId $ProjectId -RollbackRelease $ReleaseId -Zone $Zone -InstanceName $InstanceName -Apply:$Apply -CompatibleState:$CompatibleState
