using Xunit;
using FLACie.Core;

namespace FLACie.Tests;

// Shuffle learns from skips (owner, 9 Dec), with no hard caps: every song still plays, a skipped one tends to come later.
public class ShuffleLeanTests
{
    static ListenEvent Play(string title, double heard, long at) => new(Guid.NewGuid().ToString("N"), ListenKind.Play, at, "/m/" + title, title, "Artist", heard, 200);

    [Fact]
    public void Every_song_is_kept_whatever_its_weight()
    {
        var order = ShuffleLean.Order(Enumerable.Range(0, 50), i => i % 2 == 0 ? .25 : 4, new Random(1));
        Assert.Equal(Enumerable.Range(0, 50), order.Order());
    }

    [Fact]
    public void A_song_skipped_often_tends_to_come_later_and_one_played_through_sooner()
    {
        const long Now = 1_000_000_000_000;
        var log = new List<ListenEvent>();
        for (var i = 0; i < 4; i++) { log.Add(Play("Skipped", 5, Now - i * 60_000)); log.Add(Play("Loved", 200, Now - i * 60_000)); }
        var w = ShuffleLean.From(log, Now);
        var songs = new[] { "Skipped", "Loved", "A", "B", "C", "D", "E", "F" }
            .Select(t => new Track("/m/" + t, t, "Artist", "Album", "Artist", 0, 0, 200_000, 0, null, 0, TrackSource.Jellyfin)).ToList();
        Assert.True(w(songs[0]) < 1 && w(songs[1]) > 1 && w(songs[2]) == 1);
        double skipped = 0, loved = 0; var rng = new Random(7);
        for (var run = 0; run < 2000; run++)
        {
            var o = ShuffleLean.Order(Enumerable.Range(0, songs.Count), i => w(songs[i]), rng);
            skipped += o.IndexOf(0); loved += o.IndexOf(1);
        }
        Assert.True(loved / 2000 < 2.5, $"loved at {loved / 2000:0.0}");
        Assert.True(skipped / 2000 > 5, $"skipped at {skipped / 2000:0.0}");
    }

    [Fact]
    public void No_history_is_a_plain_shuffle()
    {
        var w = ShuffleLean.From(null, 0);
        Assert.Equal(1, w(new Track("/x", "X", "Y", "", "", 0, 0, 0, 0, null, 0, TrackSource.Jellyfin)));
    }
}
