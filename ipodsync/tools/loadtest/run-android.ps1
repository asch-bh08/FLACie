# Unattended Android load measurement of FLACie against the 10,000-song mock Jellyfin, on the headless emulator.
#
#   powershell -NoProfile -File run-android.ps1 -Apk <path.apk> -Label before|after -Profile fast|slow|flaky|ratelimit
#           [-Window 120] [-Port 8296] [-Items 10000] [-Out <result.json>] [-Scenarios first-sync,scrolling,skip-burst,warm-start,kill-restore]
#
# One run = boot the AVD headless -> install the APK -> fresh mock (own process) + `pm clear` -> scenarios (run-android.mjs) -> emulator killed, mock killed.
# It boots the emulator, so run it under the machine-wide lock:
#   powershell -NoProfile -File C:\FLACie-handoff\heavy.ps1 -Dir <this dir> -Cmd "powershell -NoProfile -File run-android.ps1 -Apk ... -Label before -Profile fast"
# (run-android-matrix.ps1 does that for all four profiles.)
#
# -HoldOnly   boot + install, then wait until the file given by -StopFile exists (or -HoldMinutes pass), then tear down: a driver-development session.
# -Gpu        emulator drawing: 'host' (default, the new PC's RTX card draws the screens) or 'swiftshader_indirect' (software, for a PC without a usable GPU).
# -Reuse     do not boot/kill: use the emulator that is already online (ANDROID_SERIAL, else the one running -Avd; still needs the lock if anybody else may start one).
#
# Several at once (3z3): heavy.ps1 gives every run a slot (FLACIE_SLOT 1, 2, ... and FLACIE_AVD). A slot has its own AVD, console port (5554, 5556, ...), mock
# port (-Port, 20 further on per slot; the drivers' other ports too, through FLACIE_PORT_SHIFT), stop file and pictures folder. Slot 1 = everything as it always was.
# ANDROID_SERIAL is set here, so every adb call of this script and of the drivers goes to this run's own emulator. Other emulators are never touched:
# only the one this run started is shut down, and only its own AVD's lock files are cleared.
param(
  [string]$Apk, [string]$Label = 'run', [string]$Profile = 'fast', [int]$Window = 120, [int]$Port = 8296, [int]$Items = 10000,
  [string]$Out = '', [string]$Scenarios = 'first-sync,scrolling,skip-burst,warm-start,kill-restore',
  [string]$Avd = '', [int]$Memory = 4096, [string]$Gpu = 'host', [switch]$HoldOnly, [int]$HoldMinutes = 14, [string]$StopFile = '',
  [switch]$Reuse, [switch]$Motion, [string]$Shots = '', [int]$BootTimeoutSec = 420, [string]$Driver = 'run-android.mjs', [string]$Extra = ''
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$pcFile = if ($env:FLACIE_PC_JSON) { $env:FLACIE_PC_JSON } else { 'C:\FLACie-handoff\pc.json' }
$pc = if (Test-Path -LiteralPath $pcFile) { try { [IO.File]::ReadAllText($pcFile) | ConvertFrom-Json } catch { $null } } else { $null }
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($pc.sdk) { $pc.sdk } else { "$env:LOCALAPPDATA\Android\Sdk" }
# (a job of another lane that starts an emulator itself has that lane's slot number, which says nothing here)
$slot = if ($env:FLACIE_SLOT -match '^\d+$' -and $env:FLACIE_LANE -ne 'main') { [Math]::Max(1, [int]$env:FLACIE_SLOT) } else { 1 }
$avds = @($pc.avds | Where-Object { $_ }); $slotCount = [Math]::Max($slot, [Math]::Max(1, [int]$pc.phoneSlots))
if (-not $Avd) { $Avd = if ($env:FLACIE_AVD -and $env:FLACIE_LANE -ne 'main') { $env:FLACIE_AVD } elseif ($avds.Count -ge $slot) { $avds[$slot - 1] } else { 'flacie_phone' } }
$avdHome = if ($env:ANDROID_AVD_HOME) { $env:ANDROID_AVD_HOME } elseif ($pc.avdHome) { $pc.avdHome } elseif ($env:ANDROID_USER_HOME) { "$env:ANDROID_USER_HOME\avd" } else { "$env:USERPROFILE\.android\avd" }
$env:ANDROID_AVD_HOME = $avdHome
$own = if ($slot -gt 1) { "-slot$slot" } else { '' }
$shift = 20 * ($slot - 1); $Port += $shift; $env:FLACIE_PORT_SHIFT = "$shift"
if (-not $StopFile) { $StopFile = "$env:TEMP\flacie-android-stop$own" }
$adb = "$sdk\platform-tools\adb.exe"
$emuExe = "$sdk\emulator\emulator.exe"
if (-not $Out) { $Out = Join-Path $here "result-android-$Label-$Profile$own.json" }
if (-not $Shots) { $Shots = "C:\wt\android-shots\$Label-$Profile$own" }
New-Item -ItemType Directory -Force $Shots | Out-Null
function Log($m) { Write-Host ("[run-android {0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
function Adb { & $adb @args }

$emu = $null; $mark = Join-Path $env:TEMP "flacie-emulator-$Avd.json"   # which emulator a run started, so one left behind by a run that was killed can be told from anybody else's
$isEmu = '^(emulator|qemu-system-x86_64.*|emulator64-crash-service)\.exe$'
function Get-Emus { @(Get-CimInstance Win32_Process -Filter "Name LIKE 'emulator%' OR Name LIKE 'qemu-system%'" | Where-Object { $_.Name -match $isEmu }) }
# the emulator programs that have this AVD open (one whose command line can't be read could be it too: $unsure)
function Get-AvdEmus([switch]$unsure) {
  $n = [regex]::Escape($Avd); Get-Emus | Where-Object { if ($_.CommandLine) { $_.CommandLine -match "(-avd\s+`"?|\s`"?@)$n(`"|\s|$)" } else { $unsure } }
}
# the emulator programs started by this one (id and start time: Windows gives a number out again)
function Get-Tree($id, $since) {
  $all = @(Get-Emus | Where-Object { $_.CreationDate -ge $since }); $ids = @([int]$id)
  for ($grew = $true; $grew;) { $grew = $false; foreach ($p in $all) { if ($ids -contains [int]$p.ParentProcessId -and $ids -notcontains [int]$p.ProcessId) { $ids += [int]$p.ProcessId; $grew = $true } } }
  $all | Where-Object { $ids -contains [int]$_.ProcessId }
}
function Stop-Tree($id, $since) { Get-Tree $id $since | ForEach-Object { try { (Get-Process -Id $_.ProcessId -ErrorAction Stop).Kill() } catch { } } }
function Stop-Emulator {
  if (-not $emu) { return }
  # adb itself can hang when the emulator is in a bad way (8 Dec: two runs sat at 'shutting the emulator down' for hours): 15 s at most, then the kill below
  if (Get-Tree $emu.Id $since) { try { $k = Start-Process -FilePath $adb -ArgumentList @('-s', $serial, 'emu', 'kill') -WindowStyle Hidden -PassThru; if (-not $k.WaitForExit(15000)) { $k.Kill() } } catch { } }
  Start-Sleep -Seconds 3
  Stop-Tree $emu.Id $since
  Remove-Item $mark -Force -ErrorAction SilentlyContinue
}
# the first free console port of this slot: 5554, 5556, ... by slot, and when something else sits there (another emulator) the same place one round further on
function Find-ConsolePort {
  $base = if ($env:FLACIE_EMU_BASE) { [int]$env:FLACIE_EMU_BASE } else { 5554 }   # (the tests' pretend emulator keeps away from the real ones)
  $busy = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port })
  for ($p = $base + 2 * ($slot - 1); $p -le $base + 30; $p += 2 * $slotCount) { if ($busy -notcontains $p -and $busy -notcontains ($p + 1)) { return $p } }   # adb finds emulators up to 5585 by itself
  throw "no free port for an emulator between $base and $($base + 31)"
}

try {
  if (-not $Reuse) {
    # one that a killed run of this script left behind is closed first
    if (Test-Path $mark) {
      try {
        $m = Get-Content $mark -Raw | ConvertFrom-Json; $by = Get-Process -Id $m.runner -ErrorAction SilentlyContinue
        if (-not $by -or $by.StartTime.ToUniversalTime().Ticks -ne $m.runnerStart) {
          $left = [datetime]::new([long]$m.since, 'Utc').ToLocalTime()
          if (Get-Tree $m.emu $left) { Log "closing the emulator a stopped run left behind ($Avd)"; Stop-Tree $m.emu $left; Start-Sleep -Seconds 2 }
          Remove-Item $mark -Force -ErrorAction SilentlyContinue
        }
      } catch { Log "the note of an earlier run can't be read ($mark): $($_.Exception.Message)" }
    }
    # (the run before may still be closing its own: up to 40 s for that)
    $online = @(Get-AvdEmus)
    for ($i = 0; $online.Count -and $i -lt 20; $i++) { Start-Sleep -Seconds 2; $online = @(Get-AvdEmus) }
    if ($online.Count) { throw "an emulator is already online with $Avd`: another run owns it (use -Reuse to drive it anyway)" }
    $console = Find-ConsolePort; $serial = "emulator-$console"; $env:ANDROID_SERIAL = $serial
    Log "booting AVD $Avd headless as $serial (slot $slot, memory $Memory MB, gpu $Gpu)"
    # a killed emulator leaves its lock files and the next one quits at once (8 Dec, twice): cleared when no emulator has this AVD open
    if (-not (Get-AvdEmus -unsure)) { Remove-Item "$avdHome\$Avd.avd\*.lock" -Force -Recurse -ErrorAction SilentlyContinue }
    # only the emulator this run boots is shut down at the end (25 Nov: a refused run used to shut down the other run's emulator here)
    $since = (Get-Date).AddSeconds(-1)
    $emu = Start-Process -FilePath $emuExe -WindowStyle Hidden -PassThru -ArgumentList @('-avd', $Avd, '-port', "$console", '-no-window', '-no-audio', '-no-snapshot', '-no-boot-anim', '-gpu', $Gpu, '-memory', "$Memory", '-netfast')
    @{ emu = $emu.Id; since = $since.ToUniversalTime().Ticks; runner = $PID; runnerStart = (Get-Process -Id $PID).StartTime.ToUniversalTime().Ticks } | ConvertTo-Json | Set-Content $mark
    # the device, or a clear failure: the emulator quitting or 5 minutes with no device (8 Dec: adb waited for ever on one that had quit)
    $until = (Get-Date).AddMinutes(5)
    while (-not ((& $adb devices) -match "^$serial\s+(device|offline)")) {
      if ($emu.HasExited) { throw "the emulator quit while booting (exit $($emu.ExitCode))" }
      if ((Get-Date) -gt $until) { throw 'no emulator came up in 5 minutes' }
      Start-Sleep -Seconds 2
    }
  } else {
    # the one asked for, else the one that runs this slot's AVD: with other emulators on the PC, "the only one" may be somebody else's
    $serial = "$env:ANDROID_SERIAL".Trim()
    if (-not $serial) { $serial = @(& $adb devices) -match '^emulator-\d+\s+device' -replace '\s.*' | Where-Object { @(& $adb -s $_ emu avd name 2>$null)[0] -eq $Avd } | Select-Object -First 1 }
    if (-not $serial) { throw "no emulator is running ${Avd}: nothing to reuse (or set ANDROID_SERIAL)" }
    $env:ANDROID_SERIAL = $serial
  }
  & $adb wait-for-device
  # this script uninstalls and clears the app: only ever on an emulator, never on a phone (even with -Reuse)
  $said = ((& $adb get-serialno 2>$null) -join '').Trim()
  if ($said -notmatch '^emulator-\d+$' -or $said -ne $serial) { throw "the adb target is '$said', not the emulator $serial`: refusing to uninstall/clear the app" }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($true) {
    $b = (& $adb shell getprop sys.boot_completed 2>$null) -join ''
    if ($b.Trim() -eq '1') { break }
    if ($sw.Elapsed.TotalSeconds -gt $BootTimeoutSec) { throw "emulator did not boot in $BootTimeoutSec s" }
    Start-Sleep -Seconds 3
  }
  Log ("booted in {0:n0} s" -f $sw.Elapsed.TotalSeconds)
  Start-Sleep -Seconds 5
  # quiet, awake, no animations (software rendering is slow; animations only add noise to the timings). -Motion keeps them on: the app follows the
  # phone's setting and switches all its own motion off without it, so measuring the motion itself needs -Motion (10 Nov: every earlier run had it off)
  $a = if ($Motion) { '1' } else { '0' }
  foreach ($s in "window_animation_scale $a", "transition_animation_scale $a", "animator_duration_scale $a", 'stay_on_while_plugged_in 7', 'screen_off_timeout 2147483647') {
    $kv = $s -split ' '; Adb shell settings put global $kv[0] $kv[1] | Out-Null
  }
  Adb shell settings put system screen_off_timeout 2147483647 | Out-Null
  Adb shell input keyevent KEYCODE_WAKEUP | Out-Null
  Adb shell wm dismiss-keyguard | Out-Null
  Adb shell svc power stayon true | Out-Null
  # the phone's network comes up by itself a while after the boot (10 s here, up to 30 s and more on a slow PC): waited for first. Restarting Wi-Fi before that
  # throws away what it had, and every 16 s kept it down for good (23 Dec, GitHub's Windows machine)
  function Wait-Route($sec) { $t = [Diagnostics.Stopwatch]::StartNew(); do { if (((Adb shell 'ping -c 1 -W 2 10.0.2.2 >/dev/null 2>&1 && echo up || echo down') -join '').Trim() -eq 'up') { return $true }; Start-Sleep -Seconds 2 } while ($t.Elapsed.TotalSeconds -lt $sec); $false }
  $net = Wait-Route 60
  # sometimes it boots without a default route (the app then says "Jellyfin is not answering"): toggling Wi-Fi brings it back
  for ($try = 1; -not $net -and $try -le 3; $try++) {
    Log "no route to the host (10.0.2.2): toggling Wi-Fi (try $try)"
    Adb shell svc wifi disable | Out-Null; Start-Sleep -Seconds 3; Adb shell svc wifi enable | Out-Null; $net = Wait-Route 40
  }
  if (-not $net) { throw 'the emulator has no network: 10.0.2.2 (this PC) never answered' }
  # the build under test, installed fresh (run-android.mjs grants the notification permission and keeps music-file access off,
  # so the emulator's own sdcard files never mix into the mock's 10,000 songs)
  if ($Apk) {
    Log "installing $Apk"
    Adb uninstall app.flacie 2>$null | Out-Null
    Adb uninstall com.ipodemu 2>$null | Out-Null   # builds before the app id changed (1.0)
    $r = Adb install -r $Apk
    Log ("install: " + ($r -join ' '))
    if (($r -join ' ') -notmatch 'Success') { throw "install failed" }
  }
  if ($HoldOnly) {
    Remove-Item $StopFile -ErrorAction SilentlyContinue
    Log "holding the emulator (up to $HoldMinutes min); create $StopFile to end"
    $end = (Get-Date).AddMinutes($HoldMinutes)
    while ((Get-Date) -lt $end -and -not (Test-Path $StopFile)) { Start-Sleep -Seconds 2 }
  } else {
    $node = (Get-Command node).Source
    $args2 = @((Join-Path $here $Driver), '--label', $Label, '--profile', $Profile, '--window', "$Window", '--port', "$Port", '--items', "$Items",
               '--out', $Out, '--scenarios', $Scenarios, '--adb', $adb, '--shots', $Shots)
    if ($Extra) { $args2 += @($Extra -split ' ' | Where-Object { $_ }) }
    if ($Apk) { $args2 += @('--apk', (Resolve-Path $Apk).Path) }
    Log "driver: node $($args2 -join ' ')"
    # own process with its output in files (PowerShell 5.1 turns a native command's stderr into errors; the driver logs a lot to stderr)
    $qargs = ($args2 | ForEach-Object { '"' + $_ + '"' }) -join ' '
    $o = Join-Path $Shots 'driver.out.txt'; $e = Join-Path $Shots 'driver.err.txt'
    $p = Start-Process -FilePath $node -ArgumentList $qargs -NoNewWindow -Wait -PassThru -RedirectStandardOutput $o -RedirectStandardError $e
    Get-Content $o, $e -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
    Log "driver exit code $($p.ExitCode)"
    # a crash of the app during the run is said out loud, with where it was (the driver only sees that the screen has gone)
    $crash = Join-Path $Shots 'crash.txt'; Remove-Item $crash -ErrorAction SilentlyContinue
    $lines = @(& $adb logcat -b crash -d 2>$null | Where-Object { $_ -match 'AndroidRuntime' } | Select-Object -Last 400)
    # only FLACie's own crashes count (21 Dec: the emulator's Google Messages crashing stopped a FLACie run as "THE APP CRASHED")
    if (-not ($lines | Where-Object { $_ -match 'Process: app\.flacie' })) { $lines = @() }
    if ($lines.Count) { $lines | Set-Content $crash -Encoding utf8; Log "THE APP CRASHED: $crash" }
    $script:driverExit = $p.ExitCode
  }
}
finally {
  if ($emu) { Log 'shutting the emulator down'; Stop-Emulator }
  # the driver kills its mock itself; make sure nothing is left on the port
  try {
    Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | ForEach-Object {
      $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
      if ($p -and $p.Name -eq 'node') { Log "killing leftover node on port $Port"; $p.Kill() }
    }
  } catch { }
}
if ($script:driverExit) { exit $script:driverExit }
