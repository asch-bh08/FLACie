using System.Globalization;

namespace FLACie.Core;

/// <summary>A station's drawn cover (4v7, family B): two colours of its own, a soft circle, a shape that says its kind, its name at the foot.
/// Mixes and FLACie's own stations always have it; a DAB station only when its own picture is not roughly square or is too small.
/// The phone draws the same from the same tables (library/StationPicture.kt): change both together.</summary>
public static class StationPicture
{
    public static readonly (string A, string B)[] Colours =
    [
        ("#ff3d7a", "#3d0730"), ("#3b86ff", "#0a1f55"), ("#f5b52e", "#4a2205"), ("#25a18e", "#062a2a"), ("#9aa6bd", "#1c2333"), ("#e2502e", "#330b05"),
        ("#6a5cff", "#141040"), ("#25c05a", "#06311a"), ("#6fa6cf", "#10273a"), ("#4fb3a5", "#0b2b2b"), ("#d8568c", "#3a0c22"), ("#e39a4c", "#43200a"),
    ];
    /// <summary>The smallest a station's own picture may be, and how far from square.</summary>
    public const int OwnSide = 96;
    public const double OwnSkew = 0.1;
    public static bool OwnFits(int w, int h) => w >= OwnSide && h >= OwnSide && Math.Abs((double)w / h - 1) <= OwnSkew;

    /// <summary>The shapes, on a 100 by 100 square, as line paths (arcs with their flags apart: the phone's reader needs that).</summary>
    public static readonly (string Name, string Path, string[] Words)[] Shapes =
    [
        ("disco", "M29 44a21 21 0 1 0 42 0a21 21 0 1 0 -42 0M29 44h42M50 23v42M34 31q16 9 32 0M34 57q16 -9 32 0M50 8v15M39 25q-6 19 0 38M61 25q6 19 0 38", ["dance", "disco", "club", "house", "trance", "edm", "electro"]),
        ("city", "M14 70V42h15v28M29 70V26h18v44M47 70V36h14v34M61 70V50h24v20M8 70h84M34 34h3M40 34h3M34 42h3M40 42h3M52 44h4M52 52h4M68 58h3M76 58h3", ["city", "capital", "london", "pop", "hits", "metro", "urban"]),
        ("mic", "M40 24a10 10 0 0 1 20 0v14a10 10 0 0 1 -20 0zM31 38a19 19 0 0 0 38 0M50 57v13M38 70h24M40 25h20M40 33h20", ["rap", "hip", "hop", "rnb", "grime", "vocal"]),
        ("sax", "M34 16h10l6 32c2 11 13 11 14 1l1 -8h14l-2 14c-2 20 -34 24 -40 -1L34 24M42 30l6 -1M44 38l6 -1M46 46l6 -1", ["jazz", "blues", "swing", "classic", "classical"]),
        ("talk", "M14 18h44v26H34l-10 10V44H14zM66 32h20v24h-8v9l-10 -9H48v-6", ["talk", "news", "speech", "sport", "lbc", "chat"]),
        ("bolt", "M56 10L28 46h18l-6 28l32 -40H54z", ["rock", "metal", "punk", "indie", "kerrang", "workout", "power"]),
        ("wave", "M10 44v4M20 34v24M30 22v48M40 36v20M50 14v64M60 32v28M70 22v48M80 36v20M90 44v4", ["wave", "beat", "beats"]),
        ("hands", "M30 72V42l-8 -14M30 44v-24M30 42l10 -18M70 72V42l8 -14M70 44V20M70 42L60 24M12 14l4 4M88 14l-4 4M50 8v7", ["party", "anthems", "hands", "gta", "up"]),
        ("rain", "M30 42a13 13 0 0 1 0 -24a18 18 0 0 1 34 2a11 11 0 0 1 2 22zM34 52l-5 12M50 52l-5 12M66 52l-5 12", ["rain", "rainy", "sleep", "ambient", "sad"]),
        ("moon", "M62 14a30 30 0 1 0 0 54a34 34 0 0 1 0 -54zM76 24v8M72 28h8M82 48v6M79 51h6", ["calm", "chill", "night", "late", "quiet", "relax", "slow", "film", "soundtracks"]),
        ("tape", "M14 24a6 6 0 0 1 6 -6h60a6 6 0 0 1 6 6v36a6 6 0 0 1 -6 6h-60a6 6 0 0 1 -6 -6zM28 40a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M56 40a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M36 48h28M30 66l6 -9h28l6 9", ["90s", "80s", "70s", "00s", "nineties", "eighties", "seventies", "retro", "gold", "oldies", "old"]),
        ("sun", "M35 42a15 15 0 1 0 30 0a15 15 0 1 0 -30 0M50 12v8M50 64v8M20 42h8M72 42h8M29 21l6 6M65 57l6 6M71 21l-6 6M35 57l-6 6", ["soul", "sun", "sunday", "summer", "reggae", "country", "latin", "heart", "smooth"]),
    ];

    /// <summary>The same steady number for a name on both apps.</summary>
    public static int Seed(string name)
    {
        var h = 7;
        foreach (var c in name.ToLowerInvariant()) h = (h * 31 + c) % 9973;
        return h;
    }

    /// <summary>The shape for a station: the first word of its name (then of its kind of music) that says one, else one by its name.</summary>
    public static int Shape(string name, string genre = "")
    {
        foreach (var text in new[] { name, genre })
        {
            var words = text.ToLowerInvariant().Split([' ', '-', '_', '.', '/', '(', ')', '&', ',', '!', '\''], StringSplitOptions.RemoveEmptyEntries);
            // "radio", "fm" and "one" are on nearly every station: they decide nothing
            foreach (var w in words.Where(w => w is not ("radio" or "fm" or "mix" or "one")))
                for (var i = 0; i < Shapes.Length; i++)
                    if (Shapes[i].Words.Contains(w)) return i;
        }
        return Seed(name) % Shapes.Length;
    }

    /// <summary>The name in one or two lines (never cut off).</summary>
    public static string[] Lines(string name)
    {
        var s = LiveRadio.ShortName(name).Trim();
        if (s.Length <= 13 || !s.Contains(' ')) return [s];
        var best = -1;
        for (var i = 0; i < s.Length; i++)
            if (s[i] == ' ' && (best < 0 || Math.Abs(i - s.Length / 2.0) < Math.Abs(best - s.Length / 2.0))) best = i;
        return [s[..best], s[(best + 1)..]];
    }

    /// <summary>The name's letter size on the 100 square.</summary>
    public static double Size(string[] lines) => Math.Min(12, 88 / (lines.Max(x => Math.Max(1, x.Length)) * 0.6));

    static string N(double d) => d.ToString("0.##", CultureInfo.InvariantCulture);
    static string Esc(string s) => s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    public static string Svg(string name, string genre = "")
    {
        var seed = Seed(name);
        var (a, b) = Colours[seed % Colours.Length];
        var lines = Lines(name);
        var size = Size(lines);
        var two = lines.Length > 1;
        var g = "sp" + seed % Colours.Length;
        var text = string.Concat(lines.Select((l, i) =>
            $"<text x=\"50\" y=\"{N(two ? 82 + i * 12 : 92)}\" font-family=\"Archivo,Arial,sans-serif\" font-weight=\"750\" font-size=\"{N(size)}\" fill=\"#fff\" text-anchor=\"middle\">{Esc(l)}</text>"));
        var move = two ? " transform=\"translate(10 0) scale(.8)\"" : "";
        return $"<svg viewBox=\"0 0 100 100\" preserveAspectRatio=\"xMidYMid slice\" aria-hidden=\"true\"><defs><linearGradient id=\"{g}\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop stop-color=\"{a}\"/><stop offset=\"1\" stop-color=\"{b}\"/></linearGradient></defs>"
            + $"<rect width=\"100\" height=\"100\" fill=\"url(#{g})\"/><g{move}><circle cx=\"50\" cy=\"44\" r=\"37\" fill=\"#fff\" opacity=\".1\"/><path d=\"{Shapes[Shape(name, genre)].Path}\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></g>{text}</svg>";
    }
}
