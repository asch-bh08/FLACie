using FLACie.Core;
using FLACie.Server;
using Xunit;

// Hum to search (queue 1b5): the helper's answer becomes the caller's own songs, best first; a song they don't have, or a poor match, is left out.
public class HumTests
{
    static Track T(string path, string title) => new(path, title, "Band", "Alb", "Band", 1, 1, 1000, 2000, "k" + title, 0, TrackSource.Jellyfin);

    [Fact]
    public void The_helpers_answer_becomes_the_callers_songs_best_first()
    {
        var mine = new Dictionary<string, Track> { ["Music/A/1.flac"] = T("/a/1", "One"), ["Music/A/2.flac"] = T("/a/2", "Two") };
        var json = """{"songs":[{"path":"Music/A/2.flac","score":0.91},{"path":"Music/Other/9.flac","score":0.8},{"path":"Music/A/1.flac","score":0.62},{"path":"Music/A/1.flac","score":0.2}],"steps":30}""";
        var hits = HumMatch.Read(json, p => mine.GetValueOrDefault(p));
        Assert.Equal(["Two", "One"], hits.Select(h => h.Song.Title));
        Assert.Equal(91, hits[0].Sure);
    }

    [Fact]
    public void Nothing_heard_or_a_bad_answer_is_no_songs()
    {
        Assert.Empty(HumMatch.Read("""{"songs":[],"steps":2}""", _ => null));
        Assert.Empty(HumMatch.Read("not json", _ => null));
        Assert.Empty(HumMatch.Read("""{"songs":[{"path":"x","score":0.3}]}""", _ => T("/x", "X")));   // too poor a match to show
    }
}
