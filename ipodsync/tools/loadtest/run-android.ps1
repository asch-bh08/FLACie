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
# -Reuse     do not boot/kill: use the emulator that is already online (still needs the lock if anybody else may start one).
param(
  [string]$Apk, [string]$Label = 'run', [string]$Profile = 'fast', [int]$Window = 120, [int]$Port = 8296, [int]$Items = 10000,
  [string]$Out = '', [string]$Scenarios = 'first-sync,scrolling,skip-burst,warm-start,kill-restore',
  [string]$Avd = 'flacie_phone', [int]$Memory = 4096, [string]$Gpu = 'host', [switch]$HoldOnly, [int]$HoldMinutes = 14, [string]$StopFile = "$env:TEMP\flacie-android-stop",
  [switch]$Reuse, [switch]$Motion, [string]$Shots = '', [int]$BootTimeoutSec = 420, [string]$Driver = 'run-android.mjs', [string]$Extra = ''
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$adb = "$sdk\platform-tools\adb.exe"
$emuExe = "$sdk\emulator\emulator.exe"
if (-not $Out) { $Out = Join-Path $here "result-android-$Label-$Profile.json" }
if (-not $Shots) { $Shots = "C:\wt\android-shots\$Label-$Profile" }
New-Item -ItemType Directory -Force $Shots | Out-Null
function Log($m) { Write-Host ("[run-android {0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
function Adb { & $adb @args }

$emu = $null
function Stop-Emulator {
  # adb itself can hang when the emulator is in a bad way (8 Dec: two runs sat at 'shutting the emulator down' for hours): 15 s at most, then the kill below
  try { $k = Start-Process -FilePath $adb -ArgumentList @('emu', 'kill') -WindowStyle Hidden -PassThru; if (-not $k.WaitForExit(15000)) { $k.Kill() } } catch { }
  Start-Sleep -Seconds 3
  Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(emulator|qemu-system-x86_64.*|emulator64-crash-service)$' } | ForEach-Object { try { $_.Kill() } catch { } }
}

try {
  if (-not $Reuse) {
    $online = (& $adb devices) -match 'emulator-\d+\s+device'
    # (the run before may still be closing its own: up to 40 s for that)
    for ($i = 0; $online -and $i -lt 20; $i++) { Start-Sleep -Seconds 2; $online = (& $adb devices) -match 'emulator-\d+\s+device' }
    if ($online) { throw 'an emulator is already online: another run owns it (use -Reuse to drive it anyway)' }
    # only an emulator this run boots is shut down at the end: refusing because another run owns one must leave that one alone (25 Nov: a refused run used to shut down the other run's emulator here)
    $script:ownsEmulator = $true
    Log "booting AVD $Avd headless (memory $Memory MB, gpu $Gpu)"
    # a killed emulator leaves its lock files and the next one quits at once (8 Dec, twice): cleared when no emulator runs
    if (-not (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^qemu-system-x86_64' })) {
      Remove-Item "$env:USERPROFILE\.android\avd\$Avd.avd\*.lock" -Force -Recurse -ErrorAction SilentlyContinue
    }
    $emu = Start-Process -FilePath $emuExe -WindowStyle Hidden -PassThru -ArgumentList @('-avd', $Avd, '-no-window', '-no-audio', '-no-snapshot', '-no-boot-anim', '-gpu', $Gpu, '-memory', "$Memory", '-netfast')
    # the device, or a clear failure: the emulator quitting or 5 minutes with no device (8 Dec: adb waited for ever on one that had quit)
    $until = (Get-Date).AddMinutes(5)
    while (-not ((& $adb devices) -match 'emulator-\d+\s+(device|offline)')) {
      if ($emu.HasExited) { throw "the emulator quit while booting (exit $($emu.ExitCode))" }
      if ((Get-Date) -gt $until) { throw 'no emulator came up in 5 minutes' }
      Start-Sleep -Seconds 2
    }
  }
  & $adb wait-for-device
  # this script uninstalls and clears the app: only ever on an emulator, never on a phone (even with -Reuse)
  $serial = ((& $adb get-serialno 2>$null) -join '').Trim()
  if ($serial -notmatch '^emulator-\d+$') { throw "the adb target is '$serial', not an emulator: refusing to uninstall/clear the app (set ANDROID_SERIAL=emulator-5554)" }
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
  # the emulator sometimes boots without a default route (the app then says "Jellyfin is not answering"): toggling Wi-Fi brings it back
  for ($try = 0; $try -lt 4; $try++) {
    $ping = (Adb shell 'ping -c 1 -W 2 10.0.2.2 >/dev/null 2>&1 && echo up || echo down') -join ''
    if ($ping.Trim() -eq 'up') { break }
    Log "no route to the host (10.0.2.2): toggling Wi-Fi (try $($try + 1))"
    Adb shell svc wifi disable | Out-Null; Start-Sleep -Seconds 3; Adb shell svc wifi enable | Out-Null; Start-Sleep -Seconds 12
  }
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
  if (-not $Reuse -and $script:ownsEmulator) { Log 'shutting the emulator down'; Stop-Emulator }
  # the driver kills its mock itself; make sure nothing is left on the port
  try {
    Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | ForEach-Object {
      $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
      if ($p -and $p.Name -eq 'node') { Log "killing leftover node on port $Port"; $p.Kill() }
    }
  } catch { }
}
if ($script:driverExit) { exit $script:driverExit }
