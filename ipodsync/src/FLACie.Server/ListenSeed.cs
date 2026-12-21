using FLACie.Core;
using Microsoft.AspNetCore.Http;

namespace FLACie.Server;

/// <summary>
/// What a new account's listening log starts from, so recommendations are not empty on the first day: the plays it already has
/// on record and the songs it has hearted. Jellyfin's play counts are not written here: they reach the engine as their own input, and
/// written as plays too they would count twice.
/// </summary>
public static class ListenSeed
{
    public static IReadOnlyList<ListenEvent> From(IReadOnlyList<PlayedEntry> history, IReadOnlyList<PlaylistEntry> favourites, Library lib)
    {
        var res = new List<ListenEvent>();
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        foreach (var h in history)
        {
            var len = lib.Resolve(h.Path, h.Title, h.Artist) is { } t ? t.DurationMs / 1000.0 : 0;
            // the history only says a song was started; a song that was skipped at once is not told apart, so it counts as heard
            res.Add(new ListenEvent($"seed:h:{h.At}:{h.Path}", ListenKind.Play, h.At, h.Path, h.Title, h.Artist, len, len, "history"));
        }
        foreach (var f in favourites)
            res.Add(new ListenEvent("seed:f:" + f.Path, ListenKind.Heart, now, f.Path, f.Title, f.Artist));
        return res;
    }
}

/// <summary>The body of POST /api/listen, kept apart from the web plumbing.</summary>
public static class ListenApi
{
    /// <summary>Keeps the events for that account; the first call starts its log, even with no events (<see cref="ListenLogStore.Start"/>).</summary>
    public static IResult Accept(ListenLogStore store, UserSession? s, IReadOnlyList<ListenEvent> events)
    {
        if (s is null) return Results.Unauthorized();
        // "seed:" and "day:" ids are the server's own (the first-day seed and folded old plays); a client cannot send them
        events = events.Where(e => e.Id is not null && !e.Id.StartsWith("seed:") && !e.Id.StartsWith("day:")).ToList();
        return Results.Ok(new { kept = store.Append(s, events) });
    }
}
