using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>3v0: the web speaks in three typefaces (Archivo, Instrument Serif, DM Mono); only the Retro scenes wear the lettering of their time. The computer's
/// own font may only ever stand behind one of them, for the moment before it has loaded.</summary>
public partial class OneTypeSystemTests
{
    static readonly string[] Retro = ["ipod.css", "ipod-touch.css", "desk.css", "retro.css", "design-j-retro.css"];
    // a font whose first name is the computer's own
    [GeneratedRegex(@"font(?:-family)?:\s*(?:[^;}""',]*[\d%a-z)]\s+)?(?:system-ui|-apple-system|BlinkMacSystemFont|ui-sans-serif|""?Segoe UI|Roboto|Inter|Arial|Helvetica)\b[^;}]*", RegexOptions.IgnoreCase)]
    private static partial Regex Own();
    // "font: 600 12px/1.1 inherit" is no font at all: the browser drops the whole line, its size too
    [GeneratedRegex(@"font:\s*[^;}]*\d(?:px|em|rem)?(?:/[\d.]+)?\s+inherit\b")]
    private static partial Regex Dropped();
    [GeneratedRegex(@"/\*.*?\*/", RegexOptions.Singleline)]
    private static partial Regex Comment();

    [Fact]
    public void Pages_use_the_three_typefaces()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "FLACie.Server", "wwwroot"))) dir = dir.Parent;
        Assert.NotNull(dir);
        var bad = Directory.GetFiles(Path.Combine(dir!.FullName, "src", "FLACie.Server", "wwwroot"), "*.css").Where(f => !Retro.Contains(Path.GetFileName(f)))
            .SelectMany(f => { var css = Comment().Replace(File.ReadAllText(f), ""); return Own().Matches(css).Concat(Dropped().Matches(css)).Select(m => $"{Path.GetFileName(f)}: {m.Value}"); }).ToList();
        Assert.True(bad.Count == 0, "use var(--k-sans), var(--k-serif) or var(--k-mono):\n" + string.Join("\n", bad));
    }

    // half sizes (10.5, 12.5 ...) are near misses of the shared sizes 11, 13 and 15 (design/tokens.json "type"; 3t3)
    [GeneratedRegex(@"font(?:-size)?:(?![^;}]*clamp)[^;}]*?\b1[0-4]\.5px[^;}]*")]
    private static partial Regex HalfSize();
    [Fact]
    public void No_text_is_half_a_size_off_the_shared_ones()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "FLACie.Server", "wwwroot"))) dir = dir.Parent;
        Assert.NotNull(dir);
        var bad = Directory.GetFiles(Path.Combine(dir!.FullName, "src", "FLACie.Server", "wwwroot"), "*.css").Where(f => !Retro.Contains(Path.GetFileName(f)))
            .SelectMany(f => HalfSize().Matches(Comment().Replace(File.ReadAllText(f), "")).Select(m => $"{Path.GetFileName(f)}: {m.Value}")).ToList();
        Assert.True(bad.Count == 0, "use var(--k-type-label), var(--k-type-meta) or var(--k-type-body):\n" + string.Join("\n", bad));
    }

    [Theory]
    [InlineData("font: 14px system-ui, sans-serif", true)]
    [InlineData("font-family: Arial", true)]
    [InlineData("font: 600 13px var(--k-sans, system-ui, sans-serif)", false)]
    [InlineData("font-family: 'Archivo', system-ui, sans-serif", false)]
    [InlineData("font: 700 24px Archivo, system-ui, sans-serif", false)]
    public void What_counts(string css, bool own) => Assert.Equal(own, Own().IsMatch(css));
}
