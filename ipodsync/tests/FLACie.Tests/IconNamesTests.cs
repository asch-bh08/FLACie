using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>Every icon a page names is in the one set (design/icons.json): an unknown name draws nothing and says nothing (23 Dec: a menu row without its clock, 3z5).</summary>
public class IconNamesTests
{
    [Fact]
    public void Every_named_icon_exists()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d is not null && !File.Exists(Path.Combine(d.FullName, "design", "icons.json"))) d = d.Parent;
        using var o = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(d!.FullName, "design", "icons.json")));
        var set = o.RootElement.TryGetProperty("icons", out var inner) ? inner : o.RootElement;
        var have = set.EnumerateObject().Select(x => x.Name).ToHashSet();
        var s = Path.DirectorySeparatorChar; var named = 0; var gone = new List<string>();
        foreach (var f in Directory.EnumerateFiles(Path.Combine(d.FullName, "ipodsync", "src"), "*.razor", SearchOption.AllDirectories).Where(f => !f.Contains($"{s}obj{s}") && !f.Contains($"{s}bin{s}")))
            foreach (Match m in Regex.Matches(File.ReadAllText(f), "<Icon Name=\"([a-z0-9-]+)\"|\\bMark=\"([a-z0-9-]+)\"|\\bIcon=\"([a-z0-9-]+)\""))
            {
                var name = m.Groups.Values.Skip(1).First(g => g.Success).Value; named++;
                if (!have.Contains(name)) gone.Add($"{Path.GetFileName(f)}: {name}");
            }
        Assert.True(named > 100, "no icons found: the search is broken");
        Assert.True(gone.Count == 0, string.Join(", ", gone));
    }
}
