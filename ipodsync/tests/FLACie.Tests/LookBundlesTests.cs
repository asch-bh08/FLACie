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

    [Fact]
    public void Every_script_of_the_page_can_be_joined()   // (one that cannot sends the page back to the separate files: slower, and nobody would notice)
    {
        using var files = new PhysicalFileProvider(Root());
        var js = LookBundles.JoinScripts(files, LookBundles.Scripts); var was = LookBundles.Scripts.Sum(n => new FileInfo(Path.Combine(Root(), n)).Length);
        Assert.True(js.Length < was * .85, $"{js.Length} of {was}");
        foreach (var name in new[] { "window.flacieIcons", "window.flaciePip", "window.flacie=", "window.hp" }) Assert.Contains(name, js);
        foreach (var f in LookBundles.FirstFonts) Assert.True(files.GetFileInfo(f).Exists, f);
    }

    [Theory]
    [InlineData("a = 1; // one\n\n   b = 2;", "a=1;\nb=2;")]
    [InlineData("return /* x\n */ a", "return\na")]   // (a line's end inside a comment ends the statement as well)
    [InlineData("a/**/in b + +c - -d", "a in b + +c - -d")]
    [InlineData("s = \"// no  /* no */\", t = 'it\\'s // no'", "s=\"// no  /* no */\",t='it\\'s // no'")]
    [InlineData("t = `a  // ${ b /* x */ + `in  ${ { c: 1 }.c } ` }  /* kept */`; // x", "t=`a  // ${b + `in  ${{c:1}.c} `}  /* kept */`;")]
    [InlineData("r = /[/\"'`]\\/ \\//g.test(s) // x", "r=/[/\"'`]\\/ \\//g.test(s)")]
    [InlineData("a = (b + c) / 2 / d[1] / e; // `", "a=(b + c)/ 2 / d[1]/ e;")]
    [InlineData("if (a) /`/.test(b); x.if (a) / 2 // `", "if(a)/`/.test(b);x.if(a)/ 2")]
    [InlineData("return /`/g; x.return / 2 // `", "return /`/g;x.return / 2")]
    [InlineData("const f = async (...a) => a?.b ?? .5; // x", "const f=async(...a)=> a?.b ?? .5;")]
    public void A_script_keeps_what_it_says(string js, string want) => Assert.Equal(want, ScriptTrim.Trim(js, "x.js"));

    [Theory]
    [InlineData("\"use strict\"; a()")]   // joined, it would count for every file after it
    [InlineData("{ } /a/.test(b)")]       // a regular expression here, a division after an object: not told apart
    [InlineData("a++ / 2")]
    [InlineData("f(a")]
    [InlineData("f(a]")]
    [InlineData("a = 'x\n'")]
    [InlineData("a = `x")]
    [InlineData("a /* x")]
    [InlineData("a = /x\n/")]
    [InlineData("a <!-- b")]
    public void A_script_that_is_not_certain_is_refused(string js) => Assert.Throws<FormatException>(() => ScriptTrim.Trim(js, "x.js"));
}
