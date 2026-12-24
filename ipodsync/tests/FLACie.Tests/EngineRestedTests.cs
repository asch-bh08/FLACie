using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>A song heard in the last hours waits while there is any other that fits.</summary>
public class EngineRestedTests
{
    static readonly DateTime Now = new(2026, 10, 25, 12, 0, 0, DateTimeKind.Utc);
    static Track Song(string title, string artist, string genre) => new($"jf:{artist}:{title}", title, artist, "Album", artist, 1, 1, 200_000, 2001, null, 0, TrackSource.Jellyfin, Genre: genre);
    static ListenEvent Did(ListenKind k, Track t, double days) => new(Guid.NewGuid().ToString(), k, new DateTimeOffset(Now.AddDays(-days)).ToUnixTimeMilliseconds(), t.Path, t.Title, t.Artist, 200, 200, "autoplay");

    [Fact]
    public void Songs_of_an_hour_ago_do_not_come_round_again_while_another_song_fits()
    {
        var playing = Song("Out of Space", "The Prodigy", "Rave");
        var hourAgo = Enumerable.Range(1, 5).Select(i => Song("Rave " + i, "Raver " + i, "Rave")).ToList();
        var other = Song("Sexy Bitch", "David Guetta", "Club");   // loved and the same energy, no tie to what plays
        var lib = new Library([playing, other, .. hourAgo]);
        var taste = new TasteProfile(lib, [], [], [], Now, events: [Did(ListenKind.Heart, other, 9), Did(ListenKind.Play, other, 8), .. hourAgo.Select(t => Did(ListenKind.Play, t, 1 / 24.0))]);
        var picks = Engine.Next(lib, taste, _ => new Vibe(0.9, 0.9, 128, 0.8), [playing], [], Now, new EngineOptions(Take: 4));
        Assert.Equal([other], picks.Select(p => p.Track!));
    }
}
