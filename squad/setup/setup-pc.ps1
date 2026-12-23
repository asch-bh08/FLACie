# Makes a Windows PC a FLACie worker. Started by setup.cmd (double click). Safe to run again: what is there already is left as it is.
#   -Bundle <dir>   the private half (made by make-bundle.ps1); default: the "private" folder beside this file
#   -NoSignIn, -Branch   leave the sign-ins out; another branch than the shared one (both for the proof on GitHub)
# Looks first, uses what is good enough, and puts everything it adds in one folder of its own (FLACie-tools), on another drive if C: is short.
# It never changes the PC's own programs, PATH, start-up or power settings, nor a project that was there before. Old phone emulators and Android tools
# are shown with their sizes and removed only when the owner answers Y (3z9).
# Once the code is cloned it carries on with the newest version of itself from there, so a fix needs no new bundle.
param([string]$Bundle = '', [switch]$NoSignIn, [switch]$FromRepo, [string]$Branch = 'ui/living-sleeve')
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
if (-not $Bundle) { $Bundle = Join-Path $PSScriptRoot 'private' }
$URL = 'https://github.com/asch-bh08/FLACie.git'; $MAIN = $Branch
$repo = 'C:\FLACie'; $hand = 'C:\FLACie-handoff'; $wt = 'C:\wt'; $squad = "$hand\squad"; $stateFile = "$hand\setup-state.json"
$problems = New-Object System.Collections.ArrayList

function Step($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Say($t) { Write-Host "   $t" }
function Later($t) { [void]$problems.Add($t); Write-Host "   ! $t" -ForegroundColor Yellow }
function Stop-Setup($t) { Write-Host ''; Write-Host "STOPPED: $t" -ForegroundColor Red; Write-Host 'Nothing is broken. Put that right and open setup.cmd again: it carries on where it was.'; exit 1 }
function Write-Text($file, $text) { New-Item -ItemType Directory -Force (Split-Path $file) | Out-Null; [IO.File]::WriteAllText($file, $text, (New-Object Text.UTF8Encoding $false)) }
function Get-FreeGb($path) { [math]::Round((New-Object IO.DriveInfo ($path.Substring(0, 1))).AvailableFreeSpace / 1GB, 1) }
function Assert-Room($path, $gb, $what) {
  $free = Get-FreeGb $path; Say "$what needs about $gb GB; $($path.Substring(0,2)) has $free GB free"
  if ($free -lt $gb + 3) { Stop-Setup "$what needs about $gb GB on $($path.Substring(0,2)) (and 3 GB to spare), but only $free GB is free. Free some space there." }
}
function Get-File($url, $file) {
  for ($i = 1; $i -le 3; $i++) { & curl.exe -fsSL --connect-timeout 30 --retry 4 -o $file $url; if ($LASTEXITCODE -eq 0) { return }; Start-Sleep 5 }
  Stop-Setup "a download did not work ($url). Is the internet on?"
}
function Expand-Into($zip, $dest, [switch]$Inner) {   # -Inner: the zip holds one folder, and that folder's contents are wanted
  $tmp = "$dest.part"; if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }   # (only ever this setup's own half-done unpacking)
  New-Item -ItemType Directory -Force $tmp | Out-Null; & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $tmp
  if ($LASTEXITCODE -ne 0) { Stop-Setup "could not unpack $zip" }
  $from = if ($Inner) { (Get-ChildItem $tmp -Directory | Select-Object -First 1).FullName } else { $tmp }
  Move-Item $from $dest; if ($Inner) { Remove-Item $tmp -Recurse -Force }
  Remove-Item $zip -Force
}
function Get-Asset($ghRepo, $pattern) {
  $r = Invoke-RestMethod "https://api.github.com/repos/$ghRepo/releases/latest" -Headers @{ 'User-Agent' = 'setup' }
  ($r.assets | Where-Object { $_.name -match $pattern } | Select-Object -First 1).browser_download_url
}
function Find-Exe($name, $extra) {   # every copy on the PATH, then the usual places; never the Microsoft Store's stand-in
  @(Get-Command $name -All -CommandType Application -ErrorAction SilentlyContinue | ForEach-Object Source) + @($extra) | Where-Object { $_ -and $_ -notmatch 'WindowsApps' -and (Test-Path $_) } | Select-Object -Unique
}

if (-not (Test-Path "$Bundle\runner.json")) { Stop-Setup 'the private folder is missing. Right-click the zip, choose Extract All, and open setup.cmd from the new folder.' }
New-Item -ItemType Directory -Force $hand | Out-Null
try { Start-Transcript -Path "$hand\setup.log" -Append | Out-Null } catch { }
if (-not $FromRepo) { Write-Host 'FLACie setup. It takes 15 to 40 minutes, mostly downloading. You can keep using the PC. At the end it opens the sign-ins.' }

# ---------------------------------------------------------------- what this PC has
Step 'Looking at this PC'
$cs = Get-CimInstance Win32_ComputerSystem; $cores = [int]$cs.NumberOfLogicalProcessors; $ram = [math]::Round($cs.TotalPhysicalMemory / 1GB)
Say "$cores processor threads, $ram GB of memory"
# at most about 70 % of the PC: 4 GB and 3 threads for each phone emulator, after 5 GB for everything else
$slots = [math]::Max(1, [math]::Min(4, [math]::Min([math]::Floor(($ram * 0.7 - 5) / 4), [math]::Floor($cores * 0.7 / 3))))
$mainSlots = if ($cores -ge 12 -and $ram -ge 24) { 2 } else { 1 }
$state = if (Test-Path $stateFile) { Get-Content $stateFile -Raw | ConvertFrom-Json } else { $null }

function Test-Sdk($d) {
  if (-not $d -or -not (Test-Path $d)) { return $false }
  foreach ($p in 'platform-tools\adb.exe', 'emulator\emulator.exe', 'platforms\android-34\android.jar', 'platforms\android-35\android.jar', 'build-tools\34.0.0\apksigner.bat', 'cmdline-tools\latest\bin\avdmanager.bat', 'system-images\android-34\google_apis\x86_64\system.img') { if (-not (Test-Path "$d\$p")) { return $false } }
  $true
}
$tools = if ($state) { $state.tools } else { '' }

# ---- old phone emulators and Android tools: found, shown, and removed only on a Y
function Get-DirGb($d) { $n = 0; Get-ChildItem -LiteralPath $d -Recurse -Force -File -ErrorAction SilentlyContinue | ForEach-Object { $n += $_.Length }; [math]::Round($n / 1GB, 1) }
function Find-Old($avdDirs, $sdkDirs, $mine) {
  $ours = { param($x) ($mine -and "$x\".StartsWith("$($mine.TrimEnd('\'))\", 'OrdinalIgnoreCase')) -or $x -match '\\FLACie-tools(-squad)?(\\|$)' }
  $plain = { param($x) $i = Get-Item -LiteralPath $x -Force -ErrorAction SilentlyContinue; $i -and $i.PSIsContainer -and -not ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) }   # a real folder, not a link to somewhere else
  foreach ($h in $avdDirs | Where-Object { $_ } | ForEach-Object { $_.TrimEnd('\') } | Select-Object -Unique) {
    foreach ($a in Get-ChildItem -LiteralPath $h -Directory -Filter '*.avd' -ErrorAction SilentlyContinue) {
      if ((& $ours $a.FullName) -or -not (& $plain $a.FullName) -or -not (Test-Path -LiteralPath "$($a.FullName)\config.ini")) { continue }
      [pscustomobject]@{ Kind = 'Phone emulator'; Name = ($a.Name -replace '\.avd$', ''); Path = $a.FullName; Extra = "$h\$($a.Name -replace '\.avd$', '').ini"; Gb = Get-DirGb $a.FullName }
    }
  }
  foreach ($d in $sdkDirs | Where-Object { $_ } | ForEach-Object { $_.TrimEnd('\') } | Select-Object -Unique) {
    # really an Android SDK (two of its own folders), and never a whole drive
    if ($d.Length -lt 8 -or (& $ours $d) -or -not (& $plain $d) -or @('platform-tools', 'emulator', 'system-images', 'platforms', 'build-tools' | Where-Object { Test-Path -LiteralPath "$d\$_" }).Count -lt 2) { continue }
    [pscustomobject]@{ Kind = 'Android tools'; Name = 'Android SDK'; Path = $d; Extra = ''; Gb = Get-DirGb $d }
  }
}
function Remove-Old($list) {
  foreach ($o in $list) {
    cmd /c "rd /s /q `"\\?\$($o.Path)`"" 2>$null
    if (Test-Path -LiteralPath $o.Path) { Later "$($o.Name) in $($o.Path) is in use, so some of it is left: close it (or restart) and open setup.cmd again" }
    else { if ($o.Extra) { Remove-Item -LiteralPath $o.Extra -Force -ErrorAction SilentlyContinue }; Say "removed $($o.Name) ($($o.Gb) GB)" }
  }
}
if (-not $NoSignIn -and -not $env:FLACIE_OLD_ASKED) {
  $env:FLACIE_OLD_ASKED = '1'   # asked once, not again by the newer copy this one starts
  $old = @(Find-Old @($env:ANDROID_AVD_HOME, "$env:USERPROFILE\.android\avd") @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk", 'C:\Android\Sdk', 'C:\Android\android-sdk') $tools)
  if ($old) {
    Step 'Old phone emulators and Android tools'
    foreach ($o in $old) { Say ('{0,6} GB  {1}: {2}   {3}' -f $o.Gb, $o.Kind, $o.Name, $o.Path) }
    Say "$([math]::Round(($old | Measure-Object Gb -Sum).Sum, 1)) GB in all. FLACie brings its own, so it does not need these."
    Say 'Removing them is for good, with anything saved inside those emulators. Android Studio, if you use it, would have to download its tools again.'
    if ((Read-Host '   Remove all of these? Type Y and press Enter (just Enter keeps them)') -match '^\s*y(es)?\s*$') { Remove-Old $old } else { Say 'kept' }
  }
}

if (-not $tools) {
  $sdkThere = @("$env:ANDROID_HOME", "$env:ANDROID_SDK_ROOT", "$env:LOCALAPPDATA\Android\Sdk") | Where-Object { Test-Sdk $_ } | Select-Object -First 1
  $base = 10 + $(if ($sdkThere) { 0 } else { 9 })   # tools, browsers and build caches; the SDK with its downloads
  # drives inside the PC, not USB sticks
  $drives = @(Get-Partition -ErrorAction SilentlyContinue | Where-Object DriveLetter | ForEach-Object { $d = $_ | Get-Disk; if ($d.BusType -ne 'USB') { "$($_.DriveLetter):" } })
  if (-not $drives) { $drives = @('C:') }
  $drives = @($drives | Where-Object { $v = New-Object IO.DriveInfo $_; $v.IsReady -and $v.DriveFormat -in 'NTFS', 'ReFS' -and $v.DriveType -eq 'Fixed' })
  foreach ($d in $drives) { Say "$d has $(Get-FreeGb $d) GB free" }
  for (; $slots -ge 1 -and -not $tools; $slots--) {
    $need = $base + 10 * $slots   # an emulator's disk grows to about 10 GB
    if ((Get-FreeGb 'C:') -ge $need + 10) {   # the code and what is built from it
      $tools = 'C:\FLACie-tools' }
    else { $best = $drives | Where-Object { $_ -ne 'C:' } | Sort-Object { Get-FreeGb $_ } -Descending | Select-Object -First 1; if ($best -and (Get-FreeGb $best) -ge $need + 5) { $tools = "$best\FLACie-tools" } }
    if ($tools) { break }
  }
  if (-not $tools) { Stop-Setup "FLACie needs about $($base + 20) GB free on C:, or $($base + 15) GB on another drive inside this PC. Free now: $(($drives | ForEach-Object { "$_ $(Get-FreeGb $_) GB" }) -join ', ')." }
  if ((Test-Path $tools) -and -not (Test-Path "$tools\.flacie-setup")) { $tools = "$tools-squad" }
} else { $slots = [int]$state.phoneSlots }
New-Item -ItemType Directory -Force $tools, "$tools\dl" | Out-Null; Write-Text "$tools\.flacie-setup" 'made by squad/setup/setup-pc.ps1'
Write-Text $stateFile (@{ tools = $tools; phoneSlots = $slots } | ConvertTo-Json)
Say "The big folders go in $tools. Phone emulators at once: $slots"

# ---------------------------------------------------------------- git and the code
Step 'Git'
$git = ''; $bash = ''
foreach ($g in Find-Exe 'git.exe' @("$env:ProgramFiles\Git\cmd\git.exe", "$tools\git\cmd\git.exe")) {
  $b = Join-Path (Split-Path (Split-Path $g)) 'bin\bash.exe'
  if ((Test-Path $b) -and "$(& $g --version)" -match '(\d+)\.(\d+)' -and ([int]$Matches[1] -gt 2 -or [int]$Matches[2] -ge 34)) { $git = $g; $bash = $b; break }
}
if ($git) { Say "using $git" } else {
  Assert-Room $tools 1 'Git'; $u = Get-Asset 'git-for-windows/git' '^PortableGit-.*-64-bit\.7z\.exe$'; if (-not $u) { Stop-Setup 'could not find Git to download. Is the internet on?' }
  Get-File $u "$tools\dl\git.7z.exe"; $p = Start-Process "$tools\dl\git.7z.exe" -ArgumentList '-y', "-o$tools\git" -Wait -PassThru -WindowStyle Hidden
  $git = "$tools\git\cmd\git.exe"; $bash = "$tools\git\bin\bash.exe"; if (-not (Test-Path $git)) { Stop-Setup "Git did not unpack (code $($p.ExitCode))" }
  Remove-Item "$tools\dl\git.7z.exe" -Force -ErrorAction SilentlyContinue; Say "put in $tools\git"
}
$env:PATH = "$(Split-Path $git);$env:PATH"

Step 'The code'
function Test-Ours($dir) { (Test-Path "$dir\.git") -and "$(& $git -C $dir config --get flacie.squad 2>$null)" -eq 'yes' }
if ((Test-Path $repo) -and -not (Test-Ours $repo) -and (Get-ChildItem $repo -Force | Select-Object -First 1)) {
  Say "$repo is an older project: it stays as it is"; $repo = 'C:\FLACie-squad'
}
if ((Test-Path $wt) -and (Get-ChildItem $wt -Force -Filter 'squad-a*' | Where-Object { -not (Test-Ours $_.FullName) })) { Say "$wt has older projects: they stay as they are"; $wt = 'C:\wt-squad' }
if (-not (Test-Ours $repo)) {
  Assert-Room 'C:' 8 'The code, with what is built from it'
  # made under another name and marked before it gets its own: cut off halfway, it was taken for an older project the next time
  $part = "$repo.setup-part"; if (Test-Path $part) { Remove-Item $part -Recurse -Force }   # (only ever this setup's own half-done download)
  & $git clone -q -c core.longpaths=true --branch $MAIN $URL $part; if ($LASTEXITCODE -ne 0) { Stop-Setup 'the code did not download. Is the internet on?' }
  & $git -C $part config flacie.squad yes
  if (Test-Path $repo) { Remove-Item $repo -Force -ErrorAction SilentlyContinue }   # an empty folder (one with anything in it was left alone above)
  Rename-Item $part (Split-Path -Leaf $repo); if (-not (Test-Ours $repo)) { Stop-Setup "the code could not get its folder $repo" }
  Say "cloned to $repo"
} else {
  & $git -C $repo fetch -q; & $git -C $repo merge -q --ff-only '@{u}'
  if ($LASTEXITCODE -eq 0) { Say 'up to date' } else { Later 'the code here could not be brought up to date by itself; the setup goes on with what is here' }
}
if (-not $FromRepo -and (Test-Path "$repo\squad\setup\setup-pc.ps1")) {
  try { Stop-Transcript | Out-Null } catch { }
  $more = @('-Branch', $Branch); if ($NoSignIn) { $more += '-NoSignIn' }
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$repo\squad\setup\setup-pc.ps1" -Bundle $Bundle -FromRepo @more
  exit $LASTEXITCODE
}

# ---------------------------------------------------------------- the other tools
Step 'Node 24'
$node = Find-Exe 'node.exe' @("$env:ProgramFiles\nodejs\node.exe", "$tools\node\node.exe") | Where-Object { "$(& $_ -v)" -match '^v(\d+)' -and [int]$Matches[1] -ge 24 -and (Test-Path (Join-Path (Split-Path $_) 'npm.cmd')) } | Select-Object -First 1
if ($node) { Say "using $node" } else {
  Assert-Room $tools 1 'Node'; $sums = "$(& curl.exe -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt)"
  if ($sums -notmatch '([0-9a-f]{64})\s+(node-v24[\d.]+-win-x64\.zip)') { Stop-Setup 'could not find Node 24 to download. Is the internet on?' }
  $sha = $Matches[1]; Get-File "https://nodejs.org/dist/latest-v24.x/$($Matches[2])" "$tools\dl\node.zip"
  if ((Get-FileHash "$tools\dl\node.zip" -Algorithm SHA256).Hash -ne $sha) { Stop-Setup 'the Node download was damaged; run the setup again' }
  Expand-Into "$tools\dl\node.zip" "$tools\node" -Inner; $node = "$tools\node\node.exe"; Say "put in $tools\node"
}
Step '.NET 9'
$dotnet = Find-Exe 'dotnet.exe' @("$env:ProgramFiles\dotnet\dotnet.exe", "$tools\dotnet\dotnet.exe") | Where-Object { "$(& $_ --list-sdks)" -match '(^|\s)9\.0\.' } | Select-Object -First 1
if ($dotnet) { Say "using $dotnet" } else {
  Assert-Room $tools 2 '.NET 9'; Get-File 'https://dot.net/v1/dotnet-install.ps1' "$tools\dl\dotnet-install.ps1"
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$tools\dl\dotnet-install.ps1" -Channel 9.0 -InstallDir "$tools\dotnet" -NoPath | Out-Null
  $dotnet = "$tools\dotnet\dotnet.exe"; if (-not (Test-Path $dotnet)) { Stop-Setup '.NET 9 did not install; run the setup again' }; Say "put in $tools\dotnet"
}
Step 'Java 17'
$jdk = @($env:JAVA_HOME) + @(Get-ChildItem "$env:ProgramFiles\Eclipse Adoptium", "$env:ProgramFiles\Java", "$env:ProgramFiles\Microsoft", "$env:ProgramFiles\Android" -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName; "$($_.FullName)\jbr" }) + @("$tools\jdk") |
  Where-Object { $_ -and (Test-Path "$_\bin\javac.exe") -and (Test-Path "$_\release") -and (Get-Content "$_\release" -Raw) -match 'JAVA_VERSION="17\.' } | Select-Object -First 1
if ($jdk) { $jdk = $jdk.TrimEnd('\'); Say "using $jdk" } else {
  Assert-Room $tools 1 'Java 17'; Get-File 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse' "$tools\dl\jdk.zip"
  Expand-Into "$tools\dl\jdk.zip" "$tools\jdk" -Inner; $jdk = "$tools\jdk"; Say "put in $jdk"
}
Step 'Python'
$py = Find-Exe 'python.exe' @((Get-ChildItem "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe" -ErrorAction SilentlyContinue | ForEach-Object FullName), "$tools\python\python.exe") | Where-Object { & $_ -c 'import sys,PIL; sys.exit(sys.version_info < (3,10))' 2>$null; $LASTEXITCODE -eq 0 } | Select-Object -First 1
if ($py) { Say "using $py" } else {   # (one without Pillow is not added to: that would change the owner's own Python)
  if (-not (Test-Path "$tools\python\python.exe")) {
    Assert-Room $tools 1 'Python'; Get-File 'https://www.nuget.org/api/v2/package/python/3.12.10' "$tools\dl\python.zip"
    Expand-Into "$tools\dl\python.zip" "$tools\python-pkg"; Move-Item "$tools\python-pkg\tools" "$tools\python"; Remove-Item "$tools\python-pkg" -Recurse -Force
  }
  $py = "$tools\python\python.exe"; & $py -m pip install -q --disable-pip-version-check --no-warn-script-location pillow
  if ($LASTEXITCODE -ne 0) { Later 'the picture part of Python (Pillow) did not install; run the setup again later' }; Say "put in $tools\python"
}
Step 'GitHub''s own tool'
$gh = Find-Exe 'gh.exe' @("$env:ProgramFiles\GitHub CLI\gh.exe", "$tools\gh\bin\gh.exe") | Select-Object -First 1
if ($gh) { Say "using $gh" } else {
  $u = Get-Asset 'cli/cli' '_windows_amd64\.zip$'; if (-not $u) { Stop-Setup 'could not find the GitHub tool to download. Is the internet on?' }
  Get-File $u "$tools\dl\gh.zip"; Expand-Into "$tools\dl\gh.zip" "$tools\gh"; $gh = "$tools\gh\bin\gh.exe"; Say "put in $tools\gh"
}

Step 'Android'
$env:JAVA_HOME = $jdk
$sdk = @("$env:ANDROID_HOME", "$env:ANDROID_SDK_ROOT", "$env:LOCALAPPDATA\Android\Sdk", "$tools\android-sdk") | Where-Object { Test-Sdk $_ } | Select-Object -First 1
if ($sdk) { Say "using the Android SDK in $sdk; nothing in it is changed" } else {
  $sdk = "$tools\android-sdk"; Say 'no complete Android SDK here: FLACie gets its own, an older one stays as it is'
  if (-not (Test-Path "$sdk\cmdline-tools\latest\bin\sdkmanager.bat")) {
    Get-File 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip' "$tools\dl\cmd.zip"
    New-Item -ItemType Directory -Force "$sdk\cmdline-tools" | Out-Null; Expand-Into "$tools\dl\cmd.zip" "$sdk\cmdline-tools\latest" -Inner
  }
  Assert-Room $tools 9 'The Android SDK, with a phone to run'; Say 'this is the biggest download: 5 to 20 minutes'
  $sm = "$sdk\cmdline-tools\latest\bin\sdkmanager.bat"; $yes = "$tools\dl\yes.txt"; Set-Content $yes (@('y') * 40) -Encoding ascii
  cmd /c "`"$sm`" --sdk_root=$sdk --licenses < $yes > $tools\dl\sdk.log 2>&1"
  cmd /c "`"$sm`" --sdk_root=$sdk platform-tools emulator platforms;android-34 platforms;android-35 build-tools;34.0.0 system-images;android-34;google_apis;x86_64 < $yes >> $tools\dl\sdk.log 2>&1"
  if (-not (Test-Sdk $sdk)) { Get-Content "$tools\dl\sdk.log" -Tail 5 | ForEach-Object { Say $_ }; Stop-Setup 'the Android SDK did not install completely' }
  Say "put in $sdk"
}
# FLACie's own phones and signing key, in a folder of their own: what is in the user's .android folder is never touched
$ahome = "$tools\android-home"; $avdHome = "$ahome\avd"; New-Item -ItemType Directory -Force $avdHome | Out-Null
if (-not (Test-Path "$ahome\debug.keystore")) { Copy-Item "$Bundle\debug.keystore" "$ahome\debug.keystore" }
$env:ANDROID_HOME = $sdk; $env:ANDROID_USER_HOME = $ahome; $env:ANDROID_AVD_HOME = $avdHome
$avds = @(1..$slots | ForEach-Object { "squad_phone_$_" })
foreach ($a in $avds) {
  if (Test-Path "$avdHome\$a.avd\config.ini") { Say "$a is there"; continue }
  Assert-Room $tools 10 "The phone emulator $a (its disk grows as it is used)"
  cmd /c "echo no| `"$sdk\cmdline-tools\latest\bin\avdmanager.bat`" create avd -n $a -k system-images;android-34;google_apis;x86_64 -d pixel_6 > $tools\dl\avd.log 2>&1"
  $ini = "$avdHome\$a.avd\config.ini"; if (-not (Test-Path $ini)) { Get-Content "$tools\dl\avd.log" -Tail 4 | ForEach-Object { Say $_ }; Stop-Setup "the phone emulator $a could not be made" }
  $c = @(Get-Content $ini | Where-Object { $_ -notmatch '^hw\.cpu\.ncore' }) + 'hw.cpu.ncore=2'; [IO.File]::WriteAllLines($ini, [string[]]$c); Say "made $a"
}
$accel = (& "$sdk\emulator\emulator.exe" -accel-check 2>&1 | Out-String); $accelOk = $LASTEXITCODE -eq 0
if ($accelOk) { Say 'the phone emulators can run at full speed' } else {
  $fw = (Get-CimInstance Win32_Processor | Select-Object -First 1).VirtualizationFirmwareEnabled
  if ($fw -eq $false -and -not $cs.HypervisorPresent) { Later 'virtualisation is off. Restart, press Del or F2 for the BIOS, turn on "SVM" (AMD) or "Intel Virtualization Technology", save. Phone emulators wait for that; all else works.' }
  else { Later 'the phone emulators need one Windows part: Start, type "Turn Windows features on or off", tick "Windows Hypervisor Platform", OK, restart. All else works without it.' }
}

# ---------------------------------------------------------------- the environment: only for FLACie's own programs, never for the PC
$dirs = @((Split-Path $git), (Split-Path $bash), (Split-Path $node), (Split-Path $dotnet), "$jdk\bin", (Split-Path $py), (Split-Path $gh), "$sdk\platform-tools") | Select-Object -Unique
$envs = [ordered]@{
  JAVA_HOME = $jdk; ANDROID_HOME = $sdk; ANDROID_SDK_ROOT = $sdk; ANDROID_USER_HOME = $ahome; ANDROID_AVD_HOME = $avdHome
  ANDROID_ADB_SERVER_PORT = '5137'   # an adb of its own: older emulators and phones on this PC are never seen by FLACie's tests
  DOTNET_ROOT = (Split-Path $dotnet); DOTNET_CLI_TELEMETRY_OPTOUT = '1'; NUGET_PACKAGES = "$tools\nuget"; GRADLE_USER_HOME = "$tools\gradle"
  PLAYWRIGHT_BROWSERS_PATH = "$tools\browsers"; npm_config_cache = "$tools\npm-cache"; CLAUDE_CODE_GIT_BASH_PATH = $bash
  SQUAD_RUNNER_CONFIG = 'C:/FLACie-handoff/squad/runner.json'
}
$lines = @('@echo off', 'rem Made by setup-pc.ps1: where FLACie''s tools are. Only the runner and the sign-in windows use this.') + @($envs.Keys | ForEach-Object { "set `"$_=$($envs[$_])`"" }) + "set `"PATH=$($dirs -join ';');%PATH%`""
Write-Text "$hand\env.cmd" (($lines -join "`r`n") + "`r`n")
foreach ($k in $envs.Keys) { Set-Item "env:$k" $envs[$k] }; $env:PATH = "$($dirs -join ';');$env:PATH"
$fwd = { param($p) $p -replace '\\', '/' }
Write-Text "$hand\pc.json" ([ordered]@{ phoneSlots = $slots; mainSlots = $mainSlots; avds = $avds; repo = (& $fwd $repo); wt = (& $fwd $wt); sdk = (& $fwd $sdk); avdHome = (& $fwd $avdHome) } | ConvertTo-Json)

# ---------------------------------------------------------------- the private half and the handoff scripts
Step 'The private notes and the scripts'
$ex = "$repo\.git\info\exclude"; $have = "$(Get-Content $ex -Raw -ErrorAction SilentlyContinue)"
foreach ($l in '/CLAUDE.md', '/docs/private/') { if ($have -notmatch "(?m)^$([regex]::Escape($l))\s*$") { Add-Content $ex $l -Encoding ascii } }
if (Test-Path "$Bundle\docs-private") {   # only what is not there yet: newer notes made here are never overwritten
  & robocopy.exe "$Bundle\docs-private" "$repo\docs\private" /E /XC /XN /XO /NFL /NDL /NJH /NJS /NP | Out-Null; if ($LASTEXITCODE -ge 8) { Later 'some private notes could not be copied' }
}
function Set-Script($name, $text) {   # an older, different script of the same name is kept beside it
  $f = "$hand\$name"; if ((Test-Path $f) -and [IO.File]::ReadAllText($f) -ne $text) { $n = 'before-setup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'); Copy-Item $f "$f.$n" }
  Write-Text $f $text
}
foreach ($f in Get-ChildItem "$Bundle\handoff" -File -ErrorAction SilentlyContinue) {
  $t = [IO.File]::ReadAllText($f.FullName); if ($repo -ne 'C:\FLACie') { $t = $t -replace 'C:\\FLACie(?=[\\"'']|$)', $repo -replace 'C:/FLACie(?=[/"'']|$)', (& $fwd $repo) -replace '/c/FLACie(?=[/ ]|$)', '/c/FLACie-squad' }
  if ($f.Name -in 'heavy.ps1', 'ship-beta.ps1') { Set-Script "old-$($f.Name)" $t } else { Set-Script $f.Name $t }
}
# these two follow the repo, which the runner keeps up to date
$stub = "`$new = '$repo\squad\setup\handoff\{0}'; if (-not (Test-Path `$new)) {{ `$new = `"`$PSScriptRoot\old-{0}`" }}`r`n& `$new @PSBoundParameters`r`nexit `$LASTEXITCODE`r`n"
Set-Script 'heavy.ps1' ("param([Parameter(Mandatory=`$true)][string]`$Cmd, [string]`$Dir, [int]`$WaitMinutes, [string]`$Lane)`r`nif (-not `$PSBoundParameters.ContainsKey('Dir')) { `$PSBoundParameters['Dir'] = (Get-Location).Path }`r`n" + ($stub -f 'heavy.ps1'))
Set-Script 'ship-beta.ps1' ("param([Parameter(Mandatory)][int]`$N, [switch]`$Dry, [switch]`$Resume, [switch]`$Full)`r`n" + ($stub -f 'ship-beta.ps1'))
Say 'done'

Step 'Claude Code'
$claude = "$squad\node_modules\@anthropic-ai\claude-code-win32-x64\claude.exe"; New-Item -ItemType Directory -Force $squad, "$squad\state", "$squad\accounts" | Out-Null
if (-not (Test-Path $claude)) {
  Assert-Room 'C:' 1 'Claude Code'; foreach ($f in 'package.json', 'package-lock.json') { if (-not (Test-Path "$squad\$f")) { Copy-Item "$Bundle\squad\$f" "$squad\$f" } }
  Push-Location $squad; & npm.cmd install --no-audit --no-fund --loglevel=error | Out-Null; Pop-Location
  if (-not (Test-Path $claude)) { Stop-Setup 'Claude Code did not install; run the setup again' }
}
Say "version $(& $claude --version)"

Step 'The three working folders'
if (-not (Test-Path $wt) -and (Get-FreeGb 'C:') -lt 20 -and $tools -notmatch '^C:') { New-Item -ItemType Directory -Force "$tools\wt" | Out-Null; New-Item -ItemType Junction -Path $wt -Target "$tools\wt" | Out-Null; Say "$wt is kept in $tools\wt, because C: is short" }
$id = if (Test-Path "$Bundle\git-identity.json") { Get-Content "$Bundle\git-identity.json" -Raw | ConvertFrom-Json } else { $null }
if ($id) { & $git -C $repo config user.name $id.name; & $git -C $repo config user.email $id.email }
& $git -C $repo config core.longpaths true; & $git -C $repo config core.autocrlf true
& $bash -c "git -C '$(& $fwd $repo)' config --replace-all credential.helper ''"   # (through bash: PowerShell drops an empty argument)
& $git -C $repo config --add credential.helper "!'$(& $fwd $gh)' auth git-credential"
& $git -C $repo worktree prune
$cfg = Get-Content "$Bundle\runner.json" -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($a in $cfg.accounts) {
  $dir = "$wt\squad-$($a.id)"; $br = "squad/$($a.id)"
  if (-not (Test-Path "$dir\.git")) {
    & $git -C $repo show-ref -q --verify "refs/heads/$br"
    if ($LASTEXITCODE -eq 0) { & $git -C $repo worktree add -q $dir $br }
    else { & $git -C $repo show-ref -q --verify "refs/remotes/origin/$br"; $from = if ($LASTEXITCODE -eq 0) { "origin/$br" } else { "origin/$MAIN" }; & $git -C $repo worktree add -q --track -b $br $dir $from }
    if (-not (Test-Path "$dir\.git")) { Stop-Setup "could not make $dir" }
  }
  if ((Test-Path "$Bundle\CLAUDE.md") -and -not (Test-Path "$dir\CLAUDE.md")) { Copy-Item "$Bundle\CLAUDE.md" "$dir\CLAUDE.md" }
  Say $dir
}
if ((Test-Path "$Bundle\CLAUDE.md") -and -not (Test-Path "$repo\CLAUDE.md")) { Copy-Item "$Bundle\CLAUDE.md" "$repo\CLAUDE.md" }

Step 'The browser for the web tests'
Assert-Room $tools 2 'The test browser'
foreach ($d in @($repo) + @($cfg.accounts | ForEach-Object { "$wt\squad-$($_.id)" })) {
  $w = "$d\ipodsync\tests\web-smoke"; if ((Test-Path "$w\package.json") -and -not (Test-Path "$w\node_modules\@playwright\test")) { Push-Location $w; & npm.cmd ci --no-audit --no-fund --loglevel=error | Out-Null; Pop-Location }
}
Push-Location "$repo\ipodsync\tests\web-smoke"; & npx.cmd playwright install chromium | Out-Null; $ok = $LASTEXITCODE -eq 0; Pop-Location
if ($ok) { Say 'ready' } else { Later 'the test browser did not install; run the setup again later' }

# ---------------------------------------------------------------- the runner
Step 'The runner (it takes its orders from the Hub)'
$here = @{ claude = $claude; mainRepo = $repo; apkDir = $hand; stateDir = "$squad\state"; adb = "$sdk\platform-tools\adb.exe" }
foreach ($k in $here.Keys) { $cfg | Add-Member -Force $k (& $fwd $here[$k]) }
foreach ($a in $cfg.accounts) {
  $a.configDir = & $fwd "$squad\accounts\$($a.id)"; $a.worktree = & $fwd "$wt\squad-$($a.id)"; $a.area = "$($a.area)" -replace '\s*\(no phone or emulator work here\)', ''
  if ($a.env -and "$($a.env.PATH)" -match '^/') { $a.PSObject.Properties.Remove('env') }   # paths of a Linux machine
}
Write-Text "$squad\runner.json" ($cfg | ConvertTo-Json -Depth 8)
Write-Text "$squad\runner-loop.cmd" ((@('@echo off', 'title FLACie squad runner (leave open)', 'call C:\FLACie-handoff\env.cmd', "cd /d $repo", ':again', 'node squad\runner\runner.mjs', 'echo The runner stopped at %time%: starting it again in 15 seconds', 'ping -n 16 127.0.0.1 >nul', 'goto again') -join "`r`n") + "`r`n")
# at most 70 % of the processor, behind the PC's own programs; the first threads stay free for games
$use = [math]::Max(1, [math]::Floor([math]::Min($cores, 62) * 0.7)); $mask = '{0:X}' -f ((([long]1 -shl $use) - 1) -shl ([math]::Min($cores, 62) - $use))
$taskArgs = "/c start `"squad`" /min /belownormal /affinity $mask cmd /k C:\FLACie-handoff\squad\runner-loop.cmd"; $task = 'FLACie squad runner'
$old = Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
if (-not $old -or $old.Actions[0].Arguments -ne $taskArgs) {
  Say 'Windows asks once if this may start with your sign-in: choose Yes'
  $ps = "$tools\dl\task.ps1"; $me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  Write-Text $ps @"
`$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '$taskArgs'; `$t = New-ScheduledTaskTrigger -AtLogOn -User '$me'
`$p = New-ScheduledTaskPrincipal -UserId '$me' -LogonType Interactive -RunLevel Limited
`$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName '$task' -Action `$a -Trigger `$t -Principal `$p -Settings `$s -Force
"@
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if ($admin) { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $ps | Out-Null } else { try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $ps } catch { } }
}
$listening = { [bool](Get-NetTCPConnection -State Listen -LocalPort 47615 -ErrorAction SilentlyContinue) }
if (& $listening) { Say 'it is running already' } else {
  if (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue) { Start-ScheduledTask -TaskName $task }
  else { Later 'the runner works now but will not start by itself after a restart: open setup.cmd again and choose Yes when Windows asks'; Start-Process cmd.exe -ArgumentList $taskArgs -WindowStyle Hidden }
  for ($i = 0; $i -lt 30 -and -not (& $listening); $i++) { Start-Sleep 1 }
  if (& $listening) { Say 'running, in a small window at the bottom of the screen: leave it open' } else { Later 'the runner did not start; its window says why' }
}

# ---------------------------------------------------------------- the sign-ins: always done by the owner in the browser
foreach ($a in $cfg.accounts) {
  $c = & $fwd "$squad\accounts\$($a.id)"; $t = "$($a.label)" -replace '[&|<>^%"]', ''
  Write-Text "$squad\sign-in-$($a.id).cmd" ((@('@echo off', "title Sign in: $t", 'call C:\FLACie-handoff\env.cmd', "set CLAUDE_CONFIG_DIR=$c", "echo Sign in with: $t", 'echo If the browser shows another account, sign out there first.', 'echo.', "`"$claude`" auth login --claudeai", "`"$claude`" auth status") -join "`r`n") + "`r`n")
}
if (-not $NoSignIn) {
  Step 'Signing in (you do this in the browser)'
  & $gh auth status --hostname github.com *> $null
  if ($LASTEXITCODE -ne 0) { Say 'GitHub first: a window opens with a short code; press Enter there and type the code in the browser'; Start-Process cmd.exe -Wait -ArgumentList '/c', "title GitHub sign-in& call C:\FLACie-handoff\env.cmd& `"$gh`" auth login --hostname github.com --git-protocol https --web" }
  $push = "$(& $gh api repos/asch-bh08/FLACie -q .permissions.push 2>$null)"; if ($push -ne 'true') { Later 'the GitHub sign-in cannot save FLACie''s code: open setup.cmd again and sign in to GitHub with the account FLACie is in' }
  foreach ($a in $cfg.accounts) {
    $env:CLAUDE_CONFIG_DIR = & $fwd "$squad\accounts\$($a.id)"
    $in = { "$(& $claude auth status 2>$null)" -match '"loggedIn":\s*true' }
    if (-not (& $in)) { Say "now: $($a.label)"; Start-Process cmd.exe -Wait -ArgumentList '/c', "$squad\sign-in-$($a.id).cmd" }
    if (& $in) { Say "$($a.label): signed in" } else { Later "$($a.label) is not signed in yet: open $squad\sign-in-$($a.id).cmd" }
  }
  Remove-Item env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue
}

Write-Host ''
if ($problems.Count) { Write-Host 'READY, with this left to do:' -ForegroundColor Yellow; $problems | ForEach-Object { Write-Host " - $_" } } else { Write-Host 'READY. This PC now shows on the Hub''s Machines page.' -ForegroundColor Green }
Say 'You can delete the setup zip and its folder now.'
try { Stop-Transcript | Out-Null } catch { }
exit 0
