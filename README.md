# Belge Okuyucu

Windows için sade, koyu temalı bir **Markdown** ve **PDF** okuyucu.
Markdown dosyalarını okuyup düzenleyebilir, PDF'leri göz yormadan okuyabilirsiniz.

![Markdown görünümü](docs/markdown.png)

![PDF görünümü](docs/pdf.png)

## Özellikler

**Markdown**
- Üç görünüm: **Oku**, **Bölünmüş** (düzenleyici + canlı önizleme) ve **Düzenle** (`Ctrl+E` ile geçiş)
- GitHub uyumlu Markdown: tablolar, görev listeleri, kod renklendirme, göreli resimler
- Dosyalar arası bağlantılar (`[diğer belge](notlar.md)`) uygulama içinde açılır
- Liste devamı, `Tab` ile girinti, `Ctrl+B` kalın, `Ctrl+I` italik
- Yazı boyutu ayarı, kelime sayısı ve tahmini okuma süresi
- Kaydedilmemiş değişiklik uyarısı; dosya başka bir programda değişirse otomatik yenileme

**PDF**
- Hızlı, sayfa sayfa çizim (büyük dosyalarda da akıcı)
- **Koyu sayfa** modu: beyaz sayfaları koyulaştırır (tek tıkla açılıp kapanır)
- Yakınlaştırma, genişliğe sığdırma, sayfaya gitme
- Metin seçme ve `Ctrl+F` ile arama

**Genel**
- Gerçek masaüstü uygulaması (kendi penceresi, görev çubuğu simgesi, yerel Aç/Kaydet pencereleri)
- macOS esintili, nötr gri koyu tema
- Son açılan dosyalar listesi, sürükle-bırak ile açma
- Pencere boyutu ve tercihler hatırlanır
- İnternet bağlantısı gerektirmez

## Gereksinimler

- **Windows 10 veya 11 (64 bit)**
- **Microsoft Edge WebView2 Runtime**: Windows 11'de hazır gelir. Windows 10'da yoksa
  [buradan](https://developer.microsoft.com/microsoft-edge/webview2) indirilebilir.
- **.NET Framework 4.8**: Windows 10 ve 11'de hazır gelir. Derleme için gereken `csc.exe` de bununla gelir.

Visual Studio, .NET SDK, Node.js veya Python **gerekmez**.

## Kurulum

### Hazır sürüm (önerilen)

1. [Releases](https://github.com/onurkasap/markdown_opener/releases/latest) sayfasından
   `BelgeOkuyucu-v…-win-x64.zip` dosyasını indirip bir klasöre çıkarın.
2. Kurmadan kullanmak için `Belge Okuyucu\BelgeOkuyucu.exe` dosyasını çalıştırın.
3. Başlat menüsü kısayolu ve **Birlikte aç** kaydı için klasörde PowerShell açıp şunu çalıştırın:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

> Uygulama imzasız olduğu için Windows SmartScreen ilk açılışta uyarı gösterebilir:
> **Ek bilgi → Yine de çalıştır**.

### Kaynak koddan

1. Depoyu indirin: **Code → Download ZIP** ile indirip zip'ten çıkarın veya:
   ```powershell
   git clone https://github.com/onurkasap/markdown_opener.git
   cd markdown_opener
   ```
2. Klasörde PowerShell açıp kurulum betiğini çalıştırın:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

Betik şunları yapar (yönetici izni **gerekmez**, her şey yalnızca sizin kullanıcınız için yapılır):

| Adım | Ne yapar |
|------|----------|
| Derleme | `build.ps1` ile `BelgeOkuyucu.exe` dosyasını üretir |
| Kopyalama | Uygulamayı `%LOCALAPPDATA%\Programs\Belge Okuyucu` klasörüne koyar |
| Kısayol | Başlat menüsüne **Belge Okuyucu** ekler (`-Desktop` ile masaüstüne de) |
| İlişkilendirme | `.md`, `.markdown` ve `.pdf` dosyaları için **Birlikte aç** kaydını yapar |

Masaüstü kısayolu da istiyorsanız:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Desktop
```

### Kurmadan çalıştırmak (taşınabilir)

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

Oluşan `Belge Okuyucu` klasöründeki `BelgeOkuyucu.exe` doğrudan çalışır. Bu klasörü
zip'leyip başka bir bilgisayara taşıyabilir veya GitHub **Releases** bölümüne yükleyebilirsiniz.

## "Birlikte aç" ve çift tıklayınca açılma

`install.ps1` bu kaydı otomatik yapar. Kurulumdan sonra bir `.md` veya `.pdf` dosyasına
sağ tıklayıp **Birlikte aç → Belge Okuyucu** seçebilirsiniz.

### Çift tıklayınca doğrudan Belge Okuyucu açılsın

Windows, bir dosya türünün **varsayılan** uygulamasının programlar tarafından değiştirilmesine
izin vermez. Bu seçimi bir kez sizin yapmanız gerekir. İki yol var:

**Yol 1: Birlikte aç menüsünden**
1. Bir `.md` (veya `.pdf`) dosyasına sağ tıklayın.
2. **Birlikte aç → Başka bir uygulama seçin**.
3. Listeden **Belge Okuyucu**'yu seçin ve **Her zaman** düğmesine basın.

Bir `.md` dosyasına ilk kez çift tıkladığınızda Windows aynı pencereyi kendisi de gösterebilir.
O pencerede de **Belge Okuyucu → Her zaman** seçmeniz yeterli.

**Yol 2: Ayarlar'dan**
1. **Ayarlar → Uygulamalar → Varsayılan uygulamalar** sayfasını açın.
2. Listede **Belge Okuyucu**'yu bulun.
3. `.md` ve `.pdf` satırlarına tıklayıp Belge Okuyucu'yu seçin.

Bu sayfayı doğrudan açmak için:

```powershell
start ms-settings:defaultapps?registeredAppUser=Belge%20Okuyucu
```

> `.pdf` için Windows'ta genellikle Microsoft Edge varsayılandır. Bu yüzden PDF'te
> yukarıdaki seçimi yapmanız gerekir. Kurulum betiği gerekirse Ayarlar sayfasını kendisi açar.

### Kaydı elle yapmak / kaldırmak

Uygulamayı başka bir klasöre taşıdıysanız kaydı yeni konumdan tekrar çalıştırın:

```powershell
& ".\Belge Okuyucu\BelgeOkuyucu.exe" --register     # kaydet
& ".\Belge Okuyucu\BelgeOkuyucu.exe" --unregister   # kaldır
```

Kayıt yalnızca `HKEY_CURRENT_USER\Software\Classes` altına yazılır. Yazılan anahtarlar şunlardır:

- `BelgeOkuyucu.md` ve `BelgeOkuyucu.pdf` (dosya türü tanımları)
- `.md`, `.markdown`, `.mdown`, `.mkd` ve `.pdf` altında `OpenWithProgids` (Birlikte aç listesi)
- `Applications\BelgeOkuyucu.exe` (uygulama adı ve desteklenen türler)
- `Software\BelgeOkuyucu\Capabilities` ve `Software\RegisteredApplications` (Varsayılan uygulamalar listesi)

## Kaldırma

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

Bu komut dosya ilişkilendirmelerini, kısayolları, program klasörünü ve ayarları siler.
Ayarları korumak için `-KeepSettings` ekleyin.

## Klavye kısayolları

| Kısayol | İşlev |
|---------|-------|
| `Ctrl+O` | Dosya aç |
| `Ctrl+N` | Yeni Markdown |
| `Ctrl+S` / `Ctrl+Shift+S` | Kaydet / Farklı kaydet |
| `Ctrl+E` | Oku ↔ Düzenle |
| `Ctrl+\` | Kenar çubuğunu aç/kapat |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Yakınlaştır / Uzaklaştır / Sıfırla (Markdown'da yazı boyutu) |
| `Ctrl+Fare tekerleği` | Yakınlaştır / Uzaklaştır |
| `Ctrl+F` | Belgede ara |
| `Ctrl+B` / `Ctrl+I` | Kalın / İtalik (düzenleyicide) |
| `←` `→` `Home` `End` | PDF'te sayfa gezinme |

## Nasıl çalışır?

```
BelgeOkuyucu.exe  (C#, WinForms + WebView2)
 ├─ Pencere, koyu başlık çubuğu, Aç/Kaydet pencereleri, dosya okuma/yazma
 ├─ https://app.local/    → web/ klasörü (arayüz)
 ├─ https://files.local/  → diskteki dosyalar (PDF ve Markdown resimleri)
 └─ postMessage köprüsü   ↔ web/app.js
```

- **Kabuk (`src/Program.cs`)**: Bir WinForms penceresinin içinde Microsoft'un WebView2
  bileşenini çalıştırır. Arayüzü `web/` klasöründen sanal bir adresle (`app.local`) yükler.
  Tarayıcı açılmaz ve ağ bağlantısı kullanılmaz.
- **Arayüz (`web/`)**: HTML, CSS ve JavaScript. Markdown [marked](https://github.com/markedjs/marked)
  ile işlenir ve [DOMPurify](https://github.com/cure53/DOMPurify) ile temizlenir. Kodlar
  [highlight.js](https://highlightjs.org/) ile renklendirilir. PDF'ler Mozilla'nın
  [pdf.js](https://mozilla.github.io/pdf.js/) kütüphanesiyle çizilir.
- **Köprü**: Arayüz dosya aç, kaydet gibi istekleri `chrome.webview.postMessage` ile uygulamaya
  gönderir. Uygulama işi yapar ve sonucu geri yollar.
- **Ayarlar**: `%LOCALAPPDATA%\BelgeOkuyucu\settings.json` (son dosyalar, yazı boyutu, pencere konumu)

## Proje yapısı

```
├─ src/
│  ├─ Program.cs        Uygulama penceresi ve dosya işlemleri
│  ├─ Associations.cs   "Birlikte aç" kaydı (--register / --unregister)
│  ├─ app.ico           Uygulama simgesi
│  └─ make_icon.py      Simgeyi yeniden üretmek için (isteğe bağlı, Python gerekir)
├─ web/
│  ├─ index.html, style.css, app.js
│  └─ vendor/           marked, DOMPurify, highlight.js, pdf.js
├─ lib/                 WebView2 SDK kütüphaneleri
├─ docs/                Ekran görüntüleri
├─ build.ps1            Derleme  → "Belge Okuyucu/" klasörü
├─ install.ps1          Kurulum
└─ uninstall.ps1        Kaldırma
```

Arayüzde değişiklik yaptıktan sonra `build.ps1` ile yeniden derleyin. Kurulu sürümü
güncellemek için `install.ps1` betiğini tekrar çalıştırın.

## Üçüncü taraf bileşenler

| Bileşen | Lisans |
|---------|--------|
| [Microsoft Edge WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2) | BSD-3-Clause (`lib/WebView2-LICENSE.txt`) |
| [marked](https://github.com/markedjs/marked) | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | Apache-2.0 / MPL-2.0 |
| [highlight.js](https://github.com/highlightjs/highlight.js) | BSD-3-Clause |
| [pdf.js](https://github.com/mozilla/pdf.js) | Apache-2.0 |
