using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>Invites to a jam or a live station (owner, 17 Dec, 2c6), for the phone: who can be invited, sending one, and an open line that answers
/// as soon as one arrives (the phone shows a notification and a notice in the app). The web's pages use <see cref="InviteBook.Shared"/> directly.</summary>
public static class InvitesApi
{
    public sealed record InviteBody(string To, string Kind, string What, string Name);

    /// <summary>The people [s] can invite: everyone on the same Jellyfin who has signed in to FLACie, by the name they sign in with. Read once a minute.</summary>
    public static IReadOnlyList<Person> PeopleOf(UserSession s, UserStateStore states, IEnumerable<UserSession> active)
    {
        if (s.Jellyfin is not { } me) return [];
        var all = Cached(states).Where(j => j.Server == me.Server && j.UserId != me.UserId).Select(j => new Person(SessionStore.IdOf(j.Server, j.UserId), j.UserName, j.UserId))
            .Concat(active.Where(x => x.Jellyfin is { } j && j.Server == me.Server && j.UserId != me.UserId).Select(x => new Person(x.Id, x.Jellyfin!.UserName, x.Jellyfin!.UserId)));
        return all.Where(p => p.Name.Length > 0).GroupBy(p => p.Id).Select(g => g.First()).OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }
    /// <summary>Who a playlist can be shared with: [PeopleOf], and for an administrator every other user on the Jellyfin server (they may not have used FLACie yet).</summary>
    public static async Task<IReadOnlyList<Person>> ShareListAsync(UserSession s, UserStateStore states, IEnumerable<UserSession> active, JellyfinClient jf)
    {
        var known = PeopleOf(s, states, active).ToList();
        if (s.IsAdmin && s.Jellyfin is { } me)
            try
            {
                if (await jf.GetAsync(me, "/Users") is JsonArray users)
                    foreach (var u in users.OfType<JsonObject>())
                        if (u["Id"]?.GetValue<string>() is { Length: > 0 } id && id != me.UserId && known.All(k => k.JfId != id) && u["Name"]?.GetValue<string>() is { Length: > 0 } n)
                            known.Add(new Person(SessionStore.IdOf(me.Server, id), n, id));
            }
            catch (Exception) { /* Jellyfin unreachable: the people who used FLACie still show */ }
        return known.OrderBy(p => p.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    /// <summary>[from] shared a playlist or took one back: the people it is about ([people], or everyone on that Jellyfin) have it in their open pages and phones at once.</summary>
    public static void LookAgain(UserSession from, IReadOnlyCollection<string>? people, IEnumerable<UserSession> active, JellyfinClient jf)
    {
        static string N(string id) => id.Replace("-", "").ToLowerInvariant();
        var who = people?.Select(N).ToHashSet();
        foreach (var s in active.Where(s => !ReferenceEquals(s, from) && s.Jellyfin is { } j && j.Server == from.Jellyfin?.Server && (who is null || who.Contains(N(j.UserId)))).ToList())
            // (many at once, an account's first look at its playlists: they look once)
            if (looking.TryAdd(s.Id, 0)) _ = Task.Run(async () =>
            {
                await Task.Delay(500); looking.TryRemove(s.Id, out _);
                try { if (await s.RefreshSharedAsync(jf)) s.NotifyAccountChanged(); } catch (Exception) { /* they see it when their library is next read */ }
            });
    }
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, byte> looking = new();

    static (DateTime At, List<JellyfinAccount> List) known = (DateTime.MinValue, []);
    static List<JellyfinAccount> Cached(UserStateStore states)
    {
        if (DateTime.UtcNow - known.At > TimeSpan.FromMinutes(1)) known = (DateTime.UtcNow, states.Remembered());
        return known.List;
    }

    public static object Shape(Invite i) => new { id = i.Id, from = i.FromName, kind = i.Kind, what = i.What, name = i.Name, at = i.At, seen = InviteBook.Shared.IsSeen(i.Id) };

    public static void MapInvites(this WebApplication app)
    {
        var book = InviteBook.Shared;
        static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

        app.MapGet("/api/people", async (HttpContext ctx, SessionStore store, JellyfinClient jf) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? Results.Json(People.Of(s).Select(p => new { id = p.Id, name = p.Name, jf = p.JfId })) : Results.Unauthorized());

        app.MapPost("/api/invites", async (HttpContext ctx, SessionStore store, JellyfinClient jf, InviteBody b) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (b.Kind is not ("jam" or "station") || b.What is not { Length: > 0 and <= 80 } || b.Name is not { Length: > 0 and <= 120 }) return Results.BadRequest();
            if (People.Of(s).FirstOrDefault(p => p.Id == b.To) is not { } to) return Results.NotFound();
            book.Send(s.Id, s.DisplayName is { Length: > 0 } n ? n : "Someone", to.Id, b.Kind, b.What, b.Name, Now());
            return Results.Json(new { sent = to.Name });
        });

        // Together (2h0): every invite waiting, and "Not now" (it stays here, it only stops being a notice)
        app.MapGet("/api/invites", async (HttpContext ctx, SessionStore store, JellyfinClient jf) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? Results.Json(new { invites = book.For(s.Id, Now()).Select(Shape), on = OnNow.Of(s.Id, Now()) is { } o ? new { kind = o.Kind, what = o.What, name = o.Name } : null }) : Results.Unauthorized());
        app.MapPost("/api/invites/{id}/seen", async (HttpContext ctx, string id, SessionStore store, JellyfinClient jf) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? (book.Seen(s.Id, id) ? Results.NoContent() : Results.NotFound()) : Results.Unauthorized());

        app.MapPost("/api/invites/{id}/dismiss", async (HttpContext ctx, string id, SessionStore store, JellyfinClient jf) =>
            await ApiEndpoints.CallerAsync(ctx, store, jf) is { } s ? (book.Dismiss(s.Id, id) ? Results.NoContent() : Results.NotFound()) : Results.Unauthorized());

        // the open line: answered at once when the newest invite is not [seen], else held until one arrives (up to 25 s)
        app.MapGet("/api/invites/wait", async (HttpContext ctx, string? seen, int? hold, SessionStore store, JellyfinClient jf) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            ctx.Response.Headers.CacheControl = "no-store";
            var list = await book.WaitAsync(s.Id, seen ?? "", Now, Hold(hold), ctx.RequestAborted);
            return Results.Json(new { invites = list.Select(Shape) });
        });
    }

    /// <summary>How long a line is held when nobody invites: 25 s, or what the phone asks for in the pocket (each new one wakes its radio), never so long that a
    /// proxy in between (100 s at Cloudflare) cuts it (3y8, 23 Dec).</summary>
    public static TimeSpan Hold(int? asked) => TimeSpan.FromSeconds(Math.Clamp(asked ?? 25, 5, 80));
}
