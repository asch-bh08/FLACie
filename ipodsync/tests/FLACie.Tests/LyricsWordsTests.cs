using System.Net;
using System.Text.Json;
using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;
using static FLACie.Core.LyricsWords;

namespace FLACie.Tests;

/// 3t1: words fill with light as they are sung, only where the times are right for this very recording.
public class LyricsWordsTests
{
    const string Yrc = """
        {"t":0,"c":[{"tx":"Written by: "},{"tx":"Nobody"}]}
        [1000,2000](1000,300,0)I've (1300,200,0)been (1500,500,0)wan(2000,400,0)dering
        [4000,1500](4000,500,0)(Hold (4500,400,0)on) (4900,600,0)tight
        """;

    [Fact]
    public void Word_times_are_read_whatever_brackets_are_sung()
    {
        var l = ParseYrc(Yrc.Replace("\n", "\r\n"));
        Assert.Equal(["I've been wandering", "(Hold on) tight"], l.Select(x => x.Text));
        Assert.Equal(new Piece(1500, 2000, "wan"), l[0].Pieces[2]);
    }

    static readonly string[] Text = ["Streetlights hum a borrowed tune", "We drove until the morning came", "You kept the window halfway down", "And sang the wrong words just the same",
        "Hold the night a little longer", "Let the radio run slow", "Every road we never followed", "Still remembers where we go", "Hold the night a little longer", "There is somewhere left to go"];
    /// a line every 3 s from 10 s, its words 400 ms each
    static List<SungLine> Sung(long from = 10_000) => [.. Text.Select((t, i) => new SungLine([.. Split(t).Select((w, j) => new Piece(from + i * 3000 + j * 400, from + i * 3000 + j * 400 + 350, w + " "))]))];
    static List<LyricsSync.Heard> Heard(long moved, int jitter = 0) => [.. Sung().SelectMany(l => l.Pieces).Select((p, i) => new LyricsSync.Heard(p.Text.Trim(), p.At + moved + (i % 3 - 1) * jitter))];

    [Theory]
    [InlineData(0)] [InlineData(40)] [InlineData(1130)] [InlineData(-900)]
    public void Heard_in_the_song_they_say_how_far_off_they_are(int moved)
    {
        var f = Check(Sung(), Heard(moved, 60));
        Assert.NotNull(f); Assert.InRange(f!.OffsetMs, moved - 60, moved + 60);
    }

    [Fact]
    public void Times_of_another_recording_are_refused()
    {
        Assert.Null(Check(Sung(), [.. Heard(0).Select(h => h with { AtMs = h.AtMs * 104 / 100 + (h.AtMs % 7) * 130 })]));   // another tempo
        Assert.Null(Check(Sung(), Heard(0, 230)));                                                                         // heard all over the place
        Assert.Null(Check(Sung(), [.. Heard(0).Take(12)]));                                                                // too few words to say
        Assert.Null(Check(Sung(), [.. Enumerable.Range(0, 60).Select(i => new LyricsSync.Heard("word" + i, i * 500))]));   // another song
    }

    [Fact]
    public void Both_ends_of_the_song_must_agree()
    {
        Assert.Null(Offset(new(0, 40, 50), null));
        Assert.Null(Offset(new(0, 40, 50), new(400, 40, 50)));   // it drifts
        Assert.Equal(0, Offset(new(60, 40, 50), new(90, 40, 50)));   // nearer than Whisper can tell
        Assert.Equal(520, Offset(new(500, 40, 50), new(540, 40, 50)));
    }

    static Lyrics Shown(long off, Func<int, string>? text = null) => new([new(0, ""), .. Text.Select((t, i) => new LyricLine(10_000 + off + i * 3000 + i % 3 * 120, text?.Invoke(i) ?? t))], true, "LRCLIB", [500]);

    [Fact]
    public void The_lyrics_shown_get_them_word_for_word()
    {
        var l = Put(Shown(800, i => i == 1 ? "We drove - until the MORNING came!" : Text[i]), Sung());
        Assert.NotNull(l);
        Assert.Equal((0, ""), (l!.Lines[0].TimeMs, l.Lines[0].Text)); Assert.Null(l.Words![0]);
        Assert.Equal(10_000, l.Lines[1].TimeMs); Assert.Equal([10_000, 10_350, 10_400, 10_750, 10_800, 11_150, 11_200, 11_550, 11_600, 11_950], l.Words[1]!);
        Assert.Equal(Split(l.Lines[2].Text).Length * 2, l.Words[2]!.Count);
        // the line sung twice has its own moment each time
        Assert.Equal((22_000, 34_000), (l.Words[5]![0], l.Words[9]![0]));
        Assert.All(l.Words.Where(w => w is not null), w => Assert.Equal(w!.Order(), w));
    }

    [Fact]
    public void A_line_that_differs_lights_up_whole_and_too_many_of_them_mean_none()
    {
        var one = Put(Shown(800, i => i == 3 ? "And sang along" : Text[i]), Sung());
        Assert.Null(one!.Words![4]); Assert.InRange(one.Lines[4].TimeMs, 18_500, 19_500); Assert.NotNull(one.Words[5]);
        Assert.Null(Put(Shown(0, i => i % 3 == 0 ? "Something else" : Text[i]), Sung()));
        Assert.Null(Put(Shown(0) with { Synced = false }, Sung()));
    }

    [Fact]
    public void The_copy_with_the_most_lines_is_taken()
    {
        var other = Sung().Select(x => new SungLine([.. x.Pieces.Select(p => p with { Text = "la " })])).ToList();
        Assert.Equal(10, Best(Shown(0), [other, [.. Sung().Take(9)], Sung(), [.. Sung().Skip(1)]])!.Count);
        Assert.Null(Best(Shown(0), [other, []]));
    }

    [Fact]
    public void A_line_with_a_word_or_two_written_differently_still_fills_word_by_word()
    {
        var l = Put(Shown(300, i => i switch { 0 => "Streetlights humming a borrowed tune", 6 => "(Oh) every road we never followed", _ => Text[i] }), Sung());
        // "humming" is where "hum" was sung, between its neighbours
        Assert.Equal([10_000, 10_350, 10_350, 10_800, 10_800, 11_150], l!.Words![1]!.Take(6));
        Assert.Equal([27_700, 28_000, 28_000, 28_350], l.Words[7]!.Take(4)); Assert.Equal(27_700, l.Lines[7].TimeMs);
        Assert.Equal(12, l.Words[7]!.Count);
    }

    sealed class Net(Func<string, string?> answer) : HttpMessageHandler
    {
        public readonly List<string> Asked = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            Asked.Add(r.RequestUri!.PathAndQuery);
            return Task.FromResult(answer(r.RequestUri.PathAndQuery) is { } b ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(b) } : new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        }
    }
    static Track Song => new("/music/a.flac", "Halfway Down", "The Night Bus", "Roads", "The Night Bus", 1, 1, 40_000, 2020, "k", 0, TrackSource.Jellyfin);

    [Fact]
    public async Task Every_copy_of_the_recording_is_asked_until_one_has_word_times()
    {
        static object S(int id, int ms, string name = "Halfway Down") => new { id, name, duration = ms, artists = new[] { new { name = "The Night Bus" } } };
        var search = JsonSerializer.Serialize(new { result = new { songs = new[] { S(1, 45_000), S(2, 40_500), S(3, 41_500), S(4, 40_000, "Another") } } });
        var yrc = string.Join('\n', Sung().Select(l => $"[{l.At},1]" + string.Concat(l.Pieces.Select(p => $"({p.At},{p.End - p.At},0){p.Text}"))));
        var net = new Net(u => u.Contains("/search/") ? search : u.Contains("id=3&") ? JsonSerializer.Serialize(new { yrc = new { lyric = yrc } }) : "{}");
        var svc = new LyricsService(new HttpClient(net), null!, Path.GetTempPath()) { Retry = new RetryPolicy { Attempts = 1 } };
        var got = await svc.WordTimesAsync(Song);
        Assert.Equal(Text, Assert.Single(got!).Select(l => l.Text.Trim()));
        Assert.Equal(3, net.Asked.Count);   // the search, the nearest copy (none), the next; never the one 5 s longer
        Assert.Null(await new LyricsService(new HttpClient(new Net(_ => null)), null!, Path.GetTempPath()) { Retry = new RetryPolicy { Attempts = 1 } }.WordTimesAsync(Song));   // not reachable is not "none"
    }

    [Fact]
    public void Kept_word_times_are_shown_and_nothing_is_guessed_without_them()
    {
        var root = Path.Combine(Path.GetTempPath(), "flacie-words-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(Path.Combine(root, "lyrics"));
        try
        {
            var svc = new LyricsSyncService(new JellyfinClient(new HttpClient(), "test"), null!, new DataPaths(root), new ConfigurationBuilder().Build(), NullLogger<LyricsSyncService>.Instance);
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);
            Assert.Null(svc.Worded(s, Song, Shown(0)));
            File.WriteAllText(Path.Combine(root, "lyrics", LyricsSyncService.Key(Song) + ".words"), JsonSerializer.Serialize(new { Lines = Sung(), At = DateTime.UtcNow }));
            Assert.Equal(10, svc.Worded(s, Song, Shown(0))!.Words!.Count(w => w is not null));
        }
        finally { Directory.Delete(root, true); }
    }

    sealed class Never : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) { await Task.Delay(Timeout.Infinite, ct); return null!; }
    }

    /// 23 Dec (3z5): a lyrics site that does not answer held the one listening turn, so the timing of the song that played waited for every song skipped past.
    [Fact]
    public async Task A_slow_lyrics_site_does_not_hold_up_a_songs_timing()
    {
        var root = Path.Combine(Path.GetTempPath(), "flacie-words-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(Path.Combine(root, "lyrics"));
        try
        {
            var conf = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["FLACIE_WHISPER_URL"] = "http://127.0.0.1:9" }).Build();
            var svc = new LyricsSyncService(new JellyfinClient(new HttpClient(), "test"), null!, new DataPaths(root), conf, NullLogger<LyricsSyncService>.Instance,
                new LyricsService(new HttpClient(new Never()), null!, root));
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);
            for (var i = 0; i < 4; i++) Assert.Null(svc.Worded(s, Song with { Title = "Skipped " + i, Path = "jf:x" + i }, Shown(0)));   // four songs skipped past
            await Task.Delay(100);
            var now = Song with { Title = "The one that plays", Path = "jf:now" };
            svc.OffsetFor(s, now, Shown(0), played: true);
            var file = Path.Combine(root, "lyrics", LyricsSyncService.Key(now) + ".sync");
            for (var i = 0; i < 100 && !File.Exists(file); i++) await Task.Delay(50);
            Assert.True(File.Exists(file), "its timing was never worked on");
        }
        finally { Directory.Delete(root, true); }
    }

    sealed class NeverAnswers : IHttpClientFactory { public HttpClient CreateClient(string name) => new(new Never()) { Timeout = Timeout.InfiniteTimeSpan }; }

    /// 23 Dec (3z5): a song whose file stalls on its way from Jellyfin gives its turn back; without an end no song after it was ever lined up again.
    [Fact]
    public async Task A_song_that_cannot_be_read_gives_its_turn_back()
    {
        var root = Path.Combine(Path.GetTempPath(), "flacie-words-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(Path.Combine(root, "lyrics"));
        try
        {
            var conf = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["FLACIE_WHISPER_URL"] = "http://127.0.0.1:9" }).Build();
            var svc = new LyricsSyncService(new JellyfinClient(new HttpClient(), "test"), new NeverAnswers(), new DataPaths(root), conf, NullLogger<LyricsSyncService>.Instance) { ReadLimit = TimeSpan.FromMilliseconds(200) };
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);
            Track Of(string n) => Song with { Title = n, Path = "jf:" + n, Source = TrackSource.Jellyfin, JellyfinId = n };
            svc.OffsetFor(s, Of("stalls"), Shown(0), played: true); svc.OffsetFor(s, Of("next"), Shown(0), played: true);
            var file = Path.Combine(root, "lyrics", LyricsSyncService.Key(Of("next")) + ".sync");
            for (var i = 0; i < 100 && !File.Exists(file); i++) await Task.Delay(50);
            Assert.True(File.Exists(file), "the song after it never had its turn");
        }
        finally { Directory.Delete(root, true); }
    }

    /// 4x0, 4w9: the pass over saved lyrics stays out of the way while someone listens; the song that plays is timed at once.
    [Fact]
    public async Task A_song_of_the_pass_over_saved_lyrics_waits_while_someone_listens()
    {
        var root = Path.Combine(Path.GetTempPath(), "flacie-words-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(Path.Combine(root, "lyrics"));
        try
        {
            var conf = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["FLACIE_WHISPER_URL"] = "http://127.0.0.1:9" }).Build();
            var svc = new LyricsSyncService(new JellyfinClient(new HttpClient(), "test"), new NeverAnswers(), new DataPaths(root), conf, NullLogger<LyricsSyncService>.Instance) { ReadLimit = TimeSpan.FromMilliseconds(100) };
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf", "u1", "tester", "T"), null);
            var later = TimeSpan.Zero;
            var activity = new PlaybackActivity { Clock = () => DateTime.UtcNow + later };
            var listening = activity.BeginStream();
            Track Of(string n) => Song with { Title = n, Path = "jf:" + n, Source = TrackSource.Jellyfin, JellyfinId = n };
            string Done(string n) => Path.Combine(root, "lyrics", LyricsSyncService.Key(Of(n)) + ".sync");
            svc.Request(s, Of("swept"), Shown(0), sweep: true);
            svc.Request(s, Of("playing"), Shown(0));
            for (var i = 0; i < 100 && !File.Exists(Done("playing")); i++) await Task.Delay(50);
            Assert.True(File.Exists(Done("playing")), "the song that plays was not timed");
            await Task.Delay(500);
            Assert.False(File.Exists(Done("swept")), "worked on while someone listened");
            listening.Dispose(); later = TimeSpan.FromMinutes(1);   // the music has been over for a while
            for (var i = 0; i < 400 && !File.Exists(Done("swept")); i++) await Task.Delay(50);   // it looks again every 15 s
            Assert.True(File.Exists(Done("swept")), "never worked on after the music stopped");
            // and each song once: asked for again, it is not worked on a second time
            await Task.Delay(200); var written = DateTime.UtcNow.AddDays(-2); File.SetLastWriteTimeUtc(Done("playing"), written);
            svc.Request(s, Of("playing"), Shown(0));
            await Task.Delay(500);
            Assert.Equal(written, File.GetLastWriteTimeUtc(Done("playing")));
        }
        finally { Directory.Delete(root, true); }
    }
}
