using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>Style rules that make the browser look at the whole page for every element added anywhere (22 Dec, 3v2: each song starting restyled 458 elements).</summary>
public partial class CostlyCssTests
{
    // "has any child": every element there is counts for it. And a :not() inside a :has() on the page's outer boxes: nearly every element counts.
    // And "every child of what has ...": each child on every page is looked at
    // And "every child" in a list behind body:has(...): every change anywhere styled all 3000 elements again (1 Jan, 4t4)
    [GeneratedRegex(@"(?:\bbody|\bhtml):has\((?:[^(){}]|\([^(){}]*\))*\)[^{}]*:is\([^(){}]*>\s*\*|:has\(\s*(?:>\s*)?\*\s*\)|:has\((?:[^(){}]|\([^(){}]*\))*\)\s*>\s*\*|(?:\bbody|\bhtml|\.app|main\.content)[^\s{},]*:has\([^{}]*?:not\((?!:has)[^{},]*\)\s*\)")]
    private static partial Regex Costly();
    [GeneratedRegex(@"/\*.*?\*/|@supports[^{]*\{", RegexOptions.Singleline)]
    private static partial Regex Aside();

    [Fact]
    public void No_rule_makes_the_browser_look_at_the_whole_page()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "FLACie.Server", "wwwroot"))) dir = dir.Parent;
        Assert.NotNull(dir);
        var bad = Directory.GetFiles(Path.Combine(dir!.FullName, "src", "FLACie.Server", "wwwroot"), "*.css")
            .SelectMany(f => Costly().Matches(Aside().Replace(File.ReadAllText(f), "")).Select(m => $"{Path.GetFileName(f)}: {m.Value}")).ToList();
        Assert.True(bad.Count == 0, "name the class looked for instead of * or :not():\n" + string.Join("\n", bad));
    }

    [Theory]
    [InlineData(".detail-slots:not(:has(*)) {}", true)]
    [InlineData("body:has(.remote-now:not(.solo)) .djh {}", true)]
    [InlineData("main.content:has(> .detail-head) > * {}", true)]
    [InlineData("body:has(main .x) .topbar :is(a, .y > *, .z) {}", true)]
    [InlineData("body:has(.remote-now) .djh {}", false)]
    [InlineData("body:not(:has(.app.collapsed)) .x:not(.y *) {}", false)]
    public void What_counts_as_costly(string css, bool costly) => Assert.Equal(costly, Costly().IsMatch(css));
}
