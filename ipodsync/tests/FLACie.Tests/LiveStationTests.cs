using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>FLACie's own live stations (owner, 16 Dec, queue 1v1 and 1w2).</summary>
public class LiveStationTests
{
    const long T0 = 1_800_000_000_000;
    static Track Song(int i, string artist = "", string genre = "Pop", int year = 2010, long ms = 200_000) =>
        new($"p{i}", $"Song {i}", artist.Length > 0 ? artist : $"Artist {i % 7}", "Album", "", 1 + i % 12, 1, ms, year, null, i, TrackSource.Jellyfin, null, $"id{i}", genre);
    static List<Track> Lib(int n) => [.. Enumerable.Range(0, n).Select(i => Song(i))];
    static readonly StationDef Pop = new("pop-non-stop", "Pop Non Stop", "Turn it up", 0, _ => true);
    static LiveStation Station() => new(Pop, Lib(20), T0);

    [Fact]
    public void Everyone_hears_the_same_second_of_the_same_song()
    {
        var s = Station(); var a = s.Beat("a", "Ash", T0 + 5_000); var b = s.Beat("b", "Sam", T0 + 5_000);
        Assert.Equal(a.Song.Path, b.Song.Path); Assert.Equal(a.PositionMs, b.PositionMs); Assert.Equal(["You", "Ash"], b.People);
        // the server restarting changes nothing: the clock says where the station is
        Assert.Equal(a.Song.Path, new LiveStation(Pop, Lib(20), T0 + 5_000).SongAt(T0 + 5_000).Path);
    }

    [Fact]
    public void Alone_a_skip_is_at_once_and_whoever_joins_next_hears_the_song_skipped_to()
    {
        var s = Station(); var was = s.Beat("a", "Ash", T0); var now = s.Skip("a", "Ash", T0 + 1_000);
        Assert.Null(now.Ask); Assert.Equal(was.Next[0].Path, now.Song.Path); Assert.Equal(0, now.PositionMs);
        var joined = s.Beat("b", "Sam", T0 + 31_000);
        Assert.Equal(now.Song.Path, joined.Song.Path); Assert.Equal(30_000, joined.PositionMs);
    }

    [Fact]
    public void Two_listeners_vote_and_a_no_keeps_the_song()
    {
        var s = Station(); s.Beat("a", "Ash", T0); var was = s.Beat("b", "Sam", T0);
        var asked = s.Skip("a", "Ash", T0 + 1_000);
        Assert.Equal(was.Song.Path, asked.Song.Path); Assert.Equal(["Sam"], asked.Ask!.Waiting);
        Assert.Null(s.Answer("b", asked.Ask.Id, false, T0 + 2_000).Ask);
        asked = s.Skip("a", "Ash", T0 + 3_000);
        Assert.Equal(was.Next[0].Path, s.Answer("b", asked.Ask!.Id, true, T0 + 4_000).Song.Path);
    }

    [Fact]
    public void The_one_who_asked_can_go_ahead_20_s_after_the_request_reached_the_other_device()
    {
        var s = Station(); s.Beat("a", "Ash", T0); s.Beat("b", "Sam", T0);
        var ask = s.Skip("a", "Ash", T0 + 1_000).Ask!;
        Assert.False(ask.CanOverride); Assert.Equal(-1, ask.OverrideInS);   // not reached yet: no countdown
        s.Beat("b", "Sam", T0 + 5_000); Assert.Equal(-1, s.Look("a", T0 + 5_000).Ask!.OverrideInS);   // heard from, but the request is not on its screen
        s.Beat("b", "Sam", T0 + 6_000, ask.Id);                              // it is now
        Assert.Equal(20, s.Beat("a", "Ash", T0 + 6_000).Ask!.OverrideInS);
        s.Beat("b", "Sam", T0 + 16_000);
        var still = s.Override("a", ask.Id, T0 + 25_000); Assert.NotNull(still.Ask);
        s.Beat("b", "Sam", T0 + 25_500);
        Assert.True(s.Beat("a", "Ash", T0 + 26_000).Ask!.CanOverride);
        Assert.Equal(still.Next[0].Path, s.Override("a", ask.Id, T0 + 26_000).Song.Path);
    }

    [Fact]
    public void Three_listeners_need_two_and_someone_without_signal_does_not_count()
    {
        var s = Station(); s.Beat("a", "Ash", T0); s.Beat("b", "Sam", T0); var was = s.Beat("c", "Lee", T0);
        var ask = s.Skip("a", "Ash", T0 + 1_000).Ask!;
        Assert.Equal(2, ask.Needed); Assert.Equal(was.Next[0].Path, s.Answer("c", ask.Id, true, T0 + 2_000).Song.Path);
        // Lee and Sam lose their signal: Ash is alone, and a skip is at once
        Assert.Null(s.Skip("a", "Ash", T0 + 60_000).Ask); Assert.Equal(1, s.Listening(T0 + 60_000));
    }

    [Fact]
    public void A_vote_ends_with_the_song_it_was_about()
    {
        var s = Station(); s.Beat("a", "Ash", T0); s.Beat("b", "Sam", T0); var asked = s.Skip("a", "Ash", T0 + 1_000);
        var later = T0 + 1_000 + asked.Song.DurationMs - asked.PositionMs + 10;
        Assert.Null(s.Beat("a", "Ash", later).Ask);
    }

    [Fact]
    public void A_request_goes_on_over_the_end_of_a_song_and_not_over_two_and_leaves_with_who_asked()
    {
        var s = Station(); s.Beat("a", "Ash", T0); s.Beat("b", "Sam", T0);
        var asked = s.Change("a", "Ash", "Add Song 99 by New", e => e.AddNext([Song(99, "New")]), T0 + 1_000); var t = T0 + 1_000;
        void Go(long to) { while (t < to) { t = Math.Min(to, t + 5_000); s.Beat("a", "Ash", t); s.Beat("b", "Sam", t); } }
        var end = T0 + 1_000 + asked.Song.DurationMs - asked.PositionMs + 10;
        Go(end); Assert.Equal(asked.Ask!.Id, s.Look("b", t).Ask?.Id);
        Go(end + 200_000); Assert.Null(s.Look("b", t).Ask);
        // the one who asked lost their signal: the other's request is not held up by it
        s.Change("a", "Ash", "Add Song 98 by New", e => e.AddNext([Song(98, "New")]), t);
        for (var i = 0; i < 13; i++) s.Beat("b", "Sam", t += 5_000);
        Assert.Null(s.Look("b", t).Ask);
    }

    [Fact]
    public void A_song_that_got_a_better_copy_plays_from_it_and_one_that_is_gone_leaves_the_station()
    {
        var songs = Lib(20); var s = new LiveStation(Pop, songs, T0); s.Follow(new Library(songs), T0); var was = s.Beat("a", "Ash", T0);
        // the library read again, nothing changed: the station goes on
        s.Follow(new Library(Lib(20)), T0 + 1_000); Assert.Equal(was.Turn, s.Look("a", T0 + 1_000).Turn);
        // the one playing has a new file, the next is gone
        var lib = new Library([.. songs.Where(t => t.Path != was.Next[0].Path).Select(t => t.Path == was.Song.Path ? t with { Path = "better", JellyfinId = "idbetter" } : t)]);
        s.Follow(lib, T0 + 2_000); var now = s.Look("a", T0 + 2_000);
        Assert.Equal("better", now.Song.Path); Assert.Equal(was.PositionMs + 2_000, now.PositionMs); Assert.NotEqual(was.Turn, now.Turn); Assert.Equal(was.Next[1].Path, now.Next[0].Path);
        // now the one playing is gone too: the next begins
        s.Follow(new Library([.. lib.Songs.Where(t => t.Path != "better")]), T0 + 3_000); var after = s.Look("a", T0 + 3_000);
        Assert.Equal(now.Next[0].Path, after.Song.Path); Assert.Equal(0, after.PositionMs);
        // a library read only in part takes nothing away
        s.Follow(new Library([.. songs.Take(3)]), T0 + 4_000); Assert.Equal(after.Song.Path, s.Look("a", T0 + 4_000).Song.Path);
        s.Follow(Library.Empty, T0 + 4_000); Assert.Equal(after.Song.Path, s.Look("a", T0 + 4_000).Song.Path);
    }

    [Fact]
    public void A_station_follows_the_library_it_was_made_from_and_not_that_of_an_account_that_sees_less()
    {
        var songs = Lib(40); var all = new LiveStations(); var lib = new Library(songs); var id = all.All("srv", lib)[0].Id;
        var s = all.Get("srv", lib, id, T0, "ash")!; var was = s.Beat("a", "Ash", T0);
        var less = new Library([.. songs.Where(t => t.Path != was.Song.Path)]);
        Assert.Same(s, all.Get("srv", less, id, T0 + 1_000, "sam")); Assert.Equal(was.Song.Path, s.Look("a", T0 + 1_000).Song.Path);
        Assert.Same(s, all.Get("srv", less, id, T0 + 2_000, "ash")); Assert.NotEqual(was.Song.Path, s.Look("a", T0 + 2_000).Song.Path);
    }

    [Fact]
    public void A_private_copy_starts_where_the_station_is_and_its_skips_stay_in_it()
    {
        var s = Station(); s.Beat("a", "Ash", T0); var mine = s.PrivateCopy(T0 + 3_000);
        Assert.Equal(s.SongAt(T0 + 3_000).Path, mine.SongAt(T0 + 3_000).Path);
        var after = mine.Skip("b", "Sam", T0 + 4_000);
        Assert.True(after.Private); Assert.NotEqual(after.Song.Path, s.SongAt(T0 + 4_000).Path); Assert.Equal(["You"], s.Beat("a", "Ash", T0 + 4_000).People);
    }

    [Fact]
    public void A_change_is_voted_on_too_and_never_cuts_the_song_off()
    {
        var s = Station(); s.Beat("a", "Ash", T0); s.Beat("b", "Sam", T0); var add = Song(99, "New");
        var asked = s.Change("a", "Ash", "Add Song 99 by New", e => e.AddNext([add]), T0 + 1_000);
        Assert.NotEqual("p99", asked.Next[0].Path);
        var done = s.Answer("b", asked.Ask!.Id, true, T0 + 2_000);
        Assert.Equal("p99", done.Next[0].Path); Assert.Equal(asked.Song.Path, done.Song.Path);
        s.Leave("b", T0 + 3_000);
        var cut = s.Change("a", "Ash", "No more New", e => e.Remove(t => t.Artist == "New"), T0 + 4_000);
        Assert.NotEqual("p99", cut.Next[0].Path);
    }

    [Fact]
    public void A_library_gets_the_stations_it_can_fill_up_to_fifty_the_same_for_everyone()
    {
        var lib = new List<Track>(); string[] g = ["Pop", "Rock", "Country", "Hip Hop", "Soundtrack", "Jazz", "House"];
        for (var i = 0; i < 2000; i++) lib.Add(Song(i, $"Band {i % 80}", g[i % 7], 1965 + i % 58, 100_000 + i % 9 * 50_000));
        var defs = StationSongs.For(lib);
        Assert.Equal(50, defs.Count); Assert.Equal(50, defs.Select(d => d.Id).Distinct().Count());
        Assert.Contains(defs, d => d.Name == "Backroads"); Assert.DoesNotContain(defs, d => d.Name == "Heavy"); Assert.Contains(defs, d => d.Name.StartsWith("Nonstop Band "));
        var back = defs.Single(d => d.Name == "Backroads"); var songs = StationSongs.Songs(back, lib);
        Assert.All(songs, t => Assert.Equal("Country", t.Genre)); Assert.Equal(songs, StationSongs.Songs(back, Enumerable.Reverse(lib).ToList()));
        for (var i = 1; i < songs.Count / 2; i++) Assert.NotEqual(songs[i - 1].Artist, songs[i].Artist);
        Assert.Empty(StationSongs.For(Lib(5)));
    }

    [Fact]
    public void Everyone_is_told_at_once_when_a_vote_moves_the_station()
    {
        var s = Station(); s.Beat("a", "Ash", T0); s.Beat("b", "Sam", T0); var told = 0; s.Moved += () => told++;
        s.Beat("a", "Ash", T0 + 500); Assert.Equal(0, told);
        var ask = s.Skip("a", "Ash", T0 + 1_000).Ask!; Assert.Equal(1, told);
        s.Answer("b", ask.Id, true, T0 + 2_000); Assert.Equal(2, told);
    }

    [Fact]
    public void The_presenter_says_the_same_line_to_everyone_about_one_song_in_three()
    {
        var songs = Lib(300); var said = 0;
        for (var i = 1; i < songs.Count; i++)
        {
            var line = StationTalk.Over(Pop, songs[i - 1], songs[i]); Assert.Equal(line, StationTalk.Over(Pop, songs[i - 1], songs[i]));
            if (line is null) continue;
            said++; Assert.DoesNotContain("{", line); Assert.Contains(songs[i].Artist, line);
        }
        Assert.InRange(said, 70, 130);
    }

    [Theory]
    [InlineData("skip this song", "Skip this song")]
    [InlineData("next please", "Skip this song")]
    [InlineData("no more Artist 3", "No more Artist 3")]
    [InlineData("take off rock music", "No more rock")]
    [InlineData("can you play more 80s", "More 1980s")]
    [InlineData("only jazz please", "Only jazz")]
    [InlineData("play some rock", "More rock")]
    [InlineData("add Song 12", "Play Song 12 by Artist 5")]
    [InlineData("play Song 12 by Artist 5 next", "Play Song 12 by Artist 5")]
    [InlineData("who sings this", null)]
    public void The_DJ_is_asked_in_plain_words(string words, string? what)
    {
        var lib = Lib(40); lib.Add(Song(90, "Jazzer", "Jazz")); lib.Add(Song(91, "Rocker", "Rock")); lib.Add(Song(92, "Old", "Pop", 1984));
        Assert.Equal(what, StationWords.Read(words, lib)?.What);
    }

    [Fact]
    public void More_of_something_comes_before_each_song_and_a_song_not_in_the_library_is_said_so()
    {
        var lib = Lib(20); var jazz = Song(90, "Jazzer", "Jazz"); lib.Add(jazz);
        var s = Station(); s.Beat("a", "Ash", T0);
        Assert.Equal("p90", s.Change("a", "Ash", "More jazz", StationWords.Read("more jazz", lib)!.Change!, T0 + 1_000).Next[0].Path);
        Assert.Contains("can't find", StationWords.Read("add Nothing Like It", lib)!.Sorry);
    }
}
