using System.Collections.Concurrent;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using FLACie.Core;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace FLACie.Server;

/// <summary>
/// Who is signed in. The sign-in cookie carries the account (a Jellyfin token, or the NAS login), encrypted with the
/// server's data-protection keys, so nothing usable reaches the browser and a restart doesn't sign anyone out.
/// One <see cref="UserSession"/> per account is kept in memory and shared by that user's tabs.
/// </summary>


public sealed class SessionStore(JellyfinClient jf, ILogger<SessionStore> log, ImportManager imports, UserStateStore states, DataPaths paths, TokenCache tokens) : ISessionStore
{
    readonly ConcurrentDictionary<string, UserSession> sessions = new();
    /// <summary>Sign-in cookies whose Jellyfin token Jellyfin has refused (a hash of the token, when): such a browser is signed out instead of being left half signed in (no playlists, no admin).</summary>
    readonly ConcurrentDictionary<string, DateTime> deadTokens = new();
    static string TokenKey(ClaimsPrincipal p) => TokenKey(p.FindFirst("jf.token")?.Value);
    static string TokenKey(string? token) => token is { Length: > 0 } t ? Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(t))) : "";
    /// <summary>This cookie carries a Jellyfin token that Jellyfin refused while loading the account.</summary>
    public bool IsDead(ClaimsPrincipal p) => TokenKey(p) is { Length: > 0 } k && deadTokens.TryGetValue(k, out var at) && DateTime.UtcNow - at < TimeSpan.FromHours(12);
    /// <summary>Jellyfin refused a song asked for with this cookie: the account's session is let go, and the sign-in it stood on counts as dead. That may be
    /// another device's (all of an account's devices share one session): this cookie is signed out only when it is its own, else its next request starts
    /// a session on it.</summary>
    public void MarkDead(ClaimsPrincipal p) { if (sessions.TryGetValue(Key(p), out var us)) Drop(Key(p), us); else NoteDead(TokenKey(p)); }

    void NoteDead(string key)
    {
        if (key.Length == 0) return;
        foreach (var (k, at) in deadTokens) if (DateTime.UtcNow - at > TimeSpan.FromHours(12)) deadTokens.TryRemove(k, out _);
        deadTokens[key] = DateTime.UtcNow;
    }

    /// <summary>Jellyfin answered 401 to this token: a session standing on it gives way to the next device whose own sign-in Jellyfin has just confirmed.</summary>
    public void TokenRefused(string token) { foreach (var us in sessions.Values) if (us.Jellyfin?.Token == token) us.TokenDoubted = true; }

    void Drop(string key, UserSession us)
    {
        if (us.Jellyfin?.Token is { Length: > 0 } dead) { NoteDead(TokenKey(dead)); tokens.Invalidate(dead); }
        LetGo(key, us);
    }

    void LetGo(string key, UserSession us)
    {
        sessions.TryRemove(new KeyValuePair<string, UserSession>(key, us));
        if (live.TryGetValue(us, out var l)) { l.Connect.Dispose(); live.Remove(us); }
    }

    /// <summary>Every account with a session on this server right now.</summary>
    public IEnumerable<UserSession> Active => sessions.Values;

    public static ClaimsPrincipal Principal(JellyfinAccount? j, NasAccount? n)
    {
        var c = new List<Claim> { new("kind", j is not null ? "jellyfin" : "nas") };
        if (j is not null) c.AddRange([new("jf.server", j.Server), new("jf.user", j.UserId), new("jf.name", j.UserName), new("jf.token", j.Token), new(ClaimTypes.Name, j.UserName)]);
        if (n is not null) c.AddRange([new("nas.host", n.Host), new("nas.share", n.Share), new("nas.folder", n.Folder), new("nas.user", n.User), new("nas.pass", n.Password), new("nas.domain", n.Domain)]);
        if (j is null && n is not null) c.Add(new(ClaimTypes.Name, n.User.Length == 0 ? "guest" : n.User));
        return new ClaimsPrincipal(new ClaimsIdentity(c, CookieAuthenticationDefaults.AuthenticationScheme));
    }

    static string Key(ClaimsPrincipal p)
    {
        var raw = p.FindFirst("kind")?.Value == "jellyfin"
            ? $"jf|{p.FindFirst("jf.server")?.Value}|{p.FindFirst("jf.user")?.Value}"
            : $"nas|{p.FindFirst("nas.host")?.Value}|{p.FindFirst("nas.share")?.Value}|{p.FindFirst("nas.user")?.Value}";
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw)));
    }

    /// <summary>The id a Jellyfin account has here, as [Key] makes it from a sign-in (so someone can be invited before they open FLACie today).</summary>
    public static string IdOf(string server, string userId) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"jf|{server}|{userId}")));

    /// <summary>This user's session, loading the library the first time.</summary>
    public UserSession For(ClaimsPrincipal p) => For(p, false);

    /// <param name="proven">Jellyfin has just said this sign-in is good (the phone's calls): it takes over from one Jellyfin has refused since. Signed out and
    /// in again, the phone was left on its old sign-in, and nothing it asked for here worked until the server restarted.</param>
    public UserSession For(ClaimsPrincipal p, bool proven)
    {
        if (proven && sessions.TryGetValue(Key(p), out var old) && old.TokenDoubted && old.Jellyfin?.Token != V(p, "jf.token")) LetGo(Key(p), old);
        var s = sessions.GetOrAdd(Key(p), key =>
        {
            var kind = p.FindFirst("kind")?.Value ?? "jellyfin";
            JellyfinAccount? j = p.FindFirst("jf.token") is { } t ? new(p.FindFirst("jf.server")!.Value, p.FindFirst("jf.user")!.Value, p.FindFirst("jf.name")?.Value ?? "", t.Value) : null;
            NasAccount? n = p.FindFirst("nas.host") is { } h ? new(h.Value, V(p, "nas.share"), V(p, "nas.folder"), V(p, "nas.user"), V(p, "nas.pass"), V(p, "nas.domain")) : null;
            var us = new UserSession(kind, j, n) { Id = key, CachePath = LibraryCachePath(paths.Root, key), FactsSink = (t, mi) => { FormatIndex.Current?.Set(t, mi); InfoService.Current?.Remember(t, mi); } };
            us.OtherLibraries = () => sessions.Values.Where(x => !ReferenceEquals(x, us)).Select(x => x.Library); states.Remember(us);
            _ = Task.Run(async () =>
            {
                try { await us.LoadAsync(jf); }
                catch (Exception e)
                {
                    log.LogWarning(e, "Loading library failed");
                    // Jellyfin refused this sign-in (a token it has since dropped): do not keep the half-loaded session, or the next sign-in of the same user would reuse its dead token
                    if (e is UnauthorizedAccessException) { us.MarkSignInRefused(); Drop(key, us); }
                }
                imports.Resume(us);
                try { await imports.HealAsync(us); } catch (Exception e) { log.LogWarning(e, "Checking import playlists failed"); }
            });
            return us;
        });
        return s;
    }

    /// <summary>Connect and the Jam for a user who signed in with Jellyfin (null for a NAS sign-in: its token isn't this server's device).</summary>
    public Live? LiveFor(UserSession s)
    {
        if (s.Kind != "jellyfin" || s.Jellyfin is null) return null;
        return live.GetValue(s, u => { var c = new Connect(jf, u); var l = new Live(c, new Jam(c)); c.Start(); return l; });
    }

    readonly System.Runtime.CompilerServices.ConditionalWeakTable<UserSession, Live> live = new();

    public void Forget(ClaimsPrincipal p)
    {
        if (sessions.TryRemove(Key(p), out var s) && live.TryGetValue(s, out var l)) { l.Connect.Dispose(); live.Remove(s); }
    }

    /// <summary>Signs this one device out: its own sign-in ends at Jellyfin. The account's session here may stand on another device's (the phone's, when it
    /// asked first after a restart): that one stays, and this one's no longer stays good at Jellyfin.</summary>
    public async Task SignOutAsync(ClaimsPrincipal p)
    {
        if (p.FindFirst("kind")?.Value is not { } kind) return;   // nobody is signed in
        var token = V(p, "jf.token");
        if (!sessions.TryGetValue(Key(p), out var s) || kind != "jellyfin" || s.Jellyfin?.Token == token) Forget(p);
        if (kind != "jellyfin") return;
        tokens.Invalidate(token);
        try { await jf.SignOutAsync(new(V(p, "jf.server"), V(p, "jf.user"), V(p, "jf.name"), token)).WaitAsync(TimeSpan.FromSeconds(3)); }
        catch (Exception) { }   // (Jellyfin not answering: signed out here all the same, not after a minute)
    }
    static string V(ClaimsPrincipal p, string k) => p.FindFirst(k)?.Value ?? "";

    /// <summary>
    /// Where an account's saved library lives. The "v2" name starts a fresh cache: beta 52 saved cover keys built from Jellyfin's AlbumId, which is not reliable
    /// (many songs of different albums share one and so one wrong picture), and a saved library would have kept serving them. The old files are removed.
    /// "v3" (20 Dec, 3b6): a v2 cache saved only one copy of a song the library has twice as the same recording, and every sync after built on it, so the
    /// other copy (perhaps the only one with tags) was gone for good; the first sync with v3 lists everything once and gets it back.
    /// </summary>
    static string LibraryCachePath(string root, string key)
    {
        var dir = Path.Combine(root, "library");
        foreach (var suffix in new[] { ".json", ".json.cursor", ".json.ids", ".json.tmp", ".v2.json", ".v2.json.cursor", ".v2.json.ids", ".v2.json.tmp" })
            try { var f = Path.Combine(dir, key + suffix); if (File.Exists(f)) File.Delete(f); } catch (Exception) { }
        return Path.Combine(dir, key + ".v3.json");
    }
}

/// <summary>The one device id this server has at Jellyfin, kept in a file. One left empty by a crash is made again: without an id Jellyfin takes no sign-in.</summary>
public static class ServerDeviceId
{
    public static string Read(string file)
    {
        // (4k3) another id signs everyone out at Jellyfin, so the good copy comes first, and one that can't be read is never replaced
        var (kept, state) = SafeFile.Load(file, s => s.Trim('\0', ' ', '\r', '\n', '\t') is { Length: > 0 } id ? id : null);
        if (state == KeptState.Unreadable) throw new IOException("The server's device id can't be read.");
        if (kept is not null) { if (state == KeptState.FromCopy) SafeFile.KeepAside(file); if (state == KeptState.FromCopy || !File.Exists(file + SafeFile.CopyEnd)) SafeFile.WriteKept(file, kept); return kept; }
        var id = Guid.NewGuid().ToString("N");
        SafeFile.WriteKept(file, id);
        return id;
    }
}

public static class AuthEndpoints
{
    /// <summary>Where to go after signing in: the page that asked (a shared link) when it is a page on this site, else Home. Never another site
    /// ("//evil.example", "https://..."), never the login page itself.</summary>
    public static string LocalReturn(string? r) =>
        r is { Length: > 1 } && r[0] == '/' && r[1] != '/' && r[1] != '\\' && !r.StartsWith("/login", StringComparison.OrdinalIgnoreCase) && !r.Contains("://")
        && !r.Any(char.IsControl) ? r : "/";   // (a tab the browser drops would turn "/<tab>/x" into "//x", another site)

    public static void MapAuth(this WebApplication app)
    {
        var allowNas = app.Configuration.GetValue("FLACIE_ALLOW_NAS_LOGIN", false);
        var fixedServer = app.Configuration["FLACIE_JELLYFIN_URL"];

        async Task SignIn(HttpContext ctx, JellyfinAccount? j, NasAccount? n)
        {
            var principal = SessionStore.Principal(j, n);
            // this browser is now a known device for that name: someone else's guessing at it never holds this browser up (LoginThrottle)
            if ((j?.UserName ?? n?.User) is { Length: > 0 } known) ctx.RequestServices.GetRequiredService<SignInDevices>().Remember(ctx, known);
            // a fresh sign-in brings a fresh token: drop any session kept from an earlier one, so it is not reused with the old (maybe dead) token
            ctx.RequestServices.GetRequiredService<SessionStore>().Forget(principal);
            await ctx.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal,
                new AuthenticationProperties { IsPersistent = true, ExpiresUtc = DateTimeOffset.UtcNow.AddDays(30) });
            var who = j?.UserName ?? (n?.User is { Length: > 0 } nu ? nu : "guest");
            var from = ctx.Connection.RemoteIpAddress?.ToString() ?? "";
            ctx.RequestServices.GetRequiredService<ActivityLog>().Add("signin", who, $"Signed in from {from}");
            _ = ctx.RequestServices.GetRequiredService<Notifier>().NotifyAsync("signin", "Someone signed in", $"{who} from {from}", 2, "key");
        }

        // (a refused sign-in comes back to the step it was made on, still knowing the page it was for)
        static IResult Back(HttpContext ctx, string error, string tab) => Results.Redirect("/login?error=" + Uri.EscapeDataString(error) + "&tab=" + tab
            + (LocalReturn(ctx.Request.Form["return"]) is { Length: > 1 } to ? "&returnUrl=" + Uri.EscapeDataString(to) : ""));

        // "Too many failed attempts" with how long, so nobody keeps trying (and adding to the count) while it lasts
        static string TooMany(TimeSpan wait) => $"Too many failed attempts. Try again in {RateLimiting.Say(Math.Max(1, (int)Math.Ceiling(wait.TotalSeconds)))}.";

        app.MapPost("/auth/jellyfin", async (HttpContext ctx, JellyfinClient jf, LoginThrottle throttle, SignInDevices devices) =>
        {
            var f = ctx.Request.Form;
            var server = fixedServer ?? f["server"].ToString();
            var user = f["user"].ToString().Trim();
            if (string.IsNullOrWhiteSpace(server) || user.Length == 0) return Back(ctx, "Enter the server and your username.", "password");
            // a browser that has signed in as this name before (its known-device cookie) is not held up by anyone else's guessing at it
            var device = devices.Of(ctx, user);
            if (throttle.Blocked(ctx, user, device) is { } blocked) return Back(ctx, TooMany(blocked), "password");
            if (throttle.Delay(user, device) is { Ticks: > 0 } wait) await Task.Delay(wait, ctx.RequestAborted);
            try { await SignIn(ctx, await jf.SignInAsync(server, user, f["password"].ToString()), null); throttle.Succeed(ctx, user); return Results.Redirect(LocalReturn(f["return"])); }
            catch (UnauthorizedAccessException) { throttle.Fail(ctx, user, device); return Back(ctx, "Wrong username or password.", "password"); }
            catch (Exception e) { throttle.Fail(ctx); return Back(ctx, FriendlyError.Of(e, $"Couldn't sign in to {server}"), "password"); }
        }).DisableAntiforgery().RateLimited("signin");

        app.MapPost("/auth/nas", async (HttpContext ctx, LoginThrottle throttle, SignInDevices devices) =>
        {
            if (!allowNas) return Back(ctx, "NAS sign-in is turned off on this server.", "");
            var f = ctx.Request.Form;
            var n = new NasAccount(f["host"].ToString().Trim(), f["share"].ToString().Trim(), f["folder"].ToString().Trim('/', ' '), f["user"].ToString().Trim(), f["password"].ToString());
            var device = devices.Of(ctx, n.User);
            if (throttle.Blocked(ctx, n.User, device) is { } blocked) return Back(ctx, TooMany(blocked), "nas");
            if (n.Host.Length == 0 || n.Share.Length == 0) return Back(ctx, "Enter the NAS address and share.", "nas");
            try { await Task.Run(() => NasClient.Test(n)); await SignIn(ctx, null, n); throttle.Succeed(ctx, n.User); return Results.Redirect(LocalReturn(f["return"])); }
            catch (Exception e) { throttle.Fail(ctx, n.User, device); return Back(ctx, FriendlyError.Of(e, "Couldn't sign in to the NAS"), "nas"); }
        }).DisableAntiforgery().RateLimited("signin");

        // Quick Connect: the page polls until the code is approved in another Jellyfin app, then this signs in
        app.MapPost("/auth/qc/start", async (HttpContext ctx, QcStart body, JellyfinClient jf, LoginThrottle throttle) =>
        {
            if (throttle.Blocked(ctx) is { } blocked) return Results.BadRequest(new { error = TooMany(blocked) });
            var server = fixedServer ?? body.Server;
            try { var (code, secret) = await jf.QuickConnectStartAsync(server); return Results.Ok(new { code, secret, server = JellyfinClient.Normalise(server) }); }
            catch (Exception e) { throttle.Fail(ctx); return Results.BadRequest(new { error = FriendlyError.Of(e, $"Quick Connect isn't available on {server}") }); }
        }).DisableAntiforgery().RateLimited("signin");

        app.MapPost("/auth/qc/poll", async (HttpContext ctx, QcPoll body, JellyfinClient jf) =>
        {
            try
            {
                var a = await jf.QuickConnectPollAsync(fixedServer ?? body.Server, body.Secret);
                if (a is null) return Results.Ok(new { done = false });
                await SignIn(ctx, a, null);
                return Results.Ok(new { done = true });
            }
            catch (Exception e) { return Results.BadRequest(new { error = FriendlyError.Of(e) }); }
        }).DisableAntiforgery().RateLimited("qc-poll");

        app.MapPost("/auth/logout", async (HttpContext ctx, SessionStore store) =>
        {
            await store.SignOutAsync(ctx.User);
            await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.Redirect("/login");
        }).DisableAntiforgery();

        // these only take a form post; opened as a page (a reload after signing in, a tab the phone's browser brought back) they showed a bare
        // "HTTP ERROR 405" (owner, 18 Dec, 2h4). Opened as a page, signing in goes to the sign-in page and signing out goes home (no sign-out by a link)
        app.MapGet("/auth/jellyfin", () => Results.Redirect("/login"));
        app.MapGet("/auth/nas", () => Results.Redirect("/login"));
        app.MapGet("/auth/logout", () => Results.Redirect("/"));
    }

    public sealed record QcStart(string Server);
    public sealed record QcPoll(string Server, string Secret);
}
