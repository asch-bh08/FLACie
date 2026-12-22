using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.FileProviders;

namespace FLACie.Server;

/// <summary>
/// The site's stylesheets as two files instead of 25 (3y7): joined in the page's own order, without the comments, so a first visit fetches about half
/// as much and the page waits for two answers, not 25. The files in wwwroot stay as they are; this is made from them as the server starts.
/// Two, because Retro's own styles stand between them (App.razor). The address holds a fingerprint of the content, so a browser keeps it for good
/// and a new version has a new address. <c>FLACIE_LOOK_BUNDLES=off</c>, or a file that cannot be joined safely, gives the separate files.
/// </summary>
public sealed class LookBundles
{
    public static readonly string[] Before = ["app.css", "fonts/ls/fonts.css", "design-i.css", "design-i-bar.css", "design-i-library.css", "design-i-detail.css", "design-i-playlists.css", "design-i-settings.css",
        "design-i-polish.css", "design-i-light.css", "design-j.css", "design-j-settings.css", "living-sleeve.css"];
    public static readonly string[] After = ["design-j-music.css", "design-j-motion.css", "devices.css", "design-i-search.css", "radio.css", "orbit.css", "kit.css", "design-k-motion.css", "page-c.css", "audio-test.css",
        "lyrics-words.css", "make-version.css", "signin.css", "moves.css"];

    sealed record Made(string Path, byte[] Plain, byte[] Gzip, byte[] Brotli);
    readonly Made? before, after;

    public LookBundles(IWebHostEnvironment env, ILogger<LookBundles> log)
    {
        // (while writing the site, a changed stylesheet shows at once: the separate files)
        if (env.IsDevelopment() || string.Equals(Environment.GetEnvironmentVariable("FLACIE_LOOK_BUNDLES"), "off", StringComparison.OrdinalIgnoreCase)) return;
        try { before = Make("look-a", Join(env.WebRootFileProvider, Before)); after = Make("look-b", Join(env.WebRootFileProvider, After)); }
        catch (Exception e) { before = after = null; log.LogWarning(e, "The stylesheets could not be joined; the page uses the separate files"); }
    }

    /// <summary>The joined files' addresses, null when the page is to use the separate ones.</summary>
    public string? BeforeRetro => before?.Path;
    public string? AfterRetro => after?.Path;

    static Made Make(string name, string css)
    {
        var plain = Encoding.UTF8.GetBytes(css);
        byte[] Pack(Func<Stream, Stream> with) { using var m = new MemoryStream(); using (var z = with(m)) z.Write(plain); return m.ToArray(); }
        return new($"{name}.{Convert.ToHexString(SHA256.HashData(plain))[..12].ToLowerInvariant()}.css", plain,
            Pack(m => new GZipStream(m, CompressionLevel.Optimal)), Pack(m => new BrotliStream(m, CompressionLevel.Optimal)));
    }

    public static string Join(IFileProvider files, IEnumerable<string> names)
    {
        var all = new StringBuilder();
        foreach (var n in names)
        {
            var f = files.GetFileInfo(n); if (!f.Exists) throw new FileNotFoundException(n);
            using var r = new StreamReader(f.CreateReadStream(), Encoding.UTF8);
            all.Append(Trim(r.ReadToEnd(), n)).Append('\n');
        }
        return all.ToString();
    }

    /// <summary>One stylesheet without its comments and indents, its own files' addresses as seen from the site's root. Quoted text is left alone.
    /// Throws when a bracket or quote is left open: it would swallow the next file.</summary>
    public static string Trim(string css, string name)
    {
        var dir = name.Contains('/') ? name[..(name.LastIndexOf('/') + 1)] : "";
        var b = new StringBuilder(css.Length); var depth = 0; var i = css.Length > 0 && css[0] == '\uFEFF' ? 1 : 0;
        while (i < css.Length)
        {
            var c = css[i];
            if (c == '/' && i + 1 < css.Length && css[i + 1] == '*')
            {
                var end = css.IndexOf("*/", i + 2, StringComparison.Ordinal); if (end < 0) throw new FormatException($"{name}: a comment is never closed");
                i = end + 2; if (b.Length > 0 && !char.IsWhiteSpace(b[^1])) b.Append(' ');   // (a comment parts two words)
                continue;
            }
            if (c is '"' or '\'') { i = Quoted(css, i, b, name); continue; }
            if (c == '\\' && i + 1 < css.Length) { b.Append(c).Append(css[i + 1]); i += 2; continue; }
            if (c is 'u' or 'U' && string.Compare(css, i, "url(", 0, 4, StringComparison.OrdinalIgnoreCase) == 0)
            {
                b.Append("url("); i += 4; while (i < css.Length && char.IsWhiteSpace(css[i])) i++;
                var quote = i < css.Length && css[i] is '"' or '\'' ? 1 : 0; var at = i + quote;
                if (dir.Length > 0 && at < css.Length && css[at] is not ('/' or '#') && !Scheme(css, at)) { if (quote == 1) b.Append(css[i]); b.Append(dir); if (quote == 1) { var q = new StringBuilder(); i = Quoted(css, i, q, name); b.Append(q, 1, q.Length - 1); } }
                else if (quote == 1) i = Quoted(css, i, b, name);
                var close = css.IndexOf(')', i); if (close < 0) throw new FormatException($"{name}: url( is never closed");
                b.Append(css, i, close + 1 - i); i = close + 1; continue;   // (an unquoted address may hold /* or a quote: taken as it is)
            }
            if (c == '{') depth++;
            if (c == '}' && --depth < 0) throw new FormatException($"{name}: a }} too many");
            if (char.IsWhiteSpace(c))
            {
                // a run of blanks is one: a line's end if there was one in it
                var line = false; while (i < css.Length && char.IsWhiteSpace(css[i])) line |= css[i++] == '\n';
                if (b.Length > 0 && !char.IsWhiteSpace(b[^1])) b.Append(line ? '\n' : ' '); else if (line && b.Length > 0 && b[^1] == ' ') b[^1] = '\n';
                continue;
            }
            b.Append(c); i++;
        }
        if (depth != 0) throw new FormatException($"{name}: {depth} {{ never closed");
        return b.ToString();
    }

    static bool Scheme(string css, int at) { var end = at; while (end < css.Length && (char.IsAsciiLetterOrDigit(css[end]) || css[end] is '+' or '-')) end++; return end > at && end < css.Length && css[end] == ':'; }

    static int Quoted(string css, int i, StringBuilder b, string name)
    {
        var q = css[i]; b.Append(q);
        for (i++; i < css.Length; i++)
        {
            b.Append(css[i]);
            if (css[i] == '\\' && i + 1 < css.Length) { b.Append(css[++i]); continue; }
            if (css[i] == q) return i + 1;
            if (css[i] == '\n') break;
        }
        throw new FormatException($"{name}: a quote is never closed");
    }

    public static void Map(WebApplication app)
    {
        var l = app.Services.GetRequiredService<LookBundles>();
        foreach (var m in new[] { l.before, l.after })
            if (m is not null) app.MapGet("/" + m.Path, (HttpContext c) =>
            {
                var takes = c.Request.Headers.AcceptEncoding.ToString();
                var (body, how) = takes.Contains("br", StringComparison.OrdinalIgnoreCase) ? (m.Brotli, "br") : takes.Contains("gzip", StringComparison.OrdinalIgnoreCase) ? (m.Gzip, "gzip") : (m.Plain, "");
                if (how.Length > 0) c.Response.Headers.ContentEncoding = how;
                c.Response.Headers.Vary = "Accept-Encoding"; c.Response.Headers.CacheControl = "max-age=31536000, immutable";
                return Results.Bytes(body, "text/css; charset=utf-8");
            }).AllowAnonymous();
    }
}
