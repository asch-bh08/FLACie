using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>25 Dec, 4k6: a button named an icon that does not exist and showed an empty square. Every icon a page names is in the set.</summary>
public class IconNamesTests
{
    [Fact]
    public void Every_icon_a_page_names_exists()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d is not null && !Directory.Exists(Path.Combine(d.FullName, "ipodsync", "src"))) d = d.Parent;
        var src = Path.Combine(d!.FullName, "ipodsync", "src"); var missing = new List<string>(); var seen = 0;
        var icons = Regex.Matches(File.ReadAllText(Path.Combine(src, "FLACie.Retro", "Components", "Shared", "IconSet.g.cs")), "\\[\"([a-z0-9-]+)\"\\]").Select(m => m.Groups[1].Value).ToHashSet();
        foreach (var app in new[] { "FLACie.App", "FLACie.Server", "FLACie.Retro" })
            foreach (var f in Directory.EnumerateFiles(Path.Combine(src, app), "*.razor", SearchOption.AllDirectories).Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}")))
                foreach (Match m in Regex.Matches(File.ReadAllText(f), "<Icon Name=\"([a-z0-9-]+)\"")) { seen++; if (!icons.Contains(m.Groups[1].Value)) missing.Add($"{Path.GetFileName(f)}: {m.Groups[1].Value}"); }
        Assert.True(seen > 100, $"only {seen} found"); Assert.Empty(missing);
    }
}
