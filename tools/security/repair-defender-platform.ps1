# repair-defender-platform.ps1 — Step-up repair for Defender error 577 after
# sfc/DISM (repair-defender.ps1) did not fix it. Follows the Microsoft Learn
# service-startup troubleshooting order for the platform update path:
#   1) MpCmdRun -RemoveDefinitions -All
#   2) MpCmdRun -ResetPlatform
#   3) remove leftover Disable* policy values (keeps the rest)
#   4) MpCmdRun -WdEnable
#   5) MpCmdRun -SignatureUpdate -MMPC
#   6) try start WinDefend, report actual state
# Stop rule: if step 6 still returns 577, stop. Do NOT continue to an in-place
# repair install in the same round, and do not clear disk space in this round.
# Usage: right-click repair-defender-platform.cmd > Run as administrator.
# Output: %TEMP%\defender-platform-repair.log

$ErrorActionPreference = 'Continue'
$log = Join-Path $env:TEMP 'defender-platform-repair.log'
function W([string]$m) { Write-Output $m; Add-Content -LiteralPath $log -Value ("[{0}] {1}" -f (Get-Date).ToString('HH:mm:ss'), $m) }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Output 'This script must run as Administrator (right-click repair-defender-platform.cmd > Run as administrator).'
  exit 1
}

"--- defender platform repair start ---" | Out-File -LiteralPath $log -Encoding utf8
W ("whoami: " + (whoami))
$mp = Join-Path $env:ProgramFiles 'Windows Defender\MpCmdRun.exe'
if (-not (Test-Path -LiteralPath $mp)) { $mp = (Get-Command MpCmdRun.exe -ErrorAction SilentlyContinue).Source }
W ("MpCmdRun: " + $mp)
if (-not $mp -or -not (Test-Path -LiteralPath $mp)) { W 'ERROR: MpCmdRun.exe not found; stop.'; exit 1 }

W '=== 0) initial state ==='
W ((& sc.exe query WinDefend 2>&1) -join ' / ')
try {
  $st = Get-MpComputerStatus -ErrorAction Stop
  W ("before: AMRunningMode={0} AntivirusEnabled={1} RealTimeProtectionEnabled={2} AMEngineVersion={3} Sig={4}" -f $st.AMRunningMode, $st.AntivirusEnabled, $st.RealTimeProtectionEnabled, $st.AMEngineVersion, $st.AntivirusSignatureVersion)
} catch { W ('Get-MpComputerStatus: ' + $_.Exception.Message) }

W '=== 1) remove definitions ==='
& $mp -RemoveDefinitions -All 2>&1 | ForEach-Object { if ($_ -match '\S') { W ('mpcmd: ' + $_) } }
W ("RemoveDefinitions exit=" + $LASTEXITCODE)

W '=== 2) reset platform ==='
& $mp -ResetPlatform 2>&1 | ForEach-Object { if ($_ -match '\S') { W ('mpcmd: ' + $_) } }
W ("ResetPlatform exit=" + $LASTEXITCODE)

W '=== 3) remove leftover Disable* policy values ==='
$polPath = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender'
try {
  if (Test-Path $polPath) {
    $names = (Get-ItemProperty -Path $polPath -ErrorAction Stop).PSObject.Properties.Name | Where-Object { $_ -match '^Disable' }
    foreach ($n in $names) { Remove-ItemProperty -Path $polPath -Name $n -Force -ErrorAction Stop; W ("removed policy value: " + $n) }
    if (-not $names) { W 'no Disable* policy values present' }
  } else { W 'policy key absent' }
} catch { W ('policy cleanup: ' + $_.Exception.Message) }

W '=== 4) enable Defender (WdEnable) ==='
& $mp -WdEnable 2>&1 | ForEach-Object { if ($_ -match '\S') { W ('mpcmd: ' + $_) } }
W ("WdEnable exit=" + $LASTEXITCODE)

W '=== 5) signature update (MMPC) ==='
& $mp -SignatureUpdate -MMPC 2>&1 | ForEach-Object { if ($_ -match '\S') { W ('mpcmd: ' + $_) } }
W ("SignatureUpdate exit=" + $LASTEXITCODE)

W '=== 6) start WinDefend ==='
& sc.exe config WinDefend start= auto 2>&1 | ForEach-Object { W ("sc config: " + $_) }
$startOut = (& sc.exe start WinDefend 2>&1) -join ' / '
W ("sc start: " + $startOut)
Start-Sleep -Seconds 10
W ((& sc.exe query WinDefend 2>&1) -join ' / ')

W '=== 7) result ==='
try {
  $st = Get-MpComputerStatus -ErrorAction Stop
  W ("AMRunningMode={0} AntivirusEnabled={1} RealTimeProtectionEnabled={2} AMServiceEnabled={3} AMEngineVersion={4} Sig={5}" -f $st.AMRunningMode, $st.AntivirusEnabled, $st.RealTimeProtectionEnabled, $st.AMServiceEnabled, $st.AMEngineVersion, $st.AntivirusSignatureVersion)
  if ($st.AntivirusEnabled -and $st.RealTimeProtectionEnabled) { W 'RESULT: Defender_AE_RT_ON' }
  } else { W 'RESULT: still not running - stop here; do not proceed to repair install in this round.' }
} catch { W ('Get-MpComputerStatus: ' + $_.Exception.Message); W 'RESULT: still failing - stop here.' }

W '=== 8) recent 7000/7024 ==='
try {
  (Get-WinEvent -FilterHashtable @{LogName='System'; Id=7000,7024; StartTime=(Get-Date).AddHours(-1)} -MaxEvents 3 -ErrorAction Stop |
    ForEach-Object { "[$($_.TimeCreated)] $($_.Message -replace \"`r`n\",' ')" }) | ForEach-Object { W $_ }
} catch { W ('no events: ' + $_.Exception.Message) }
W '--- defender platform repair end ---'
Write-Output ('log: ' + $log)
