# One small change, checked whole on this PC in one go (22 Dec, 4b5): its web tests, its phone unit tests and a before and after picture of the
# phone, side by side. Nothing goes to GitHub. For the fast lane (squad/runner/ACCOUNT-RULES.md).
#   powershell -File squad/test/try.ps1 -Branch work/4a2-menu -Specs "1z-account-panel 1-pages" -Unit AccountMenuTest -Page menu
# Pictures and logs: C:\wt\try\<branch>. Leave out what the change does not need. -As two: a second folder, for a second branch at the same time. The base is where the branch left the shared one.
param([Parameter(Mandatory)][string]$Branch, [string]$As = 'new', [string]$Specs = '', [string]$Unit = '', [string]$Page = '', [switch]$NoBefore)
$ErrorActionPreference = 'Continue'; $t0 = Get-Date
if ($Branch -notmatch '^[\w./-]{1,60}$' -or "$Specs$Unit$Page" -notmatch '^[\w .*-]*$') { 'odd name'; exit 2 }
if (Test-Path C:\FLACie-handoff\env.cmd) { foreach ($l in Get-Content C:\FLACie-handoff\env.cmd) { if ($l -match '^set "([^=]+)=(.*)"$') { Set-Item "env:$($Matches[1])" $Matches[2].Replace('%PATH%', $env:PATH) } } }
$repo = if (Test-Path C:\FLACie-handoff\pc.json) { (Get-Content C:\FLACie-handoff\pc.json -Raw | ConvertFrom-Json).repo } else { 'C:\FLACie' }
$name = $Branch -replace '[/.]', '-'; $out = "C:\wt\try\$name"; New-Item -ItemType Directory -Force $out | Out-Null; Set-Location $repo
git fetch -q origin; $head = git rev-parse "origin/$Branch"; if (-not $head) { "no branch $Branch"; exit 2 }; $base = git merge-base $head origin/ui/living-sleeve
function Get-Tree($n, $sha) { $d = "C:\wt\try-$n"; if (Test-Path "$d\.git") { git -C $d checkout -q --detach --force $sha } else { git worktree add -q --detach $d $sha }; $d }
$new = Get-Tree $As $head; "after  $(git log -1 --format='%h %s' $head)"
$jobs = @()
$run = { param($dir, $log, $cmd, $vars) foreach ($k in $vars.Keys) { Set-Item "env:$k" $vars[$k] }; Set-Location $dir; cmd /c "($cmd) > `"$log`" 2>&1"; "$LASTEXITCODE" }
$vars = @{}; foreach ($k in 'PATH','JAVA_HOME','ANDROID_HOME','ANDROID_SDK_ROOT','ANDROID_USER_HOME','ANDROID_AVD_HOME','ANDROID_ADB_SERVER_PORT','DOTNET_ROOT','NUGET_PACKAGES','GRADLE_USER_HOME','PLAYWRIGHT_BROWSERS_PATH','npm_config_cache') { $v = [Environment]::GetEnvironmentVariable($k); if ($v) { $vars[$k] = $v } }
if ($Specs -and -not (Test-Path "$new\ipodsync\tests\web-smoke\node_modules\@playwright\test")) { Push-Location "$new\ipodsync\tests\web-smoke"; cmd /c "npm ci --no-audit --no-fund --prefer-offline > `"$out\npm.log`" 2>&1"; Pop-Location }
if ($Specs) { $jobs += Start-Job -Name web -ScriptBlock $run -ArgumentList $new, "$out\web.log", "node squad/test/check.mjs --here $Specs", $vars }
if ($Unit) { $f = ($Unit -split ' ' | ForEach-Object { "--tests `"*$_`"" }) -join ' '; $jobs += Start-Job -Name unit -ScriptBlock $run -ArgumentList "$new\android", "$out\unit.log", "gradlew.bat :app:testDebugUnitTest $f -q", $vars }
if ($Page) {
  # both builds side by side, then the two pictures one after the other: they share the emulator
  $build = 'cd android && gradlew.bat :app:assembleRelease -q'
  $builds = @(Start-Job -Name 'phone build after' -ScriptBlock $run -ArgumentList $new, "$out\apk-after.log", $build, $vars)
  if (-not $NoBefore) { $old = Get-Tree "$As-old" $base; $builds += Start-Job -Name 'phone build before' -ScriptBlock $run -ArgumentList $old, "$out\apk-before.log", $build, $vars }
  $builds | Wait-Job | Out-Null; $jobs += $builds
  $shot = "node squad/shots/phone-shot.mjs --page $Page --out $out\phone"
  $jobs += Start-Job -Name 'phone picture after' -ScriptBlock $run -ArgumentList $new, "$out\shot-after.log", "$shot-after.jpg", $vars; $jobs[-1] | Wait-Job | Out-Null
  if (-not $NoBefore) { $jobs += Start-Job -Name 'phone picture before' -ScriptBlock $run -ArgumentList $old, "$out\shot-before.log", "$shot-before.jpg", $vars }
}
$bad = 0; $jobs | Wait-Job | Out-Null
foreach ($j in $jobs) { $c = @(Receive-Job $j)[-1]; $s = [math]::Round(($j.PSEndTime - $j.PSBeginTime).TotalSeconds); "$(if ($c -eq '0') { 'PASS' } else { $bad = 1; 'FAIL' }) $($j.Name) $s s" }
Copy-Item "$new\ipodsync\tests\web-smoke\test-results\shots\*" $out -Force -ErrorAction SilentlyContinue
if ($bad) { foreach ($l in Get-ChildItem "$out\*.log") { "--- $($l.Name)"; Get-Content $l | Where-Object { $_ -match 'error|FAIL|expected|received|refused|:\d+:\d+' } | Select-Object -First 14 } }
"$([math]::Round(((Get-Date) - $t0).TotalMinutes, 1)) minutes, $out"; exit $bad
