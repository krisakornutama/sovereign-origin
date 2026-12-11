# tools/graphics/show-proof-window.ps1 — โชว์หน้าต่าง Electron ของด่านพิสูจน์กราฟิก (GRAPHICS-HELPERS-001)
# Electron มักซ่อนหน้าต่างตัวเอง -> OS พัก rAF -> วัดการเคลื่อนแสงไม่ได้ (false "หยุดนิ่ง")
# สคริปต์นี้ track ใน git (เดิมตัวรันเขียนสคริปต์ชั่วคราวลง .freebuff/proof003-show.ps1 เองทุกครั้ง)
# SW_SHOWNOACTIVATE = 9: โชว์หน้าต่างโดยไม่แย่งโฟกัส (run-proof.mjs เรียกไฟล์นี้ตรง ๆ)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WndR {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$found = $false
Get-Process | Where-Object { ($_.ProcessName -eq 'electron' -or $_.ProcessName -eq 'Sovereign OS') -and $_.MainWindowHandle -ne 0 } | ForEach-Object { [WndR]::ShowWindow($_.MainWindowHandle, 9) | Out-Null; [WndR]::SetForegroundWindow($_.MainWindowHandle) | Out-Null; $found = $true }
Write-Output "shown=$found"
