// Belge Okuyucu — Markdown ve PDF okuyucu (Windows masaüstü uygulaması)
// WinForms penceresi + WebView2. Arayüz "web" klasöründen yüklenir,
// dosya işlemleri (aç/kaydet diyalogları, okuma/yazma) burada yapılır.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Belge Okuyucu")]
[assembly: AssemblyProduct("Belge Okuyucu")]
[assembly: AssemblyDescription("Markdown ve PDF okuyucu")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace BelgeOkuyucu
{
    static class Program
    {
        [DllImport("user32.dll")]
        static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [STAThread]
        static void Main(string[] args)
        {
            if (args.Length > 0 && (args[0] == "--register" || args[0] == "--unregister"))
            {
                Associations.Apply(args[0] == "--register");
                return;
            }

            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } // Per-monitor v2
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string file = null;
            if (args.Length > 0 && File.Exists(args[0])) file = MainForm.Canon(args[0]);
            Application.Run(new MainForm(file));
        }
    }

    class MainForm : Form
    {
        const string AppHost = "app.local";
        const string FileHost = "files.local";
        const int MaxRecent = 15;

        // Araç çubuğu rengiyle aynı başlık çubuğu (COLORREF = 0x00BBGGRR)
        static readonly Color Chrome = Color.FromArgb(0x26, 0x26, 0x26);

        static readonly string DataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BelgeOkuyucu");
        static readonly string SettingsPath = Path.Combine(DataDir, "settings.json");
        static readonly string AppDir = Path.GetDirectoryName(Application.ExecutablePath);

        readonly WebView2 web;
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        string initialFile;
        bool dirty;
        Dictionary<string, object> settings;

        public MainForm(string file)
        {
            initialFile = file;
            settings = LoadSettings();

            Text = "Belge Okuyucu";
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            BackColor = Color.FromArgb(0x1c, 0x1c, 0x1c);
            MinimumSize = new Size(760, 480);
            RestoreBounds_();

            web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(web);
            Load += delegate { InitWebView(); };
        }

        // ------------------------------------------------------------------ //
        // Koyu başlık çubuğu (Windows 11)
        // ------------------------------------------------------------------ //
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int on = 1;
            DwmSetWindowAttribute(Handle, 20, ref on, 4);              // koyu mod
            int caption = Chrome.R | (Chrome.G << 8) | (Chrome.B << 16);
            DwmSetWindowAttribute(Handle, 35, ref caption, 4);         // başlık rengi
            DwmSetWindowAttribute(Handle, 34, ref caption, 4);         // kenarlık rengi
            int text = 0x00D6D6D6;
            DwmSetWindowAttribute(Handle, 36, ref text, 4);            // başlık yazısı
        }

        // ------------------------------------------------------------------ //
        // WebView2
        // ------------------------------------------------------------------ //
        CoreWebView2Environment env;

        async void InitWebView()
        {
            try
            {
                Directory.CreateDirectory(DataDir);
                env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(DataDir, "WebView2"));
                await web.EnsureCoreWebView2Async(env);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this,
                    "WebView2 başlatılamadı. Microsoft Edge WebView2 Runtime kurulu olmalı.\n\n" + ex.Message,
                    "Belge Okuyucu", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }

            var cw = web.CoreWebView2;
            bool debug = Environment.GetEnvironmentVariable("BELGE_DEBUG") == "1";
            cw.Settings.AreDevToolsEnabled = debug;
            cw.Settings.IsStatusBarEnabled = false;
            cw.Settings.IsZoomControlEnabled = false;
            cw.Settings.IsPinchZoomEnabled = false;
            cw.Settings.IsGeneralAutofillEnabled = false;
            cw.Settings.IsPasswordAutosaveEnabled = false;

            string webDir = Path.Combine(AppDir, "web");
            cw.SetVirtualHostNameToFolderMapping(AppHost, webDir, CoreWebView2HostResourceAccessKind.Allow);
            cw.AddWebResourceRequestedFilter("https://" + FileHost + "/*", CoreWebView2WebResourceContext.All);
            cw.WebResourceRequested += OnFileRequested;
            cw.WebMessageReceived += OnWebMessage;
            cw.DocumentTitleChanged += delegate { Text = cw.DocumentTitle; };
            cw.NewWindowRequested += (s, e) => { e.Handled = true; OpenExternal(e.Uri); };
            cw.NavigationStarting += (s, e) =>
            {
                if (!e.Uri.StartsWith("https://" + AppHost + "/", StringComparison.OrdinalIgnoreCase))
                {
                    e.Cancel = true;
                    OpenExternal(e.Uri);
                }
            };
            if (!debug) cw.ContextMenuRequested += OnContextMenu;

            web.Source = new Uri("https://" + AppHost + "/index.html");
        }

        static void OpenExternal(string uri)
        {
            if (uri.StartsWith("http://") || uri.StartsWith("https://") || uri.StartsWith("mailto:"))
            {
                try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch { }
            }
        }

        // Sağ tık menüsünü sadeleştir: yalnızca düzenleme komutları kalsın
        static readonly HashSet<string> KeepMenu = new HashSet<string> {
            "copy", "cut", "paste", "pasteAndMatchStyle", "selectAll", "undo", "redo",
            "emoji", "copyLinkLocation", "copyImage"
        };

        void OnContextMenu(object sender, CoreWebView2ContextMenuRequestedEventArgs e)
        {
            var items = e.MenuItems;
            for (int i = items.Count - 1; i >= 0; i--)
            {
                var it = items[i];
                if (it.Kind == CoreWebView2ContextMenuItemKind.Separator) continue;
                if (!KeepMenu.Contains(it.Name)) items.RemoveAt(i);
            }
            // Baştaki, sondaki ve art arda gelen ayırıcıları temizle
            for (int i = items.Count - 1; i >= 0; i--)
            {
                bool sep = items[i].Kind == CoreWebView2ContextMenuItemKind.Separator;
                bool prevSep = i == 0 || items[i - 1].Kind == CoreWebView2ContextMenuItemKind.Separator;
                if (sep && (prevSep || i == items.Count - 1)) items.RemoveAt(i);
            }
            if (items.Count == 0) e.Handled = true;
        }

        // https://files.local/?p=<yol>  ->  diskteki dosya (PDF ve Markdown resimleri için)
        void OnFileRequested(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            string path = null;
            var uri = new Uri(e.Request.Uri);
            foreach (var part in uri.Query.TrimStart('?').Split('&'))
            {
                if (part.StartsWith("p=")) path = Uri.UnescapeDataString(part.Substring(2).Replace('+', ' '));
            }
            const string cors = "Access-Control-Allow-Origin: https://" + AppHost + "\r\nCache-Control: no-store";
            if (string.IsNullOrEmpty(path) || !File.Exists(path))
            {
                e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", cors);
                return;
            }
            try
            {
                var stream = new MemoryStream(ReadShared(path));
                e.Response = env.CreateWebResourceResponse(stream, 200, "OK",
                    "Content-Type: " + MimeOf(path) + "\r\n" + cors);
            }
            catch
            {
                e.Response = env.CreateWebResourceResponse(null, 500, "Error", cors);
            }
        }

        static byte[] ReadShared(string path)
        {
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var ms = new MemoryStream())
            {
                fs.CopyTo(ms);
                return ms.ToArray();
            }
        }

        static string MimeOf(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".pdf": return "application/pdf";
                case ".png": return "image/png";
                case ".jpg": case ".jpeg": return "image/jpeg";
                case ".gif": return "image/gif";
                case ".webp": return "image/webp";
                case ".svg": return "image/svg+xml";
                case ".bmp": return "image/bmp";
                case ".ico": return "image/x-icon";
                default: return "text/plain; charset=utf-8";
            }
        }

        // ------------------------------------------------------------------ //
        // Arayüzden gelen istekler:  { id, cmd, ... }  ->  { id, ok, result | error }
        // ------------------------------------------------------------------ //
        void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            Dictionary<string, object> msg;
            try { msg = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); }
            catch { return; }
            object id = Get(msg, "id");
            var reply = new Dictionary<string, object> { { "id", id } };
            try
            {
                reply["result"] = HandleCommand(Str(msg, "cmd"), msg, e);
                reply["ok"] = true;
            }
            catch (Exception ex)
            {
                reply["ok"] = false;
                reply["error"] = ex.Message;
            }
            if (id != null) web.CoreWebView2.PostWebMessageAsJson(json.Serialize(reply));
        }

        object HandleCommand(string cmd, Dictionary<string, object> m, CoreWebView2WebMessageReceivedEventArgs e)
        {
            switch (cmd)
            {
                case "init":
                {
                    var r = new Dictionary<string, object> { { "file", initialFile }, { "settings", settings } };
                    initialFile = null;
                    return r;
                }
                case "readText":
                {
                    string p = Str(m, "path");
                    if (!File.Exists(p)) throw new Exception("Dosya bulunamadı");
                    string text;
                    using (var sr = new StreamReader(new MemoryStream(ReadShared(p)), new UTF8Encoding(false), true))
                        text = sr.ReadToEnd();
                    AddRecent(p);
                    return new Dictionary<string, object> {
                        { "path", Canon(p) }, { "content", text }, { "mtime", MTime(p) }
                    };
                }
                case "touchRecent":
                    AddRecent(Str(m, "path"));
                    return Canon(Str(m, "path"));
                case "stat":
                {
                    string p = Str(m, "path");
                    bool ok = File.Exists(p);
                    return new Dictionary<string, object> { { "exists", ok }, { "mtime", ok ? MTime(p) : 0 } };
                }
                case "openDialog":
                    using (var d = new OpenFileDialog())
                    {
                        d.Title = "Dosya aç";
                        d.Filter = "Belgeler (*.md, *.markdown, *.txt, *.pdf)|*.md;*.markdown;*.mdown;*.txt;*.pdf|" +
                                   "Markdown|*.md;*.markdown;*.mdown|PDF|*.pdf|Tüm dosyalar|*.*";
                        string dir = Str(m, "dir");
                        if (Directory.Exists(dir)) d.InitialDirectory = dir;
                        return d.ShowDialog(this) == DialogResult.OK ? d.FileName : "";
                    }
                case "saveAsDialog":
                    using (var d = new SaveFileDialog())
                    {
                        d.Title = "Farklı kaydet";
                        d.Filter = "Markdown (*.md)|*.md|Metin (*.txt)|*.txt|Tüm dosyalar|*.*";
                        d.DefaultExt = "md";
                        d.AddExtension = true;
                        d.FileName = Str(m, "name") ?? "Adsız.md";
                        string dir = Str(m, "dir");
                        if (Directory.Exists(dir)) d.InitialDirectory = dir;
                        return d.ShowDialog(this) == DialogResult.OK ? d.FileName : "";
                    }
                case "save":
                {
                    string p = Str(m, "path");
                    string content = Str(m, "content") ?? "";
                    string tmp = p + ".kaydediliyor";
                    File.WriteAllText(tmp, content, new UTF8Encoding(false));
                    if (File.Exists(p)) File.Replace(tmp, p, null);
                    else File.Move(tmp, p);
                    AddRecent(p);
                    return new Dictionary<string, object> { { "mtime", MTime(p) }, { "recent", settings["recent"] } };
                }
                case "settings":
                {
                    var patch = Get(m, "patch") as Dictionary<string, object>;
                    if (patch != null) foreach (var kv in patch) settings[kv.Key] = kv.Value;
                    SaveSettings();
                    return settings;
                }
                case "dirty":
                    dirty = Get(m, "value") is bool && (bool)Get(m, "value");
                    return null;
                case "dropped":
                {
                    var paths = new List<string>();
                    if (e.AdditionalObjects != null)
                        foreach (var o in e.AdditionalObjects)
                        {
                            var f = o as CoreWebView2File;
                            if (f != null) paths.Add(Canon(f.Path));
                        }
                    return paths;
                }
                default:
                    throw new Exception("Bilinmeyen komut: " + cmd);
            }
        }

        static object Get(Dictionary<string, object> m, string k)
        {
            object v;
            return m.TryGetValue(k, out v) ? v : null;
        }

        static string Str(Dictionary<string, object> m, string k)
        {
            return Get(m, k) as string;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern uint GetLongPathName(string shortPath, StringBuilder longPath, uint size);

        // Kısa (8.3) yolları uzun biçime çevirir; aynı dosya listede iki kez görünmesin
        internal static string Canon(string p)
        {
            p = Path.GetFullPath(p);
            var sb = new StringBuilder(1024);
            uint n = GetLongPathName(p, sb, 1024);
            return n > 0 && n < 1024 ? sb.ToString() : p;
        }

        static double MTime(string p)
        {
            return (File.GetLastWriteTimeUtc(p) - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
        }

        // ------------------------------------------------------------------ //
        // Ayarlar
        // ------------------------------------------------------------------ //
        Dictionary<string, object> LoadSettings()
        {
            Dictionary<string, object> s = null;
            try { s = json.Deserialize<Dictionary<string, object>>(File.ReadAllText(SettingsPath, Encoding.UTF8)); }
            catch { }
            if (s == null) s = new Dictionary<string, object>();
            if (!(Get(s, "recent") is ArrayList)) s["recent"] = new ArrayList();
            return s;
        }

        void SaveSettings()
        {
            try
            {
                Directory.CreateDirectory(DataDir);
                File.WriteAllText(SettingsPath, json.Serialize(settings), new UTF8Encoding(false));
            }
            catch { }
        }

        static bool Contains(ArrayList list, string s)
        {
            foreach (var o in list) if (string.Equals(o as string, s, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        void AddRecent(string path)
        {
            path = Canon(path);
            var list = new ArrayList();
            list.Add(path);
            var old = Get(settings, "recent") as IEnumerable;
            if (old != null)
                foreach (var o in old)
                {
                    var s = o as string;
                    if (s != null && File.Exists(s)) s = Canon(s);
                    if (s != null && !string.Equals(s, path, StringComparison.OrdinalIgnoreCase) && !Contains(list, s) && list.Count < MaxRecent)
                        list.Add(s);
                }
            settings["recent"] = list;
            SaveSettings();
        }

        // ------------------------------------------------------------------ //
        // Pencere konumu ve kapanış
        // ------------------------------------------------------------------ //
        void RestoreBounds_()
        {
            var w = Get(settings, "window") as Dictionary<string, object>;
            if (w != null)
            {
                try
                {
                    var r = new Rectangle(Convert.ToInt32(w["x"]), Convert.ToInt32(w["y"]),
                                          Convert.ToInt32(w["w"]), Convert.ToInt32(w["h"]));
                    foreach (var scr in Screen.AllScreens)
                    {
                        if (scr.WorkingArea.IntersectsWith(r))
                        {
                            StartPosition = FormStartPosition.Manual;
                            Bounds = r;
                            if (Convert.ToBoolean(w["max"])) WindowState = FormWindowState.Maximized;
                            return;
                        }
                    }
                }
                catch { }
            }
            var wa = Screen.PrimaryScreen.WorkingArea;
            Size = new Size(Math.Min(wa.Width - 80, (int)(wa.Width * 0.72)), Math.Min(wa.Height - 60, (int)(wa.Height * 0.82)));
            StartPosition = FormStartPosition.CenterScreen;
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (dirty && e.CloseReason == CloseReason.UserClosing)
            {
                var r = MessageBox.Show(this, "Kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?",
                    "Belge Okuyucu", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
                if (r != DialogResult.Yes) { e.Cancel = true; return; }
            }
            var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            settings["window"] = new Dictionary<string, object> {
                { "x", b.X }, { "y", b.Y }, { "w", b.Width }, { "h", b.Height },
                { "max", WindowState == FormWindowState.Maximized }
            };
            SaveSettings();
            base.OnFormClosing(e);
        }
    }
}
