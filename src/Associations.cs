// Dosya ilişkilendirmeleri: "Birlikte aç" menüsü ve (mümkünse) çift tıklama.
// Yalnızca geçerli kullanıcı (HKCU) altına yazar; yönetici izni gerekmez.
//
//   BelgeOkuyucu.exe --register     kaydeder
//   BelgeOkuyucu.exe --unregister   kaldırır

using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace BelgeOkuyucu
{
    static class Associations
    {
        const string AppName = "Belge Okuyucu";
        const string ExeName = "BelgeOkuyucu.exe";
        const string MdProgId = "BelgeOkuyucu.md";
        const string PdfProgId = "BelgeOkuyucu.pdf";
        const string CapabilitiesKey = @"Software\BelgeOkuyucu\Capabilities";

        static readonly string[] MdExts = { ".md", ".markdown", ".mdown", ".mkd" };
        static readonly string[] PdfExts = { ".pdf" };

        [DllImport("shell32.dll")]
        static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

        public static void Apply(bool register)
        {
            if (register) Register(); else Unregister();
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // SHCNE_ASSOCCHANGED
        }

        static void Register()
        {
            string exe = Application.ExecutablePath;
            string cmd = "\"" + exe + "\" \"%1\"";
            string icon = "\"" + exe + "\",0";

            using (var classes = Registry.CurrentUser.CreateSubKey(@"Software\Classes"))
            {
                MakeProgId(classes, MdProgId, "Markdown Belgesi", icon, cmd);
                MakeProgId(classes, PdfProgId, "PDF Belgesi", icon, cmd);

                foreach (var ext in MdExts) AddToExtension(classes, ext, MdProgId);
                foreach (var ext in PdfExts) AddToExtension(classes, ext, PdfProgId);

                // "Birlikte aç" listesinde uygulama olarak görünmesi için
                using (var app = classes.CreateSubKey(@"Applications\" + ExeName))
                {
                    app.SetValue("FriendlyAppName", AppName);
                    using (var k = app.CreateSubKey("DefaultIcon")) k.SetValue("", icon);
                    using (var k = app.CreateSubKey(@"shell\open\command")) k.SetValue("", cmd);
                    using (var st = app.CreateSubKey("SupportedTypes"))
                    {
                        foreach (var ext in MdExts) st.SetValue(ext, "");
                        foreach (var ext in PdfExts) st.SetValue(ext, "");
                    }
                }
            }

            // Ayarlar > Varsayılan uygulamalar listesinde görünmesi için
            using (var cap = Registry.CurrentUser.CreateSubKey(CapabilitiesKey))
            {
                cap.SetValue("ApplicationName", AppName);
                cap.SetValue("ApplicationDescription", "Markdown ve PDF okuyucu");
                cap.SetValue("ApplicationIcon", icon);
                using (var fa = cap.CreateSubKey("FileAssociations"))
                {
                    foreach (var ext in MdExts) fa.SetValue(ext, MdProgId);
                    foreach (var ext in PdfExts) fa.SetValue(ext, PdfProgId);
                }
            }
            using (var ra = Registry.CurrentUser.CreateSubKey(@"Software\RegisteredApplications"))
                ra.SetValue(AppName, CapabilitiesKey);
        }

        static void MakeProgId(RegistryKey classes, string progId, string typeName, string icon, string cmd)
        {
            using (var k = classes.CreateSubKey(progId))
            {
                k.SetValue("", typeName);
                k.SetValue("FriendlyTypeName", typeName);
                using (var i = k.CreateSubKey("DefaultIcon")) i.SetValue("", icon);
                using (var c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", cmd);
                using (var a = k.CreateSubKey("Application")) a.SetValue("ApplicationName", AppName);
            }
        }

        static void AddToExtension(RegistryKey classes, string ext, string progId)
        {
            using (var k = classes.CreateSubKey(ext))
            {
                using (var owp = k.CreateSubKey("OpenWithProgids"))
                    owp.SetValue(progId, new byte[0], RegistryValueKind.None);

                // Kullanıcı bu uzantı için henüz bir varsayılan seçmediyse, çift tıklamada
                // bu uygulama açılsın. (Seçilmişse Windows bunu değiştirmeye izin vermez;
                // kullanıcı "Birlikte aç > Her zaman" ile seçmelidir.)
                if (!HasUserChoice(ext))
                {
                    string current = k.GetValue("") as string;
                    if (string.IsNullOrEmpty(current)) k.SetValue("", progId);
                }
            }
        }

        static bool HasUserChoice(string ext)
        {
            using (var k = Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\" + ext + @"\UserChoice"))
            {
                return k != null && !string.IsNullOrEmpty(k.GetValue("ProgId") as string);
            }
        }

        static void Unregister()
        {
            using (var classes = Registry.CurrentUser.OpenSubKey(@"Software\Classes", true))
            {
                if (classes != null)
                {
                    foreach (var ext in MdExts) RemoveFromExtension(classes, ext, MdProgId);
                    foreach (var ext in PdfExts) RemoveFromExtension(classes, ext, PdfProgId);
                    classes.DeleteSubKeyTree(MdProgId, false);
                    classes.DeleteSubKeyTree(PdfProgId, false);
                    classes.DeleteSubKeyTree(@"Applications\" + ExeName, false);
                }
            }
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\BelgeOkuyucu", false);
            using (var ra = Registry.CurrentUser.OpenSubKey(@"Software\RegisteredApplications", true))
                if (ra != null) ra.DeleteValue(AppName, false);
        }

        static void RemoveFromExtension(RegistryKey classes, string ext, string progId)
        {
            using (var k = classes.OpenSubKey(ext, true))
            {
                if (k == null) return;
                using (var owp = k.OpenSubKey("OpenWithProgids", true))
                    if (owp != null) owp.DeleteValue(progId, false);
                if (string.Equals(k.GetValue("") as string, progId)) k.DeleteValue("", false);
            }
        }
    }
}
