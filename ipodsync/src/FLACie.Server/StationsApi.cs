using System.Collections.Concurrent;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// FLACie's own live stations for the phone app (owner, 16 Dec, queue 1v1 and 1w2): the same stations, people and votes as the web, in the same place.
/// The phone says "still here" with a beat that waits for news: it is answered at once when a vote or a skip happens, else after a few seconds.
/// </summary>
public static class StationsApi
{
    // a private copy per phone, kept while it is used
    static readonly ConcurrentDictionary<string, (LiveStation Station, long Used)> privates = new();
    const int HoldMs = 8_000;

    public static void Map(WebApplication app)
    {
        app.MapGet("/api/stations", async (HttpContext ctx, SessionStore store, JellyfinClient jf) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var (server, now) = (StationPlayer.ServerOf(s), StationPlayer.Clock());
            return Results.Json(StationPlayer.Stations.All(server, s.Library).Select(d => (D: d, N: StationPlayer.Stations.Get(server, s.Library, d.Id, now, s.Id)?.Look("", now)))
                .Where(x => x.N is not null).Select(x => new { id = x.D.Id, name = x.D.Name, shelf = x.D.Shelf, look = x.D.Look, title = x.N!.Song.Title, artist = x.N.Song.Artist, listening = x.N.People.Count }));
        });

        // act: beat (join, or still here), look (paused), skip, answer, override, ask (in plain words), leave
        app.MapPost("/api/stations/{id}/{act}", async (HttpContext ctx, string id, string act, string? p, bool? alone, int? turn, long? shown, long? ask, bool? yes, string? words, SessionStore store, JellyfinClient jf) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (p is not { Length: > 0 and <= 40 }) return Results.BadRequest();
            var me = s.Id + ":" + p; var name = s.DisplayName is { Length: > 0 } n ? n : "Someone"; var now = StationPlayer.Clock();
            var shared = StationPlayer.Stations.Get(StationPlayer.ServerOf(s), s.Library, id, now, s.Id);
            LiveStation? st = shared;
            if (alone == true)
            {
                foreach (var old in privates.Where(x => now - x.Value.Used > 6 * 3_600_000L).Select(x => x.Key).ToList()) privates.TryRemove(old, out _);
                st = privates.TryGetValue(me, out var mine) && mine.Station.Def.Id == id ? mine.Station : shared?.PrivateCopy(now);
                if (st is not null) { privates[me] = (st, now); st.Follow(s.Library, now); }
                shared?.Leave(me, now);
            }
            else if (privates.TryRemove(me, out _)) { }
            if (st is null) return Results.NotFound();
            string? say = null; StationNow view; var understood = true;
            switch (act)
            {
                case "beat":
                    view = st.Beat(me, name, now, shown ?? 0);
                    if (alone != true) OnNow.Set(s.Id, "station", st.Def.Id, st.Def.Name, now);   // the DJ's "invite Dad" (2c6)
                    // nothing new for it: held until there is (a vote, a skip, the song's end), so the phone hears at once and asks seldom
                    if (turn == view.Turn && (shown ?? 0) == (view.Ask?.Id ?? 0))
                    {
                        var news = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                        void Moved() => news.TrySetResult();
                        st.Moved += Moved;
                        // looked at once more now that it hears of news: a vote just before that is not missed
                        try { if (st.Look(me, StationPlayer.Clock()) is var l && l.Turn == view.Turn && l.Ask?.Id == view.Ask?.Id) await Task.WhenAny(news.Task, Task.Delay((int)Math.Clamp(view.Song.DurationMs - view.PositionMs + 50, 50, HoldMs), ctx.RequestAborted)); }
                        finally { st.Moved -= Moved; }
                        if (ctx.RequestAborted.IsCancellationRequested) return Results.StatusCode(499);
                        view = st.Look(me, StationPlayer.Clock());
                    }
                    break;
                case "look": st.Leave(me, now); view = st.Look(me, now); break;
                case "skip": view = st.Skip(me, name, now); break;
                case "answer": view = st.Answer(me, ask ?? 0, yes == true, now); break;
                case "override": view = st.Override(me, ask ?? 0, now); break;
                case "leave": st.Leave(me, now); privates.TryRemove(me, out _); OnNow.Clear(s.Id, "station", st.Def.Id); return Results.NoContent();
                case "ask":
                    if (StationAsks.Read(words) is not null || DjControls.Read(words) is not null || StationWords.Read(words ?? "", s.Library.Songs) is not { } wish) { say = "Try “skip”, “more 80s”, “no more” and an artist, or “add” and a song."; understood = false; view = st.Look(me, now); break; }
                    if (wish.Sorry is { } sorry) { say = sorry; view = st.Look(me, now); break; }
                    view = wish.Skip ? st.Skip(me, name, now) : st.Change(me, name, wish.What, wish.Change!, now);
                    say = view.Ask is null ? wish.Skip ? "Skipped." : wish.What + ". Done, from the next song on." : "I've asked the others.";
                    break;
                default: return Results.NotFound();
            }
            return Results.Json(View(view, st.Def, me, say, understood, act != "look"));
        });
    }

    static object Song(Track t) => new { id = t.JellyfinId, title = t.Title, artist = t.Artist, album = t.Album, durationMs = t.DurationMs };

    static object View(StationNow n, StationDef def, string me, string? say, bool understood, bool listening)
    {
        // the presenter's words over the next song, with their clip, once this one is near its end (made once, for everyone)
        object? line = null;
        if (listening && n.Next.Count > 0 && n.Song.DurationMs - n.PositionMs < 45_000 && StationTalk.Over(def, n.Song, n.Next[0]) is { } text && AppHost.DjLine?.Invoke(text) is { } clip)
            line = new { id = n.Next[0].JellyfinId, text, clip };
        return new
        {
            id = n.Id, name = n.Name, look = n.Look, alone = n.Private, turn = n.Turn, positionMs = n.PositionMs, song = Song(n.Song), next = n.Next.Select(Song), people = n.People, say, understood, line,
            ask = n.Ask is { } a ? new { id = a.Id, kind = a.Kind, what = a.What, mine = a.ById == me, by = a.ByName, yes = a.Yes, needed = a.Needed, waiting = a.Waiting, overrideIn = a.OverrideInS } : null,
        };
    }
}
