using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;

namespace FLACie.Server;

/// <summary>
/// Whose Home this browser may show before the server has answered (4l1, part 4: wwwroot/sw.js, home-last.js). A cookie the page can read, holding nothing but a
/// fingerprint of this one sign-in: set with the page, for as long as the sign-in lasts, and taken away by every sign-in, every sign-out and the sign-in page. The Home
/// kept in the browser is shown only where the two agree, so somebody signed out, or another person signed in here, never sees it. It opens nothing on the server.
/// </summary>
public static class HomeMark
{
    public const string Name = "flacie.who";

    /// <summary>FLACIE_LAST_HOME=off switches the last Home off for everybody: nobody is noted any more (so none is shown or kept), and /sw.js is one that takes
    /// itself out of the browsers that have it. They ask for it by themselves each time the old one was used, whatever that one does.</summary>
    public static bool Off { get; set; } = string.Equals(Environment.GetEnvironmentVariable("FLACIE_LAST_HOME"), "off", StringComparison.OrdinalIgnoreCase);
    public const string Leaves = """
        // the last Home is switched off (HomeMark.cs): this takes the place of the worker that showed it, and goes
        self.addEventListener("install", () => self.skipWaiting());
        self.addEventListener("activate", (e) => e.waitUntil((async () => {
          for (const k of await caches.keys()) if (k.startsWith("flacie-shell-")) await caches.delete(k);
          await self.registration.unregister();
        })()));
        """;

    /// <summary>One sign-in: another one of the same person has another fingerprint.</summary>
    public static string Of(ClaimsPrincipal p)
    {
        string V(string k) => p.FindFirst(k)?.Value ?? "";
        var raw = V("jf.token") is { Length: > 0 } t ? $"jf|{V("jf.server")}|{V("jf.user")}|{t}" : $"nas|{V("nas.host")}|{V("nas.share")}|{V("nas.folder")}|{V("nas.user")}";
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("home-last|" + raw)))[..24].ToLowerInvariant();
    }

    public static void Forget(HttpContext ctx) => ctx.Response.Cookies.Delete(Name, Options(ctx, null));
    static CookieOptions Options(HttpContext ctx, DateTimeOffset? until) => new() { Path = "/", SameSite = SameSiteMode.Lax, Secure = ctx.Request.IsHttps, Expires = until };

    /// <summary>After sign-in is read: the page opened by somebody signed in says who, the sign-in page and anybody else's say nobody.</summary>
    public static Task Set(HttpContext ctx, RequestDelegate next)
    {
        if (Off && ctx.Request.Path.Value == "/sw.js") { ctx.Response.ContentType = "text/javascript"; ctx.Response.Headers.CacheControl = "no-store"; return ctx.Response.WriteAsync(Leaves); }
        if (HttpMethods.IsGet(ctx.Request.Method) && ctx.Request.Path.Value is "/" or "/login")
        {
            if (!Off && ctx.Request.Path.Value == "/" && ctx.User.Identity?.IsAuthenticated == true)
                ctx.Response.Cookies.Append(Name, Of(ctx.User), Options(ctx, ctx.Features.Get<IAuthenticateResultFeature>()?.AuthenticateResult?.Properties?.ExpiresUtc));
            else if (ctx.Request.Cookies.ContainsKey(Name)) Forget(ctx);
        }
        return next(ctx);
    }
}
