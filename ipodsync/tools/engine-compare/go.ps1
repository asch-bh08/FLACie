$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }; $adb = "$sdk\platform-tools\adb.exe"; $env:ANDROID_SERIAL = 'emulator-5560'   # its own port, so no other emulator is ever driven or closed
$emu = Start-Process -FilePath "$sdk\emulator\emulator.exe" -WindowStyle Hidden -PassThru -ArgumentList @('-avd',$(if ($env:FLACIE_AVD) { $env:FLACIE_AVD } else { 'flacie_phone' }),'-port','5560','-no-window','-no-audio','-no-snapshot','-no-boot-anim','-gpu','swiftshader_indirect','-memory','3072')
& $adb wait-for-device
for ($i = 0; $i -lt 120; $i++) { if ((& $adb shell getprop sys.boot_completed 2>$null) -match '1') { break }; Start-Sleep 2 }
"abi: " + (& $adb shell getprop ro.product.cpu.abilist)
Set-Location $PSScriptRoot
node run.mjs 2>&1
& $adb emu kill | Out-Null
Start-Sleep 5; if (-not $emu.HasExited) { $emu.Kill() }
