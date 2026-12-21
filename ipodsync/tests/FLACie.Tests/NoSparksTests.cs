using Xunit;
namespace FLACie.Tests;

/// Owner, 21 Dec, 3o5: "…": the web throws no sparks from any button.
public class NoSparksTests
{
    static string Www(string f)
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d is not null && !Directory.Exists(Path.Combine(d.FullName, "ipodsync"))) d = d.Parent;
        return Path.Combine(d!.FullName, "ipodsync", "src", "FLACie.Server", "wwwroot", f);
    }
    [Fact] public void Presses_throw_no_sparks() => Assert.Contains("const SPARKS = false;", File.ReadAllText(Www("moves.js")));
    [Fact] public void Liking_throws_no_sparks() => Assert.Contains("return;   // no sparks", File.ReadAllText(Www("motion.js")));
}
