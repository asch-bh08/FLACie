using System.Text;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// A name as the ear hears it (24 Dec, 4i7). Speech recognition writes what a name sounds like, not how it is spelt: "SD kid" is EsDeeKid, "lab floor" is
/// Lab 4, "billy eyelash" is Billie Eilish. Two names are compared by a rough spelling of their sound: letters said one by one are written out (S D = es dee),
/// numbers become words, and every run of vowels counts as one.
/// </summary>
public static partial class DjSoundsLike
{
    static readonly Dictionary<char, string> Spelt = new()
    {
        ['b'] = "bee", ['c'] = "see", ['d'] = "dee", ['f'] = "ef", ['g'] = "jee", ['h'] = "aich", ['j'] = "jay", ['k'] = "kay", ['l'] = "el", ['m'] = "em", ['n'] = "en", ['p'] = "pee", ['q'] = "kew",
        ['r'] = "ar", ['s'] = "es", ['t'] = "tee", ['v'] = "vee", ['w'] = "doubleyou", ['x'] = "ex", ['z'] = "zed",
    };
    static readonly string[] Digits = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

    [GeneratedRegex(@"[aeiouy]+")] private static partial Regex Vowels();
    [GeneratedRegex(@"(.)\1+")] private static partial Regex Doubled();

    /// <summary>The rough sound of [name], or "" for nothing to hear.</summary>
    public static string Key(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return "";
        var b = new StringBuilder();
        foreach (var w in Regex.Split(Matching.NormTitle(name).Replace("&", " and ").Replace("'", ""), @"[^\p{L}\p{N}]+"))
        {
            if (w.Length == 0 || w is "the") continue;
            // "sd", "r", "kd": said letter by letter
            if (w.Length <= 3 && w.All(Spelt.ContainsKey)) foreach (var c in w) b.Append(Spelt[c]);
            else foreach (var c in w) b.Append(c is >= '0' and <= '9' ? Digits[c - '0'] : c.ToString());
        }
        var s = b.ToString();
        s = s.Replace("ph", "f").Replace("ck", "k").Replace("wh", "w").Replace("kn", "n").Replace("qu", "kw").Replace("x", "ks").Replace("z", "s");
        s = Regex.Replace(s, "c(?=[eiy])", "s"); s = Regex.Replace(s, "g(?=[eiy])", "j"); s = Regex.Replace(s, "c(?!h)", "k");
        return Doubled().Replace(Vowels().Replace(s, "a"), "$1");
    }

    /// <summary>How alike two sounds are, 0 to 1.</summary>
    public static double Alike(string a, string b)
    {
        if (a.Length == 0 || b.Length == 0) return 0;
        var most = Math.Max(a.Length, b.Length);
        if (Math.Abs(a.Length - b.Length) * 2 > most) return 0;
        return 1.0 - (double)Distance(a, b) / most;
    }

    /// <summary>How alike two names are letter by letter, 0 to 1.</summary>
    public static double Letters(string a, string b) => a.Length == 0 || b.Length == 0 ? 0 : 1.0 - (double)Distance(a, b) / Math.Max(a.Length, b.Length);

    /// <summary>The one of [names] that sounds like [said]: at least [least] alike and clearly nearer than any other name; null when none is, or two are as near.</summary>
    public static string? Nearest(string said, IEnumerable<(string Name, string Key)> names, double least)
    {
        var key = Key(said);
        if (key.Length < 5) return null;   // too short to tell apart by ear (Halo and Hello)
        string? best = null, bestKey = null; double top = 0, second = 0;
        foreach (var (name, k) in names)
        {
            var x = Alike(key, k);
            if (x > top) { if (k != bestKey) second = top; (best, bestKey, top) = (name, k, x); }
            else if (x > second && k != bestKey) second = x;
        }
        return top >= least && top - second >= 0.04 ? best : null;
    }

    static int Distance(string a, string b)
    {
        var prev = new int[b.Length + 1]; var cur = new int[b.Length + 1];
        for (var j = 0; j <= b.Length; j++) prev[j] = j;
        for (var i = 1; i <= a.Length; i++)
        {
            cur[0] = i;
            for (var j = 1; j <= b.Length; j++) cur[j] = Math.Min(Math.Min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
            (prev, cur) = (cur, prev);
        }
        return prev[b.Length];
    }
}
