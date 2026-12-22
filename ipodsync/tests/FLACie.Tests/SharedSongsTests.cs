using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>3u5: a song several accounts have is in the server's memory once.</summary>
public sealed class SharedSongsTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "shared-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch (IOException) { } }

    sealed class Away : HttpMessageHandler { protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.BadGateway)); }

    // (each string made anew, as a listing's are)
    static Track Song(int i, string title = "Song ", double? gain = null) => new("http://jf.test/Audio/" + i, title + i, string.Concat("Art", "ist"), string.Concat("Al", "bum ") + i / 10, string.Concat("Art", "ist"), i, 1, 200_000, 2000, "jf" + i, 0, TrackSource.Jellyfin, Genre: string.Concat("Ro", "ck"), GainDb: gain);

    [Fact]
    public void A_song_just_like_another_accounts_is_the_same_one_and_a_changed_one_is_not()
    {
        var theirs = new Library([Song(1), Song(2)]);
        var mine = Library.Share([Song(1), Song(2, gain: -3), Song(3)], [Library.Empty, theirs]);
        Assert.Same(theirs.ByPath("http://jf.test/Audio/1"), mine[0]);
        Assert.Equal(-3, mine[1].GainDb);
        Assert.Equal([Song(1), Song(2, gain: -3), Song(3)], mine);
        Assert.Same(mine[1].Artist, mine[2].AlbumArtist);
        Assert.Same(mine[1].Genre, mine[2].Genre);
    }

    [Fact]
    public async Task An_account_opening_from_its_saved_library_uses_the_songs_already_here()
    {
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, "a.json");
        await File.WriteAllTextAsync(path, System.Text.Json.JsonSerializer.Serialize(new List<Track> { Song(1), Song(2) }));
        var theirs = new Library([Song(1), Song(2)]);
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u", "n", "t"), null) { Id = "u", CachePath = path, OtherLibraries = () => [theirs] };
        await s.LoadAsync(new JellyfinClient(new HttpClient(new Away()), "dev"));
        Assert.Equal(2, s.Library.Songs.Count);
        Assert.All(s.Library.Songs, t => Assert.Same(theirs.ByPath(t.Path), t));
    }
}
