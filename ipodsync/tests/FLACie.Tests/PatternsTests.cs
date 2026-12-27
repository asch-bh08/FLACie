using Xunit;
using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Tests;

public class PatternsTests
{
    [Fact]
    public void Many_patterns_are_built_once_and_not_for_every_song()
    {
        Patterns.Keep();
        var all = Enumerable.Range(0, 60).Select(i => $@"\s*[(\[](feat|ft|kept{i})\b[^)\]]*[)\]]").ToArray();
        long Round() { var was = GC.GetAllocatedBytesForCurrentThread(); foreach (var p in all) Regex.Replace("A song (feat. Somebody)", p, "", RegexOptions.IgnoreCase); return GC.GetAllocatedBytesForCurrentThread() - was; }
        var first = Round(); Round(); var later = Round();
        Assert.True(later * 10 < first, $"60 patterns took {first} bytes the first time and {later} later");
    }

    [Fact]
    public void The_server_keeps_them_from_its_first_line()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory); while (dir != null && !File.Exists(Path.Combine(dir.FullName, "src/FLACie.Server/Program.cs"))) dir = dir.Parent;
        var text = File.ReadAllText(Path.Combine(dir!.FullName, "src/FLACie.Server/Program.cs"));
        Assert.InRange(text.IndexOf("Patterns.Keep();", StringComparison.Ordinal), 1, text.IndexOf("WebApplication.CreateBuilder", StringComparison.Ordinal));
    }
}
