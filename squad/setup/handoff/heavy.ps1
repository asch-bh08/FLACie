# Runs a heavy command when its LANE has a free slot, across all agents on this PC.
# Usage:  powershell -NoProfile -File C:\FLACie-handoff\heavy.ps1 -Dir <working dir> -Cmd "<command line>" [-Lane phone|web|main]
# Waits for a free slot of the lane, runs the command in <working dir>, gives the slot back, exits with the command's exit code (99 = no slot came free).
# Lanes: 'phone' (gradle, emulator walks) and 'main' (dotnet build/test/publish, Playwright, anything else) run side by side.
# With no -Lane the lane is guessed from the command: playwright/npx -> web (= main), gradle/emulator/run-android -> phone, else main.
# How many run at once is in C:\FLACie-handoff\pc.json (phoneSlots, mainSlots, avds); without that file, or without a number, one each.
# The command finds its place in the environment: FLACIE_LANE, FLACIE_SLOT (1, 2, ...) and, outside main, FLACIE_AVD (the emulator of that slot).
# C:\FLACie-handoff\heavy.ps1 may be this file, or one line (the 98 is there so arguments that don't fit never count as a job that went well):
#   $global:LASTEXITCODE = 98; & '<repo>\squad\setup\handoff\heavy.ps1' @args; exit $LASTEXITCODE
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
# 'web' and 'main' share their slots; the Playwright specs also share one mock library, so of those only one runs at a time however many slots there are
$web = $Lane -eq 'web'; if ($web) { $Lane = 'main' }
# started from inside a job that holds this lane (web-shot.mjs builds through here): run it, or it waits for itself and everybody behind it (23 Dec 2026)
if (("$env:FLACIE_HELD" -split ',') -contains $Lane) { Set-Location $Dir; [Environment]::CurrentDirectory = (Resolve-Path $Dir).Path; Write-Host "[heavy:$Lane] inside the job that has the lane: $Cmd"; & cmd.exe /c $Cmd; exit $LASTEXITCODE }
$pcFile = if ($env:FLACIE_PC_JSON) { $env:FLACIE_PC_JSON } else { 'C:\FLACie-handoff\pc.json' }
$pc = $null
if (Test-Path -LiteralPath $pcFile) { try { $pc = [IO.File]::ReadAllText($pcFile) | ConvertFrom-Json } catch { Write-Host "[heavy:$Lane] $pcFile can't be read, so one job at a time: $($_.Exception.Message)" } }
$avds = @($pc.avds | Where-Object { $_ })
$slots = 1; if ($pc -and $pc."${Lane}Slots") { $slots = [Math]::Max(1, [int]$pc."${Lane}Slots") }
if ($Lane -eq 'phone' -and $avds.Count) { $slots = [Math]::Min($slots, $avds.Count) }   # an emulator each

$sw = [Diagnostics.Stopwatch]::StartNew(); $all = @(); $held = @()
function New-Lock($name) { New-Object System.Threading.Mutex($false, "Global\FLACieHeavyRun-$name") }
# the place of the lock that came free (the first one when several are), or -1 when the time is up
function Wait-Lock($locks) {
  $left = [Math]::Max(0, $WaitMinutes * 60000 - $sw.ElapsedMilliseconds)
  try { $i = [Threading.WaitHandle]::WaitAny([Threading.WaitHandle[]]$locks, [int]$left); if ($i -eq [Threading.WaitHandle]::WaitTimeout) { -1 } else { $i } }
  catch { $x = $_.Exception; while ($x -and $x -isnot [Threading.AbandonedMutexException]) { $x = $x.InnerException }; if (-not $x) { throw }; $x.MutexIndex }   # its holder died: ours now
}
try {
  if ($web -and $slots -gt 1) {
    $w = New-Lock 'web'; $all += $w
    if ((Wait-Lock @($w)) -lt 0) { Write-Error "heavy lock (web) not acquired in $WaitMinutes min"; exit 99 }
    $held += $w
  }
  # slot 1 keeps the name the lock always had, so an older copy of this script and this one still wait for each other
  $locks = @(1..$slots | ForEach-Object { New-Lock $(if ($_ -eq 1) { $Lane } else { "$Lane-$_" }) }); $all += $locks
  $got = Wait-Lock $locks
  if ($got -lt 0) { Write-Error "heavy lock ($Lane) not acquired in $WaitMinutes min"; exit 99 }
  $held += $locks[$got]; $slot = $got + 1
  $env:FLACIE_LANE = $Lane; $env:FLACIE_SLOT = "$slot"
  $env:FLACIE_AVD = if ($Lane -eq 'main') { $null } elseif ($avds.Count -ge $slot) { $avds[$slot - 1] } elseif ($slot -eq 1) { 'flacie_phone' } else { "flacie_phone_$slot" }
  $tag = if ($slots -gt 1) { "[heavy:$Lane $slot/$slots]" } else { "[heavy:$Lane]" }
  if ($sw.Elapsed.TotalSeconds -gt 2) { Write-Host ("$tag waited {0:n0}s for the lock" -f $sw.Elapsed.TotalSeconds) }
  Set-Location $Dir
  [Environment]::CurrentDirectory = (Resolve-Path $Dir).Path  # cmd.exe starts in the process's folder, which Set-Location doesn't move
  Write-Host "$tag start: $Cmd  (in $Dir) at $(Get-Date -Format s)"
  # a build takes what the others leave (23 Dec 2026): at the chats' own priority every small command stood in line behind the compiler, 0.7 to 1.1 s
  # and at worst 6.7 s each instead of 0.2. Never for an emulator or browser tests: their timing counts.
  $build = $Cmd -match 'gradle|dotnet (build|publish)' -and $Cmd -notmatch 'run-android|emulator|-android\.mjs|playwright|ship-'
  if ($build) { $me = [Diagnostics.Process]::GetCurrentProcess(); $was = $me.PriorityClass; $me.PriorityClass = 'Idle' }
  $env:FLACIE_HELD = "$env:FLACIE_HELD,$Lane"
  & cmd.exe /c $Cmd
  $code = $LASTEXITCODE
  Write-Host "$tag end: exit $code at $(Get-Date -Format s)"
  exit $code
} finally {
  if ($build) { $me.PriorityClass = $was }
  foreach ($m in $held) { try { $m.ReleaseMutex() } catch {} }
  foreach ($m in $all) { $m.Dispose() }
}
