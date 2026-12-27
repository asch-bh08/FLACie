# The far end of far.mjs: one phone build or test at a time on the build PC, below normal, so whoever sits there does not notice (27 Dec, 4r1).
param([Parameter(Mandatory)][string]$Sha, [Parameter(Mandatory)][string]$Tasks, [string]$Bundle = '')
$ErrorActionPreference = 'Continue'; if ($Sha -notmatch '^[0-9a-f]{40}$' -or $Tasks -notmatch '^[\w :.*=-]+$') { 'odd words'; exit 2 }
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"; $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME; $repo = 'C:\FLACie'; $dir = 'C:\wt\build'
$env:JAVA_HOME = (Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Filter 'jdk-17*' | Select-Object -Last 1).FullName; (Get-Process -Id $PID).PriorityClass = 'BelowNormal'
$one = New-Object System.Threading.Mutex($false, 'Global\FLACieFar'); try { if (-not $one.WaitOne(1200000)) { 'busy for 20 minutes'; exit 3 } } catch [System.Threading.AbandonedMutexException] { }
try {
  if ($Bundle) { git -C $repo fetch -q $Bundle +HEAD:refs/far/head 2>$null; if ($LASTEXITCODE) { git -C $repo fetch -q origin; git -C $repo fetch -q $Bundle +HEAD:refs/far/head } } ; git -C $repo cat-file -e "$Sha^{commit}" 2>$null; if ($LASTEXITCODE) { git -C $repo fetch -q origin }
  if (Test-Path "$dir\.git") { git -C $dir checkout -q --detach --force $Sha } else { git -C $repo worktree add -q --detach $dir $Sha }
  if ((git -C $dir rev-parse HEAD) -ne $Sha) { 'that commit is not here'; exit 3 }
  Set-Location "$dir\android"; $t = Get-Date
  # an app that is put on a phone is compiled whole: one built on what the last build left called a function that was no longer there, and ended at the first touch (27 Dec)
  $whole = if ($Tasks -match 'assemble|bundle') { '-Pkotlin.incremental=false --no-build-cache' } else { '' }
  # (the compiler keeps its own helper: without it every build starts from nothing, 6 minutes instead of 1; both are held to 2.5 GB and gone ten minutes after the last build)
  # (its answer is left in a variable: caught as output, the caller waits for the helper that stays on too, ten minutes)
  function Invoke-Gradle($how) { cmd /c ".\gradlew.bat $Tasks $how --continue --console=plain -Dorg.gradle.priority=low -Dorg.gradle.jvmargs=-Xmx2500m -Pkotlin.daemon.jvmargs=-Xmx2500m -Dorg.gradle.daemon.idletimeout=600000 --max-workers=8 > C:\temp\far.log 2>&1"; $script:code = $LASTEXITCODE }
  Invoke-Gradle $whole
  # what the last build left can also make it miss code that is there: before that is told as a fault of the change, all of it is compiled anew, once (27 Dec)
  if ($code -and -not $whole -and (Select-String -Path C:\temp\far.log -Pattern '^e: |NoSuchMethodError|NoClassDefFoundError|IllegalAccessError' -Quiet)) { 'compiled whole once more'; Invoke-Gradle '-Pkotlin.incremental=false --no-build-cache' }
  if ($code) { Select-String -Path C:\temp\far.log -Pattern '^e: |FAILED|error:|Error:|went wrong|^\s+at com\.ipodemu' | Select-Object -First 25 | ForEach-Object { $_.Line } }
  $n = 0; $f = 0; Get-ChildItem "$dir\android\app\build\test-results\testDebugUnitTest" -Filter *.xml -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt $t } | ForEach-Object { $x = ([xml](Get-Content $_.FullName)).testsuite; $n += [int]$x.tests; $f += [int]$x.failures + [int]$x.errors }
  "$n tests, $f failed, $([int]((Get-Date) - $t).TotalSeconds) s on the build PC"; exit $code
} finally { $one.ReleaseMutex() }
