# Belge Okuyucu'yu derler:  powershell -ExecutionPolicy Bypass -File .\build.ps1
# Çıktı: "Belge Okuyucu" klasörü (BelgeOkuyucu.exe + kütüphaneler + web arayüzü)
# Gereken: Windows'ta hazır gelen .NET Framework 4.x derleyicisi (csc.exe).

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$fw  = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$out = Join-Path $PSScriptRoot 'Belge Okuyucu'

if (-not (Test-Path 'src\app.ico')) { python src\make_icon.py }

# GitHub'dan zip olarak indirilen dosyalardaki "internetten geldi" işaretini kaldır
Get-ChildItem -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

New-Item -ItemType Directory -Force $out | Out-Null

& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
  "/out:$out\BelgeOkuyucu.exe" /win32icon:src\app.ico `
  /r:lib\Microsoft.Web.WebView2.Core.dll /r:lib\Microsoft.Web.WebView2.WinForms.dll `
  "/r:$fw\System.Web.Extensions.dll" /r:System.Windows.Forms.dll /r:System.Drawing.dll `
  src\Program.cs src\Associations.cs
if ($LASTEXITCODE -ne 0) { throw 'Derleme basarisiz.' }

Copy-Item lib\*.dll $out -Force
if (Test-Path "$out\web") { Remove-Item "$out\web" -Recurse -Force }
Copy-Item web "$out\web" -Recurse

Write-Host "Hazir: $out\BelgeOkuyucu.exe"
