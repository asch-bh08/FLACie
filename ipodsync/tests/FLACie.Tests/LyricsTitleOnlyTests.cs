using System.Net;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Item 17 (owner, 30 Nov): MARINA's "Bubblegum Bitch" tagged with its uploader ("Sipsimees") had no lyrics: nothing matched the artist.
/// The title alone is asked then, and a hit is taken only within 2 s of the song's length. No test reaches the real service.</summary>
public sealed class LyricsTitleOnlyTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "lyr-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch (IOException) { } }

    static readonly Track Song = new("/m/1", "Bubblegum Bitch", "Sipsimees", "", "Sipsimees", 1, 1, 155_000, 2012, null, 1, TrackSource.Cloud);

    sealed class Fake(Func<Uri, (HttpStatusCode, string)> answer) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var (code, body) = answer(r.RequestUri!);
            return Task.FromResult(new HttpResponseMessage(code) { Content = new StringContent(body) });
        }
    }

    LyricsService Service(Fake f) => new(new HttpClient(f), new JellyfinClient(new HttpClient(f), "test"), dir) { Retry = new RetryPolicy { Attempts = 1 } };

    static string Hits(params (string artist, double seconds)[] xs) => new JsonArray(xs.Select(x => (JsonNode)new JsonObject
    {
        ["artistName"] = x.artist, ["trackName"] = "Bubblegum Bitch", ["duration"] = x.seconds,
        ["syncedLyrics"] = $"[00:10.00]{x.artist} line one\n[00:14.00]{x.artist} line two",
    }).ToArray()).ToJsonString();

    // LRCLIB: nothing for the artist (exact or search), these for the title alone; NetEase finds nothing
    static Fake Lrclib(string titleOnly) => new(u =>
        u.Host != "lrclib.net" ? (HttpStatusCode.OK, "{}")
        : u.AbsolutePath.EndsWith("/get") ? (HttpStatusCode.NotFound, "{}")
        : u.Query.Contains("artist_name") ? (HttpStatusCode.OK, "[]")
        : (HttpStatusCode.OK, titleOnly));

    [Fact]
    public async Task A_song_tagged_with_the_wrong_artist_gets_the_lyrics_of_the_same_length()
    {
        var l = await Service(Lrclib(Hits(("Robbe", 172), ("MARINA", 155), ("Magrelito", 140)))).GetAsync(Song, null);
        Assert.NotNull(l);
        Assert.True(l!.Synced);
        Assert.Equal("MARINA line one", l.Lines.First(x => x.Text.Length > 0).Text);
    }

    [Fact]
    public async Task A_song_of_the_same_name_but_another_length_is_not_taken()
    {
        var l = await Service(Lrclib(Hits(("Robbe", 172), ("ANGUISH", 160)))).GetAsync(Song, null);
        Assert.True(l is null || !l.Lines.Any(x => x.Text.Contains("line one")));
    }
}
