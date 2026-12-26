# Seconds since the last key, mouse or gamepad in this Windows session: one number a second. Which key is never known.
$ErrorActionPreference = 'Stop'; $parent = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class NightInput {
  [StructLayout(LayoutKind.Sequential)] struct Last { public uint size, time; }
  [StructLayout(LayoutKind.Sequential)] struct Pad { public uint packet; public ushort buttons; public byte lt, rt; public short lx, ly, rx, ry; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Last l);
  [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint i, out Pad p);
  public static uint Idle() { var l = new Last(); l.size = 8; if (!GetLastInputInfo(ref l)) throw new Exception("unknown"); return unchecked((uint)Environment.TickCount - l.time) / 1000; }
  public static string Pads() { var s = ""; for (uint i = 0; i < 4; i++) { Pad p; s += XInputGetState(i, out p) == 0 ? p.packet + "," : "-,"; } return s; }
}
'@
$pads = ''; $moved = [Diagnostics.Stopwatch]::StartNew()
while (Get-Process -Id $parent -ErrorAction SilentlyContinue) {
  $idle = [NightInput]::Idle(); $now = ''; try { $now = [NightInput]::Pads() } catch { }
  if ($now -ne $pads) { $pads = $now; $moved.Restart() }
  [Console]::Out.WriteLine([math]::Min([long]$idle, [math]::Floor($moved.Elapsed.TotalSeconds))); [Console]::Out.Flush(); Start-Sleep -Seconds 1
}
