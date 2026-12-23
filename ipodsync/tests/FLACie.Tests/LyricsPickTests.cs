using System.Net;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Lyrics timed for this version of the song (3l3, 23 Dec). The copies are as LRCLIB really has them for "Heads Will Roll" and its club mix
/// (lengths, titles and first lines; the words are made up). No test reaches the real service.</summary>
public sealed class LyricsPickTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "lyr-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch (IOException) { } }

    sealed class Fake(Func<Uri, string?> answer) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) =>
            Task.FromResult(answer(r.RequestUri!) is { } b ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(b) } : new HttpResponseMessage(HttpStatusCode.NotFound));
    }
    static Track Song(string title, int secs, string album = "") => new("/m/1", title, "The Lab", album, "The Lab", 1, 1, secs * 1000, 2009, null, 1, TrackSource.Cloud);
    static string Lrc(double first) => string.Join("\n", Enumerable.Range(0, 8).Select(i => { var s = first + i * 4; return $"[{(int)s / 60:00}:{s % 60:00.00}]sung line {i}"; }));
    static JsonObject Copy(string title, double secs, double? first) => new() { ["trackName"] = title, ["artistName"] = "The Lab", ["duration"] = secs, ["plainLyrics"] = "only the words", ["syncedLyrics"] = first is { } f ? Lrc(f) : null };
    LyricsService Service(JsonObject? exact, Func<string, JsonObject[]> search)
    {
        var f = new Fake(u => u.Host != "lrclib.net" ? "{}" : u.AbsolutePath.EndsWith("/get") ? exact?.ToJsonString() : new JsonArray(search(Uri.UnescapeDataString(u.Query)).Select(x => x.DeepClone()).ToArray()).ToJsonString());
        return new(new HttpClient(f), new JellyfinClient(new HttpClient(f), "test"), dir) { Retry = new RetryPolicy { Attempts = 1 } };
    }
    static double Begins(Lyrics? l) => l!.Lines.First(x => x.Text.StartsWith("sung")).TimeMs / 1000.0;

    [Fact]
    public async Task An_exact_match_timed_for_the_club_mix_is_not_the_songs()
    {
        // filed under the remix's album with the song's own length: LRCLIB's exact answer for a file tagged so
        var l = await Service(Copy("Heads Will Roll", 221, 83.74), _ => [Copy("Heads Will Roll", 221, 83.74), Copy("Heads Will Roll", 221, 14.42), Copy("Heads Will Roll", 221, 14.46), Copy("Heads Will Roll", 222, 13.97)])
            .GetAsync(Song("Heads Will Roll", 221, "Heads Will Roll (A-Trak Remix)"), null);
        Assert.True(l!.Synced); Assert.Equal(14.4, Begins(l), 0);
    }

    [Fact]
    public async Task The_club_mix_gets_the_timing_most_of_its_copies_have()
    {
        var l = await Service(null, _ => [Copy("Heads Will Roll (A-Trak Club Mix)", 386.4, 1.23), Copy("Heads Will Roll (A-Trak club mix)", 386, 87.9), Copy("Heads Will Roll (A-Trak club mix)", 384, 87.9), Copy("Heads Will Roll - A-Trak Club Mix", 383.9, 87.9)])
            .GetAsync(Song("Heads Will Roll (A-Trak Club Mix)", 386), null);
        Assert.Equal(87.9, Begins(l), 1);
    }

    [Fact]
    public async Task Of_two_versions_as_long_the_one_the_title_names_is_taken()
    {
        JsonObject[] both = [Copy("Anthem (Live)", 240, 30), Copy("Anthem", 241, 10)];
        Assert.Equal(10, Begins(await Service(null, _ => both).GetAsync(Song("Anthem", 240), null)));
        Assert.Equal(30, Begins(await Service(null, _ => both).GetAsync(Song("Anthem (Live)", 242), null)));
    }

    [Fact]
    public async Task Timed_lines_come_before_an_exact_match_that_has_only_words()
    {
        var l = await Service(Copy("Anthem", 240, null), _ => [Copy("Anthem", 240, null), Copy("Anthem", 242, 10)]).GetAsync(Song("Anthem", 240), null);
        Assert.True(l!.Synced);
    }

    [Fact]
    public async Task A_version_written_another_way_is_found_by_its_length()
    {
        var l = await Service(null, q => q.Contains("Club") ? [] : [Copy("Anthem", 221, 14), Copy("Anthem", 384, 83)]).GetAsync(Song("Anthem (Club Mix)", 384), null);
        Assert.True(l!.Synced); Assert.Equal(83, Begins(l));
    }

    [Fact]
    public async Task A_saved_wrong_choice_is_looked_at_again_once_and_kept_when_nothing_answers()
    {
        var t = Song("Heads Will Roll", 221); var file = Path.Combine(dir, LyricsService.CacheKey(t) + ".lrc"); Directory.CreateDirectory(dir);
        File.WriteAllText(file, "LRCLIB\t3\t\n" + Lrc(83.74));
        Assert.Equal(83.7, Begins(await Service(null, _ => []).GetAsync(t, null)), 1);   // nothing found now: what was there stays
        var asked = 0; JsonObject[] Hits(string _) { asked++; return [Copy("Heads Will Roll", 221, 14.42), Copy("Heads Will Roll", 221, 14.46)]; }
        Assert.Equal(14.4, Begins(await Service(null, Hits).GetAsync(t, null)), 1);
        var was = asked; Assert.Equal(14.4, Begins(await Service(null, Hits).GetAsync(t, null)), 1); Assert.Equal(was, asked);
    }

    [Fact]
    public async Task Two_versions_with_the_same_title_each_keep_their_own()
    {
        JsonObject[] both = [Copy("Heads Will Roll", 221, 14), Copy("Heads Will Roll", 384, 83)]; var svc = Service(null, _ => both);
        Assert.Equal(14, Begins(await svc.GetAsync(Song("Heads Will Roll", 221), null))); Assert.Equal(83, Begins(await svc.GetAsync(Song("Heads Will Roll", 384), null)));
        var later = Service(null, _ => []);   // from the disk, after a restart
        Assert.Equal(83, Begins(await later.GetAsync(Song("Heads Will Roll", 384), null))); Assert.Equal(14, Begins(await later.GetAsync(Song("Heads Will Roll", 221), null)));
    }

    [Theory]
    [InlineData("Heads Will Roll (A-Trak Club Mix)", "Heads Will Roll - A‐Trak Club Mix", 0)]
    [InlineData("Anthem (Remastered 2011)", "Anthem", 0)]
    [InlineData("Anthem - Radio Edit", "Anthem", 0)]
    [InlineData("Anthem (feat. Someone)", "Anthem", 0)]
    [InlineData("Anthem (Skrillex Remix)", "Anthem (Tiësto Remix)", 8)]
    [InlineData("Anthem", "Anthem (Live at Wembley)", 3)]
    [InlineData("Anthem (Club Mix)", "Anthem (A-Trak Club Mix)", 0.5)]
    public void The_version_in_a_title(string song, string copy, double strange) => Assert.Equal(strange, LyricsPick.Strange(song, copy));
}
