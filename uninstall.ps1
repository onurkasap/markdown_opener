# Belge Okuyucu'yu kaldırır
#   powershell -ExecutionPolicy Bypass -File .\uninstall.ps1 [-KeepSettings]

param([switch]$KeepSettings)

$ErrorActionPreference = 'Stop'
$dest = Join-Path $env:LOCALAPPDATA 'Programs\Belge Okuyucu'
$exe  = Join-Path $dest 'BelgeOkuyucu.exe'

if (Get-Process BelgeOkuyucu -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
  throw 'Belge Okuyucu açık. Lütfen kapatıp tekrar deneyin.'
}

if (Test-Path $exe) { Start-Process $exe -ArgumentList '--unregister' -Wait }
Write-Host 'Dosya ilişkilendirmeleri kaldırıldı.'

foreach ($dir in (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'), [Environment]::GetFolderPath('Desktop')) {
  $lnk = Join-Path $dir 'Belge Okuyucu.lnk'
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host "Silindi: $lnk" }
}

if (Test-Path $dest) { Remove-Item $dest -Recurse -Force; Write-Host "Silindi: $dest" }

if (-not $KeepSettings) {
  $data = Join-Path $env:LOCALAPPDATA 'BelgeOkuyucu'
  if (Test-Path $data) { Remove-Item $data -Recurse -Force; Write-Host "Silindi: $data" }
}

Write-Host 'Belge Okuyucu kaldırıldı.'
