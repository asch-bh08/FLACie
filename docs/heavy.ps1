# Runs ONE heavy command per LANE at a time across all agents on this machine.
# Usage:  powershell -NoProfile -File C:\FLACie-handoff\heavy.ps1 -Dir <working dir> -Cmd "<command line>" [-Lane phone|web|main]
# Waits for the lane's machine-wide lock, runs the command in <working dir>, releases the lock, exits with the command's exit code.
# Lanes (new PC, 1 Dec 2026: 16 cores / 32 GB): the phone lane (gradle, emulator walks) and the web lane (Playwright specs,
# which share one mock library) run side by side; 'main' (dotnet build/test/publish, anything else) is a third lane.
# With no -Lane the lane is guessed from the command: playwright/npx -> web, gradle/emulator/run-android -> phone, else main.
param(
  [Parameter(Mandatory=$true)][string]$Cmd,
  [string]$Dir = (Get-Location).Path,
  [int]$WaitMinutes = 120,
  [string]$Lane = ''
)
if (-not $Lane) {
  if ($Cmd -match 'playwright|npx ') { $Lane = 'web' }
  elseif ($Cmd -match 'gradle|run-android|emulator|adb ') { $Lane = 'phone' }
  else { $Lane = 'main' }
}
$created = $false
$m = New-Object System.Threading.Mutex($false, "Global\FLACieHeavyRun-$Lane", [ref]$created)
$sw = [Diagnostics.Stopwatch]::StartNew()
$got = $false
try {
  try { $got = $m.WaitOne([TimeSpan]::FromMinutes($WaitMinutes)) } catch [System.Threading.AbandonedMutexException] { $got = $true }
  if (-not $got) { Write-Error "heavy lock ($Lane) not acquired in $WaitMinutes min"; exit 99 }
  if ($sw.Elapsed.TotalSeconds -gt 2) { Write-Host ("[heavy:$Lane] waited {0:n0}s for the lock" -f $sw.Elapsed.TotalSeconds) }
  Set-Location $Dir
  [Environment]::CurrentDirectory = (Resolve-Path $Dir).Path  # cmd.exe starts in the process's folder, which Set-Location doesn't move
  Write-Host "[heavy:$Lane] start: $Cmd  (in $Dir) at $(Get-Date -Format s)"
  & cmd.exe /c $Cmd
  $code = $LASTEXITCODE
  Write-Host "[heavy:$Lane] end: exit $code at $(Get-Date -Format s)"
  exit $code
} finally {
  if ($got) { try { $m.ReleaseMutex() } catch {} }
  $m.Dispose()
}
