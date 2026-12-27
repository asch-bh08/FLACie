using System.Security.Claims;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace FLACie.Tests;

/// <summary>The note of who is signed in, by which the browser knows whose last Home it may show (4l1, part 4).</summary>
public class HomeMarkTests
{
    static ClaimsPrincipal P(string user, string token) => SessionStore.Principal(new JellyfinAccount("http://127.0.0.1:1", user, "name", token), null);

    [Fact]
    public void Every_sign_in_has_its_own_and_it_tells_nothing()
    {
        var a = HomeMark.Of(P("one", "token-a"));
        Assert.Equal(a, HomeMark.Of(P("one", "token-a")));
        Assert.NotEqual(a, HomeMark.Of(P("one", "token-b")));
        Assert.NotEqual(a, HomeMark.Of(P("two", "token-a")));
        Assert.Matches("^[0-9a-f]{24}$", a);
    }

    static async Task<string> Asked(string path, ClaimsPrincipal who, string? had, DateTimeOffset? until = null)
    {
        var ctx = new DefaultHttpContext { User = who }; ctx.Request.Method = "GET"; ctx.Request.Path = path;
        if (had is not null) ctx.Request.Headers.Cookie = $"{HomeMark.Name}={had}";
        if (who.Identity?.IsAuthenticated == true) ctx.Features.Set<IAuthenticateResultFeature>(new Has(AuthenticateResult.Success(new(who, new AuthenticationProperties { ExpiresUtc = until }, "x"))));
        await HomeMark.Set(ctx, _ => Task.CompletedTask); return ctx.Response.Headers.SetCookie.ToString();
    }
    sealed class Has(AuthenticateResult r) : IAuthenticateResultFeature { public AuthenticateResult? AuthenticateResult { get; set; } = r; }

    [Fact]
    public async Task It_lasts_as_long_as_the_sign_in_and_goes_with_it()
    {
        var until = new DateTimeOffset(2031, 5, 6, 7, 8, 9, TimeSpan.Zero); var me = P("one", "token-a"); var nobody = new ClaimsPrincipal(new ClaimsIdentity());
        var set = await Asked("/", me, null, until);
        Assert.StartsWith($"{HomeMark.Name}={HomeMark.Of(me)};", set); Assert.Contains("06 May 2031 07:08:09", set); Assert.DoesNotContain("httponly", set);
        Assert.Contains("1970", await Asked("/", nobody, "left"));        // the sign-in has ended
        Assert.Contains("1970", await Asked("/login", nobody, "left"));
        Assert.Contains("1970", await Asked("/login", me, "left"));
        Assert.Equal("", await Asked("/", nobody, null));
        Assert.Equal("", await Asked("/songs", me, null));
    }

    [Fact]
    public async Task Switched_off_it_notes_nobody_and_the_worker_is_one_that_leaves()
    {
        var me = P("one", "token-a");
        async Task<string?> Worker() { var ctx = new DefaultHttpContext(); ctx.Request.Method = "GET"; ctx.Request.Path = "/sw.js"; var body = new MemoryStream(); ctx.Response.Body = body; var passed = false; await HomeMark.Set(ctx, _ => { passed = true; return Task.CompletedTask; }); return passed ? null : System.Text.Encoding.UTF8.GetString(body.ToArray()); }
        Assert.Null(await Worker());   // as ever: the file itself
        HomeMark.Off = true;
        try
        {
            Assert.Equal("", await Asked("/", me, null)); Assert.Contains("1970", await Asked("/", me, "left"));
            var w = await Worker(); Assert.Contains("unregister()", w); Assert.DoesNotContain("addRoutes", w);
        }
        finally { HomeMark.Off = false; }
    }
}
