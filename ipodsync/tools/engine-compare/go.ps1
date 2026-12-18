$sdk = "$env:LOCALAPPDATA\Android\Sdk"; $adb = "$sdk\platform-tools\adb.exe"
$emu = Start-Process -FilePath "$sdk\emulator\emulator.exe" -WindowStyle Hidden -PassThru -ArgumentList @('-avd','flacie_phone','-no-window','-no-audio','-no-snapshot','-no-boot-anim','-gpu','swiftshader_indirect','-memory','3072')
& $adb wait-for-device
for ($i = 0; $i -lt 120; $i++) { if ((& $adb shell getprop sys.boot_completed 2>$null) -match '1') { break }; Start-Sleep 2 }
"abi: " + (& $adb shell getprop ro.product.cpu.abilist)
Set-Location $PSScriptRoot
node run.mjs 2>&1
& $adb emu kill | Out-Null
Start-Sleep 5; if (-not $emu.HasExited) { $emu.Kill() }
