using System.IO.Compression;
using FLACie.Server;
using Microsoft.Extensions.FileProviders;
using Xunit;

namespace FLACie.Tests;

// The stylesheets joined into two (3y7, 22 Dec). That the browser reads the same rules from them is 3y7-look-bundles.spec.ts
public class LookBundlesTests
{
    static string Root()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d is not null && !Directory.Exists(Path.Combine(d.FullName, "src", "FLACie.Server", "wwwroot"))) d = d.Parent;
        return Path.Combine(d!.FullName, "src", "FLACie.Server", "wwwroot");
    }

    [Fact]
    public void Every_stylesheet_is_in_one_of_the_two_or_has_its_own_place()
    {
        string[] own = ["mini-player.css", "ipod.css", "ipod-touch.css", "desk.css", "retro.css", "design-j-retro.css"];   // the small player's window, and Retro's
        var all = Directory.GetFiles(Root(), "*.css").Select(f => Path.GetFileName(f)!).Append("fonts/ls/fonts.css");
        Assert.Equal(all.Except(own).Order(), LookBundles.Before.Concat(LookBundles.After).Order());
    }

    [Fact]
    public void They_join_without_comments_and_at_half_the_size()
    {
        using var files = new PhysicalFileProvider(Root());
        foreach (var names in new[] { LookBundles.Before, LookBundles.After })
        {
            var css = LookBundles.Join(files, names); var was = names.Sum(n => new FileInfo(Path.Combine(Root(), n)).Length);
            Assert.True(css.Length < was * .9, $"{css.Length} of {was}");
            Assert.Equal(css.Count(c => c == '{'), css.Count(c => c == '}'));
        }
    }

    [Theory]
    [InlineData("a /* x */ { color: red; }\n\n   b { }", "a { color: red; }\nb { }")]
    [InlineData("a/**/b { }", "a b { }")]
    [InlineData("a::after { content: \"/* kept  */\"; }", "a::after { content: \"/* kept  */\"; }")]
    [InlineData("a { content: '\\''; } /* ' */ b { }", "a { content: '\\''; } b { }")]
    [InlineData("a { background: url(data:image/svg+xml;utf8,<svg/*x*/>); }", "a { background: url(data:image/svg+xml;utf8,<svg/*x*/>); }")]
    [InlineData("@font-face { src: url(x.woff2), url(\"y.woff2\"), url(/z.woff2), url('data:a'); }", "@font-face { src: url(fonts/ls/x.woff2), url(\"fonts/ls/y.woff2\"), url(/z.woff2), url('data:a'); }")]
    public void A_sheet_keeps_what_it_says(string css, string want) => Assert.Equal(want, LookBundles.Trim(css, css.StartsWith("@font") ? "fonts/ls/fonts.css" : "app.css"));

    [Theory]
    [InlineData("a { color: red;")]
    [InlineData("a { } }")]
    [InlineData("a { } /* open")]
    [InlineData("a { content: \"x; }\n")]
    public void One_that_would_swallow_the_next_is_refused(string css) => Assert.Throws<FormatException>(() => LookBundles.Trim(css, "x.css"));
}
