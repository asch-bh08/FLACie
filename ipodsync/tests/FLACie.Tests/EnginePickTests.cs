using System.Diagnostics;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>4i2, 24 Dec: the picks are found without going through the whole library for each, and are the same picks.</summary>
public class EnginePickTests
{
    static List<Engine.Cand> Songs(Random rnd, int count, int artists, double spread, double known) => Enumerable.Range(0, count).Select(i =>
    {
        var artist = rnd.Next(20) == 0 ? "" : "artist " + rnd.Next(artists);
        // (rounded for some, so that songs do score exactly the same)
        var score = Math.Round(rnd.NextDouble() * spread, rnd.Next(2) == 0 ? 2 : 6);
        return new Engine.Cand(null, null, artist, score, new(artist, rnd.NextDouble(), 0, rnd.Next(6) == 0, rnd.Next(3) == 0, 0), rnd.NextDouble() >= known, false, false);
    }).OrderByDescending(c => c.Score).ToList();

    /// <summary>The rule written out plainly: every song left is looked at for every pick.</summary>
    static List<Engine.Cand> Plainly(List<Engine.Cand> cands, int take, double newShare, string prevArtist)
    {
        var left = cands.ToList(); var wantNew = (int)Math.Round(take * newShare); var res = new List<Engine.Cand>();
        while (res.Count < take && left.Count > 0)
        {
            var before = res.Count > 0 ? res[^1].Artist : prevArtist; var made = res.Count(c => c.Fresh); var fresh = left.Count(c => c.Fresh);
            var newFull = made >= wantNew && fresh < left.Count; var knownFull = res.Count - made >= take - wantNew && fresh > 0;
            var newBehind = made * take < wantNew * Math.Max(1, res.Count);
            Engine.Cand? best = null; var bestScore = double.MinValue;
            foreach (var c in left)
            {
                if (c.Fresh ? newFull : knownFull) continue;
                var share = Engine.IsEarned(c.Why) ? Engine.EarnedShare : 1;
                var same = c.Artist.Length > 0 ? res.Count(r => r.Artist == c.Artist) : 0;
                var adj = c.Score - same * (Engine.Repeat * share) - (c.Artist.Length > 0 && c.Artist == before ? Engine.BackToBack * share : 0)
                    + ((c.Fresh ? newBehind : !newBehind && res.Count > 0) ? Engine.ShareLift : 0);
                if (adj > bestScore) { bestScore = adj; best = c; }
            }
            left.RemoveAt(left.FindIndex(c => ReferenceEquals(c, best))); res.Add(best!);
        }
        return res;
    }

    [Fact]
    public void The_picks_are_the_ones_a_look_at_every_song_gives()
    {
        var rnd = new Random(24);
        for (var round = 0; round < 400; round++)
        {
            var songs = Songs(rnd, rnd.Next(1, 120), rnd.Next(1, 25), rnd.Next(3) switch { 0 => 0.02, 1 => 0.3, _ => 1.2 }, rnd.NextDouble());
            var take = rnd.Next(1, 40); var share = rnd.Next(5) / 4.0; var before = "artist " + rnd.Next(5);
            var want = Plainly(songs, take, share, before); var got = Engine.Pick(songs, take, share, before);
            Assert.Equal(want.Count, got.Count);
            for (var i = 0; i < want.Count; i++) Assert.True(ReferenceEquals(want[i], got[i]), $"round {round}, pick {i}");
        }
    }

    [Fact]
    public void Best_first_keeps_songs_of_the_same_score_in_their_order()
    {
        var mixed = Songs(new Random(8), 5_000, 90, 0.4, 0.5); mixed = mixed.OrderBy(c => c.Artist, StringComparer.Ordinal).ToList();
        Assert.Equal(mixed.OrderByDescending(c => c.Score), Engine.BestFirst(mixed), ReferenceEqualityComparer.Instance);
    }

    [Fact]
    public void A_big_library_of_songs_scored_nearly_alike_is_not_gone_through_for_each_pick()
    {
        var songs = Songs(new Random(5), 30_000, 1_500, 0.01, 0.01); Engine.Pick(songs, 60, 0.5, "");
        var best = Enumerable.Range(0, 5).Min(_ => { var sw = Stopwatch.StartNew(); Engine.Pick(songs, 60, 0.5, ""); return sw.Elapsed.TotalMilliseconds; });
        Assert.True(best < 15, $"{best:0.0} ms");   // (it was about 30 to 60)
    }
}
