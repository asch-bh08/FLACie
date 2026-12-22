# Pictures for the Hub's Screens tab, only while someone watches: one base64 JPEG per line about every 2 s, nothing on disk. "-" = nothing to show.
param([ValidateSet('pc','emulator')][string]$Kind = 'pc', [string]$Adb = '')
$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -TypeDefinition 'public class SquadDpi { [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][SquadDpi]::SetProcessDPIAware()
$codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$q = New-Object Drawing.Imaging.EncoderParameters 1; $q.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]60)
$parent = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
while (Get-Process -Id $parent -ErrorAction SilentlyContinue) {   # the runner gone = stop
  $line = '-'; $img = $null; $small = $null
  try {
    if ($Kind -eq 'pc') {
      $b = [Windows.Forms.SystemInformation]::VirtualScreen; $img = New-Object Drawing.Bitmap $b.Width, $b.Height
      $g = [Drawing.Graphics]::FromImage($img); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $g.Dispose()
    } elseif (Get-Process qemu-system-x86_64* -ErrorAction SilentlyContinue) {
      # several emulators on (3z3): the first one that is up ("-e" only works with one)
      $e = @(& $Adb devices) -match '^emulator-\d+\s+device' -replace '\s.*' | Select-Object -First 1; if (-not $e) { throw 'none is up' }
      $i = New-Object Diagnostics.ProcessStartInfo $Adb, "-s $e exec-out screencap -p"; $i.RedirectStandardOutput = $true; $i.UseShellExecute = $false; $i.CreateNoWindow = $true
      $p = [Diagnostics.Process]::Start($i); $m = New-Object IO.MemoryStream; $p.StandardOutput.BaseStream.CopyTo($m); $p.WaitForExit()
      if ($m.Length -gt 1000) { $img = [Drawing.Image]::FromStream($m) }
    }
    if ($img) {
      $scale = [Math]::Min(1.0, 1600.0 / [Math]::Max($img.Width, $img.Height)); $small = New-Object Drawing.Bitmap $img, ([int]($img.Width * $scale)), ([int]($img.Height * $scale))
      $o = New-Object IO.MemoryStream; $small.Save($o, $codec, $q); $line = [Convert]::ToBase64String($o.ToArray())
    }
  } catch { $line = '-' } finally { if ($img) { $img.Dispose() }; if ($small) { $small.Dispose() } }   # a locked PC has no picture
  [Console]::Out.WriteLine($line); [Console]::Out.Flush(); Start-Sleep -Milliseconds 1800
}
