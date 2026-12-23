using System.Diagnostics;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>
/// 3y8, 23 Dec: what pages ask of an account that has been used for years (30,000 songs, 500 favourites, 500 ratings, 60 playlists of 150 songs). The limits are
/// many times what it takes now, so a busy machine passes, and far below what it took before.
/// </summary>
public class BigAccountSpeedTests(ITestOutputHelper output)
{
    static readonly Library Lib = new(BigLibraryBench.Tracks(30_000));

    static JsonObject Entry(Track t, long at) => new() { ["p"] = t.Path, ["t"] = t.Title, ["a"] = t.Artist, ["w"] = at };
    internal static UserSession Used()
    {
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "tok"), null) { Id = "me" };
        Track T(int i) => Lib.All[i * 31 % Lib.All.Count];
        s.Profile["favorites"] = new JsonArray(Enumerable.Range(0, 500).Select(i => (JsonNode)Entry(T(i), 1000 - i)).ToArray());
        s.Profile["ratings"] = new JsonArray(Enumerable.Range(300, 500).Select(i => { var e = Entry(T(i), i); e["r"] = i % 5 + 1; return (JsonNode)e; }).ToArray());
        s.Profile["playlists"] = new JsonArray(Enumerable.Range(0, 60).Select(p => (JsonNode)new JsonObject
        {
            ["id"] = $"p{p}", ["n"] = $"List {p}", ["m"] = 1L, ["tracks"] = new JsonArray(Enumerable.Range(0, 150).Select(i => (JsonNode)Entry(T(p * 150 + i), 1)).ToArray()),
        }).ToArray());
        return s;
    }

    long Best(string what, Action a, int rounds = 3)
    {
        var best = long.MaxValue;
        for (var i = 0; i < rounds; i++) { var sw = Stopwatch.StartNew(); a(); best = Math.Min(best, sw.ElapsedMilliseconds); }
        output.WriteLine($"{what}: {best} ms"); return best;
    }

    [Fact]
    public void A_search_does_not_go_through_every_rating_for_every_song()
    {
        var s = Used(); Lib.Search("love");
        var ms = Best("search, with the person's own songs first", () => Lib.Search("love", s.SearchBoost()), 2);
        Assert.True(ms < 1500, $"{ms} ms");
    }

    [Fact]
    public void The_hearts_of_a_page_of_songs_are_known_at_once()
    {
        var s = Used();
        var ms = Best("the hearts and stars of 300 songs", () => { foreach (var t in Lib.Songs.Take(300)) { s.IsFavorite(t); s.Rating(t); } });
        Assert.True(ms < 100, $"{ms} ms");
    }

    [Fact]
    public void Hearts_and_stars_follow_every_change_by_path_and_by_name()
    {
        var s = Used(); var t = Lib.Songs[7]; var copy = t with { Path = "/elsewhere/a copy.mp3" };
        Assert.False(s.IsFavorite(t)); Assert.Equal(0, s.Rating(t));
        s.ToggleFavorite(t); s.SetRating(t, 4);
        Assert.True(s.IsFavorite(t)); Assert.True(s.IsFavorite(copy)); Assert.Equal(4, s.Rating(copy)); Assert.Equal(40, s.SearchBoost()(copy));
        s.SetRating(copy, 2); Assert.Equal(2, s.Rating(t));   // the same number of ratings as before
        s.SetRating(t, 0); Assert.Equal(0, s.Rating(copy));
        var was = s.ClearFavorites(); Assert.False(s.IsFavorite(t));
        s.RestoreFavorites(was); Assert.True(s.IsFavorite(copy));
        s.ToggleFavorite(copy); Assert.False(s.IsFavorite(t));
        // two entries for one song (two devices): the first in the list is the one meant, whether it is found by its path or by its name
        s.Profile["ratings"] = new JsonArray(new JsonObject { ["p"] = "/x", ["t"] = t.Title, ["a"] = t.Artist, ["r"] = 5 }, new JsonObject { ["p"] = t.Path, ["t"] = "Another", ["a"] = "One", ["r"] = 1 });
        Assert.Equal(5, s.Rating(t));
    }

    [Fact]
    public async Task A_page_can_read_the_hearts_while_another_changes_them()
    {
        var s = Used(); var songs = Lib.Songs.Take(400).ToList();
        var change = Task.Run(() => { foreach (var t in songs) { s.ToggleFavorite(t); s.SetRating(t, 5); } });
        while (!change.IsCompleted) { _ = s.Favorites.Count; _ = s.Rated.Count; s.IsFavorite(songs[0]); }
        await change;
        Assert.All(songs, t => Assert.Equal(5, s.Rating(t)));
    }

    [Fact]
    public void Picks_from_a_big_library_come_quickly()
    {
        var s = Used(); var now = DateTime.UtcNow;
        var history = Enumerable.Range(0, 200).Select(i => Lib.All[i * 31]).Select((t, i) => new PlayedEntry(t.Path, t.Title, t.Artist, DateTimeOffset.UtcNow.AddHours(-i).ToUnixTimeMilliseconds())).ToList();
        var favs = s.Favorites; var lists = s.Playlists;
        var taste = HomeBuilder.Taste(Lib, history, favs, lists, now, null, null, null);
        Best("the playlists read", () => _ = s.Playlists);
        Best("the taste worked out", () => HomeBuilder.Taste(Lib, history, favs, lists, now, null, null, null));
        Best("ten songs to play next", () => Engine.Next(Lib, taste, _ => null, [Lib.Songs[40]], [], now, new EngineOptions(Take: 10, Seed: 5, NewShare: 0.2)));
        var ms = Best("sixty songs for Home", () => Engine.Next(Lib, taste, _ => null, [], [], now, new EngineOptions(Take: 60, NewShare: 0.5, Seed: 5, RecentHours: 1)));
        Best("Home's shelves", () => HomeBuilder.Build(Lib, history, favs, lists, now));
        Assert.True(ms < 1500, $"{ms} ms");
    }
}
