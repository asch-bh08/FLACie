# The far half of far-web.mjs: one folder for each worktree that asks (C:\wt\far-web\<slot>), its own ports, so several run side by side.
param([Parameter(Mandatory)][string]$Job)
$ErrorActionPreference = 'Continue'; $j = Get-Content -Raw -Encoding UTF8 $Job | ConvertFrom-Json
if ($j.sha -notmatch '^[0-9a-f]{40}$' -or $j.slot -notmatch '^[\w-]{1,40}$') { 'odd words'; exit 2 }
$root = 'C:\wt\far-web'; $dir = "$root\$($j.slot)"; New-Item -ItemType Directory -Force $root | Out-Null
$lock = $null; for ($i = 0; $i -lt 600 -and -not $lock; $i++) { try { $lock = [IO.File]::Open("$root\$($j.slot).lock", 'OpenOrCreate', 'ReadWrite', 'None') } catch { Start-Sleep 1 } }
if (-not $lock) { 'this folder is still busy after 10 minutes'; exit 3 }
if (-not (Test-Path "$dir\.git")) { git clone -q --no-checkout $j.repo $dir 2>&1 | Out-Null }
Set-Location $dir; git config core.longpaths true; git fetch -q origin 2>&1 | Out-Null
if ($j.bundle) { git fetch -q "C:\temp\$($j.bundle)" HEAD 2>&1 | Out-Null }
git checkout -q -f $j.sha 2>&1 | Out-Null; if ((git rev-parse HEAD) -ne $j.sha) { 'the commit is not here'; exit 3 }
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'; $env:DOTNET_NOLOGO = '1'; $env:MSBUILDDISABLENODEREUSE = '1'; $out = "C:\temp\$($j.slot)-out.zip"; Remove-Item $out -EA SilentlyContinue
if ($j.kind -eq 'unit') { Set-Location ipodsync; $a = @('test', 'tests/FLACie.Tests', '-v', 'q'); if ($j.words.Count) { $a += '--filter'; $a += ($j.words -join ' ') }; & dotnet @a 2>&1 | % { "$_" }; exit $LASTEXITCODE }
Set-Location ipodsync\tests\web-smoke
$have = (Get-FileHash package-lock.json).Hash; if ((Get-Content "$root\$($j.slot).npm" -EA SilentlyContinue) -ne $have) { cmd /c "npm ci --no-audit --no-fund 2>&1" | Select-Object -Last 2; cmd /c "npx playwright install chromium 2>&1" | Select-Object -Last 1; if ($LASTEXITCODE -eq 0) { $have | Set-Content "$root\$($j.slot).npm" } }
$n = 0; foreach ($c in $j.slot.ToCharArray()) { $n = ($n * 31 + [int]$c) % 40 }; $base = 21000 + $n * 200
$env:MOCK_PORT = $base; $env:FM_PORT = $base + 1; $env:WHISPER_PORT = $base + 2; $env:WEB_PORT = $base + 3; $env:SMOKE_LANES = [string]$j.lanes
if ($j.kind -eq 'fit') {
  Set-Location $dir; $w = @($j.words); $at = [array]::IndexOf($w, '--at')
  if ($at -ge 0) { $c = $w[$at + 1]; $w = @($w | Select-Object -First $at) + @($w | Select-Object -Skip ($at + 2)); git rm -r -q --cached ipodsync/src 2>&1 | Out-Null; Remove-Item -Recurse -Force ipodsync\src -EA SilentlyContinue; git checkout -q $c -- ipodsync/src 2>&1 | % { "$_" }; if ($LASTEXITCODE) { 'that commit is not here'; exit 3 }; git add -A ipodsync/src 2>&1 | Out-Null }
  $o = "$root\$($j.slot).fit"; New-Item -ItemType Directory -Force $o | Out-Null; Get-ChildItem $o -File | Remove-Item -Force -EA SilentlyContinue
  $env:MOCK_PORT = $base + 4; $env:WEB_PORT = $base + 5; & node ipodsync/tools/fit/fit.mjs @w --web-only --out $o 2>&1 | % { "$_" }; $code = $LASTEXITCODE
  git diff -- ipodsync/src | Out-File -Encoding utf8 "$o\fix.patch"; Get-ChildItem $o -File | ? { $_.Name -notlike '.*' } | Compress-Archive -DestinationPath $out -Force -EA SilentlyContinue
  git reset -q --hard $j.sha 2>&1 | Out-Null; exit $code
}
$words = $j.words; & cmd /c npx playwright test @words --reporter=line --retries=0 2>&1 | % { "$_" }; $code = $LASTEXITCODE
if (Test-Path test-results) { Compress-Archive -Path test-results\* -DestinationPath $out -Force -EA SilentlyContinue }
exit $code
