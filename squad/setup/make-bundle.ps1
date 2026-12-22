# Makes the zip that turns another PC into a FLACie worker: the setup, and the private things the public repo must not have.
#   powershell -NoProfile -ExecutionPolicy Bypass -File squad\setup\make-bundle.ps1 <pc>      (<pc> has its runner.json in C:\FLACie-handoff\squad\pcs\<pc>)
# The zip is made OUTSIDE the repo and holds the PC's token: never commit, print or upload it. Never in it: ssh keys, Claude logins, the web deploy scripts.
param([Parameter(Mandatory)][string]$Pc, [string]$Hand = 'C:\FLACie-handoff', [string]$Repo = 'C:\FLACie', [string]$Key = "$env:USERPROFILE\.android\debug.keystore")
$ErrorActionPreference = 'Stop'
$run = "$Hand\squad\pcs\$Pc\runner.json"; if (-not (Test-Path $run)) { throw "no runner.json for $Pc" }
$out = "$Hand\bundles"; $dir = "$out\FLACie-setup-$Pc"; $zip = "$dir.zip"
if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }; if (Test-Path $zip) { Remove-Item $zip -Force }
$p = "$dir\private"; New-Item -ItemType Directory -Force $p, "$p\handoff", "$p\squad" | Out-Null
Copy-Item "$PSScriptRoot\setup.cmd", "$PSScriptRoot\setup-pc.ps1" $dir
Copy-Item $run "$p\runner.json"; Copy-Item $Key "$p\debug.keystore"; Copy-Item "$Hand\squad\package.json", "$Hand\squad\package-lock.json" "$p\squad"
foreach ($f in 'heavy.ps1', 'ship-beta.ps1', 'run-matrix.ps1', 'pickup.sh', 'check.sh', 'log-ask.py', 'good-prompt.py', 'close-ask.py', 'board.py', 'board-groups.py', 'signing-cert.txt') { if (Test-Path "$Hand\$f") { Copy-Item "$Hand\$f" "$p\handoff" } }
if (Test-Path "$Repo\CLAUDE.md") { Copy-Item "$Repo\CLAUDE.md" $p }
if (Test-Path "$Repo\docs\private") { Copy-Item "$Repo\docs\private" "$p\docs-private" -Recurse }
@{ name = "$(git -C $Repo config user.name)"; email = "$(git -C $Repo config user.email)" } | ConvertTo-Json | Set-Content "$p\git-identity.json" -Encoding UTF8
# the promise above, checked: no ssh keys, no logins, no GitHub or Claude tokens
$bad = @(Get-ChildItem $dir -Recurse -File -Force | Where-Object { $_.Name -match '^(\.credentials\.json|\.claude\.json|id_(rsa|ed25519|ecdsa).*|known_hosts)$' -or ($_.Length -lt 3MB -and $_.Extension -notin '.jpg', '.png', '.keystore' -and (Select-String -LiteralPath $_.FullName -Pattern '-----BEGIN [A-Z ]*PRIVATE KEY-----', 'sk-ant-[a-z0-9]', 'gh[pousr]_[A-Za-z0-9]{30}', 'github_pat_[A-Za-z0-9]{20}' -Quiet)) })
if ($bad) { $bad | ForEach-Object { "must not be in it: $($_.FullName.Substring($dir.Length))" }; Remove-Item $dir -Recurse -Force; throw 'no bundle made' }
Compress-Archive -Path $dir -DestinationPath $zip
Remove-Item $dir -Recurse -Force
"MADE $zip ($([math]::Round((Get-Item $zip).Length / 1MB)) MB)"
