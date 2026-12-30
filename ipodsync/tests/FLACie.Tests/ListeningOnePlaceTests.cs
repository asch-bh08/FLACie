using FLACie.Core;
using FLACie.Server;
using FLACie.Server.Alexa;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// 3w8 (owner, 21 Dec: "…"): every way of playing ends up in the account's one listening log,
/// whichever device comes first, and a play is counted once however many places noted it.
/// </summary>
public class ListeningOnePlaceTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "flacie-oneplace-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { RetroHost.Listen = null; try { Directory.Delete(dir, true); } catch (Exception) { } }

    static readonly DateTime Now = new(2026, 12, 21, 12, 0, 0, DateTimeKind.Utc);
    static long Ago(double days) => new DateTimeOffset(Now.AddDays(-days)).ToUnixTimeMilliseconds();
    static Track Song(string title, string artist) => new($"jf:{title}", title, artist, "Album " + title, artist, 1, 1, 200_000, 2001, null, 0, TrackSource.Jellyfin, JellyfinId: "id-" + title, Genre: "Pop");
    static ListenEvent Play(Track t, double heard, double days, string? surface = "phone") =>
        new(Guid.NewGuid().ToString("N"), ListenKind.Play, Ago(days), t.Path, t.Title, t.Artist, heard, 200, null, surface);

    sealed class FakeJs : IJSRuntime
    {
        public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => ValueTask.FromResult(default(T)!);
        public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => InvokeAsync<T>(identifier, args);
    }

    /// <summary>An account that has played and hearted songs, whose log has not been started.</summary>
    UserSession Person(out Track played, out Track hearted)
    {
        played = Song("Old Play", "Ann"); hearted = Song("Loved", "Bea");
        var s = new UserSession("local", null, null) { Id = "me" };
        s.AddDownloaded([played, hearted]);
        s.RecordPlay(played); s.ToggleFavorite(hearted);
        return s;
    }

    [Theory, InlineData("alexa"), InlineData("import"), InlineData("web"), InlineData("nothing yet")]
    public void Whichever_device_comes_first_the_log_starts_from_the_old_plays_and_hearts(string first)
    {
        var log = new ListenLogStore(new DataPaths(dir)); var me = Person(out var played, out var hearted);
        if (first == "alexa") log.Append(me, [Play(played, 200, 0, AlexaAskBrain.Surface)]);
        else if (first == "import") Assert.Equal(1, TasteImportHost.Run(log, me, "StreamingHistory_music_0.json", """[{"endTime":"2026-03-01 18:22","artistName":"Ann","trackName":"Old Play","msPlayed":150000}]"""u8.ToArray()).Added);
        else if (first == "web") ListenApi.Accept(log, me, [Play(played, 200, 0, "web")]);
        else ListenApi.Accept(log, me, []);
        Assert.Contains(log.Read(me), e => e.Kind == ListenKind.Heart && e.Path == hearted.Path);
        Assert.Contains(log.Read(me), e => e.Kind == ListenKind.Play && e.Path == played.Path && e.Id.StartsWith("seed:"));
        // and only once, whatever comes next
        var n = log.Read(me).Count;
        log.Append(me, [Play(hearted, 200, 0)]);
        Assert.Equal(n + 1, log.Read(me).Count);
    }

    [Fact]
    public void Starting_during_a_private_session_still_keeps_what_was_played_before_it()
    {
        var log = new ListenLogStore(new DataPaths(dir)); var me = Person(out var played, out var hearted);
        me.GoPrivate(true);
        log.Append(me, [Play(hearted, 200, 0)]);
        Assert.Single(log.Read(me), e => e.Kind == ListenKind.Play && e.Path == played.Path);
        Assert.DoesNotContain(log.Read(me), e => e.Kind == ListenKind.Play && e.Path == hearted.Path);
    }

    [Fact]
    public async Task Closing_the_tab_keeps_the_song_that_was_playing()
    {
        var events = new List<ListenEvent>(); RetroHost.Listen = (_, e) => events.Add(e);
        var a = Song("A", "One"); var lib = new Library([a]);
        var p = new PlayerState(new FakeJs()); p.SetLibrary(() => lib); p.SetPlanner(new UserSession("local", null, null) { Id = "me" }, null!);
        await p.Play([a], 0);
        for (var s = 1; s <= 45; s++) p.OnTime(s, 200);   // (a few seconds and then closed is neither a play nor a skip: 5a0)
        await p.DisposeAsync();
        Assert.Equal((a.Path, 45.0), (Assert.Single(events).Path, events[0].Heard));
    }

    [Fact]
    public async Task A_heart_asked_of_the_web_DJ_reaches_the_log_once_and_so_does_taking_it_back()
    {
        var events = new List<ListenEvent>(); RetroHost.Listen = (_, e) => events.Add(e);
        var a = Song("A", "One"); var me = new UserSession("local", null, null) { Id = "me" }; me.AddDownloaded([a]);
        var p = new PlayerState(new FakeJs()); p.SetLibrary(() => me.Library); p.SetPlanner(me, null!);
        var ask = RetroHost.DjAsk;
        try
        {
            foreach (var what in new[] { DjAskDo.Favourite, DjAskDo.Favourite, DjAskDo.Unfavourite })
            {
                RetroHost.DjAsk = (_, _, _, _, _, _) => Task.FromResult(new DjAskAnswer(what, "", [a.Path]));
                await p.AskDjAsync("like this");
            }
        }
        finally { RetroHost.DjAsk = ask; }
        Assert.Equal([ListenKind.Heart, ListenKind.Unheart], events.Select(e => e.Kind));
        Assert.All(events, e => Assert.Equal(a.Path, e.Path));
    }

    // ---- the taste ----

    static TasteProfile Taste(Library lib, IReadOnlyList<ListenEvent> events, IReadOnlyList<JfPlay>? jf = null, IReadOnlyList<PlaylistEntry>? favs = null) =>
        HomeBuilder.Taste(lib, [], favs ?? [], [], Now, jf, null, events);

    [Fact]
    public void Jellyfins_count_of_our_own_plays_is_not_a_second_play()
    {
        // FLACie tells Jellyfin about every song it starts, so a song skipped ten times has ten plays there
        var skipped = Song("Skipped", "One"); var loved = Song("Loved", "Two"); var lib = new Library([skipped, loved]);
        var events = Enumerable.Range(1, 10).Select(i => Play(skipped, 5, i)).Append(Play(loved, 200, 1)).ToList();
        var alone = Taste(lib, events);
        var withJf = Taste(lib, events, [new JfPlay(skipped.JellyfinId!, 10, Ago(1), false), new JfPlay(loved.JellyfinId!, 1, Ago(1), false)]);
        Assert.Equal(alone.Known(skipped), withJf.Known(skipped), 6);
        Assert.Equal(alone.Known(loved), withJf.Known(loved), 6);
    }

    [Fact]
    public void Plays_in_another_Jellyfin_app_and_before_the_log_still_count()
    {
        var a = Song("A", "One"); var lib = new Library([a]);
        ListenEvent[] once = [Play(a, 200, 1)];
        Assert.True(Taste(lib, once, [new JfPlay(a.JellyfinId!, 12, Ago(1), false)]).Known(a) > Taste(lib, once).Known(a) + 2);
        // Alexa's plays and an imported history never reach Jellyfin, so they take nothing off its count
        var elsewhere = Enumerable.Range(1, 5).Select(i => Play(a, 200, i, i % 2 == 0 ? "alexa" : "import")).ToList();
        Assert.True(Taste(lib, elsewhere, [new JfPlay(a.JellyfinId!, 5, Ago(1), false)]).Known(a) > Taste(lib, elsewhere).Known(a) + 2);
    }

    [Fact]
    public void A_heart_the_log_never_heard_of_still_counts_and_one_taken_back_stays_back()
    {
        var a = Song("A", "One"); var b = Song("B", "Two"); var c = Song("C", "Three"); var lib = new Library([a, b, c]);
        ListenEvent Did(ListenKind k, Track t, double days) => new(Guid.NewGuid().ToString("N"), k, Ago(days), t.Path, t.Title, t.Artist);
        var taste = Taste(lib, [Did(ListenKind.Heart, b, 5), Did(ListenKind.Heart, c, 5), Did(ListenKind.Unheart, c, 4)],
            favs: [new(a.Path, a.Title, a.Artist), new(b.Path, b.Title, b.Artist), new(c.Path, c.Title, c.Artist)]);
        Assert.True(taste.Likes(a)); Assert.True(taste.Likes(b)); Assert.False(taste.Likes(c));
        Assert.Equal(taste.Known(b), taste.Known(a), 6);   // counted once, not once for the heart and once for the list
    }
}
