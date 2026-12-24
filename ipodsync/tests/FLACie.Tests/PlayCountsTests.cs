using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>F21: Frequently played (real plays, skips against, 30-day half-life) and Listen again below it with every played song.</summary>
public class PlayCountsTests
{
    static readonly DateTime Now = new(2026, 11, 5, 12, 0, 0, DateTimeKind.Utc);
    static long Ms(double daysAgo) => new DateTimeOffset(Now.AddDays(-daysAgo)).ToUnixTimeMilliseconds();
    static Track T(int n, string genre = "Pop") => new($"/m/{n}.flac", $"Song {n}", $"Artist {n % 7}", $"Album {n % 9}", $"Artist {n % 7}", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, Genre: genre);
    static ListenEvent Play(Track t, double heard, double daysAgo) => new(Guid.NewGuid().ToString("N"), ListenKind.Play, Ms(daysAgo), t.Path, t.Title, t.Artist, heard, 200);

    /// <summary>24 Dec (4h5): the line at the top right of a wide Home.</summary>
    [Fact]
    public void The_week_says_how_long_and_who_the_most()
    {
        var a = T(1); var b = T(2);
        Assert.Equal("Nothing played this week yet", ListeningWeek.Line(null, Ms(0)));
        Assert.Equal("Nothing played this week yet", ListeningWeek.Line([Play(a, 200, 8)], Ms(0)));
        Assert.Equal("10 min of music this week", ListeningWeek.Line([Play(a, 600, 1), Play(b, 900, 7.5)], Ms(0)));
        Assert.Equal("1 h 5 min of music this week, Artist 2 the most", ListeningWeek.Line([Play(a, 600, 1), Play(b, 1800, 2), Play(b, 1500, 6.9)], Ms(0)));
        Assert.Equal("2 h of music this week", ListeningWeek.Words(120, "Artist 1", 1));
    }

    [Fact]
    public void Three_plays_to_60_percent_show_one_full_play_and_a_skip_at_40_percent_do_not()
    {
        var a = T(1); var b = T(2);
        var events = new[] { Play(a, 120, 3), Play(a, 200, 2), Play(a, 130, 1), Play(b, 200, 2), Play(b, 80, 1) };   // b: one full play, then 40 %
        var ranked = PlayCounts.Rank(events, Ms(0));
        Assert.Equal(["Song 1"], ranked.Select(e => e.Title));
    }

    [Fact]
    public void Skips_count_against_and_recent_plays_weigh_more()
    {
        var a = T(1); var b = T(2); var c = T(3);
        var events = new List<ListenEvent>();
        for (var i = 0; i < 3; i++) { events.Add(Play(a, 200, 1)); events.Add(Play(b, 200, 120)); events.Add(Play(c, 200, 1)); }
        events.AddRange(Enumerable.Range(0, 4).Select(_ => Play(c, 10, 0.5)));   // c skipped four times: gone
        Assert.Equal(["Song 1", "Song 2"], PlayCounts.Rank(events, Ms(0)).Select(e => e.Title));
        Assert.True(PlayCounts.IsReal(240, 600)); Assert.False(PlayCounts.IsReal(239, 600));   // 4 minutes is real however long the song
    }

    [Fact]
    public void Listen_again_keeps_every_played_song_and_sits_below_frequently_played()
    {
        var songs = Enumerable.Range(0, 80).Select(n => T(n, n % 2 == 0 ? "Pop" : "Rock")).ToList();
        var lib = new Library(songs);
        var history = songs.Take(30).Select((t, i) => new PlayedEntry(t.Path, t.Title, t.Artist, Ms(i))).ToList();
        var events = songs.Take(4).SelectMany(t => Enumerable.Range(0, 3).Select(d => Play(t, 190, d))).ToList();
        var shelves = HomeBuilder.Build(lib, history, [], [], Now, null, null, events);
        var ids = shelves.Select(s => s.Id).ToList();
        Assert.Equal("frequently-played", ids[0]);
        Assert.True(ids.IndexOf("listen-again") > ids.IndexOf("quick-picks"));
        Assert.Equal(4, shelves[0].Tracks.Count);
        Assert.Equal(30, shelves.Single(s => s.Id == "listen-again").Tracks.Count);   // every played song, not 16
    }
    [Fact]
    public void Listen_again_holds_every_song_in_the_listening_log_newest_first_each_once_not_only_the_last_200_starts()
    {
        // owner, 20 Dec (3e3): "…". The profile's history keeps only
        // the last 200 starts; the listening log keeps every play, so Listen again comes from both
        var songs = Enumerable.Range(0, 120).Select(n => T(n, n % 2 == 0 ? "Pop" : "Rock")).ToList();
        var lib = new Library(songs);
        var history = songs.Take(30).Select((t, i) => new PlayedEntry(t.Path, t.Title, t.Artist, Ms(i * 0.1))).ToList();   // songs 0-29, newest first
        var events = new List<ListenEvent>();
        for (var n = 40; n < 100; n++) events.Add(Play(songs[n], n % 3 == 0 ? 5 : 190, 10 + (n - 40)));   // older plays of songs 40-99, skips too
        events.Add(Play(songs[5], 190, 80));                                                              // an old play of a song in the history: once, at its newest
        events.Add(new ListenEvent("h", ListenKind.Heart, Ms(1), songs[110].Path, songs[110].Title, songs[110].Artist));   // a like is not a play
        events.Reverse();                                                                                 // the log is kept oldest first
        var shelves = HomeBuilder.Build(lib, history, [], [], Now, null, null, events);
        var again = shelves.Single(s => s.Id == "listen-again").Tracks.Select(t => t.Title).ToList();
        var want = Enumerable.Range(0, 30).Concat(Enumerable.Range(40, 60)).Select(n => $"Song {n}").ToList();
        Assert.Equal(want, again);
    }
}
