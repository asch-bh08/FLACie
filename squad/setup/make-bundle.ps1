# Makes the zip that turns another PC into a FLACie worker: the setup, and the private things the public repo must not have.
#   powershell -NoProfile -ExecutionPolicy Bypass -File squad\setup\make-bundle.ps1 <pc>      (<pc> has its runner.json in C:\FLACie-handoff\squad\pcs\<pc>)
# The zip is made OUTSIDE the repo and holds the PC's token: never commit, print or upload it. Never in it: ssh keys, Claude logins, the web deploy scripts.
param([Parameter(Mandatory)][string]$Pc, [string]$Hand = 'C:\FLACie-handoff', [string]$Repo = 'C:\FLACie', [string]$Key = "$env:USERPROFILE\.android\debug.keystore")
$ErrorActionPreference = 'Stop'
$run = "$Hand\squad\pcs\$Pc\runner.json"; if (-not (Test-Path $run)) { throw "no runner.json for $Pc" }
# put together in a new folder of its own, so two runs at once never touch each other's files
$out = "$Hand\bundles"; $work = "$out\making-$([guid]::NewGuid().ToString('N').Substring(0, 8))"; $dir = "$work\FLACie-setup-$Pc"; $zip = "$out\FLACie-setup-$Pc.zip"
try {
$p = "$dir\private"; New-Item -ItemType Directory -Force $p, "$p\handoff", "$p\squad" | Out-Null
Copy-Item "$PSScriptRoot\setup.cmd", "$PSScriptRoot\setup-pc.ps1" $dir
Copy-Item $run "$p\runner.json"; Copy-Item $Key "$p\debug.keystore"; Copy-Item "$Hand\squad\package.json", "$Hand\squad\package-lock.json" "$p\squad"
foreach ($f in 'heavy.ps1', 'ship-beta.ps1', 'run-matrix.ps1', 'pickup.sh', 'check.sh', 'log-ask.py', 'good-prompt.py', 'close-ask.py', 'board.py', 'board-groups.py', 'signing-cert.txt') { if (Test-Path "$Hand\$f") { Copy-Item "$Hand\$f" "$p\handoff" } }
if (Test-Path "$Repo\CLAUDE.md") { Copy-Item "$Repo\CLAUDE.md" $p }
if (Test-Path "$Repo\docs\private") { Copy-Item "$Repo\docs\private" "$p\docs-private" -Recurse }
@{ name = "$(git -C $Repo config user.name)"; email = "$(git -C $Repo config user.email)" } | ConvertTo-Json | Set-Content "$p\git-identity.json" -Encoding UTF8
# the promise above, checked: no ssh keys, no logins, no GitHub or Claude tokens
$bad = @(Get-ChildItem $dir -Recurse -File -Force | Where-Object { $_.Name -match '^(\.credentials\.json|\.claude\.json|id_(rsa|ed25519|ecdsa).*|known_hosts)$' -or ($_.Length -lt 3MB -and $_.Extension -notin '.jpg', '.png', '.keystore' -and (Select-String -LiteralPath $_.FullName -Pattern '-----BEGIN [A-Z ]*PRIVATE KEY-----', 'sk-ant-[a-z0-9]', 'gh[pousr]_[A-Za-z0-9]{30}', 'github_pat_[A-Za-z0-9]{20}' -Quiet)) })
if ($bad) { $bad | ForEach-Object { "must not be in it: $($_.FullName.Substring($dir.Length))" }; throw 'no bundle made' }
# a zip cannot hold a date before 1980 (some old notes have one)
Get-ChildItem $dir -Recurse -File -Force | Where-Object { $_.LastWriteTime.Year -lt 1981 } | ForEach-Object { $_.LastWriteTime = Get-Date }
Compress-Archive -Path $dir -DestinationPath "$work\made.zip"
if (-not (Test-Path "$work\made.zip")) { throw 'the zip was not made' }
Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead("$work\made.zip"); $in = @($z.Entries | Where-Object Name).Count; $z.Dispose()
$want = @(Get-ChildItem $dir -Recurse -File -Force).Count; if ($in -ne $want) { throw "the zip holds $in of $want files" }
Move-Item "$work\made.zip" $zip -Force
"MADE $zip ($([math]::Round((Get-Item $zip).Length / 1MB)) MB)"
} finally { if (Test-Path $work) { Remove-Item $work -Recurse -Force } }
