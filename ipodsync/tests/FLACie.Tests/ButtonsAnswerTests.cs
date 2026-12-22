using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>3t3: every button dips the same when pressed and is as faint when it can't be used, from design/tokens.json "state" (the phone reads the same
/// numbers). There were eight sizes and seven strengths. Covers, rows and tiles have a size of their own; Retro's machines have their own buttons.</summary>
public partial class ButtonsAnswerTests
{
    static readonly string[] Retro = ["ipod.css", "ipod-touch.css", "desk.css", "retro.css", "design-j-retro.css"];
    [GeneratedRegex(@"[^{}]*(?:btn|button|icon|chip|play|pb-sq|dv-btn|ocap-act)[\w-]*\)*(?::not\(:disabled\))?:active\s*\{[^}]*scale\(\.\d+\)[^}]*\}")]
    private static partial Regex Pressed();
    // (1 is "done", .7 is "on its way": both are said by the button, not a button that can't be used)
    [GeneratedRegex(@"[^{}]*:disabled(?!\))[^{}]*\{[^}]*opacity:\s*(?!1\b|\.7\b|var)[\d.]+[^}]*\}")]
    private static partial Regex Faint();
    [GeneratedRegex(@"/\*.*?\*/", RegexOptions.Singleline)]
    private static partial Regex Comment();

    [Fact]
    public void Buttons_answer_alike()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "FLACie.Server", "wwwroot"))) dir = dir.Parent;
        Assert.NotNull(dir);
        var bad = Directory.GetFiles(Path.Combine(dir!.FullName, "src", "FLACie.Server", "wwwroot"), "*.css").Where(f => !Retro.Contains(Path.GetFileName(f)))
            .SelectMany(f => { var css = Comment().Replace(File.ReadAllText(f), ""); return Pressed().Matches(css).Concat(Faint().Matches(css)).Select(m => $"{Path.GetFileName(f)}: {m.Value.Trim()}"); }).ToList();
        Assert.True(bad.Count == 0, "use var(--k-press), var(--k-press-icon) or var(--k-disabled):\n" + string.Join("\n", bad));
    }

    [Theory]
    [InlineData(".btn:active { transform: scale(.93); }", true)]
    [InlineData(":is(.k-btn, .chip):not(:disabled):active { transform: scale(.96); }", true)]
    [InlineData(".btn:active { transform: scale(var(--k-press)); }", false)]
    [InlineData(".track-main:active { transform: scale(.99); }", false)]
    public void What_counts_as_pressed(string css, bool own) => Assert.Equal(own, Pressed().IsMatch(css));

    [Theory]
    [InlineData(".a button:disabled { opacity: .3; }", true)]
    [InlineData(".a:hover:not(:disabled) { opacity: .3; }", false)]
    [InlineData(".a:disabled { opacity: var(--k-disabled); }", false)]
    public void What_counts_as_faint(string css, bool own) => Assert.Equal(own, Faint().IsMatch(css));
}
