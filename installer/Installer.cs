// AULA Hub Mod installer. C# 5 / .NET Framework 4 (csc.exe ships with Windows).
// Changes only these entries inside resources\app.asar:
//   dist-electron/preload.mjs  (+ one marked block at the end that puts the mod into the app window)
//   dist/aula-mod*             (added: css, js, bundled fonts and their licenses)
//   dist/index.html            (only to remove the <link>/<script> block older versions of the mod put there)
// Why the preload: the app's hot updates (Aula Hub 2.9.7+) serve dist/ from %APPDATA%\aula-hub\hot-update, so a
// patched dist/index.html is skipped; the preload stays in app.asar and runs for every page.
// Every other file is verified byte-identical before the new archive is swapped in.
// CLI: AulaHubMod-Setup.exe [/install | /uninstall] [/path="C:\...\Aula Hub"]  (no args = GUI)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

class Asar
{
    public Dictionary<string, object> Header;
    public byte[] Buf;
    public long DataStart;

    public static Asar Load(string path)
    {
        var a = new Asar();
        a.Buf = File.ReadAllBytes(path);
        uint headerSize = BitConverter.ToUInt32(a.Buf, 4);
        int strLen = BitConverter.ToInt32(a.Buf, 12);
        string json = Encoding.UTF8.GetString(a.Buf, 16, strLen);
        a.Header = (Dictionary<string, object>)Json().DeserializeObject(json);
        a.DataStart = 8 + headerSize;
        return a;
    }

    public static JavaScriptSerializer Json()
    {
        var j = new JavaScriptSerializer();
        j.MaxJsonLength = int.MaxValue;
        j.RecursionLimit = 1000;
        return j;
    }

    // path ("dist/index.html") -> entry, for regular packed files only
    public Dictionary<string, Dictionary<string, object>> Files()
    {
        var r = new Dictionary<string, Dictionary<string, object>>();
        Walk(Header, "", r);
        return r;
    }

    static void Walk(Dictionary<string, object> dir, string prefix, Dictionary<string, Dictionary<string, object>> r)
    {
        var files = (Dictionary<string, object>)dir["files"];
        foreach (var kv in files)
        {
            var e = (Dictionary<string, object>)kv.Value;
            string p = prefix + kv.Key;
            if (e.ContainsKey("files")) Walk(e, p + "/", r);
            else if (e.ContainsKey("offset") && !e.ContainsKey("unpacked")) r[p] = e;
        }
    }

    public byte[] Read(Dictionary<string, object> e)
    {
        long off = long.Parse((string)e["offset"]);
        int size = Convert.ToInt32(e["size"]);
        var b = new byte[size];
        Buffer.BlockCopy(Buf, (int)(DataStart + off), b, 0, size);
        return b;
    }

    public Dictionary<string, object> Dir(string path)
    {
        var d = Header;
        foreach (var part in path.Split('/'))
            d = (Dictionary<string, object>)((Dictionary<string, object>)d["files"])[part];
        return d;
    }

    // Rewrites the archive: overrides replace/add files, removals drop them. Data is re-laid out sequentially.
    public byte[] Build(Dictionary<string, byte[]> overrides, IEnumerable<string> removals)
    {
        foreach (var p in removals)
        {
            int i = p.LastIndexOf('/');
            ((Dictionary<string, object>)Dir(p.Substring(0, i))["files"]).Remove(p.Substring(i + 1));
        }
        foreach (var kv in overrides)
        {
            int i = kv.Key.LastIndexOf('/');
            var files = (Dictionary<string, object>)Dir(kv.Key.Substring(0, i))["files"];
            string name = kv.Key.Substring(i + 1);
            if (!files.ContainsKey(name)) files[name] = new Dictionary<string, object> { { "size", 0 }, { "offset", "0" } };
        }

        var data = new MemoryStream();
        foreach (var kv in Files())
        {
            byte[] bytes;
            if (overrides.TryGetValue(kv.Key, out bytes)) kv.Value["integrity"] = Integrity(bytes);
            else bytes = Read(kv.Value);
            kv.Value["offset"] = data.Length.ToString();
            kv.Value["size"] = bytes.Length;
            data.Write(bytes, 0, bytes.Length);
        }

        byte[] str = Encoding.UTF8.GetBytes(Json().Serialize(Header));
        int pad = (4 - str.Length % 4) % 4;
        var o = new MemoryStream();
        var w = new BinaryWriter(o);
        w.Write((uint)4);
        w.Write((uint)(8 + str.Length + pad));      // header pickle size
        w.Write((uint)(4 + str.Length + pad));      // pickle payload size
        w.Write((uint)str.Length);
        w.Write(str);
        w.Write(new byte[pad]);
        data.WriteTo(o);
        return o.ToArray();
    }

    static Dictionary<string, object> Integrity(byte[] b)
    {
        const int block = 4 * 1024 * 1024;
        var blocks = new List<object>();
        using (var sha = SHA256.Create())
        {
            for (int i = 0; i < b.Length || (i == 0 && b.Length == 0); i += block)
                blocks.Add(Hex(sha.ComputeHash(b, i, Math.Min(block, b.Length - i))));
            return new Dictionary<string, object> {
                { "algorithm", "SHA256" }, { "hash", Hex(sha.ComputeHash(b)) }, { "blockSize", block }, { "blocks", blocks } };
        }
    }

    public static string Hex(byte[] h) { return BitConverter.ToString(h).Replace("-", "").ToLowerInvariant(); }
}

static class Mod
{
    const string MarkStart = "<!-- aula-mod -->";   // old (index.html) block, only removed now
    const string Preload = "dist-electron/preload.mjs";
    const string PreStart = "// aula-mod\n", PreEnd = "// /aula-mod\n";
    // Reads the mod from app.asar (Electron's fs reads inside it) and adds it to the page once <body> starts: after the
    // app's own <link>s, so the mod's CSS wins; before the app's module script runs, so there is no stock first paint.
    // The page is aula://dist/ (hot-update folder or app.asar), where ./aula-mod-font-* may not exist: fonts go inline.
    static readonly string PreBlock = PreStart +
@"import { readFileSync as __amRead } from ""node:fs"";
import { fileURLToPath as __amPath } from ""node:url"";
(() => {
  if (!/^(aula:\/\/dist\/index\.html|file:.*\/dist\/index\.html)([?#]|$)/.test(location.href)) return;
  const dir = __amPath(new URL(""../dist/"", import.meta.url)), rd = (f, enc) => __amRead(dir + f, enc);
  let css, js;
  try {
    css = rd(""aula-mod.css"", ""utf8"").replace(/url\(\.\/(aula-mod-font-[\w.-]+?\.woff2)\)/g, (m, f) => ""url(data:font/woff2;base64,"" + rd(f).toString(""base64"") + "")"");
    js = rd(""aula-mod.js"", ""utf8"");
  } catch (e) { console.error(""[aula-mod]"", e); return; }
  let done = false;
  const put = () => {
    if (done || !document.body) return;
    done = true; o.disconnect();
    const st = document.createElement(""style""), sc = document.createElement(""script"");
    st.id = ""aula-mod-css""; st.textContent = css; sc.textContent = js;
    document.head.append(st, sc);
  };
  const o = new MutationObserver(put);
  o.observe(document, { childList: true, subtree: true });
  addEventListener(""DOMContentLoaded"", put);
})();
".Replace("\r\n", "\n") + PreEnd;
    // every embedded resource is a mod file served from dist/ (css, js, bundled fonts); all are named aula-mod*
    static readonly string[] ModFiles = Assembly.GetExecutingAssembly().GetManifestResourceNames().Select(n => "dist/" + n).ToArray();
    static bool IsMod(string path) { return path.StartsWith("dist/aula-mod"); }
    public static Action<string> Log = Console.WriteLine;

    public static string FindInstall()
    {
        var c = new List<string> {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Aula Hub"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Aula Hub"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Aula Hub"),
        };
        foreach (var hive in new[] { Registry.LocalMachine, Registry.CurrentUser })
            foreach (var root in new[] { @"Software\Microsoft\Windows\CurrentVersion\Uninstall", @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" })
                using (var k = hive.OpenSubKey(root))
                    if (k != null)
                        foreach (var n in k.GetSubKeyNames())
                            using (var s = k.OpenSubKey(n))
                            {
                                var name = s == null ? null : s.GetValue("DisplayName") as string;
                                if (name == null || name.IndexOf("Aula Hub", StringComparison.OrdinalIgnoreCase) < 0) continue;
                                var loc = s.GetValue("InstallLocation") as string;
                                if (!string.IsNullOrEmpty(loc)) c.Insert(0, loc.Trim('"'));
                            }
        return c.FirstOrDefault(IsInstall);
    }

    // is the mod in this install? reads only the archive header, the preload and index.html, not the whole archive
    public static bool Installed(string dir)
    {
        using (var f = File.OpenRead(Path.Combine(dir, "resources", "app.asar")))
        {
            var r = new BinaryReader(f);
            f.Position = 4; uint headerSize = r.ReadUInt32();
            f.Position = 12; int len = r.ReadInt32();
            var h = (Dictionary<string, object>)Asar.Json().DeserializeObject(Encoding.UTF8.GetString(r.ReadBytes(len)));
            Func<Dictionary<string, object>, string, Dictionary<string, object>> sub = (d, n) => (Dictionary<string, object>)((Dictionary<string, object>)d["files"])[n];
            Func<Dictionary<string, object>, string> text = e => { f.Position = 8 + headerSize + long.Parse((string)e["offset"]); return Encoding.UTF8.GetString(r.ReadBytes(Convert.ToInt32(e["size"]))); };
            return text(sub(sub(h, "dist-electron"), "preload.mjs")).Contains(PreStart) || text(sub(sub(h, "dist"), "index.html")).Contains(MarkStart);
        }
    }

    public static bool IsInstall(string dir)
    {
        return dir != null && File.Exists(Path.Combine(dir, "Aula Hub.exe")) && File.Exists(Path.Combine(dir, "resources", "app.asar"));
    }

    // Electron fuse "EnableEmbeddedAsarIntegrityValidation": if on, a modified app.asar won't load.
    static bool IntegrityFuseOn(string exe)
    {
        byte[] b = File.ReadAllBytes(exe);
        byte[] s = Encoding.ASCII.GetBytes("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX");
        for (int i = 0; i < b.Length - s.Length - 8; i++)
        {
            int j = 0;
            while (j < s.Length && b[i + j] == s[j]) j++;
            if (j == s.Length) return b[i + s.Length + 2 + 4] == (byte)'1';
        }
        return false;
    }

    static byte[] Res(string name)
    {
        using (var st = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var m = new MemoryStream()) { st.CopyTo(m); return m.ToArray(); }
    }

    static void CloseApp()
    {
        var ps = Process.GetProcessesByName("Aula Hub");
        if (ps.Length == 0) return;
        Log(L.T("Closing Aula Hub...", "Đang đóng Aula Hub..."));
        foreach (var p in ps) { try { p.Kill(); p.WaitForExit(5000); } catch { } }
        System.Threading.Thread.Sleep(1000);
    }

    public static void Run(string dir, bool install)
    {
        if (!IsInstall(dir)) throw new Exception(L.T("Aula Hub not found at: ", "Không tìm thấy Aula Hub tại: ") + dir);
        string exe = Path.Combine(dir, "Aula Hub.exe");
        string asarPath = Path.Combine(dir, "resources", "app.asar");
        string backup = asarPath + ".aula-mod-backup";
        string tmp = asarPath + ".aula-mod-tmp";

        if (install && IntegrityFuseOn(exe))
            throw new Exception(L.T("This Aula Hub version checks the integrity of app.asar: the mod would stop the app from starting, so it was not installed.", "Phiên bản Aula Hub này bật kiểm tra toàn vẹn app.asar. Mod sẽ làm app không chạy, nên không cài."));

        CloseApp();
        Log(L.T("Reading ", "Đọc ") + asarPath);
        var before = Asar.Load(asarPath);
        var beforeFiles = before.Files();
        if (!beforeFiles.ContainsKey("dist/index.html") || !beforeFiles.ContainsKey(Preload)) throw new Exception(L.T("app.asar has no dist/index.html or " + Preload + " — unexpected layout, stopping.", "app.asar không có dist/index.html hoặc " + Preload + " — cấu trúc lạ, dừng lại."));
        string html = Encoding.UTF8.GetString(before.Read(beforeFiles["dist/index.html"]));
        string pre = Encoding.UTF8.GetString(before.Read(beforeFiles[Preload]));
        bool modded = html.Contains(MarkStart) || pre.Contains(PreStart);

        if (!install && !modded) { Log(L.T("The mod is not installed, nothing to remove.", "Mod chưa được cài, không có gì để gỡ.")); return; }

        // strip any existing block (re-install / uninstall), then add a fresh one for install
        if (modded)
        {
            int a = html.IndexOf(MarkStart);
            if (a >= 0) { int z = html.IndexOf("<!-- /aula-mod -->\n", a); html = html.Remove(a, z + "<!-- /aula-mod -->\n".Length - a); }
            a = pre.IndexOf(PreStart);
            if (a >= 0) { int z = pre.IndexOf(PreEnd, a); pre = pre.Remove(a, z + PreEnd.Length - a); }
        }
        else
        {
            Log(L.T("Backing up the original -> ", "Sao lưu bản gốc -> ") + Path.GetFileName(backup));
            File.Copy(asarPath, backup, true);
        }
        if (install) pre = pre.TrimEnd('\n') + "\n" + PreBlock;   // imports in an ES module are hoisted: the end is fine

        var overrides = new Dictionary<string, byte[]> { { "dist/index.html", Encoding.UTF8.GetBytes(html) }, { Preload, Encoding.UTF8.GetBytes(pre) } };
        var removals = new List<string>();
        if (install) foreach (var f in ModFiles) overrides[f] = Res(f.Substring("dist/".Length));
        // uninstall, or files an older version added that this one no longer ships
        foreach (var f in beforeFiles.Keys) if (IsMod(f) && !(install && ModFiles.Contains(f))) removals.Add(f);

        Log(L.T("Writing the new app.asar...", "Ghi app.asar mới..."));
        var src = Asar.Load(asarPath); // fresh copy: Build mutates the header
        File.WriteAllBytes(tmp, src.Build(overrides, removals));

        // ---- verify: everything except index.html, the preload and mod files is byte-identical ----
        var after = Asar.Load(tmp);
        var afterFiles = after.Files();
        int same = 0;
        using (var sha = SHA256.Create())
            foreach (var kv in beforeFiles)
            {
                if (kv.Key == "dist/index.html" || kv.Key == Preload || IsMod(kv.Key)) continue;
                Dictionary<string, object> e;
                if (!afterFiles.TryGetValue(kv.Key, out e) ||
                    Asar.Hex(sha.ComputeHash(before.Read(kv.Value))) != Asar.Hex(sha.ComputeHash(after.Read(e))))
                {
                    File.Delete(tmp);
                    throw new Exception(L.T("Check failed at " + kv.Key + " — nothing was changed.", "Kiểm tra thất bại ở " + kv.Key + " — không thay đổi gì."));
                }
                same++;
            }
        string newHtml = Encoding.UTF8.GetString(after.Read(afterFiles["dist/index.html"]));
        string newPre = Encoding.UTF8.GetString(after.Read(afterFiles[Preload]));
        if (newHtml.Contains(MarkStart) || newPre.Contains(PreStart) != install) { File.Delete(tmp); throw new Exception(L.T("index.html/preload check failed — nothing was changed.", "Kiểm tra index.html/preload thất bại — không thay đổi gì.")); }
        Log(L.T("Verified " + same + " original files (all backend/driver files included) are byte-identical.", "Đã xác minh " + same + " tệp gốc (gồm toàn bộ backend/driver) giống hệt từng byte."));

        // the app may have been opened again meanwhile, or a virus scanner may be reading the file: close it again and retry
        for (int left = 10; ; left--)
        {
            CloseApp();
            try { File.Delete(asarPath); break; }
            catch (Exception ex)
            {
                if (!(ex is IOException || ex is UnauthorizedAccessException)) throw;
                if (left == 0) { File.Delete(tmp); throw; }
                System.Threading.Thread.Sleep(1000);
            }
        }
        File.Move(tmp, asarPath);
        Log(install ? L.T("✔ Mod installed.", "✔ Đã cài mod.") : L.T("✔ Mod removed, the original UI is back.", "✔ Đã gỡ mod, giao diện gốc được khôi phục."));
        Process.Start("explorer.exe", "\"" + exe + "\""); // explorer -> app starts un-elevated
    }
}

// ---------- GUI: dark, rounded, one card for the detected app, big actions, live log ----------
// installer text: English, or Vietnamese when picked in the window
static class L
{
    public static bool Vi;
    public static string T(string en, string vi) { return Vi ? vi : en; }
}

static class Th
{
    public static readonly Color Bg = Color.FromArgb(13, 14, 18), Card = Color.FromArgb(23, 24, 30), Line = Color.FromArgb(42, 44, 54),
        Text = Color.FromArgb(236, 238, 244), Mute = Color.FromArgb(138, 144, 160), Accent = Color.FromArgb(76, 125, 255),
        Accent2 = Color.FromArgb(150, 90, 255), Ok = Color.FromArgb(34, 197, 94), Warn = Color.FromArgb(245, 158, 11), Bad = Color.FromArgb(239, 68, 68);
    static bool Has(string n) { foreach (var f in FontFamily.Families) if (f.Name == n) return true; return false; }
    public static readonly string Icons = Has("Segoe Fluent Icons") ? "Segoe Fluent Icons" : "Segoe MDL2 Assets";
    public static readonly string Mono = Has("Cascadia Mono") ? "Cascadia Mono" : "Consolas";
    public static Font F(float size, FontStyle st) { return new Font(st == FontStyle.Bold ? "Segoe UI Semibold" : "Segoe UI", size, st == FontStyle.Bold ? FontStyle.Regular : st); }
    public static Font F(float size) { return F(size, FontStyle.Regular); }
    public static GraphicsPath Round(RectangleF r, float rad)
    {
        var p = new GraphicsPath(); float d = Math.Min(rad * 2, Math.Min(r.Width, r.Height));
        p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure(); return p;
    }
    public static Color Mix(Color a, Color b, float t) { return Color.FromArgb((int)(a.R * t + b.R * (1 - t)), (int)(a.G * t + b.G * (1 - t)), (int)(a.B * t + b.B * (1 - t))); }
    public static void Smooth(Graphics g) { g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; }
}

// painted controls share these styles: own painting, double buffered, see-through to the parent
class Painted : Control
{
    public Painted()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                 ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
        BackColor = Color.Transparent;
    }
}

class Card : Panel
{
    public Color Fill = Th.Card;
    public Card()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                 ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
        BackColor = Color.Transparent;
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        Th.Smooth(e.Graphics);
        using (var p = Th.Round(new RectangleF(.5f, .5f, Width - 1, Height - 1), 14))
        using (var b = new SolidBrush(Fill)) using (var pen = new Pen(Th.Line)) { e.Graphics.FillPath(b, p); e.Graphics.DrawPath(pen, p); }
    }
}

// the Aula Hub app icon (rounded square + AULA wordmark from the app's logo.svg, 116x24), in the mod's gradient
class Logo : Painted
{
    static readonly string[] Word = {
        "M24.299,0.014L15.642,0.014L13.218,3.056L15.304,3.061C7.631,9.807,3.106,16.904,0,24C6.532,15.594,14.45,7.438,21.068,3.469L29.326,16.972L35.851,16.972L24.874,0.014L24.299,0.014Z",
        "M102.08,0.014L91.081,0.014L80.104,16.972L86.291,16.972L94.769,3.638L94.787,3.63C101.414,7.594,109.484,15.612,116,24C113.175,17.543,107.567,8.984,100.739,2.338L102.08,0.014Z",
        "M65.43,13.485L79.755,13.485L77.374,16.922L60.047,16.922L60.047,0.033L66.592,0.033L65.43,1.838L65.43,13.485Z",
        "M38.581,16.937L36.214,13.515L36.209,13.515L36.214,0L42.661,0L41.635,1.788L41.635,13.518L52.272,13.518L52.272,0L57.698,0L57.698,16.94L52.272,16.922L52.272,15.492L50.156,16.957L38.581,16.937Z" };
    // the wordmark uses only absolute M/L/C/Z
    static GraphicsPath Mark()
    {
        var p = new GraphicsPath(); var n = new List<float>(); char cmd = ' '; PointF cur = PointF.Empty, start = PointF.Empty;
        foreach (var d in Word)
            foreach (System.Text.RegularExpressions.Match m in System.Text.RegularExpressions.Regex.Matches(d + "Z", @"[MLCZ]|-?\d*\.?\d+"))
            {
                char c = m.Value[0];
                if (char.IsLetter(c))
                {
                    if (cmd == 'L') for (int i = 0; i + 1 < n.Count; i += 2) { var q = new PointF(n[i], n[i + 1]); p.AddLine(cur, q); cur = q; }
                    if (cmd == 'C') for (int i = 0; i + 5 < n.Count; i += 6) { var q = new PointF(n[i + 4], n[i + 5]); p.AddBezier(cur, new PointF(n[i], n[i + 1]), new PointF(n[i + 2], n[i + 3]), q); cur = q; }
                    if (cmd == 'M') { p.StartFigure(); cur = start = new PointF(n[0], n[1]); }
                    if (c == 'Z' && cmd != 'Z' && cmd != ' ') { p.CloseFigure(); cur = start; }
                    cmd = c; n.Clear();
                }
                else n.Add(float.Parse(m.Value, System.Globalization.CultureInfo.InvariantCulture));
            }
        return p;
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Th.Smooth(g);
        var r = new RectangleF(0, 0, Width - 1, Height - 1);
        using (var p = Th.Round(r, Width * .22f))
        using (var b = new LinearGradientBrush(r, Th.Accent, Th.Accent2, 45f)) g.FillPath(b, p);
        using (var w = Mark())
        {
            float s = Width * .74f / 116f;   // wordmark 74% of the width, centred
            using (var t = new Matrix()) { t.Translate((Width - 116 * s) / 2f, (Height - 24 * s) / 2f); t.Scale(s, s); w.Transform(t); }
            g.FillPath(Brushes.White, w);
        }
    }
}

class RButton : Painted
{
    public bool Primary; public string Glyph = "";
    bool hover, down;
    public RButton() { Cursor = Cursors.Hand; TabStop = true; SetStyle(ControlStyles.Selectable, true); Font = Th.F(10.5f, FontStyle.Bold); }
    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { down = true; Invalidate(); base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { Cursor = Enabled ? Cursors.Hand : Cursors.Default; Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnTextChanged(EventArgs e) { Invalidate(); base.OnTextChanged(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
    protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space) OnClick(EventArgs.Empty); base.OnKeyDown(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Th.Smooth(g);
        Color fill = Primary ? Th.Accent : Th.Card, line = Primary ? Th.Accent : Th.Line, fg = Primary ? Color.White : Th.Text;
        if (hover && Enabled) { fill = Primary ? Th.Mix(Color.White, Th.Accent, .12f) : Th.Mix(Color.White, Th.Card, .05f); line = Primary ? fill : Th.Mix(Color.White, Th.Line, .15f); }
        if (down && Enabled) fill = Primary ? Th.Mix(Color.Black, Th.Accent, .15f) : Th.Bg;
        if (!Enabled) { fill = Th.Mix(fill, Th.Bg, .35f); line = Th.Mix(line, Th.Bg, .5f); fg = Th.Mix(fg, Th.Bg, .4f); }
        var r = new RectangleF(.5f, .5f, Width - 1, Height - 1);
        using (var p = Th.Round(r, Height / 2f)) using (var b = new SolidBrush(fill)) using (var pen = new Pen(line)) { g.FillPath(b, p); g.DrawPath(pen, p); }
        if (Focused && ShowFocusCues) using (var p = Th.Round(new RectangleF(2.5f, 2.5f, Width - 6, Height - 6), Height / 2f - 2)) using (var pen = new Pen(Color.FromArgb(120, fg))) g.DrawPath(pen, p);
        using (var gf = new Font(Th.Icons, Font.Size * .95f)) using (var b = new SolidBrush(fg))
        {
            var ts = g.MeasureString(Text, Font); var gs = Glyph == "" ? SizeF.Empty : g.MeasureString(Glyph, gf);
            float gap = Glyph == "" ? 0 : 6, x = (Width - ts.Width - gs.Width - gap) / 2;
            if (Glyph != "") g.DrawString(Glyph, gf, b, x, (Height - gs.Height) / 2 + 1);
            g.DrawString(Text, Font, b, x + gs.Width + gap, (Height - ts.Height) / 2);
        }
    }
}

// rounded status chip: tinted background, coloured dot and text
class Pill : Painted
{
    public Color Tone = Th.Mute;
    public Pill() { Font = Th.F(9f, FontStyle.Bold); }
    public void Set(string text, Color tone) { Text = text; Tone = tone; Invalidate(); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; Th.Smooth(g);
        var ts = g.MeasureString(Text, Font); float w = ts.Width + 30, x = Width - w;
        using (var p = Th.Round(new RectangleF(x, .5f, w - 1, Height - 1), Height / 2f))
        using (var b = new SolidBrush(Color.FromArgb(34, Tone))) using (var pen = new Pen(Color.FromArgb(70, Tone))) { g.FillPath(b, p); g.DrawPath(pen, p); }
        using (var b = new SolidBrush(Tone)) { g.FillEllipse(b, x + 11, Height / 2f - 3, 6, 6); g.DrawString(Text, Font, b, x + 21, (Height - ts.Height) / 2); }
    }
}

// thin progress line; while busy a segment sweeps across it
class Bar : Painted
{
    readonly System.Windows.Forms.Timer t = new System.Windows.Forms.Timer { Interval = 16 };
    float pos;
    public Bar() { t.Tick += (s, e) => { pos = (pos + .012f) % 1.4f; Invalidate(); }; }
    public bool Busy { get { return t.Enabled; } set { t.Enabled = value; pos = 0; Invalidate(); } }
    protected override void OnPaint(PaintEventArgs e)
    {
        if (!Busy) return;   // only shown while working
        var g = e.Graphics; Th.Smooth(g);
        using (var p = Th.Round(new RectangleF(0, 0, Width, Height), Height / 2f)) using (var b = new SolidBrush(Th.Line)) g.FillPath(b, p);
        float w = Width * .3f, x = (pos - .3f) * Width;
        var r = RectangleF.Intersect(new RectangleF(x, 0, w, Height), new RectangleF(0, 0, Width, Height));
        if (r.Width <= 1) return;
        using (var p = Th.Round(r, Height / 2f)) using (var b = new LinearGradientBrush(new RectangleF(x - 1, 0, w + 2, Height), Th.Accent, Th.Accent2, 0f)) g.FillPath(b, p);
    }
}

class Ui : Form
{
    static readonly string[] Tested = { "1.1.22", "2.9.5", "2.9.7" };   // the Aula Hub versions the mod was built and checked against
    readonly Label appName = new Label(), appPath = new Label(), compat = new Label();
    readonly Pill state = new Pill();
    readonly RButton install = new RButton(), remove = new RButton(), change = new RButton(), lang = new RButton();
    Label sub, logTitle, foot;
    readonly Bar bar = new Bar();
    readonly TextBox log = new TextBox();
    string dir;
    bool busy;

    Ui()
    {
        Text = "AULA Hub Mod";
        AutoScaleDimensions = new SizeF(96f, 96f); AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(600, 470);
        FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
        BackColor = Th.Bg; ForeColor = Th.Text; Font = Th.F(9.5f); DoubleBuffered = true;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

        // header
        var logo = new Logo { Bounds = new Rectangle(28, 28, 52, 52) };
        var title = new Label { Text = "AULA Hub Mod", Font = Th.F(18f, FontStyle.Bold), AutoSize = true, Location = new Point(92, 24), BackColor = Color.Transparent };
        sub = new Label { AutoSize = true,
            Location = new Point(94, 60), ForeColor = Th.Mute, BackColor = Color.Transparent };

        // detected app
        var host = new Card { Bounds = new Rectangle(28, 104, 544, 96) };
        appName.SetBounds(18, 14, 360, 24); appName.Font = Th.F(11.5f, FontStyle.Bold); appName.BackColor = Th.Card;
        appPath.SetBounds(19, 40, 360, 20); appPath.ForeColor = Th.Mute; appPath.AutoEllipsis = true; appPath.BackColor = Th.Card;
        compat.SetBounds(19, 64, 360, 20); compat.Font = Th.F(8.75f); compat.BackColor = Th.Card;
        state.SetBounds(544 - 18 - 160, 14, 160, 26); state.BackColor = Th.Card;
        change.SetBounds(544 - 18 - 132, 52, 132, 30); change.Glyph = ""; change.Font = Th.F(9f, FontStyle.Bold);
        change.Click += (s, e) => Pick();
        host.Controls.AddRange(new Control[] { appName, appPath, compat, state, change });

        // actions
        install.SetBounds(28, 216, 360, 50); install.Primary = true;
        remove.SetBounds(400, 216, 172, 50); remove.Glyph = "";
        install.Click += (s, e) => Go(true);
        remove.Click += (s, e) => Go(false);
        bar.SetBounds(28, 282, 544, 4);

        // log
        var logCard = new Card { Bounds = new Rectangle(28, 298, 544, 128) };
        logTitle = new Label { Font = Th.F(8f, FontStyle.Bold), ForeColor = Th.Mute, AutoSize = true, Location = new Point(16, 12), BackColor = Th.Card };
        log.SetBounds(16, 34, 512, 82); log.Multiline = true; log.ReadOnly = true; log.ScrollBars = ScrollBars.None; log.WordWrap = true;
        log.BorderStyle = BorderStyle.None; log.BackColor = Th.Card; log.ForeColor = Th.Mute; log.Font = new Font(Th.Mono, 8.75f); log.TabStop = false;
        logCard.Controls.AddRange(new Control[] { logTitle, log });

        foot = new Label { AutoSize = true, Location = new Point(28, 440), ForeColor = Th.Mix(Th.Mute, Th.Bg, .7f), Font = Th.F(8.5f), BackColor = Color.Transparent };

        // language: English first, Vietnamese one click away (the button names the language it switches to)
        lang.SetBounds(600 - 28 - 76, 30, 76, 28); lang.Glyph = "\uE774"; lang.Font = Th.F(8.5f, FontStyle.Bold);
        lang.Click += (s, e) => { L.Vi = !L.Vi; Texts(); if (!busy) Check(); };
        Texts();

        Controls.AddRange(new Control[] { logo, title, sub, lang, host, install, remove, bar, logCard, foot });
        Mod.Log = m => BeginInvoke((Action)(() => { log.AppendText((log.TextLength > 0 ? Environment.NewLine : "") + m); log.ScrollToCaret(); }));
        dir = Mod.FindInstall();
        Shown += (s, e) => { Mod.Log(dir == null ? L.T("Aula Hub was not found automatically — click “Change folder” to point to it.", "Không tự tìm thấy Aula Hub — bấm “Đổi thư mục” để chỉ chỗ cài.") : L.T("Found Aula Hub: ", "Tìm thấy Aula Hub: ") + dir); Check(); };
    }

    void Texts()
    {
        sub.Text = L.T("A new look for Aula Hub — visual only, it never touches your device.", "Giao diện mới cho Aula Hub — chỉ thay đổi giao diện, không đụng tới thiết bị.");
        change.Text = L.T("Change folder", "Đổi thư mục"); remove.Text = L.T("Remove mod", "Gỡ mod"); logTitle.Text = L.T("LOG", "NHẬT KÝ");
        foot.Text = L.T("Personal, non-commercial use · Not affiliated with AULA · Tested on Aula Hub ", "Dùng cá nhân, phi thương mại · Không liên kết với AULA · Đã thử trên Aula Hub ") + string.Join(", ", Tested);
        lang.Text = L.Vi ? "EN" : "VI";
        foreach (var c in new Control[] { change, remove, lang }) c.Invalidate();
    }

    // Windows 11: dark title bar in the window's own colour
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int on = 1, cap = Th.Bg.R | Th.Bg.G << 8 | Th.Bg.B << 16;
        try { DwmSetWindowAttribute(Handle, 20, ref on, 4); DwmSetWindowAttribute(Handle, 35, ref cap, 4); } catch { }
    }

    // soft accent glow behind the header
    protected override void OnPaintBackground(PaintEventArgs e)
    {
        base.OnPaintBackground(e);
        var g = e.Graphics; Th.Smooth(g);
        var r = new RectangleF(-ClientSize.Width * .2f, -ClientSize.Height * .55f, ClientSize.Width * 1.4f, ClientSize.Height * .95f);
        using (var p = new GraphicsPath()) { p.AddEllipse(r);
            using (var b = new PathGradientBrush(p) { CenterColor = Color.FromArgb(70, Th.Accent), SurroundColors = new[] { Color.FromArgb(0, Th.Accent) }, CenterPoint = new PointF(ClientSize.Width * .3f, 0) }) g.FillPath(b, p); }
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        // app.asar is being rewritten: closing now could leave a half-written archive
        if (busy) { e.Cancel = true; Mod.Log(L.T("Writing app.asar — wait for it to finish before closing.", "Đang ghi app.asar — chờ xong rồi hãy đóng.")); }
        base.OnFormClosing(e);
    }

    void Pick()
    {
        using (var d = new FolderBrowserDialog { Description = L.T("Choose the Aula Hub install folder (the one with “Aula Hub.exe”)", "Chọn thư mục cài Aula Hub (có “Aula Hub.exe”)") })
        {
            if (dir != null) d.SelectedPath = dir;
            if (d.ShowDialog(this) != DialogResult.OK) return;
            dir = d.SelectedPath; Mod.Log(L.T("Folder: ", "Thư mục: ") + dir); Check();
        }
    }

    // reads the app's version and whether the mod is in it, off the UI thread (the archive is large)
    void Check()
    {
        string d = dir;
        appName.Text = L.T("Checking...", "Đang kiểm tra..."); appPath.Text = d ?? ""; compat.Text = ""; state.Set("...", Th.Mute);
        install.Enabled = remove.Enabled = false; install.Text = L.T("Install mod", "Cài mod"); install.Glyph = "";
        new System.Threading.Thread(() =>
        {
            bool found = Mod.IsInstall(d); string ver = null; bool? on = null; string err = null;
            if (found)
            {
                try { ver = FileVersionInfo.GetVersionInfo(Path.Combine(d, "Aula Hub.exe")).ProductVersion; } catch { }
                try { on = Mod.Installed(d); } catch (Exception ex) { err = ex.Message; }
            }
            BeginInvoke((Action)(() => ShowState(found, ver, on, err)));
        }) { IsBackground = true }.Start();
    }

    void ShowState(bool found, string ver, bool? on, string err)
    {
        if (!found)
        {
            appName.Text = L.T("Aula Hub not found", "Chưa tìm thấy Aula Hub"); appPath.Text = dir ?? L.T("Click “Change folder” to choose where it is installed", "Bấm “Đổi thư mục” để chọn chỗ cài");
            compat.Text = ""; state.Set(L.T("No app", "Không có app"), Th.Bad); return;
        }
        string v = ver == null ? "" : string.Join(".", ver.Split('.').Take(3));
        appName.Text = "Aula Hub" + (v == "" ? "" : " " + v);
        bool tested = Tested.Contains(v);
        compat.ForeColor = tested ? Th.Ok : Th.Warn;
        compat.Text = tested ? L.T("✓  This version has been tested", "✓  Phiên bản này đã được kiểm tra") : L.T("⚠  The mod was built on " + string.Join(", ", Tested) + " — this version may look wrong", "⚠  Mod làm trên bản " + string.Join(", ", Tested) + " — bản này có thể hiển thị sai");
        if (err != null) { state.Set(L.T("Can't read it", "Không đọc được"), Th.Bad); Mod.Log("✖ " + err); return; }
        state.Set(on == true ? L.T("Mod installed", "Đã cài mod") : L.T("Not installed", "Chưa cài mod"), on == true ? Th.Ok : Th.Mute);
        install.Text = on == true ? L.T("Update mod", "Cập nhật mod") : L.T("Install mod", "Cài mod"); install.Glyph = on == true ? "" : "";
        install.Enabled = true; remove.Enabled = on == true;
    }

    void Go(bool inst)
    {
        if (busy || !install.Enabled) return;
        busy = true; install.Enabled = remove.Enabled = change.Enabled = false; bar.Busy = true; UseWaitCursor = true;
        Mod.Log(inst ? L.T("— Installing —", "— Bắt đầu cài —") : L.T("— Removing —", "— Bắt đầu gỡ —"));
        string d = dir;
        new System.Threading.Thread(() =>
        {
            try { Mod.Run(d, inst); }
            catch (Exception ex) { Mod.Log("✖ " + ex.Message); }
            BeginInvoke((Action)(() => { busy = false; bar.Busy = false; UseWaitCursor = false; change.Enabled = true; Check(); }));
        }).Start();
    }

    [STAThread]
    static int Main(string[] args)
    {
        string dir = null; bool? install = null;
        foreach (var a in args)
        {
            if (a.Equals("/install", StringComparison.OrdinalIgnoreCase)) install = true;
            else if (a.Equals("/uninstall", StringComparison.OrdinalIgnoreCase)) install = false;
            else if (a.StartsWith("/path=", StringComparison.OrdinalIgnoreCase)) dir = a.Substring(6).Trim('"');
        }
        if (install == null)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Ui());
            return 0;
        }
        var logFile = Path.Combine(Path.GetTempPath(), "aula-mod-install.log");
        File.WriteAllText(logFile, "");
        Mod.Log = m => File.AppendAllText(logFile, m + Environment.NewLine);
        try { Mod.Run(dir ?? Mod.FindInstall(), install.Value); return 0; }
        catch (Exception ex) { Mod.Log("✖ " + ex.Message); return 1; }
    }
}
