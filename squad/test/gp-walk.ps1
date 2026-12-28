# The far end of gp-walk.mjs: one phone walk on a lane of its own (an emulator, a copy of the repo and ports nobody else has) on the PC that builds.
# Four lanes; whoever asks gets the next free one. The emulators are started outside the ssh call and stay up for the next walk; -Down shuts them.
# Only emulators this file started, only its own folder, and everything stops when a game starts on that PC.
param([string]$Sha = '', [string]$Walk = '', [string]$Id = '', [int]$Lanes = 4, [string]$Apk = '', [string]$Bundle = '', [int]$Lane = 0, [ValidateSet('swangle_indirect', 'host')][string]$Gpu = 'host', [switch]$Down)
$ErrorActionPreference = 'Continue'; [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false; $root = 'C:\wt\gp-walks'; $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$adb = "$sdk\platform-tools\adb.exe"; $env:ANDROID_AVD_HOME = "$root\avd"; $env:ANDROID_ADB_SERVER_PORT = '5038'; $env:ANDROID_HOME = $sdk
New-Item -ItemType Directory -Force "$root\avd", "$root\out", "$root\in" | Out-Null
function Start-Apart($file) { $h = ([wmiclass]'Win32_ProcessStartup').CreateInstance(); $h.ShowWindow = 0; ([wmiclass]'Win32_Process').Create("cmd /c `"$file`"", $root, $h).ProcessId }   # (a child of the ssh call ends with it)
function Get-Emu($n) { @(Get-CimInstance Win32_Process -Filter "Name LIKE 'emulator%' OR Name LIKE 'qemu-system%'" | Where-Object { $_.CommandLine -match "-avd gpwalk$n(\s|$)" }) }
function Stop-Emu($n) { if (Get-Emu $n) { $k = Start-Process $adb -ArgumentList '-s', "emulator-$(5570 + 2 * $n)", 'emu', 'kill' -WindowStyle Hidden -PassThru; if (-not $k.WaitForExit(15000)) { $k.Kill() }; Start-Sleep 3; Get-Emu $n | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } } }
function Test-Game {
  if ((Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).RunningAppID) { return $true }
  [bool](Get-Process | Where-Object { $_.Path -match '\\steamapps\\common\\(?!wallpaper_engine|Steamworks)|\\XboxGames\\|\\Riot Games\\(?!Riot Client)|\\Epic Games\\(?!Launcher|Epic Online)|\\Rockstar Games\\(?!Launcher)|\\Battle\.net Games\\' })
}
if ($Down) {   # (a lane somebody walks on stays as it is)
  $kept = @(); foreach ($n in 1..6) { $x = New-Object Threading.Mutex($false, "Global\FLACieWalk$n"); $free = $false; try { $free = $x.WaitOne(0) } catch [Threading.AbandonedMutexException] { $free = $true }; if ($free) { Stop-Emu $n; $x.ReleaseMutex() } else { $kept += $n }; $x.Dispose() }
  if ($kept) { "down, but lane $($kept -join ', ') is still walked on" } else { & $adb kill-server; 'the emulators of the walks are down' }; exit 0 }
if ($Sha -notmatch '^[0-9a-f]{40}$' -or $Walk -notmatch '^[a-z0-9-]+-android\.mjs( [A-Za-z0-9 ,._=-]*)?$' -or $Id -notmatch '^[a-z0-9-]+$' -or $Apk -notmatch '^[\w.-]*$' -or $Bundle -notmatch '^[\w.-]*$') { 'FAIL odd words'; exit 2 }
if (Test-Game) { 'NOT RUN: a game is on'; exit 4 }

$own = $Lane; $lane = 0; $m = $null; $until = (Get-Date).AddMinutes(90)
while (-not $lane) {
  foreach ($n in $(if ($own) { $own } else { 1..$Lanes })) { $x = New-Object Threading.Mutex($false, "Global\FLACieWalk$n"); $got = $false; try { $got = $x.WaitOne(0) } catch [Threading.AbandonedMutexException] { $got = $true }; if ($got) { $lane = $n; $m = $x; break }; $x.Dispose() }
  if (-not $lane) { if ((Get-Date) -gt $until) { 'NOT RUN: no lane came free'; exit 3 }; Start-Sleep 3 }
}
$code = 3; $p = $null; $shots = "$root\out\$Id"; New-Item -ItemType Directory -Force $shots | Out-Null
try {
  # ---- the code: one clone for each lane, so another commit can be walked beside this one
  $repo = "$root\lane$lane"; $gm = New-Object Threading.Mutex($false, 'Global\FLACieWalkGit'); try { [void]$gm.WaitOne() } catch [Threading.AbandonedMutexException] { }
  try {
    if (-not (Test-Path "$repo\.git")) { git clone -q --no-checkout C:\FLACie $repo; git -C $repo remote set-url origin (git -C C:\FLACie remote get-url origin) }
    git -C $repo cat-file -e "$Sha^{commit}" 2>$null; if ($LASTEXITCODE) { git -C $repo fetch -q origin 2>$null; if ($Bundle) { git -C $repo fetch -q "$root\in\$Bundle" '+refs/gpw/head:refs/gpw/head' 2>$null } }
    git -C $repo checkout -q --detach --force $Sha 2>$null
  } finally { $gm.ReleaseMutex() }
  if ((git -C $repo rev-parse HEAD) -ne $Sha) { 'FAIL that commit did not arrive'; exit 3 }
  $names = [regex]::Matches($Walk, '[a-z0-9-]+-android\.mjs') | ForEach-Object Value; $test = "$repo\ipodsync\tools\loadtest"
  if ($names | Where-Object { Select-String -Path "$test\$_" -SimpleMatch "spawn('dotnet'" -Quiet }) {
    $tree = git -C $repo rev-parse "${Sha}:ipodsync/src"; $stamp = "$test\.pub-dj\.tree"
    if (-not (Test-Path $stamp) -or (Get-Content $stamp) -ne $tree) { dotnet publish "$repo\ipodsync\src\FLACie.Server" -c Release -o "$test\.pub-dj" --nologo -v q > "$shots\publish.txt" 2>&1; if ($LASTEXITCODE) { 'FAIL the website for this walk did not build'; Get-Content "$shots\publish.txt" -Tail 5; exit 3 }; Set-Content $stamp $tree }
  }
  # ---- the emulator, up already or started now
  $port = 5570 + 2 * $lane; $serial = "emulator-$port"; $env:ANDROID_SERIAL = $serial; $name = "gpwalk$lane"; $avd = "$root\avd\$name.avd"
  if (-not (Get-Emu $lane)) {
    if (-not (Test-Path "$avd\config.ini")) {
      New-Item -ItemType Directory -Force $avd | Out-Null
      Get-Content "$env:USERPROFILE\.android\avd\flacie_phone.avd\config.ini" | Where-Object { $_ -notmatch '<temp>|<build>|^fastboot|^firstboot' } | Set-Content "$avd\config.ini" -Encoding ascii
      "avd.ini.encoding=UTF-8", "path=$avd", 'target=android-34' | Set-Content "$root\avd\$name.ini" -Encoding ascii
    }
    Remove-Item "$avd\*.lock" -Recurse -Force -ErrorAction SilentlyContinue
    "@echo off", "set ANDROID_AVD_HOME=$root\avd", "set ANDROID_ADB_SERVER_PORT=5038", "`"$adb`" start-server", "`"$sdk\emulator\emulator.exe`" -avd $name -port $port -no-window -no-audio -no-boot-anim -no-snapshot -gpu $Gpu -memory 3072 -cores 4 > `"$root\emu$lane.log`" 2>&1" | Set-Content "$root\emu$lane.cmd" -Encoding ascii
    [void](Start-Apart "$root\emu$lane.cmd")
  }
  $t = Get-Date; while (((& $adb shell getprop sys.boot_completed 2>$null) -join '').Trim() -ne '1') { if (((Get-Date) - $t).TotalMinutes -gt 6) { 'FAIL the emulator did not start'; Get-Content "$root\emu$lane.log" -Tail 6; Stop-Emu $lane; exit 3 }; Start-Sleep 2 }
  if (((& $adb shell getprop ro.kernel.qemu) -join '').Trim() -ne '1') { if (((& $adb shell getprop ro.boot.qemu) -join '').Trim() -ne '1') { 'FAIL that is no emulator: nothing touched'; exit 3 } }
  # as phone-walk.yml has it, and what the walk before may have left
  $a = if ($Walk -match '^(moves|motion|motion-frames|lively|dial|dial-shots|dock|viz|lyrics-look)-android') { 1 } else { 0 }
  $put = 'window_animation_scale', 'transition_animation_scale', 'animator_duration_scale' | ForEach-Object { "settings put global $_ $a" }
  $put += 'wm size reset', 'wm density reset', 'settings put system font_scale 1.0', 'settings put system accelerometer_rotation 0', 'settings put system user_rotation 0', 'settings put system screen_off_timeout 2147483647', 'cmd connectivity airplane-mode disable', 'svc wifi enable', 'svc data enable', 'svc power stayon true', 'input keyevent KEYCODE_WAKEUP', 'wm dismiss-keyguard', 'cmd statusbar collapse', 'cmd uimode night no', 'logcat -G 4M', 'logcat -b all -c'
  & $adb shell ($put -join '; ') 2>&1 | Out-Null
  if ($Apk) { & $adb uninstall app.flacie 2>&1 | Out-Null; $r = (& $adb install -r "$root\in\$Apk" 2>&1) -join ' '; if ($r -notmatch 'Success') { "FAIL the app was not installed: $r"; exit 3 } }
  for ($i = 0; $i -lt 4; $i++) { if (((& $adb shell 'ping -c 1 -W 2 10.0.2.2 >/dev/null 2>&1 && echo up') -join '').Trim() -eq 'up') { break }; & $adb shell 'svc wifi disable; sleep 3; svc wifi enable; sleep 10' | Out-Null }

  # ---- the walk
  $env:FLACIE_PORT_SHIFT = "$(100 + 20 * $lane)"; if ($Walk -notmatch '--all|--old|--beside') { $env:STOP_AT = '2' }
  $w = @($Walk -split ' ' | Where-Object { $_ -and $_ -ne '--all' })
  $rest = @($w | Select-Object -Skip 1); $words = @("$test\$($w[0])", '--port', "$(8396 + 20 * $lane)", '--adb', $adb, '--shots', $shots, '--out', "$shots\result.json") + $rest
  $t = Get-Date; $p = Start-Process node -ArgumentList $words -WorkingDirectory $repo -NoNewWindow -PassThru -RedirectStandardOutput "$shots\walk.txt" -RedirectStandardError "$shots\walk-err.txt"; [void]$p.Handle
  $why = ''; while (-not $p.WaitForExit(4000)) { if (Test-Game) { $why = 'STOPPED: a game was started'; break }; if (((Get-Date) - $t).TotalMinutes -gt 45) { $why = 'FAIL not done after 45 minutes'; break } }
  if ($why) { taskkill /T /F /PID $p.Id 2>&1 | Out-Null; Add-Content "$shots\walk.txt" $why; $code = 4 } else { $code = $p.ExitCode }
  Get-Content "$shots\walk.txt", "$shots\walk-err.txt" -Encoding UTF8 -ErrorAction SilentlyContinue | Select-String -CaseSensitive '\b(PASS|FAIL|STOPPED|REFUSING)\b|^\w*Error' | ForEach-Object { $_.Line }
  # (logcat waits for ever for an emulator that is gone: the lane stood still, 27 Dec)
  if (((& $adb get-state 2>$null) -join '').Trim() -ne 'device') { 'FAIL the emulator itself stopped: the walk says nothing of the app'; "END exit 3, lane $lane, $([int]((Get-Date) - $t).TotalSeconds) s"; Stop-Emu $lane; $code = 3; exit 3 }
  $crash = @(& $adb logcat -b crash -d 2>$null | node "$test\crash-lines.mjs"); if ($crash) { $crash | Set-Content "$shots\crash.txt" -Encoding utf8; "FAIL THE APP CRASHED: $($crash[0..2] -join ' ')"; if (-not $code) { $code = 1 } }
  "END exit $code, lane $lane, $([int]((Get-Date) - $t).TotalSeconds) s"
  if ($why -match 'game') { 1..6 | ForEach-Object { Stop-Emu $_ } }
} finally { if ($p -and -not $p.HasExited) { taskkill /T /F /PID $p.Id 2>&1 | Out-Null }; $m.ReleaseMutex() }
exit $code
