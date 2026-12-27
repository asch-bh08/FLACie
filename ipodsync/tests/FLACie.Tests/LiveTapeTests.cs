using FLACie.Core;
using Xunit;

// owner, 17 Dec (1x7): the ad break's song "…", "…", "…"
public class LiveTapeTests
{
    const double PerSec = 4170;   // ten frames of 417 bytes a second
    static byte[] Second(int s) { var o = new byte[4170]; for (var f = 0; f < 10; f++) { o[f * 417] = 0xFF; o[f * 417 + 1] = 0xFB; o[f * 417 + 2] = 0x90; o[f * 417 + 10] = (byte)(s >> 8); o[f * 417 + 11] = (byte)s; } return o; }
    static string Kind(LiveTimeline.Moment m) => m.Ad ? "ad" : m.Url.StartsWith("talk") ? "talk" : "";
    /// <summary>A station second by second: [at] when each thing begins, "" no name, "AD 1" an advert, "~" the presenter.</summary>
    static LiveTape Station(int secs, params (int At, string Says)[] on)
    {
        var t = new LiveTape(PerSec, "audio/mpeg", Kind);
        for (var s = 0; s < secs; s++) { foreach (var (at, says) in on) if (at == s) t.Say(says == "~" ? "StreamTitle='';StreamUrl='talk';" : $"StreamTitle='{says}';"); t.Add(Second(s)); }
        return t;
    }
    static int SecondOf(byte[] b) => b[10] << 8 | b[11];

    [Fact]
    public async Task The_station_is_come_back_to_at_the_start_of_its_next_song()
    {
        var t = Station(200, (0, "A - One"), (60, "AD 1"), (90, "AD 2"), (120, "B - Two"));
        Assert.Equal(new LiveBreak(true, 60, 80), t.BreakAt(60));
        var said = new List<(string, double)>();
        using var r = t.Open((m, s) => said.Add((m, s)), 60)!;
        var buf = new byte[4170]; var n = 0; while (n < buf.Length) n += await r.ReadAsync(buf.AsMemory(n));
        Assert.Equal(120, SecondOf(buf));   // its first second, not the adverts and not the middle
        Assert.Contains(said, x => x.Item1.Contains("B - Two") && x.Item2 < 1);
    }

    // 2c9 (23 Dec): the listener's line dropped and is back; the station went on being taken in
    [Theory]
    [InlineData(94, 94)]   // on from the very second the sound stopped
    [InlineData(60, 90)]   // away for longer: the last ten seconds, not half a minute behind
    [InlineData(100, 99)]   // heard to the end, as while the station itself is silent: nothing but what comes next
    [InlineData(500, 90)]   // a place this recording never had, so one counted in another: the last ten seconds, not nothing in hand (4m0, 26 Dec; it was 99)
    public async Task A_dropped_line_goes_on_from_where_the_sound_stopped(double heard, int first)
    {
        var t = Station(100, (0, "A - One"), (70, "B - Two")); var said = new List<(string, double)>();
        using var r = t.Rejoin((m, s) => said.Add((m, s)), heard)!;
        t.Add(Second(100)); var got = new MemoryStream(); var buf = new byte[4170];
        while (got.Length < (long)(101 * PerSec) - (long)(r.Began * PerSec)) got.Write(buf, 0, await r.ReadAsync(buf));
        var b = got.ToArray(); Assert.InRange(SecondOf(b), first - 2, first); Assert.Equal(100, SecondOf(b[^4170..]));
        // what is on air is still known, and that it began in second 70: its lyrics go on where they were
        var on = new LiveTimeline(); foreach (var (m, s) in said) on.Add(m, s);
        Assert.Equal("B - Two", on.Heard(0)!.Raw); Assert.Equal(70 - r.Began, on.Heard(0)!.Start!.Value, 1);
    }
    [Fact]
    public void The_place_is_counted_in_the_connection_that_was_heard_not_in_the_newest()
    {
        // heard 40 s of the first; the second and third were tried while the line was held and arrive together
        var t = Station(60, (0, "A - One")); t.Given("a", 12);
        Assert.Equal(52, t.HeardAt("a", 40)); using var second = t.Rejoin((_, _) => { }, t.HeardAt("a", 40)!.Value)!; t.Given("b", second.Began);
        using var third = t.Rejoin((_, _) => { }, t.HeardAt("a", 40)!.Value)!;
        Assert.InRange(third.Began, 50, 52); Assert.Null(t.HeardAt("another recording's", 40));
    }
    // 4m0 (26 Dec): a new recording was 20 s long and the player's place, second 39, was one of the recording before: 0.4 s in hand, again and again
    [Fact]
    public void A_place_past_the_end_was_counted_in_another_recording_and_gives_a_full_cushion()
    {
        using var r = Station(20, (0, "A - One")).Rejoin((_, _) => { }, 39.3)!;
        Assert.InRange(20 - r.Began, LiveEdge.KeepSecs - 1, LiveEdge.KeepSecs + 2);   // (a whole frame is looked for from a little before)
    }
    [Fact]
    public void A_recording_that_has_ended_is_not_come_back_to() { var t = Station(20, (0, "A - One")); t.Finish(); Assert.Null(t.Rejoin((_, _) => { }, 15)); }

    [Fact]
    public void Adverts_still_on_are_not_the_end_of_the_break()
    {
        Assert.False(Station(100, (0, "A - One"), (60, "AD 1"), (80, "AD 2")).BreakAt(60).Over);
        Assert.Null(Station(100, (0, "A - One"), (60, "AD 1")).Open((_, _) => { }, 60));
        // a song's name that flickers up between two adverts, and one only just named
        Assert.False(Station(100, (0, "A - One"), (60, "AD 1"), (80, "B - Two"), (83, "AD 2")).BreakAt(60).Over);
        Assert.False(Station(100, (0, "A - One"), (60, "AD 1"), (95, "B - Two")).BreakAt(60).Over);
    }

    [Fact]
    public async Task The_presenter_talking_into_the_song_is_kept()
    {
        var t = Station(200, (0, "A - One"), (60, "AD 1"), (100, "~"), (115, "B - Two"));
        using var r = t.Open((_, _) => { }, 60)!; var b = new byte[4170]; await r.ReadAsync(b);
        Assert.Equal(100, SecondOf(b)); Assert.Equal(40, t.BreakAt(60).Length);
    }

    [Fact]
    public async Task A_station_that_does_not_mark_its_adverts_gives_the_song_with_its_first_bar()
    {
        var t = Station(200, (0, "A - One"), (60, ""), (120, "B - Two"));
        using var r = t.Open((_, _) => { }, 60)!; var b = new byte[4170]; await r.ReadAsync(b);
        Assert.Equal(118, SecondOf(b));
    }

    [Fact]
    public async Task Five_minutes_are_kept_for_a_listener_and_more_only_for_one_who_left_for_a_song_or_is_behind()
    {
        // someone who takes it as it comes
        var t = Station(1, (0, "A - One")); var b = new byte[4170 * 2]; var r = t.Open((_, _) => { })!;
        for (var s = 1; s < 1200; s++) { t.Add(Second(s)); await r.ReadAsync(b); }
        Assert.InRange(t.Held, 299 * 4170, 303 * 4170);
        // one who left for a song of their own: all of it from then on
        t.LeftAt = 1200; r.Dispose(); r.Dispose(); for (var s = 1200; s < 1900; s++) t.Add(Second(s));
        Assert.InRange(t.Held, 999 * 4170, 1003 * 4170);
        // one whose player took nothing for ten minutes hears on from where it was
        var u = Station(1, (0, "A - One")); using var slow = u.Open((_, _) => { })!; await slow.ReadAsync(b);
        for (var s = 1; s < 600; s++) u.Add(Second(s));
        Assert.True(await slow.ReadAsync(b) > 0); Assert.Equal(1, SecondOf(b));
    }

    [Fact]
    public async Task What_comes_in_later_follows_on_and_the_end_ends_it()
    {
        var t = Station(3, (0, "A - One")); using var r = t.Open((_, _) => { })!; var b = new byte[4170];
        for (var s = 0; s < 3; s++) { await r.ReadExactlyAsync(b); Assert.Equal(s, SecondOf(b)); }
        var next = r.ReadAsync(b.AsMemory()).AsTask(); Assert.False(next.IsCompleted);
        t.Add(Second(3)); await next; Assert.Equal(3, SecondOf(b));
        t.Finish(); Assert.Equal(0, await r.ReadAsync(b));
    }

    static Track T(string artist, string title, double secs, string genre = "Dance") => new($"/p/{artist}/{title}/{secs}", title, artist, "X", artist, 1, 1, (long)(secs * 1000), 2000, null, 0, TrackSource.Jellyfin, Genre: genre);

    [Fact]
    public void No_song_is_played_twice_nor_one_the_station_played()
    {
        var lib = Library.Merge([T("A", "One", 200), T("A", "One", 201), T("A", "Two", 190), T("A", "Three", 400), T("A", "Four", 215), T("Z", "Other", 200, "Folk")], []);
        var heard = new[] { ("A", "One") }; var lately = new HashSet<string>(); var got = new List<string>();
        while (BreakSong.Pick(lib, heard, lately, 210, new Random(1)) is { } t) { got.Add(t.Title); lately.Add(Matching.MatchKey(t)); Assert.True(got.Count < 9); }
        Assert.Equal(["Four", "Three", "Two"], got.Order());
    }

    // 26 Dec: with few songs, all played in the last hours, no song came and the adverts were heard
    [Fact] public void Every_song_played_lately_one_of_them_still_covers_the_adverts()
    {
        var lib = Library.Merge([T("A", "One", 200), T("A", "Two", 190), T("A", "Three", 210)], []);
        string K(string t) => Matching.MatchKey(t, "A"); var heard = new[] { ("A", "One") };
        Assert.Equal("Three", BreakSong.PickFresh(lib, heard, new HashSet<string>(), new HashSet<string> { K("One"), K("Two") }, 210, "Some FM")!.Title);
        Assert.Equal("Two", BreakSong.PickFresh(lib, heard, new HashSet<string> { K("Three") }, new HashSet<string> { K("One"), K("Two"), K("Three") }, 210, "Some FM")!.Title);
        Assert.Null(BreakSong.PickFresh(lib, heard, new HashSet<string> { K("Two"), K("Three") }, new HashSet<string>(), 210, "Some FM"));
    }

    [Fact]
    public void A_song_is_made_shorter_by_whole_bars_when_the_break_is_over()
    {
        Assert.Null(BreakSong.Shorten(185, 200, 120, out var go)); Assert.False(go);   // nearly done: it plays out
        Assert.Null(BreakSong.Shorten(20, 200, 120, out go)); Assert.True(go);          // barely begun: the station
        var to = BreakSong.Shorten(90, 240, 128, out go)!.Value; Assert.False(go);
        Assert.InRange(240 - to, 14, 24);
        var bars = (to - 90) / (240 / 128.0); Assert.Equal(Math.Round(bars), bars, 6);
    }

    // owner, 17 Dec, 1z7: "…": they had only just tuned in, so no song had been heard to choose by
    [Fact] public void A_break_has_a_song_even_when_nothing_was_heard_yet()
    {
        var loud = T("Band", "Loud", 200, "Rock");
        var lib = Library.Merge([T("Choir", "Slow", 200, "Classical"), T("DJ", "Beat", 200, "Dance & House"), loud], []);
        Assert.Equal("Beat", BreakSong.Pick(lib, [], new HashSet<string>(), 210, kind: "KISS DANCE (UK) 24/7")!.Title);
        Assert.Equal("Loud", BreakSong.Pick(lib, [], new HashSet<string>(), 210, kind: "Some FM", played: new HashSet<string> { loud.Path })!.Title);
        Assert.NotNull(BreakSong.Pick(lib, [], new HashSet<string>(), 210, kind: "Some FM"));
    }
}
