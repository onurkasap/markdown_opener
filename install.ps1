# Belge Okuyucu kurulumu
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#
# 1. Uygulamayı derler (build.ps1)
# 2. %LOCALAPPDATA%\Programs\Belge Okuyucu klasörüne kopyalar
# 3. Başlat menüsüne kısayol ekler
# 4. .md / .pdf dosyaları için "Birlikte aç" kaydını yapar
# Yönetici izni gerekmez; her şey yalnızca geçerli kullanıcı için yapılır.

param([switch]$NoBuild, [switch]$Desktop)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$build = Join-Path $PSScriptRoot 'Belge Okuyucu'
$dest  = Join-Path $env:LOCALAPPDATA 'Programs\Belge Okuyucu'
$exe   = Join-Path $dest 'BelgeOkuyucu.exe'

# WebView2 Runtime kontrolü (Windows 11'de hazır gelir)
$wv = @(
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
) | Where-Object { Test-Path $_ }
if (-not $wv) {
  Write-Warning 'Microsoft Edge WebView2 Runtime bulunamadı. https://developer.microsoft.com/microsoft-edge/webview2 adresinden kurun.'
}

# Kaynak koddan kuruluyorsa derle; hazır sürüm (Releases zip'i) ise derleme yok
$buildScript = Join-Path $PSScriptRoot 'build.ps1'
$hasExe = Test-Path (Join-Path $build 'BelgeOkuyucu.exe')
if ((Test-Path $buildScript) -and (-not $NoBuild -or -not $hasExe)) {
  & $buildScript
} elseif (-not $hasExe) {
  throw "Derlenmiş uygulama bulunamadı: $build"
} else {
  Get-ChildItem $build -Recurse -File | Unblock-File -ErrorAction SilentlyContinue
}

$running = Get-Process BelgeOkuyucu -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }
if ($running) { throw 'Belge Okuyucu açık. Lütfen kapatıp tekrar deneyin.' }

New-Item -ItemType Directory -Force $dest | Out-Null
if (Test-Path (Join-Path $dest 'web')) { Remove-Item (Join-Path $dest 'web') -Recurse -Force }
Copy-Item (Join-Path $build '*') $dest -Recurse -Force
Write-Host "Kopyalandı: $dest"

# Kısayollar
$shell = New-Object -ComObject WScript.Shell
$places = @(Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')
if ($Desktop) { $places += [Environment]::GetFolderPath('Desktop') }
foreach ($dir in $places) {
  $lnk = $shell.CreateShortcut((Join-Path $dir 'Belge Okuyucu.lnk'))
  $lnk.TargetPath = $exe
  $lnk.WorkingDirectory = $dest
  $lnk.Description = 'Markdown ve PDF okuyucu'
  $lnk.Save()
  Write-Host "Kısayol: $($lnk.FullName)"
}

# "Birlikte aç" kaydı
Start-Process $exe -ArgumentList '--register' -Wait
Write-Host 'Dosya ilişkilendirmeleri kaydedildi.'

# Hangi uzantılar çift tıklamayla bu uygulamada açılıyor?
$needUser = @()
foreach ($ext in '.md', '.pdf') {
  $uc = (Get-ItemProperty "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\$ext\UserChoice" -ErrorAction SilentlyContinue).ProgId
  $def = (Get-ItemProperty "Registry::HKEY_CLASSES_ROOT\$ext" -ErrorAction SilentlyContinue).'(default)'
  if ($uc -like 'BelgeOkuyucu.*' -or (-not $uc -and $def -like 'BelgeOkuyucu.*')) {
    Write-Host "  $ext  -> çift tıklayınca Belge Okuyucu açılır"
  } else {
    Write-Host "  $ext  -> şu an varsayılan: $uc  (Birlikte aç menüsünde Belge Okuyucu var)"
    $needUser += $ext
  }
}

if ($needUser) {
  Write-Host ''
  Write-Host ("Windows, varsayılan uygulamanın programlar tarafından değiştirilmesine izin vermez. " +
              "Açılan Ayarlar sayfasında $($needUser -join ', ') için Belge Okuyucu'yu seçin.")
  Start-Process 'ms-settings:defaultapps?registeredAppUser=Belge%20Okuyucu'
}

Write-Host ''
Write-Host 'Kurulum tamamlandı.'
