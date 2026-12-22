# One command phone beta (16 Dec, 1s5). C:\FLACie-handoff\ship-beta.ps1 is one line that runs this file in the main checkout.
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\FLACie-handoff\ship-beta.ps1 -N 83 [-Dry]
# Bumps the 4 version files to 1.0 b149.N, commits + pushes, builds the signed release APK (+ unit tests), runs the 29-check emulator smoke,
# builds the MSI from a worktree of that commit, and publishes the GitHub pre-release. Prints ONE line: "RELEASED <url>" or "FAILED: <step>".
# Needs docs\private\release-bodies\v1.0.0-b149.N.md written first. Never b150 (the full release is never made here). Full log: ship-beta-N.log.
param([Parameter(Mandatory)][int]$N, [switch]$Dry, [switch]$Resume, [switch]$Full)
# -Full: all 29 smoke checks whatever changed. Otherwise smoke-groups.mjs picks the groups the phone files changed since the last beta need (3g2).
$ErrorActionPreference = 'Continue'   # (Windows PowerShell turns a tool's stderr into an error under Stop)
# one beta at a time: on this PC (21 Dec, 3x0) and across all PCs (22 Dec, 3z3: beta-lock.ps1); a second one stops at once
. "$PSScriptRoot\beta-lock.ps1"
$lock = New-Object System.Threading.Mutex($false, 'Global\FLACieShipBeta'); $got = $false
try {
try { $got = $lock.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { 'FAILED: another beta is being released'; exit 1 }
$repo = (Resolve-Path "$PSScriptRoot\..\..\..").Path; $hand = if ($env:FLACIE_HAND) { $env:FLACIE_HAND } else { 'C:\FLACie-handoff' }; $mark = "$hand\beta-lock.txt"
$log = "$hand\ship-beta-$N.log"; $ver = "1.0 b149.$N"; $tag = "v1.0.0-b149.$N"
# -Resume: the APK of this number is built and its smoke passed (step 3 done), so only the MSI and the release are left.
function Fail($why) { "FAILED: $why (log: $log)"; exit 1 }
# "still busy" for the other PCs; if they took the lock (this PC was away for hours), stop before anything is published
function Alive($step) { try { $ok = Update-BetaLock "$ver, $step" $mark } catch { $ok = $false }; if (-not $ok) { Fail "the beta lock is gone or GitHub did not answer, before: $step" } }
function Run($what, [scriptblock]$cmd) { "== $what" | Add-Content $log; & $cmd *>> $log; if ($LASTEXITCODE -ne 0) { Fail $what } }
Add-Content $log "ship-beta $ver $(Get-Date -Format s)"
Set-Location $repo
$notes = "$repo\docs\private\release-bodies\$tag.md"
if (-not (Test-Path $notes) -and -not $Dry) { Fail "release notes missing: $notes" }
if ($N -ge 1000 -or $N -lt 1) { Fail "b149.$N is no beta number" }
if (git status --porcelain --untracked-files=no -- android ipodsync/src ipodsync/tests) { Fail 'uncommitted changes in android/ipodsync' }
try { $who = Enter-BetaLock $ver $mark } catch { Fail $_.Exception.Message }; if ($who) { Fail $who }
# the newest code, so the number and the push fit what other PCs released meanwhile
if ((git branch --show-current) -ne 'ui/living-sleeve') { Fail 'the main checkout is not on ui/living-sleeve' }
cmd /c "git fetch -q origin ui/living-sleeve 2>nul"; if ($LASTEXITCODE -ne 0) { Fail 'GitHub did not answer' }
if (-not $Resume) { git merge -q --ff-only origin/ui/living-sleeve *>> $log; if ($LASTEXITCODE -ne 0) { Fail 'the main checkout has commits of its own: rebase and push them first' } }
cmd /c "gh release view $tag >nul 2>nul"; if ($LASTEXITCODE -eq 0) { Fail "$tag already exists" }
$out = "$hand\release-b149.$N"; $apk = "$out\FLACie-1.0-b149.$N.apk"
if ($Resume) {
  $sha = (git log --format='%H' --grep "^b149\.$N$" -1); if (-not $sha) { Fail "no commit b149.$N" }
  if (-not (Test-Path $apk)) { Fail 'no APK to resume from' }
  $line = Get-Content "$out\smoke.json" -Raw -ErrorAction SilentlyContinue | ForEach-Object { if ($_ -match '"checks"' -and $_ -notmatch '"pass":\s*false') { 'smoke passed earlier' } }
  if (-not $line) { Fail 'no smoke result to resume from' }
} else {

# 1. bump the 4 files
$now = [int]((Select-String -Path android\app\build.gradle.kts -Pattern 'versionName = "1\.0 b149\.(\d+)"').Matches[0].Groups[1].Value); if ($N -lt $now) { Fail "the app is already at b149.$now" }
$code = [int]((Select-String -Path android\app\build.gradle.kts -Pattern 'versionCode = (\d+)').Matches[0].Groups[1].Value) + 1
$edits = @(
  @('android\app\build.gradle.kts', 'versionCode = \d+', "versionCode = $code"),
  @('android\app\build.gradle.kts', 'versionName = "1\.0 b149\.\d+"', "versionName = `"$ver`""),
  @('ipodsync\src\FLACie.Server\FLACie.Server.csproj', '<InformationalVersion>1\.0 b149\.\d+</InformationalVersion>', "<InformationalVersion>$ver</InformationalVersion>"),
  @('ipodsync\src\IpodSync.Maui\IpodSync.Maui.csproj', '<InstallerVersion>1\.0\.149\.\d+</InstallerVersion>', "<InstallerVersion>1.0.149.$N</InstallerVersion>"),
  @('ipodsync\tests\FLACie.Tests\G2Tests.cs', '"1\.0 b149\.\d+"', "`"$ver`""))
foreach ($e in $edits) {
  $t = [IO.File]::ReadAllText("$repo\$($e[0])")
  if ($t -notmatch $e[1]) { Fail "version line not found in $($e[0])" }
  [IO.File]::WriteAllText("$repo\$($e[0])", ([regex]::new($e[1])).Replace($t, $e[2], 1))
}
if ($Dry) { git checkout -- android/app/build.gradle.kts ipodsync/src/FLACie.Server/FLACie.Server.csproj ipodsync/src/IpodSync.Maui/IpodSync.Maui.csproj ipodsync/tests/FLACie.Tests/G2Tests.cs; "DRY OK: would release $ver (versionCode $code)"; exit 0 }
Run 'commit' { git add android/app/build.gradle.kts ipodsync/src/FLACie.Server/FLACie.Server.csproj ipodsync/src/IpodSync.Maui/IpodSync.Maui.csproj ipodsync/tests/FLACie.Tests/G2Tests.cs; git commit -q -m "b149.$N" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" }
Run 'push' { git push -q }
$sha = (git rev-parse HEAD).Trim()

# 2. build the signed APK (+ unit tests) through the heavy-job queue
# (no 'clean': Gradle rebuilds only what changed, several minutes quicker, 20 Dec, 3f2)
Alive 'building the APK'
Run 'build APK' { powershell -NoProfile -File C:\FLACie-handoff\heavy.ps1 -Lane phone -Dir "$repo\android" -Cmd '.\gradlew.bat assembleRelease testReleaseUnitTest --no-daemon "-Pkotlin.compiler.execution.strategy=in-process" --console=plain -q' }
New-Item -ItemType Directory -Force $out | Out-Null
$apk = "$out\FLACie-1.0-b149.$N.apk"; Copy-Item "$repo\android\app\build\outputs\apk\release\app-release.apk" $apk -Force
# same signing key as every earlier release, or phones can't update
$pc = try { [IO.File]::ReadAllText("$hand\pc.json") | ConvertFrom-Json } catch { $null }
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($pc.sdk) { $pc.sdk } else { "$env:LOCALAPPDATA\Android\Sdk" }
$apksigner = Get-ChildItem "$sdk\build-tools\*\apksigner.bat" | Sort-Object FullName | Select-Object -Last 1
$cert = & $apksigner.FullName verify --print-certs $apk 2>&1 | Select-String 'SHA-256 digest' | Select-Object -First 1
$keyFile = "$hand\signing-cert.txt"
if (-not (Test-Path $keyFile)) { "$cert" | Set-Content $keyFile } elseif ((Get-Content $keyFile -Raw).Trim() -ne "$cert".Trim()) { Fail 'APK signed with a DIFFERENT key: phones could not update' }

# 4 starts now, beside the smoke: the Windows installer is built from a worktree of the release commit while the emulator runs (20 Dec, 3f2)
$wt = "C:\wt\beta-$N"; if (Test-Path $wt) { git worktree remove --force $wt *>> $log }
Run 'worktree' { git worktree add -q --detach $wt $sha }
"== MSI (beside the smoke)" | Add-Content $log
$msiJob = Start-Job -ScriptBlock { param($wt, $out) powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\ipodsync\tools\build-installer.ps1" -Out $out *>&1; "MSI-EXIT $LASTEXITCODE" } -ArgumentList $wt, $out

# 3. emulator smoke: all 29 for playback/library/start-up/build or big changes (or -Full), else the core checks plus the groups the change touches (3g2)
$groups = if ($Full) { 'all' } else { (node "$repo\ipodsync\tools\loadtest\smoke-groups.mjs" 2>$null | Select-Object -Last 1) }
if (-not $groups) { $groups = 'all' }
"== smoke groups: $groups" | Add-Content $log
$env:SMOKE_ONLY = $groups   # read by smoke-android.mjs (an environment variable, so no quoting through heavy.ps1 and cmd)
Alive 'the smoke test'   # (its emulator is the slot's own: run-android.ps1 starts it and closes only that one)
Remove-Item "$out\smoke.json" -Force -ErrorAction SilentlyContinue
$smoke = powershell -NoProfile -ExecutionPolicy Bypass -File C:\FLACie-handoff\heavy.ps1 -Dir "$repo\ipodsync\tools\loadtest" -Cmd "powershell -NoProfile -ExecutionPolicy Bypass -File run-android.ps1 -Apk $apk -Label b149$N -Driver smoke-android.mjs -Port 8297 -Out $out\smoke.json" 2>&1
$smoke | Add-Content $log
$line = ($smoke | Select-String 'smoke:' | Select-Object -Last 1)
$need = if ($groups -eq 'all') { 'smoke: (29|[3-9]\d) passed, 0 failed' } else { 'smoke: (1[3-9]|2\d) passed, 0 failed' }
if (-not $line -or "$line" -notmatch $need) { Fail "smoke ($groups): $line" }
}

# 4. MSI from a worktree of the release commit
if (-not $msiJob) {   # (a -Resume run skipped the smoke, so the installer is built now)
  $wt = "C:\wt\beta-$N"; if (Test-Path $wt) { git worktree remove --force $wt *>> $log }
  Run 'worktree' { git worktree add -q --detach $wt $sha }
  $msiJob = Start-Job -ScriptBlock { param($wt, $out) powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\ipodsync\tools\build-installer.ps1" -Out $out *>&1; "MSI-EXIT $LASTEXITCODE" } -ArgumentList $wt, $out
}
$msiOut = Receive-Job $msiJob -Wait -AutoRemoveJob; $msiOut | Add-Content $log
if ("$msiOut" -notmatch 'MSI-EXIT 0') { Fail 'MSI' }
$msi = Get-ChildItem $out -Filter *.msi | Sort-Object LastWriteTime | Select-Object -Last 1
if (-not $msi) { Fail 'no MSI built' }
git worktree remove --force $wt *>> $log

# 5. publish
Alive 'publishing'
Run 'gh release' { gh release create $tag --prerelease --target $sha --title "FLACie $ver" --notes-file $notes $apk $msi.FullName }
"RELEASED $(gh release view $tag --json url -q .url) ($line)"
} finally { try { Exit-BetaLock $mark } catch {}; if ($got) { try { $lock.ReleaseMutex() } catch {} }; $lock.Dispose() }
