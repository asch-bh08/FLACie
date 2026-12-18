using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>
/// The owner's own conversations (17 Dec, queue 1r2 / 2c4 / 2c7), turn by turn on one engine, so what the DJ heard before carries over.
/// </summary>
public class DjOwnerExamplesTests(ITestOutputHelper log)
{
    static DjAskUnderstandTests.User Library()
    {
        var u = new DjAskUnderstandTests.User();
        for (var i = 0; i < 40; i++) u.Library.Add(DjAskUnderstandTests.T($"Song {i:00}", $"Artist {i % 8}"));
        for (var i = 0; i < 16; i++) u.Library.Add(new Track($"/p/country/Road {i}", $"Road {i}", "Country Star", "Dirt Roads", "Country Star", 1, 1, 200000, 2015, null, 1, TrackSource.Jellyfin, JellyfinId: Guid.NewGuid().ToString("N"), Genre: "Country"));
        u.Hearts.AddRange(u.Library.Take(6));
        u.Top.AddRange(u.Library.Skip(4).Take(20));
        u.Often.AddRange(u.Library.Skip(10).Take(15));
        return u;
    }

    void Show(string said, DjAskAnswer a) =>
        log.WriteLine($"> {said}\n  say: {a.Say}\n  " + string.Join("\n  ", a.AllSteps.Select(s => $"{s.Do} title={s.Title} pl={s.Playlist} n={s.Paths?.Count} shuffle={s.Shuffle} say={s.Say}")));

    static DjAskStep? Step(DjAskAnswer a, DjAskDo d) => a.AllSteps.FirstOrDefault(s => s.Do == d);

    // "create a palyist for all my favs ( So not exclusively liked songs, but including liked songs and favorites around a normal playlist size) call it best
    // songs. Then shuffle it. And then say it's on that song, and then I say, actually, take this song out, and reshuffle."
    [Theory]
    [InlineData("create a playlist for all my favs call it best songs then shuffle it")]
    [InlineData("make a playlist of all my favourites, call it Best Songs, then shuffle it")]
    [InlineData("create a palyist for all my favs call it best songs. Then shuffle it.")]
    [InlineData("can you make me a playlist called best songs with all my favs and shuffle it")]
    public async Task Example_1_best_songs_then_take_this_one_out_and_reshuffle(string said)
    {
        var u = Library(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, said, null, []); Show(said, a);
        var made = Step(a, DjAskDo.CreatePlaylist);
        Assert.NotNull(made);
        Assert.Equal("Best Songs", made!.Playlist);
        var paths = made.Paths!;
        Assert.All(u.Hearts, h => Assert.Contains(h.Path, paths));                       // every liked song
        Assert.Contains(u.Top[^1].Path, paths);                                          // and the ones played most
        Assert.InRange(paths.Count, 20, 60);                                             // a normal playlist's size
        Assert.True(a.AllSteps.Any(s => s.Do == DjAskDo.Play && s.Shuffle) || Step(a, DjAskDo.Shuffle) is { Shuffle: true }, "shuffled");

        // later, while one of them plays
        var cur = paths[3];
        const string out1 = "actually take this song out and reshuffle";
        var b = await dj.AnswerAsync(u, out1, cur, []); Show(out1, b);
        var rm = Step(b, DjAskDo.RemoveFromPlaylist);
        Assert.NotNull(rm);
        Assert.Equal("Best Songs", rm!.Playlist);
        Assert.Equal([cur], rm.Paths);
        Assert.NotNull(Step(b, DjAskDo.Reshuffle));
    }

    // "create a live radio station full of backroad songs name it whatever you think's good, start playing it in a private session." then when it's on a
    // song, "Add this to my like songs and in the playlist best songs. Also skip this song"
    [Fact]
    public async Task Example_2_a_live_station_it_names_privately_then_like_add_and_skip()
    {
        var u = Library(); var dj = new DjAskEngine();
        u.Lists.Add(new("pl-best", "Best Songs", 3, null, []));
        const string said = "create a live radio station full of backroad songs name it whatever you think's good, start playing it in a private session";
        var a = await dj.AnswerAsync(u, said, null, []); Show(said, a);
        Assert.Equal("live", Step(a, DjAskDo.Station)?.Title);                            // it is joined
        var made = Assert.Single(u.MadeStations);
        Assert.DoesNotContain("whatever", made.Name, StringComparison.OrdinalIgnoreCase);
        Assert.All(made.Songs, t => Assert.StartsWith("/p/country/", t.Path));            // the backroad (country) songs
        Assert.Contains(a.AllSteps, s => s.Do == DjAskDo.Control && s.Title == "private" && s.Playlist == "on");   // a private session: kept out of their listening history

        var cur = made.Songs[0].Path;
        const string then = "Add this to my like songs and in the playlist best songs. Also skip this song";
        var b = await dj.AnswerAsync(u, then, cur, []); Show(then, b);
        Assert.Equal([cur], Step(b, DjAskDo.Favourite)?.Paths);
        var add = Step(b, DjAskDo.AddToPlaylist);
        Assert.Equal("Best Songs", add?.Playlist); Assert.Equal([cur], add?.Paths);
        Assert.NotNull(Step(b, DjAskDo.Next));
    }

    // "or say create a palyist it asked waht sogns or what called or what vieb and i can say non and name it blank"
    [Fact]
    public async Task A_bare_create_a_playlist_asks_what_goes_in_and_what_to_call_it_and_none_is_an_answer()
    {
        var u = Library(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, "create a playlist", null, []);
        Assert.Null(Step(a, DjAskDo.CreatePlaylist));
        Assert.Contains("none", Step(a, DjAskDo.Ask)?.Say ?? "", StringComparison.OrdinalIgnoreCase);
        var b = await dj.AnswerAsync(u, "none", null, []);
        Assert.Null(Step(b, DjAskDo.CreatePlaylist));
        Assert.Contains("call", Step(b, DjAskDo.Ask)?.Say ?? "", StringComparison.OrdinalIgnoreCase);
        var c = await dj.AnswerAsync(u, "none", null, []);
        var made = Step(c, DjAskDo.CreatePlaylist);
        Assert.NotNull(made); Assert.Empty(made!.Paths!); Assert.Equal("New playlist", made.Playlist);

        // with an answer each time
        var d = await dj.AnswerAsync(u, "make a playlist", null, []);
        await dj.AnswerAsync(u, "my liked songs", null, []);
        var e = await dj.AnswerAsync(u, "sunday chill", null, []);
        var m2 = Step(e, DjAskDo.CreatePlaylist);
        Assert.Equal("Sunday Chill", m2?.Playlist); Assert.Equal(u.Hearts.Count, m2?.Paths?.Count);
    }

    [Fact]
    public async Task Probe_the_owners_sentences()
    {
        var u = Library(); var dj = new DjAskEngine();
        var cur = u.Library[5].Path;
        foreach (var said in new[] {
            "create a playlist for all my favs call it best songs then shuffle it",
            "actually take this song out and reshuffle",
            "create a live radio station full of backroad songs name it whatever you think's good, start playing it in a private session",
            "add this to my liked songs and in the playlist best songs. also skip this song",
            "create a playlist",
            "invite dan to this station" })
            Show(said, await dj.AnswerAsync(u, said, cur, []));
    }
}
