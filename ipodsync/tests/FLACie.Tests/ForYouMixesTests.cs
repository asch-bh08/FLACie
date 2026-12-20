using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// The For You mixes on the web's Home (owner, 19-20 Dec, 3d3: "…"; one app, so the web has them as the phone does). The same rules
/// as the phone's Recommender.mixes, shuffled with Java's random numbers, so the same library and listening give the same mixes on both.
/// </summary>
public class ForYouMixesTests
{
    // a library of 6 artists x 2 albums x 4 songs: two genres, two decades
    static List<Track> Lib()
    {
        var l = new List<Track>();
        for (var a = 0; a < 6; a++) for (var al = 0; al < 2; al++) for (var n = 1; n <= 4; n++)
        {
            var i = l.Count;
            l.Add(new Track($"p{i}", $"Song {i}", $"Artist {a}", $"Album {a}{al}", $"Artist {a}", n, 1, 200_000, a < 3 ? 1995 : 2012, "art" + i, 0, TrackSource.Jellyfin, Genre: a % 2 == 0 ? "rock" : "Electronic"));
        }
        return l;
    }
    static readonly Dictionary<string, int> None = new();

    // ---- the random numbers: java.util.Random's, number for number (values printed by Java 17) ----
    [Fact]
    public void Java_random_gives_javas_numbers()
    {
        var r = new JavaRandom(42);
        Assert.Equal(-1170105035, r.NextInt());
        Assert.Equal(1008396158678580193L, r.NextLong());
        Assert.Equal(4, r.NextInt(10));
        Assert.Equal(4, r.NextInt(16));
        Assert.Equal(525, r.NextInt(1000));
    }

    [Fact]
    public void Shuffling_matches_collections_shuffle()
    {
        Assert.Equal([1, 3, 0, 6, 9, 8, 4, 2, 7, 5], JavaRandom.Shuffled(Enumerable.Range(0, 10), new JavaRandom(20442)));
        // a mix's pick: a random seeded from the day's random, as the phone's pick()
        var d = new JavaRandom(20442); var s1 = d.NextLong();
        Assert.Equal(6247814236568982144L, s1);
        Assert.Equal([4, 1, 7, 9, 2, 5, 0, 10, 6, 3, 11, 8], JavaRandom.Shuffled(Enumerable.Range(0, 12), new JavaRandom(s1)));
    }

    // ---- the mixes, as the phone's ----
    [Fact]
    public void A_tiny_library_has_no_mixes()
        => Assert.Empty(ForYouMixes.Build(Lib().Take(7).ToList(), None, [], [], 20442));

    [Fact]
    public void With_nothing_played_there_is_discover_then_genres_then_decades()
    {
        var m = ForYouMixes.Build(Lib(), None, [], [], 20442);
        Assert.Equal(["discover", "genre:rock", "genre:electronic", "decade:1990", "decade:2010"], m.Select(x => x.Id));
        Assert.Equal("Electronic Mix", m[2].Title);
        Assert.Equal("24 songs", m[2].Subtitle);
        Assert.Equal("1990s", m[3].Title);
        // Discover: at most two songs an artist, never the same artist twice running
        var d = m[0].Tracks;
        Assert.True(d.Count >= 5);
        Assert.All(d.GroupBy(t => t.Artist), g => Assert.True(g.Count() <= 2));
        for (var i = 1; i < d.Count; i++) Assert.NotEqual(d[i - 1].Artist, d[i].Artist);
    }

    [Fact]
    public void Plays_make_a_daily_mix_on_repeat_and_rediscover()
    {
        var lib = Lib();
        var plays = new Dictionary<string, int> { ["p0"] = 5, ["p1"] = 3, ["p2"] = 2, ["p9"] = 2 };
        var m = ForYouMixes.Build(lib, plays, ["p20"], ["p0"], 20442);
        var ids = m.Select(x => x.Id).ToList();
        Assert.Equal("daily0", ids[0]);
        Assert.Equal("Daily Mix 1", m[0].Title);
        Assert.Equal("Artist 0 and similar", m[0].Subtitle);
        Assert.Contains("repeat", ids); Assert.Contains("rediscover", ids); Assert.Contains("suggested", ids);
        // On Repeat: most played first
        Assert.Equal(["p0", "p1"], m.First(x => x.Id == "repeat").Tracks.Take(2).Select(t => t.Path));
        // Rediscover leaves out what was played lately
        Assert.DoesNotContain(m.First(x => x.Id == "rediscover").Tracks, t => t.Path == "p0");
        // Discover: nothing played or liked
        Assert.DoesNotContain(m.First(x => x.Id == "discover").Tracks, t => plays.ContainsKey(t.Path) || t.Path == "p20");
    }

    [Fact]
    public void The_same_day_gives_the_same_mixes_and_the_next_day_new_ones()
    {
        var a = ForYouMixes.Build(Lib(), None, [], [], 20442).First(x => x.Id == "genre:rock").Tracks.Select(t => t.Path).ToList();
        var b = ForYouMixes.Build(Lib(), None, [], [], 20442).First(x => x.Id == "genre:rock").Tracks.Select(t => t.Path).ToList();
        var c = ForYouMixes.Build(Lib(), None, [], [], 20443).First(x => x.Id == "genre:rock").Tracks.Select(t => t.Path).ToList();
        Assert.Equal(a, b);
        Assert.NotEqual(a, c);
    }

    [Fact]
    public void Audiobooks_and_podcasts_are_not_in_the_mixes()
    {
        var lib = Lib().Concat(Enumerable.Range(0, 10).Select(i => new Track($"b{i}", $"Chapter {i}", "Narrator", "Book", "Narrator", i, 1, 900_000, 2001, null, 0, TrackSource.Jellyfin, Genre: "Audiobook"))).ToList();
        Assert.DoesNotContain(ForYouMixes.Build(lib, None, [], [], 20442).SelectMany(m => m.Tracks), t => t.Genre == "Audiobook");
    }

    [Fact]
    public void The_day_is_the_phones_day_number()
        => Assert.Equal(20442L, ForYouMixes.Day(new DateTime(2025, 12, 20, 13, 0, 0, DateTimeKind.Utc)));
}
