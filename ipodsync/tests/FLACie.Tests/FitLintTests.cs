using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// The fit lint (owner, 20 Dec, 3f1: "…"): the habits that
/// made pages not fit (tools/fit/fit.mjs finds the results) may not grow in the web's stylesheets. Per file, no more than today's count of:
///   nowrap      white-space: nowrap with nothing to fall back on (no overflow-x: auto / scroll in the same rule): a long word pushes the page sideways
///   ellipsis    text-overflow: ellipsis: words cut with "…" (the owner never wants that: wrap, shrink a little, or scroll)
///   fixed-width width: 120px or more with no max-width in the same rule: too wide for a small phone
///   vh-no-bar   a height from the window (100vh, 100dvh, calc(100dvh - 80px)) that leaves out the player bar's own size (var(--bar) or
///               another var(--...)): a column sized to the window then ends under the bar (Home's three columns, 20 Dec)
/// Fewer than listed is fine. A rule may opt out with a /* fit: ok */ comment in it, saying why. UPDATE_FIT_LINT=1 rewrites the list.
/// </summary>
public class FitLintTests
{
    static readonly Regex Block = new(@"([^{}]+)\{([^{}]*)\}", RegexOptions.Compiled);
    static readonly Regex Nowrap = new(@"white-space\s*:\s*nowrap", RegexOptions.Compiled);
    static readonly Regex ScrollsX = new(@"overflow(-x)?\s*:\s*(auto|scroll)", RegexOptions.Compiled);
    static readonly Regex Ellipsis = new(@"text-overflow\s*:\s*ellipsis", RegexOptions.Compiled);
    static readonly Regex FixedWidth = new(@"(?<![-\w])width\s*:\s*(\d{3,})px\s*(;|$|!)", RegexOptions.Compiled);
    static readonly Regex MaxWidth = new(@"max-width\s*:", RegexOptions.Compiled);
    static readonly Regex Height = new(@"(?<![-\w])(height|max-height|min-height)\s*:([^;]*)", RegexOptions.Compiled);
    static readonly Regex Vh = new(@"\d+(\.\d+)?d?vh", RegexOptions.Compiled);

    /// <summary>The counts of each habit in one stylesheet.</summary>
    public static Dictionary<string, int> Count(string css)
    {
        var raw = css;
        var counts = new Dictionary<string, int> { ["nowrap"] = 0, ["ellipsis"] = 0, ["fixed-width"] = 0, ["vh-no-bar"] = 0 };
        foreach (Match m in Block.Matches(raw))
        {
            var body = m.Groups[2].Value;
            if (body.Contains("fit: ok")) continue;
            var decls = Regex.Replace(body, @"/\*.*?\*/", "", RegexOptions.Singleline);
            if (Nowrap.IsMatch(decls) && !ScrollsX.IsMatch(decls)) counts["nowrap"]++;
            counts["ellipsis"] += Ellipsis.Matches(decls).Count;
            foreach (Match w in FixedWidth.Matches(decls)) if (int.Parse(w.Groups[1].Value) >= 120 && !MaxWidth.IsMatch(decls)) counts["fixed-width"]++;
            foreach (Match h in Height.Matches(decls)) if (Vh.IsMatch(h.Groups[2].Value) && !h.Groups[2].Value.Contains("var(--")) counts["vh-no-bar"]++;
        }
        return counts;
    }

    static string Repo()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d is not null && !Directory.Exists(Path.Combine(d.FullName, "ipodsync"))) d = d.Parent;
        return d!.FullName;
    }

    static IEnumerable<string> Sheets(string repo)
    {
        var src = Path.Combine(repo, "ipodsync", "src");
        var www = Path.Combine(src, "FLACie.Server", "wwwroot");
        // the app's own sheets (the retro players and the iPod desk draw a fixed device on purpose: not checked)
        foreach (var f in Directory.GetFiles(www, "*.css")) if (!Regex.IsMatch(Path.GetFileName(f), "^(retro|desk|ipod)")) yield return f;
        foreach (var f in Directory.GetFiles(Path.Combine(src, "FLACie.App"), "*.razor.css", SearchOption.AllDirectories)) yield return f;
    }

    [Fact]
    public void No_new_habits_that_stop_pages_fitting_every_screen()
    {
        var repo = Repo();
        var listFile = Path.Combine(repo, "ipodsync", "tests", "FLACie.Tests", "fit-lint-allowlist.txt");
        var now = new SortedDictionary<string, int>(StringComparer.Ordinal);
        foreach (var f in Sheets(repo))
            foreach (var (rule, n) in Count(File.ReadAllText(f)))
                if (n > 0) now[$"{Path.GetRelativePath(Path.Combine(repo, "ipodsync", "src"), f).Replace('\\', '/')} {rule}"] = n;
        if (Environment.GetEnvironmentVariable("UPDATE_FIT_LINT") == "1")
            File.WriteAllText(listFile, "# Today's count of each fit habit per stylesheet (FitLintTests). It may only go down: fix one, then lower its number.\n" +
                string.Concat(now.Select(kv => $"{kv.Key} {kv.Value}\n")));
        var allowed = File.ReadAllLines(listFile).Where(l => l.Length > 0 && !l.StartsWith('#'))
            .ToDictionary(l => l[..l.LastIndexOf(' ')], l => int.Parse(l[(l.LastIndexOf(' ') + 1)..]));
        var over = now.Where(kv => kv.Value > allowed.GetValueOrDefault(kv.Key)).Select(kv => $"{kv.Key}: {kv.Value}, allowed {allowed.GetValueOrDefault(kv.Key)}").ToList();
        Assert.True(over.Count == 0,
            "New CSS that won't fit every screen (see FitLintTests for each habit and its fix):\n" + string.Join("\n", over) +
            "\nnowrap: add overflow-x: auto or let it wrap; ellipsis: wrap or shrink instead; fixed-width: use max-width / min(…, 100%); vh-no-bar: take var(--bar) off the height.");
    }

    [Fact]
    public void The_counter_sees_each_habit_and_lets_the_fixed_forms_through()
    {
        Assert.Equal(1, Count(".a { white-space: nowrap; }")["nowrap"]);
        Assert.Equal(0, Count(".a { white-space: nowrap; overflow-x: auto; }")["nowrap"]);
        Assert.Equal(0, Count(".a { white-space: nowrap; /* fit: ok, one short word */ }")["nowrap"]);
        Assert.Equal(1, Count(".a { overflow: hidden; text-overflow: ellipsis; }")["ellipsis"]);
        Assert.Equal(1, Count(".a { width: 420px; }")["fixed-width"]);
        Assert.Equal(0, Count(".a { width: 420px; max-width: 100%; }")["fixed-width"]);
        Assert.Equal(0, Count(".a { width: min(420px, 100%); }")["fixed-width"]);
        Assert.Equal(0, Count(".a { min-width: 420px; width: 48px; }")["fixed-width"]);
        Assert.Equal(1, Count(".a { height: calc(100dvh - 180px); }")["vh-no-bar"]);
        Assert.Equal(0, Count(".a { height: calc(100dvh - var(--bar) - 100px); }")["vh-no-bar"]);
        Assert.Equal(1, Count("@media (min-width: 900px) { .a { max-height: 100vh; } }")["vh-no-bar"]);
    }
}
