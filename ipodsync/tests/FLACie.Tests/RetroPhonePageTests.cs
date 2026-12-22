using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>Retro in the phone's app is the web's own page (FLACie.RetroWasm): it must load every style sheet the web's Retro does. design-j-retro.css was
/// missing, so the phone kept an older look with "Options" cut off at the edge (3t9, 22 Dec).</summary>
public class RetroPhonePageTests
{
    static readonly string Src = Path.Combine(Root(), "src");
    static string Root() { var d = new DirectoryInfo(AppContext.BaseDirectory); while (d is not null && !Directory.Exists(Path.Combine(d.FullName, "src", "FLACie.RetroWasm"))) d = d.Parent; return d!.FullName; }
    static readonly string Page = File.ReadAllText(Path.Combine(Src, "FLACie.RetroWasm", "wwwroot", "index.html"));

    [Fact]
    public void The_phones_retro_page_loads_the_webs_retro_styles_in_the_same_order()
    {
        var app = File.ReadAllText(Path.Combine(Src, "FLACie.Server", "Components", "App.razor"));
        string[] web = [.. Regex.Matches(app, @"@if \(Retro\) \{ <link rel=""stylesheet"" href=""@Assets\[""([^""]+)""\]""").Select(m => m.Groups[1].Value)];
        string[] phone = [.. Regex.Matches(Page, @"<link rel=""stylesheet"" href=""([^""]+)""").Select(m => m.Groups[1].Value).Where(f => !f.StartsWith("fonts/"))];
        Assert.True(web.Length >= 5);
        Assert.Equal(web, phone);
    }

    /// <summary>The colours and letters that sheet takes from app.css and the kit, which the phone's page does not load, are set on the page itself.</summary>
    [Fact]
    public void Every_shared_value_the_retro_look_uses_is_set_on_the_page()
    {
        var css = Regex.Replace(File.ReadAllText(Path.Combine(Src, "FLACie.Server", "wwwroot", "design-j-retro.css")), @"/\*.*?\*/", "", RegexOptions.Singleline);
        var own = Regex.Matches(css, @"(--[\w-]+)\s*:").Select(m => m.Groups[1].Value).ToHashSet();
        var root = Regex.Match(Page, @":root \{([^}]*)\}", RegexOptions.Singleline).Groups[1].Value;
        var missing = Regex.Matches(css, @"var\((--[\w-]+)\s*\)").Select(m => m.Groups[1].Value).Distinct().Where(v => !own.Contains(v) && !root.Contains(v + ":") && v is not ("--sw1" or "--sw2")).ToList();   // (a swatch's own two colours: set on the button)
        Assert.True(missing.Count == 0, "not set: " + string.Join(", ", missing));
    }
}
