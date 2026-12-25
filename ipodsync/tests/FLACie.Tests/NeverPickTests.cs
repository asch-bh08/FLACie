using System.Net;
using System.Text;
using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>3v1: "Never pick this song" holds wherever something is chosen for a person, not only in the engine's own picks; a later heart takes it back.</summary>
public class NeverPickTests : IDisposable
{
    public void Dispose() { RetroHost.ListenLog = null; }
    static readonly DateTime Now = new(2026, 12, 22, 12, 0, 0, DateTimeKind.Utc);
    static long Ago(double days) => new DateTimeOffset(Now.AddDays(-days)).ToUnixTimeMilliseconds();
    static Track T(int n) => new($"/m/{n}.flac", $"Song {n}", "Artist " + n % 12, "Album " + n / 2, "Artist " + n % 12, 1, 1, 200_000, 1995, "a" + n, 0, TrackSource.Jellyfin, Genre: "Rock");
    static readonly Library Lib = new(Enumerable.Range(0, 36).Select(T).ToList());
    static ListenEvent Did(ListenKind k, Track t, double days, double heard = 0) => new($"{k}{t.Path}{days}", k, Ago(days), t.Path, t.Title, t.Artist, heard, heard);

    [Fact]
    public void A_later_heart_takes_it_back_and_a_never_after_a_heart_stands()
    {
        var (a, b) = (T(1), T(2));
        ListenEvent[] log = [Did(ListenKind.ThumbDown, a, 3), Did(ListenKind.Heart, a, 1), Did(ListenKind.Heart, b, 3), Did(ListenKind.ThumbDown, b, 1)];
        Assert.Equal([Matching.MatchKey(b)], NeverPick.Of(log));
        var taste = new TasteProfile(Lib, [], [], [], Now, events: log);
        Assert.False(taste.Disliked(a)); Assert.True(taste.Disliked(b));
        Assert.Empty(NeverPick.Of(null));
    }

    [Fact]
    public void No_shelf_mood_or_mix_that_chooses_has_it_and_Listen_again_still_does()
    {
        // half the library is never to be picked, all of it was played
        var never = Lib.Songs.Where((_, i) => i % 2 == 0).ToList();
        var log = Lib.Songs.SelectMany((t, i) => new[] { Did(ListenKind.Play, t, 2 + i * .1, 200), Did(ListenKind.Play, t, 4 + i * .1, 200) }).Concat(never.Select(t => Did(ListenKind.ThumbDown, t, 1))).ToArray();
        for (var h = 0; h < 24; h++)   // the Daily Mix goes round by the hour
            foreach (var s in HomeBuilder.Build(Lib, [], [], [], Now.AddHours(h), events: log).Where(s => s.Id != "listen-again"))
                Assert.True(!s.Tracks.Any(never.Contains), s.Id + " has a song that was never to be picked");
        Assert.Contains(HomeBuilder.Build(Lib, [], [], [], Now, events: log).Single(s => s.Id == "listen-again").Tracks, never.Contains);
        foreach (var m in HomeBuilder.MoodsAvailable(Lib)) Assert.DoesNotContain(HomeBuilder.MoodTracks(Lib, m, Now, events: log), never.Contains);

        var list = Lib.Songs.Take(3).ToList();
        Assert.Contains(PlaylistRecs.Pick(Lib, list, null, 20), never.Contains);
        Assert.DoesNotContain(PlaylistRecs.Pick(Lib, list, null, 20, never: NeverPick.Of(log)), never.Contains);

        var me = new UserSession("local", null, null) { Id = "np" };
        var plain = ForYouMixes.For(me, Lib, Now); var mixes = ForYouMixes.For(me, Lib, Now, log);
        Assert.NotEmpty(mixes);
        Assert.All(mixes, m => Assert.DoesNotContain(m.Tracks, never.Contains));
        // and another song takes its place (4j9): a mix is as long as what is left allows, not the old one with holes in it
        foreach (var m in mixes) if (plain.FirstOrDefault(p => p.Id == m.Id) is { } p) Assert.True(m.Tracks.Count >= p.Tracks.Count(t => !never.Contains(t)), $"{m.Id}: {m.Tracks.Count}");
        Assert.Equal(18, mixes.Single(m => m.Id == "genre:rock").Tracks.Count);
    }

    sealed class Js : IJSRuntime
    {
        public ValueTask<TV> InvokeAsync<TV>(string identifier, object?[]? args) => ValueTask.FromResult(default(TV)!);
        public ValueTask<TV> InvokeAsync<TV>(string identifier, CancellationToken ct, object?[]? args) => ValueTask.FromResult(default(TV)!);
    }
    sealed class Planner(List<CatalogSong> related) : IAutoplayPlanner
    {
        public readonly List<CatalogSong> Wanted = [];
        public readonly TaskCompletionSource Asked = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task<List<CatalogSong>> RelatedAsync(Track seed, CancellationToken ct = default) => Task.FromResult(related);
        public IReadOnlyList<CatalogSong> Fetching(UserSession s, IEnumerable<CatalogSong> suggested) => [];
        public void Prefetch(UserSession s, IEnumerable<CatalogSong> wanted, int max, Action onEach) { Wanted.AddRange(wanted); Asked.TrySetResult(); }
    }

    [Fact]
    public async Task Autoplay_neither_plays_nor_fetches_it()
    {
        var lib = new Library(Enumerable.Range(0, 6).Select(T).ToList());
        CatalogSong Web(string title) => new("Someone", title, "", null, 200_000, 1, 1);
        ListenEvent[] log = [Did(ListenKind.ThumbDown, T(3), 1), new("w", ListenKind.ThumbDown, Ago(1), "cloud:x", "Not This", "Someone")];
        RetroHost.ListenLog = _ => log;
        var planner = new Planner([Web("Not This"), Web("This")]);
        var p = new PlayerState(new Js()); p.SetLibrary(() => lib); p.SetPlanner(new UserSession("local", null, null) { Id = "np2" }, planner);
        await p.SetAutoplayAsync(true);
        await p.Play([T(0)], 0);
        await planner.Asked.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(["This"], planner.Wanted.Select(w => w.Title));
        Assert.NotEmpty(p.AutoplayNext); Assert.DoesNotContain(p.AutoplayNext, t => t.Path == T(3).Path);
    }

    /// <summary>The catalogs, one of them out: no answer for one similar artist, and at first none at all.</summary>
    sealed class Web : HttpMessageHandler
    {
        public bool Off; public int Asked;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Interlocked.Increment(ref Asked);
            var u = Uri.UnescapeDataString(r.RequestUri!.ToString());
            if (Off || u.Contains("q=Broken")) throw new HttpRequestException("no answer");
            var who = u.Contains("q=Friend") ? "Friend" : "Lead";
            var json = u.Contains("musicbrainz") ? """{"artists":[{"id":"m1"}]}""" : u.Contains("listenbrainz") ? """[{"name":"Broken"},{"name":"Friend"}]"""
                : $$"""{"data":[{"title":"{{who}} Song","duration":200,"artist":{"name":"{{who}}"},"album":{"title":"A"} } ] }""";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
        }
    }

    [Fact]
    public async Task One_similar_artist_not_answering_leaves_only_that_one_out()
    {
        var songs = await new WebCatalog(new HttpClient(new Web())).RelatedAsync("Lead", "Other");
        Assert.Equal(["Friend", "Lead"], songs.Select(s => s.Artist).Order());
    }
}
