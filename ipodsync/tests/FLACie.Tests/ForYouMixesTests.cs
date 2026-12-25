using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// The For You mixes (3d3; the rules made anew in 4j9, 24 Dec): one version of a song, a few songs an artist, a full length of music that goes together.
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

    // ---- the mixes ----
    [Fact]
    public void A_tiny_library_has_no_mixes()
        => Assert.Empty(ForYouMixes.Build(Lib().Take(7).ToList(), None, [], [], 20442));

    [Fact]
    public void With_nothing_played_there_is_discover_then_genres_then_decades()
    {
        var m = ForYouMixes.Build(Lib(), None, [], [], 20442);
        Assert.Equal(["discover", "genre:electronic", "genre:rock", "decade:1990", "decade:2010"], m.Select(x => x.Id));
        Assert.Equal("Electronic Mix", m[1].Title);   // (as many songs of each: by name, so the order the library comes in changes nothing)
        Assert.Equal("12 songs", m[1].Subtitle);   // (24 there, by three artists: four each at most)
        Assert.Equal("1990s", m[3].Title);
        // Discover: a few songs an artist (two, more only when the artists run out: six here), never the same artist twice running
        var d = m[0].Tracks;
        Assert.True(d.Count >= 5);
        Assert.All(d.GroupBy(t => t.Artist), g => Assert.True(g.Count() <= ForYouMixes.MostPerArtist));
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

    // ---- 4j9 ----
    static Track Song(string path, string title, string artist, string genre = "", int year = 0, string? album = null) =>
        new(path, title, artist, album ?? artist + " album", artist, 1, 1, 200_000, year, null, 0, TrackSource.Jellyfin, Genre: genre);
    /// <summary>One artist with 16 files that are 6 songs, and 20 others of the same scene under other tags.</summary>
    static List<Track> OneArtistManyVersions()
    {
        var l = new List<Track>();
        foreach (var n in Enumerable.Range(0, 6)) l.Add(Song($"a{n}", $"Hit {(char)('A' + n)}", "Star", "Eurodance", 1995));
        foreach (var n in Enumerable.Range(0, 10)) l.Add(Song($"r{n}", $"Hit A (Club Mix {n})", "Star", "Eurodance", 1995));
        foreach (var n in Enumerable.Range(0, 20)) foreach (var k in Enumerable.Range(0, 3)) l.Add(Song($"o{n}-{k}", $"Tune {n} {k}", $"Other {n}", n % 2 == 0 ? "Trance" : "House", 1996));
        return l;
    }
    static ForYouMix Daily(List<ForYouMix> m) => m.First(x => x.Id == "daily0");

    [Fact]
    public void A_daily_mix_is_full_length_wide_and_has_one_version_of_a_song()
    {
        var m = Daily(ForYouMixes.Build(OneArtistManyVersions(), new Dictionary<string, int> { ["a0"] = 30, ["r1"] = 9, ["a1"] = 12 }, [], ["a0"], 20442));
        Assert.Equal(ForYouMixes.Length, m.Tracks.Count);
        Assert.True(m.Tracks.Count(t => t.Artist == "Star") <= ForYouMixes.PerLead);
        Assert.Equal(m.Tracks.Count, m.Tracks.Select(Matching.SongKey).Distinct().Count());
        Assert.True(m.Tracks.Select(t => t.Artist).Distinct().Count() >= 12);
        for (var i = 1; i < m.Tracks.Count; i++) Assert.NotEqual(m.Tracks[i - 1].Artist, m.Tracks[i].Artist);
    }

    [Fact]
    public void Of_a_songs_versions_the_one_played_is_taken_else_the_original()
    {
        var lib = OneArtistManyVersions(); lib.Reverse();   // (the remixes come first)
        var all = (IReadOnlyDictionary<string, int> plays) => ForYouMixes.Build(lib, plays, [], [], 20442).Where(m => m.Id != "repeat").SelectMany(m => m.Tracks).Where(t => Matching.SongKey(t) == Matching.SongKey("Hit A", "Star")).Select(t => t.Path).Distinct().ToList();
        Assert.Equal(["r3"], all(new Dictionary<string, int> { ["r3"] = 8 }));
        Assert.Equal(["a0"], all(new Dictionary<string, int> { ["o1-1"] = 8 }));
    }

    [Fact]
    public void No_tag_or_a_rare_one_is_no_dead_end()
    {
        foreach (var tag in new[] { "", "Hyperflip" })
        {
            var lib = OneArtistManyVersions().Select(t => t.Artist == "Star" ? t with { Genre = tag } : t).ToList();
            Assert.Equal(ForYouMixes.Length, Daily(ForYouMixes.Build(lib, new Dictionary<string, int> { ["a0"] = 30 }, [], [], 20442)).Tracks.Count);
        }
    }

    [Fact]
    public void Artists_played_together_or_by_its_listeners_come_before_the_rest()
    {
        var lib = Enumerable.Range(0, 60).SelectMany(n => Enumerable.Range(0, 3).Select(k => Song($"o{n}-{k}", $"Tune {n} {k}", $"Other {n}"))).ToList();
        var plays = new Dictionary<string, int> { ["o0-0"] = 20 };
        var together = Daily(ForYouMixes.Build(lib, plays, [], [], 20442, new(Together: (a, b) => a == "other 0" && b is "other 41" or "other 52" ? 0.9 : 0)));
        Assert.Contains(together.Tracks, t => t.Artist == "Other 41"); Assert.Contains(together.Tracks, t => t.Artist == "Other 52");
        var related = Daily(ForYouMixes.Build(lib, plays, [], [], 20442, new(Related: t => t.Artist == "Other 0" ? [new CatalogSong("Other 33", "Elsewhere", "", null, 200_000, 1, 1)] : [])));
        Assert.Contains(related.Tracks, t => t.Artist == "Other 33");
    }

    [Fact]
    public void Three_daily_mixes_share_no_songs_and_start_from_unlike_artists()
    {
        var lib = new List<Track>();
        foreach (var (g, x) in new[] { ("Techno", 0), ("Jazz", 1), ("Metal", 2) }) foreach (var n in Enumerable.Range(0, 14)) foreach (var k in Enumerable.Range(0, 4)) lib.Add(Song($"{g}{n}-{k}", $"{g} {n} {k}", $"{g} Artist {n}", g, 1980 + 15 * x));
        var plays = new Dictionary<string, int> { ["Techno0-0"] = 50, ["Techno1-0"] = 45, ["Techno2-0"] = 40, ["Jazz0-0"] = 20, ["Metal0-0"] = 10 };
        var daily = ForYouMixes.Build(lib, plays, [], [], 20442).Where(m => m.Id.StartsWith("daily")).ToList();
        Assert.Equal(["Techno Artist 0 and similar", "Jazz Artist 0 and similar", "Metal Artist 0 and similar"], daily.Select(m => m.Subtitle));
        Assert.Equal(daily.Sum(m => m.Tracks.Count), daily.SelectMany(m => m.Tracks).Select(t => t.Path).Distinct().Count());
        Assert.True(daily[1].Tracks.Count(t => t.Genre == "Jazz") >= 20);
    }

    [Fact]
    public void A_mix_named_after_an_artist_has_their_songs_and_only_company_that_is_known()
    {
        // (25 Dec, found by reading the mixes of a made-up library) forty others of the scene, and one song of the artist it was named after
        var lib = Enumerable.Range(0, 41).SelectMany(n => Enumerable.Range(0, 5).Select(k => Song($"d{n}-{k}", $"Beat {n} {k}", $"Raver {n}", "Trance", 1998))).ToList();
        // an artist without a tag, of whom nothing else is known, and forty that have nothing to do with anyone
        lib.AddRange(Enumerable.Range(0, 6).Select(k => Song($"air{k}", $"Mist {k}", "Untagged", "")));
        lib.AddRange(Enumerable.Range(0, 40).Select(n => Song($"c{n}", $"Suite {n}", $"Composer {n}", "Classical", 1985)));
        var plays = new Dictionary<string, int> { ["d0-0"] = 40, ["d1-0"] = 20, ["d2-0"] = 18, ["air0"] = 30 };
        var daily = ForYouMixes.Build(lib, plays, [], [], 20442).Where(m => m.Id.StartsWith("daily")).ToList();
        Assert.Equal(ForYouMixes.PerLead, daily[0].Tracks.Count(t => t.Artist == "Raver 0"));
        Assert.DoesNotContain(daily, m => m.Subtitle.StartsWith("Untagged"));
        Assert.All(daily, m => Assert.DoesNotContain(m.Tracks, t => t.Genre == "Classical"));
    }

    [Fact]
    public void Side_by_side_once_is_not_taste()
    {
        var lib = Enumerable.Range(0, 60).SelectMany(n => Enumerable.Range(0, 3).Select(k => Song($"o{n}-{k}", $"Tune {n} {k}", $"Other {n}", n < 30 ? "Hip-Hop" : ""))).ToList();
        var once = Daily(ForYouMixes.Build(lib, new Dictionary<string, int> { ["o0-0"] = 1, ["o41-0"] = 1 }, [], [], 20442, new(Together: (a, b) => a == "other 0" && b == "other 41" ? 1 / 3.0 : 0)));
        Assert.StartsWith("Other 0", once.Subtitle); Assert.DoesNotContain(once.Tracks, t => t.Artist == "Other 41");
    }

    [Fact]
    public void Genre_mixes_are_the_persons_own_and_a_plain_name_is_its_whole_scene()
    {
        var lib = new List<Track>();
        foreach (var (g, artists) in new[] { ("Rock", 30), ("Pop", 25), ("Jazz", 20), ("Folk", 15), ("Reggae", 14), ("Hip-Hop", 6), ("Rap", 5), ("Grunge", 6) })
            foreach (var n in Enumerable.Range(0, artists)) foreach (var k in Enumerable.Range(0, 3)) lib.Add(Song($"{g}{n}-{k}", $"{g} {n} {k}", $"{g} Artist {n}", g, 1994));
        var mixes = ForYouMixes.Build(lib, new Dictionary<string, int> { ["Hip-Hop0-0"] = 30, ["Rap0-0"] = 12, ["Rap1-0"] = 9, ["Reggae0-0"] = 5 }, [], [], 20442).Where(m => m.Id.StartsWith("genre:")).ToList();
        Assert.Equal(["genre:hip-hop", "genre:reggae"], mixes.Take(2).Select(m => m.Id));
        Assert.DoesNotContain(mixes, m => m.Id == "genre:rap");
        Assert.Contains(mixes[0].Tracks, t => t.Genre == "Rap");
        Assert.Contains(mixes.First(m => m.Id == "genre:rock").Tracks, t => t.Genre == "Grunge");
    }

    [Fact]
    public void A_mix_flows_and_holds_its_share_of_new_songs()
    {
        var lib = new List<Track>();
        foreach (var g in new[] { "Techno", "Metal", "Jazz" }) foreach (var n in Enumerable.Range(0, 8)) foreach (var k in Enumerable.Range(0, 4)) lib.Add(Song($"{g}{n}-{k}", $"{g} {n} {k}", $"{g} Artist {n}", g, 1994));
        var plays = lib.Where((_, i) => i % 4 < 2).ToDictionary(t => t.Path, _ => 3);
        var mixes = ForYouMixes.Build(lib, plays, [], [], 20442, new(NewShare: 0.4));
        var d = mixes.First(m => m.Id == "decade:1990").Tracks; var jumps = Enumerable.Range(1, d.Count - 1).Count(i => d[i].Genre != d[i - 1].Genre);
        Assert.True(jumps <= d.Count / 3, $"{jumps} jumps in {d.Count} songs");
        Assert.Equal(12, mixes.First(m => m.Id == "suggested").Tracks.Count(t => !plays.ContainsKey(t.Path)));
        // recorded in the nineties is not of the nineties
        lib.AddRange(Enumerable.Range(0, 9).Select(n => Song($"v{n}", $"Season {n}", $"Orchestra {n}", "Classical", 1994)));
        Assert.DoesNotContain(ForYouMixes.Build(lib, plays, [], [], 20442).First(m => m.Id == "decade:1990").Tracks, t => t.Genre == "Classical");
    }

    [Fact]
    public void The_order_of_the_library_changes_nothing()
    {
        var lib = OneArtistManyVersions(); var plays = new Dictionary<string, int> { ["a0"] = 30, ["o3-1"] = 4 };
        List<string> All(List<Track> l) => ForYouMixes.Build(l, plays, ["o5-0"], ["a0", "o3-1"], 20442).SelectMany(m => m.Tracks.Select(t => m.Id + t.Path)).ToList();
        var there = All(lib); lib.Reverse(); Assert.Equal(there, All(lib));
    }

    [Fact]
    public void The_noise_is_a_fixed_number()
    {
        // (worked out apart from this code; the phone's twin of the rules is held to the same three)
        Assert.Equal(0.07809102558530867, ForYouMixes.Noise("a|b", 20442, "daily0"), 12);
        Assert.Equal(0.12556746043264866, ForYouMixes.Noise("dreamer|livin joy", 20443, "discover"), 12);
        Assert.Equal(0.8426771515514702, ForYouMixes.Noise("sigur rós", 20500, "genre:rock"), 12);
    }

    [Fact]
    public void A_version_without_brackets_or_under_its_remixer_is_not_a_second_song()
    {
        var lib = OneArtistManyVersions();
        lib.AddRange([Song("x1", "Hit A Extended Mix", "Star", "Eurodance"), Song("x2", "Hit A (Junior Remix)", "Junior", "Eurodance"), Song("x3", "Hit A", "Junior & Star", "Eurodance"), Song("x4", "Hit B", "Quite Another", "Eurodance")]);
        var mixes = ForYouMixes.Build(lib, new Dictionary<string, int> { ["a0"] = 30, ["x2"] = 9, ["x3"] = 4 }, [], [], 20442);
        Assert.All(mixes, m => Assert.True(m.Tracks.Count(t => t.Title.StartsWith("Hit A")) <= 1, m.Id));
        Assert.Contains(mixes.SelectMany(m => m.Tracks), t => t.Path == "x4");   // another artist's own song of that name is its own
        Assert.Equal("Star and similar", Daily(mixes).Subtitle);
    }

    [Fact]
    public void The_phone_makes_the_same_mixes()
    {
        // the phone's test (ForYouMixesTest.kt) has the same library, plays and numbers
        var mixes = ForYouMixes.Build(OneArtistManyVersions(), new Dictionary<string, int> { ["a0"] = 30, ["r1"] = 9, ["o3-1"] = 4, ["o6-0"] = 2 }, ["o5-0"], ["a0", "o3-1"], 20442);
        Assert.Equal(TwinMixes, string.Join("\n", mixes.Select(m => m.Id + ": " + string.Join(" ", m.Tracks.Select(t => t.Path)))));
    }
    const string TwinMixes =
        "daily0: a3 o0-2 o18-0 o14-0 o10-0 o12-0 o8-1 o14-1 o10-2 o6-1 o19-2 o9-1 o3-0 o13-0 o9-2 o15-2 o11-2 o17-1 o3-1 o5-1 o11-1 o5-0 o7-1 o1-0 o4-1 o2-2 o6-0 a5 o16-2 a2" + "\n" +
        "daily1: o19-0 o17-0 o13-1 o19-1 o6-2 o2-1 o14-2 o0-1 o2-0 o8-2 o4-0 o8-0 o16-1 o7-2 o1-1 o15-1 o3-2 o7-0 o13-2 o17-2 o11-0 o9-0 o15-0 o1-2 o5-2 o12-2 o10-1 a4 o18-2 a0" + "\n" +
        "suggested: o11-2 o3-0 o7-1 o3-2 o5-0 o15-1 o13-2 o9-1 o1-2 o17-1 o19-1 o18-0 o16-1 o14-2 o10-2 o0-2 o2-1 o6-0 o18-2 o4-1 o8-2 o12-0 o7-0 o13-0 o15-2 o11-0 o19-2 a2 o9-2 a3" + "\n" +
        "repeat: a0 o3-1 o6-0" + "\n" +
        "discover: o11-2 o9-0 o5-2 o7-0 o13-1 o19-2 o9-1 o15-0 o3-0 o1-2 o12-1 o10-1 o18-1 o12-2 o10-0 o16-0 o14-2 o6-1 o14-0 o8-1 o0-0 o2-2 o4-0 o2-0 o3-2 o1-1 o17-0 a1 o7-1 a3" + "\n" +
        "genre:house: o13-2 o19-2 o3-0 o11-2 o15-2 o1-1 o15-1 o5-2 o19-1 o5-1 o17-1 o1-0 o17-2 o11-0 o9-2 o13-0 o17-0 o3-2 o7-1 o5-0 o13-1 o15-0 o3-1 o7-0 o11-1 o19-0 o9-0 o7-2 o9-1 o1-2" + "\n" +
        "genre:trance: o16-0 o14-0 o4-2 o12-2 o4-1 o2-1 o0-1 o2-2 o6-0 o8-2 o10-2 o6-2 o4-0 o10-0 o16-1 o0-2 o16-2 o14-2 o18-2 o8-0 o18-1 o14-1 o18-0 o0-0 o6-1 o12-0 o8-1 o12-1 o10-1 o2-0" + "\n" +
        "decade:1990: o8-0 o12-0 o10-0 o6-0 o0-1 o14-0 o4-1 o17-2 o3-1 o5-0 o15-0 o19-1 o11-0 o5-1 o15-1 o11-2 o19-2 o9-0 o7-1 o13-2 o7-0 o17-0 o1-0 o2-1 o6-2 o18-1 o10-2 o12-1 o16-2 o18-2 o16-0 o2-2 o4-0 o0-2 o14-1 o13-1 o9-2 a4 o3-0 a0";

    /// <summary>Hard cases together: versions named without brackets, under the remixer, by two artists; a guest in half the credits; no tag, a rare one; one artist
    /// with most of the library. The phone's test (thePhoneMakesTheSameMixesOfAHardLibrary) has the same songs, plays and answer.</summary>
    static List<Track> HardLibrary()
    {
        var l = new List<Track>();
        foreach (var n in Enumerable.Range(0, 24)) l.Add(Song($"s{n}", $"Glow {n}", n % 3 == 0 ? "Star feat. Guest" : "Star", "Hyperflip", 2004));
        foreach (var n in Enumerable.Range(0, 6)) { l.Add(Song($"e{n}", $"Glow {n} Extended Mix", "Star", "Hyperflip", 2004)); l.Add(Song($"m{n}", $"Glow {n} (Junior Remix)", "Junior & Star", "", 2005)); l.Add(Song($"v{n}", $"Glow {n} - Live", "Star", "", 2006)); }
        foreach (var n in Enumerable.Range(0, 12)) foreach (var k in Enumerable.Range(0, 3)) l.Add(Song($"q{n}-{k}", $"Hush {n} {k}", $"Quiet {n}"));
        foreach (var n in Enumerable.Range(0, 14)) foreach (var k in Enumerable.Range(0, 3)) l.Add(Song($"t{n}-{k}", $"Pulse {n} {k}", $"Tekno {n}", n % 2 == 0 ? "Techno" : "House", 1998 + n));
        l.Add(Song("x", "Glow 1", "Somebody Else", "Techno", 2001)); l.Add(Song("blank", "", "Nameless", "Techno", 2001));
        return l;
    }
    static List<ForYouMix> HardMixes() => ForYouMixes.Build(HardLibrary(), new Dictionary<string, int> { ["s0"] = 12, ["e1"] = 20, ["m2"] = 7, ["s9"] = 3, ["t1-0"] = 6, ["t4-1"] = 5, ["q3-0"] = 2 }, ["s5", "t2-2"], ["e1", "s0", "t1-0"], 20446,
        new(Together: (a, b) => a == "star" && b.Length == 7 && b.StartsWith("quiet ") && b[6] < '8' ? 0.9 : 0, NewShare: 0.5));

    [Fact]
    public void The_phone_makes_the_same_mixes_of_a_hard_library() => Assert.Equal(HardTwin, string.Join("\n", HardMixes().Select(m => m.Id + ": " + string.Join(" ", m.Tracks.Select(t => t.Path)))));
    const string HardTwin =
        "daily0: q0-0 q2-2 q3-0 blank t1-0 t0-2 s12 q4-1 q5-0 q1-2 q7-2 m2 s10 q5-1 q6-2 t2-2 t4-1 t13-2 t6-1 t5-0 s9 q6-1 q1-1 q4-0 q0-2 q2-0 q3-2 q9-2 t3-0 q7-0" + "\n" +
        "daily1: t5-2 t3-2 t7-2 t11-2 t10-1 t12-0 t10-0 t8-1 t6-0 t4-0 t0-0 t4-2 t0-1 t8-2 t12-1 t2-0 t1-2 t3-1 t5-1 t7-0 t9-1 t11-1 t13-1 t9-2 t13-0 t1-1 t2-1 x t6-2 s0" + "\n" +
        "daily2: s4 q5-2 t10-2 t7-1 q10-1 q9-0 q10-2 q11-0 q10-0 q8-0 q1-0 q0-1 q11-2 q8-2 q6-0 t12-2 t8-0 t11-0 s6 q7-1 e1 q4-2 q8-1 q9-1 q3-1 q11-1 t9-0 s5 q2-1" + "\n" +
        "suggested: q6-1 t3-2 t7-1 t9-0 t11-2 t6-0 blank x t8-0 t10-1 t4-1 m2 t0-1 t1-2 t5-0 s5 q4-1 q8-1 q3-0 q1-1 q11-0 q2-1 q7-0 q0-0 t13-2 t12-1 t2-2 s9 q5-1 q10-2" + "\n" +
        "repeat: e1 s0 m2 t1-0 t4-1 s9 q3-0" + "\n" +
        "rediscover: t2-2 t4-1 s9 q3-0 m2 s5" + "\n" +
        "discover: t2-1 blank t4-2 t7-2 t9-1 t11-0 t13-2 t1-2 t3-1 x t0-0 t10-0 t6-1 s10 q3-1 q1-0 q0-2 q6-1 q10-1 q4-0 q5-2 q7-2 q11-2 s11 q2-2 q9-2 t5-1 t8-0 t12-1 q8-2" + "\n" +
        "genre:techno: t6-0 t4-1 blank t4-0 x t6-1 t8-2 t6-2 t8-1 t10-1 t12-1 t10-0 t12-2 t10-2 t8-0 t12-0 t4-2 t2-2 t0-1 t2-0 t0-2 t2-1 t0-0" + "\n" +
        "genre:house: t11-2 t9-0 t7-0 t5-0 t3-2 t1-2 t3-1 t1-1 t5-1 t7-2 t5-2 t7-1 t9-1 t11-1 t13-0 t11-0 t13-1 t9-2 t13-2 t3-0 t1-0" + "\n" +
        "decade:2000: t3-2 t5-1 t7-2 t5-0 t9-1 t11-2 t5-2 t4-2 x t2-2 t6-0 t8-2 t10-1 t4-1 t2-0 t4-0 t10-2 t11-1 t9-2 t7-1 t3-0 t7-0 t8-0 t10-0 blank t2-1 t6-2 t3-1 t9-0 t11-0 s5 t6-1 s0 m2 s9 t8-1 s14";

    [Fact]
    public void No_mix_of_a_hard_library_is_one_artist_or_one_song()
    {
        var mixes = HardMixes(); Assert.Equal("Star and similar", Daily(mixes).Subtitle);   // (not "Star feat. Guest")
        Assert.All(Enumerable.Range(0, 8), n => Assert.Contains(Daily(mixes).Tracks, t => t.Artist == $"Quiet {n}"));   // no scene knows the tag: listening says who goes with them
        foreach (var m in mixes)
        {
            Assert.Equal(m.Tracks.Count, m.Tracks.Select(t => t.Path).Distinct().Count());   // (a song without a title is no exception)
            Assert.All(Enumerable.Range(0, 24), n => Assert.True(m.Tracks.Count(t => t.Artist != "Somebody Else" && SongVersions.Of(t) == $"glow {n}") <= 1, $"{m.Id}: Glow {n}"));
            if (m.Id != "repeat") Assert.True(m.Tracks.Count(t => t.Artist.StartsWith("Star")) <= ForYouMixes.MostPerArtist, m.Id);
        }
        Assert.Equal(ForYouMixes.Length, Daily(mixes).Tracks.Count);
    }

    [Fact]
    public void How_much_new_comes_next_and_on_Home_follows_the_person()
    {
        const long day = 86_400_000L;
        var same = Enumerable.Range(0, 600).Select(i => Play(i, "Song " + i % 5, 100 * day + i * 60_000)).ToList(); var finds = Enumerable.Range(0, 600).Select(i => Play(i, "Song " + i, 100 * day + i * 60_000)).ToList();
        Assert.Equal(0.2, NewShare.Next(null), 9); Assert.Equal(0.5, NewShare.Home(null), 9);   // nothing known: what was measured
        Assert.Equal(0.2 / 3, NewShare.Next(same), 9); Assert.Equal(0.25, NewShare.Home(same), 9);
        Assert.Equal(0.4, NewShare.Next(finds), 9); Assert.Equal(0.75, NewShare.Home(finds), 9);
    }

    static ListenEvent Play(int i, string title, long at) => new($"e{i}", ListenKind.Play, at, title, title, "X", 200, 200);
    [Fact]
    public void How_much_is_new_follows_what_the_person_does()
    {
        const long day = 86_400_000L;
        Assert.Equal(NewShare.Usual, NewShare.Of(null)); Assert.Equal(NewShare.Usual, NewShare.Of([]));
        Assert.Equal(NewShare.Least, NewShare.Of(Enumerable.Range(0, 600).Select(i => Play(i, "Song " + i % 5, 100 * day + i * 60_000)).ToList()));
        Assert.Equal(NewShare.Most, NewShare.Of(Enumerable.Range(0, 600).Select(i => Play(i, "Song " + i, 100 * day + i * 60_000)).ToList()));
        Assert.InRange(NewShare.Of([Play(1, "One", 100 * day)]), 0.3, 0.35);   // little known: near the usual
    }
}
