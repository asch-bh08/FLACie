using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Autoplay reaches for songs the person plays, not for any song by an artist they play (measured on real listening, 16 Dec, queue 1r1).</summary>
public class EngineSkipTests
{
    static readonly DateTime Now = new(2026, 12, 16, 12, 0, 0, DateTimeKind.Utc);
    static Track Song(string title, string artist) => new($"jf:{artist}:{title}", title, artist, "Album " + title, artist, 1, 1, 200_000, 2001, null, 0, TrackSource.Jellyfin, Genre: "Pop");

    [Fact]
    public void A_song_they_play_comes_before_one_heard_once_by_an_artist_they_play_more()
    {
        var big = Enumerable.Range(0, 8).Select(i => Song("Hit " + i, "Big")).ToList(); var left = Song("Album Cut", "Big");
        var own = Song("Own", "Small"); var playing = Song("Now", "Other");
        var lib = new Library([.. big, left, own, playing]);
        var ev = new List<ListenEvent>();
        void Play(Track t, double daysAgo, double heard) => ev.Add(new(Guid.NewGuid().ToString(), ListenKind.Play, new DateTimeOffset(Now.AddDays(-daysAgo)).ToUnixTimeMilliseconds(), t.Path, t.Title, t.Artist, heard, 200));
        foreach (var t in big) for (var d = 0; d < 6; d++) Play(t, 0.05 + d * 3, 200);   // (heard within four hours, so they wait)
        Play(left, 40, 90); Play(own, 20, 200); Play(own, 6, 200);
        var taste = new TasteProfile(lib, [], [], [], Now, events: ev);
        var picks = Engine.Next(lib, taste, _ => new Vibe(0.5, 0.5, 120, 0.5), [playing], [], Now, new EngineOptions(Take: 10, NewShare: 0)).Select(p => p.Track!.Title).ToList();
        Assert.True(picks.IndexOf("Own") < picks.IndexOf("Album Cut"), string.Join(", ", picks));
    }
}
