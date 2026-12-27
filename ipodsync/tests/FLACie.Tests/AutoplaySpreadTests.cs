using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

public class AutoplaySpreadTests
{
    static List<string> S(params string[] artists) => artists.ToList();

    // owner, 5 Dec: "…"
    [Fact]
    public void No_song_is_dropped_for_its_artist()
    {
        var songs = S("Livin' Joy", "Livin' Joy", "Livin' Joy", "Haddaway", "Livin' Joy", "Corona", "Livin' Joy");
        Assert.Equal(songs.Order(), AutoplaySpread.Spread(songs, a => a, "Livin' Joy").Order());
    }

    [Fact]
    public void Loved_songs_by_one_artist_stay_together_in_their_order()
    {
        var loved = Enumerable.Range(0, 8).Select(i => ($"song {i}", "Yeah Yeah Yeahs")).ToList();
        Assert.Equal(loved, AutoplaySpread.Spread(loved, s => s.Item2, "Yeah Yeah Yeahs", _ => true));
    }

    [Fact]
    public void A_new_song_does_not_follow_its_own_artist_while_another_can_go_between()
    {
        var next = AutoplaySpread.Spread(S("A", "A", "B", "C", "C", "D"), a => a, "Z");
        for (var i = 1; i < next.Count; i++) Assert.NotEqual(next[i - 1], next[i]);
        Assert.Equal(6, next.Count);
        Assert.Equal(S("A", "A", "A"), AutoplaySpread.Spread(S("A", "A", "A"), a => a, "A"));   // nothing else: kept as it is
    }

    [Fact]
    public void Other_versions_of_a_song_count_as_the_same_song()
    {
        // owner, 12 Nov: Autoplay played "Dreamer", then "…", then "…"
        var k = Matching.SongKey("Dreamer", "Livin' Joy");
        Assert.Equal(k, Matching.SongKey("Dreamer - Re-Original 7-inch Mix", "Livin' Joy"));
        Assert.Equal(k, Matching.SongKey("Dreamer (Janice Robinson Vocal)", "Livin' Joy"));
        Assert.Equal(k, Matching.SongKey("Dreamer (feat. Someone) [7\" Remastered]", "Livin' Joy & Someone"));
        Assert.NotEqual(k, Matching.SongKey("Dreamer", "Prince"));
        Assert.NotEqual(k, Matching.SongKey("Dreamers", "Livin' Joy"));
    }

    [Fact]
    public void Autoplay_keeps_one_version_of_each_song_and_none_of_what_was_heard()
    {
        var songs = new List<(string T, string A)> { ("Dreamer - Re-Original 7-inch Mix", "Livin' Joy"), ("What Is Love", "Haddaway"), ("Dreamer (Janice Robinson Vocal)", "Livin' Joy"),
            ("What Is Love - 7\" Mix", "Haddaway"), ("Rhythm Of The Night", "Corona") };
        var next = AutoplaySpread.OneVersion(songs, s => s.T, [Matching.TuneKey("Dreamer")]);
        Assert.Equal(["What Is Love", "Rhythm Of The Night"], next.Select(s => s.T));
    }

    [Fact]
    public void Autoplay_keeps_to_what_was_chosen_not_what_it_played_itself()
    {
        // owner, 12 Nov: "…"
        var queue = Enumerable.Range(1, 30).Select(i => "p" + i).Concat(["auto1", "auto2", "auto3"]).ToList();
        // still in the playlist: the song playing and the ones before it
        Assert.Equal(["p8", "p9", "p10"], AutoplaySpread.Seeds(queue, autoplayFrom: -1, index: 9).TakeLast(3));
        // Autoplay running (it began at 30): the playlist's last songs, never Autoplay's own
        var seeds = AutoplaySpread.Seeds(queue, autoplayFrom: 30, index: 32);
        Assert.Equal(AutoplaySpread.SeedCount, seeds.Count);
        Assert.Equal("p30", seeds[^1]);
        Assert.DoesNotContain(seeds, x => x.StartsWith("auto"));
        // one song asked for: that song, all the way
        Assert.Equal(["dreamer"], AutoplaySpread.Seeds(["dreamer", "auto1", "auto2"], autoplayFrom: 1, index: 2));
        // which of the chosen songs leads the lookup moves on with each Autoplay song, so the picks are not all about one of them
        Assert.NotEqual(AutoplaySpread.Lead(queue, 30, 31), AutoplaySpread.Lead(queue, 30, 32));
        Assert.Equal("dreamer", AutoplaySpread.Lead(["dreamer", "auto1", "auto2"], 1, 2));
    }

    /// <summary>25 Dec (4j7): what a queue calls one song, however its version is written and whoever it is credited to.</summary>
    [Theory]
    [InlineData("Dreamer Extended Mix", "dreamer")]
    [InlineData("Dreamer (Armin Remix)", "dreamer")]
    [InlineData("Dreamer - Live at Wembley", "dreamer")]
    [InlineData("Dreamer Club Edit", "dreamer")]
    [InlineData("Dreamer 12 Inch Mix", "dreamer")]
    [InlineData("Ignition Remix", "ignition")]
    [InlineData("Dreamers", "dreamers")]
    [InlineData("Long Live", "long live")]
    [InlineData("Club Can't Handle Me", "club can t handle me")]
    [InlineData("Remix", "remix")]
    public void A_queue_knows_a_song_by_its_title_without_the_version(string title, string key) => Assert.Equal(key, Matching.TuneKey(title));

    static Track On(string title, string album) => new($"jf:{album}:{title}", title, "Livin' Joy", album, "Livin' Joy", 1, 1, 200_000, 1994, null, 0, TrackSource.Jellyfin);
    static string Queue((IReadOnlyList<Track> List, int Index) r) => r.Index + ": " + string.Join(", ", r.List.Select(t => t.Title));

    /// <summary>25 Dec (4j7): one song pressed in a single or an album is not followed by its own remixes; a playlist stays as it was made.</summary>
    [Fact]
    public void One_song_pressed_on_an_album_leaves_out_its_own_other_versions()
    {
        Track[] single = [On("Dreamer (Radio Edit)", "Dreamer"), On("Dreamer (Club Mix)", "Dreamer"), On("Dreamer Dub", "Dreamer")];
        Assert.Equal("0: Dreamer (Club Mix)", Queue(AutoplaySpread.Pressed(single, 1)));
        Track[] album = [On("Follow the Rules", "Don't Stop Movin'"), On("Dreamer (Club Mix)", "Don't Stop Movin'"), On("Dreamer", "Don't Stop Movin'"), On("Don't Stop Movin'", "Don't Stop Movin'"), On("Dreamer - Live", "Don't Stop Movin'")];
        Assert.Equal("1: Follow the Rules, Dreamer, Don't Stop Movin'", Queue(AutoplaySpread.Pressed(album, 2)));
        Assert.Same(album, AutoplaySpread.Pressed(album, 3).List);
        Track[] playlist = [On("Dreamer", "One"), On("Dreamer (Club Mix)", "Two")];
        Assert.Same(playlist, AutoplaySpread.Pressed(playlist, 0).List);
        Assert.Same(single, AutoplaySpread.Pressed(single, 7).List);
        // a list FLACie puts together (A to Z, an artist's songs, a shelf) has the versions side by side: there they are left out too
        Track[] az = [On("Dream On", "Zero"), On("Dreamer", "One"), On("Dreamer (Club Mix)", "Two"), On("Dreamers", "Three")];
        Assert.Equal("1: Dream On, Dreamer, Dreamers", Queue(AutoplaySpread.Pressed(az, 1, found: true)));
        Track[] skits = [On("Interlude", "One"), On("Song", "One"), On("Interlude", "One")];
        Assert.Same(skits, AutoplaySpread.Pressed(skits, 0).List);
    }

    /// <summary>25 Dec (4j7): the pieces of one work are not versions of each other. One pressed, the rest of the work follows it.</summary>
    [Theory]
    [InlineData("Symphony No. 5 - I. Allegro", "Symphony No. 5 - II. Andante", "Symphony No. 5 - III. Scherzo")]
    [InlineData("The Wall (Part 1)", "The Wall (Part 2)", "The Wall (Part 3)")]
    [InlineData("The Book - Chapter 1", "The Book - Chapter 2", "The Book - Chapter 3")]
    [InlineData("Suite - I. Prelude (Live)", "Suite - II. Dance (Live)", "Suite - III. Finale (Live)")]
    public void The_parts_of_one_work_follow_each_other(params string[] titles)
    {
        var work = titles.Select(t => On(t, "One Work")).ToArray();
        Assert.Same(work, AutoplaySpread.Pressed(work, 0).List);
    }

    [Theory]
    [InlineData("Dreamer - Skrillex Edit", "dreamer")]
    [InlineData("Dreamer (Sped Up)", "dreamer")]
    [InlineData("Dreamer [Slowed + Reverb]", "dreamer")]
    [InlineData("Dreamer (Original)", "dreamer")]
    [InlineData("Dreamer (Remixed)", "dreamer")]
    [InlineData("Dreamer – Live", "dreamer")]
    [InlineData("Dreamer (Janice Robinson Vocal)", "dreamer")]
    [InlineData("Dreamer (Live at Wembley)", "dreamer")]
    [InlineData("Song feat. X (Part 2)", "song part 2")]
    [InlineData("Medley - Live and Let Die", "medley live and let die")]
    [InlineData("Medley - Club Tropicana", "medley club tropicana")]
    [InlineData("Sgt. Pepper (Reprise)", "sgt pepper reprise")]
    [InlineData("Dreamer (feat. Janice) (2009 Remaster)", "dreamer")]
    [InlineData("The Wall (Part 2) [Live]", "the wall part 2")]
    [InlineData("!!!", "!!!")]
    public void An_album_knows_a_piece_by_its_title_and_part(string title, string key) => Assert.Equal(key, Matching.PieceKey(title));

    /// <summary>27 Dec: "Heroes" (its quotes are part of the title), '39 and $ stand at the top of a real library, and each press of one took all of its titles apart.</summary>
    [Theory]
    [InlineData("\"Heroes\"", "Heroes (Live)", true)]
    [InlineData("Heroes", "\"Heroes\" - 2017 Remaster", true)]
    [InlineData("'39", "39 (Live)", true)]
    [InlineData("$", "$ (Remix)", true)]
    [InlineData("Dreamer", "dreamer dub", true)]
    [InlineData("!!!", "!!!", true)]
    [InlineData("\"Heroes\"", "Hero", false)]
    [InlineData("Dream", "Dreamer", false)]
    [InlineData("A", "All Night", false)]
    [InlineData("$", "Dollar", false)]
    [InlineData("'39", "Song 39", false)]
    [InlineData("$", "", false)]
    public void A_title_that_begins_with_a_sign_is_not_held_against_the_whole_library(string a, string b, bool same) => Assert.Equal(same, AutoplaySpread.StartsTheSame(a, b));
}
