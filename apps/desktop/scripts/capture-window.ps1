# Saves a picture of the Rasf window only (not the whole screen), on Windows.
# Used by ci-screenshots.sh, so that running it on a developer's computer
# never captures their other windows.
#
#   powershell -NoProfile -File capture-window.ps1 <out.png>

param([Parameter(Mandatory = $true)][string]$Out)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class RasfWindow {
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

$process = Get-Process rasf-desktop -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -notlike '*-siw' } |
  Select-Object -First 1
if (-not $process) { Write-Error 'No Rasf window'; exit 1 }
$handle = $process.MainWindowHandle
$rect = New-Object RasfWindow+RECT
[RasfWindow]::GetWindowRect($handle, [ref]$rect) | Out-Null
$bitmap = New-Object System.Drawing.Bitmap ($rect.Right - $rect.Left), ($rect.Bottom - $rect.Top)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$dc = $graphics.GetHdc()
# 2: PW_RENDERFULLCONTENT, so the web engine's content is drawn too.
[RasfWindow]::PrintWindow($handle, $dc, 2) | Out-Null
$graphics.ReleaseHdc($dc)
$bitmap.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
