# What this PC is doing, for the Hub: one line of JSON every 15 s. Process names only, never command lines.
$ErrorActionPreference = 'SilentlyContinue'; $parent = (Get-CimInstance Win32_Process -Filter "ProcessId=$PID").ParentProcessId
$gpuName = (Get-CimInstance Win32_VideoController | Where-Object { $_.Name -notmatch 'Virtual|Basic|Remote' } | Select-Object -First 1).Name
while (Get-Process -Id $parent) {
  $p = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, KernelModeTime, UserModeTime, WorkingSetSize | ForEach-Object { , @($_.ProcessId, $_.ParentProcessId, ($_.Name -replace '\.exe$', ''), [math]::Round(($_.KernelModeTime + $_.UserModeTime) / 1e7, 1), [math]::Round($_.WorkingSetSize / 1MB)) }
  $g = $null; $e = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name, UtilizationPercentage
  if ($e) { $g = ($e | Group-Object { $_.Name -replace '^.*engtype_', '' } | ForEach-Object { ($_.Group | Measure-Object UtilizationPercentage -Sum).Sum } | Measure-Object -Maximum).Maximum }
  $gm = [math]::Round((Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Measure-Object SharedUsage, DedicatedUsage -Sum | Measure-Object Sum -Sum).Sum / 1MB)
  [Console]::Out.WriteLine((ConvertTo-Json -Compress -Depth 4 @{ procs = $p; gpu = @{ pct = $g; memMb = $gm; model = $gpuName } })); [Console]::Out.Flush(); Start-Sleep -Seconds 15
}
