using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>"What's this song?" against the library (owner, 6 Dec): a clip from anywhere in a song, with noise, finds that song and where it is.</summary>
public class FingerprintTests
{
    /// <summary>A made-up "song": a melody of notes with harmonics over a bass line and a drum tick, from [seed], [seconds] long.</summary>
    static float[] Song(int seed, double seconds)
    {
        var rnd = new Random(seed);
        var n = (int)(seconds * Fingerprint.Rate);
        var x = new float[n];
        var note = 0; double f = 0, bass = 0;
        for (var i = 0; i < n; i++)
        {
            if (i % (Fingerprint.Rate / 8) == 0) { note++; f = 220 * Math.Pow(2, rnd.Next(0, 36) / 12.0); if (note % 4 == 0) bass = 55 * Math.Pow(2, rnd.Next(0, 12) / 12.0); }
            var t = i / (double)Fingerprint.Rate;
            // a melody with its harmonics, a second voice a fifth up an octave, a bass line, a drum tick: enough strong peaks to thin, as real music has
            x[i] = (float)(0.4 * Math.Sin(2 * Math.PI * f * t) + 0.15 * Math.Sin(2 * Math.PI * 2 * f * t) + 0.12 * Math.Sin(2 * Math.PI * 3 * f * t)
                + 0.2 * Math.Sin(2 * Math.PI * f * 3 * t * (1 + (note % 3) * 0.12)) + 0.25 * Math.Sin(2 * Math.PI * bass * t)
                + (i % (Fingerprint.Rate / 2) < 80 ? (rnd.NextDouble() - 0.5) : 0));
        }
        return x;
    }

    static float[] Clip(float[] song, double from, double seconds, double noise, int seed)
    {
        var rnd = new Random(seed);
        var a = (int)(from * Fingerprint.Rate); var n = (int)(seconds * Fingerprint.Rate);
        var c = new float[n];
        for (var i = 0; i < n; i++) c[i] = 0.6f * song[a + i] + (float)((rnd.NextDouble() - 0.5) * 2 * noise);
        return c;
    }

    static FingerprintIndex Library(params (string Id, float[] Pcm)[] songs)
    {
        var ix = new FingerprintIndex();
        foreach (var (id, pcm) in songs) ix.Add(id, Fingerprint.Of(pcm));
        return ix;
    }

    [Fact]
    public void A_noisy_clip_from_the_middle_finds_its_song_and_where_it_is()
    {
        var a = Song(1, 120); var b = Song(2, 120); var c = Song(3, 120);
        var ix = Library(("a", a), ("b", b), ("c", c));
        var m = ix.Best(Fingerprint.Of(Clip(b, 61.3, 8, noise: 0.25, seed: 9)));
        Assert.NotNull(m);
        Assert.Equal("b", m!.Id);
        Assert.True(m.Sure, $"{m}");
        Assert.InRange(m.AtSeconds, 61.3 - 0.1, 61.3 + 0.1);
    }

    [Fact]
    public void A_remix_is_told_apart_from_the_original()
    {
        // the "remix": the same first half, then something else (another bass line and melody)
        var orig = Song(5, 120);
        var remix = Song(5, 120); var other = Song(6, 120);
        Array.Copy(other, 60 * Fingerprint.Rate, remix, 60 * Fingerprint.Rate, 60 * Fingerprint.Rate);
        var ix = Library(("original", orig), ("remix", remix));
        Assert.Equal("remix", ix.Best(Fingerprint.Of(Clip(remix, 80, 8, 0.2, 3)))!.Id);
        Assert.Equal("original", ix.Best(Fingerprint.Of(Clip(orig, 80, 8, 0.2, 4)))!.Id);
    }

    [Fact]
    public void A_song_not_in_the_library_is_not_a_sure_match()
    {
        var ix = Library(("a", Song(11, 90)), ("b", Song(12, 90)), ("c", Song(13, 90)));
        var m = ix.Best(Fingerprint.Of(Clip(Song(99, 90), 30, 8, 0.2, 5)));
        Assert.True(m is null || !m.Sure, $"{m}");
    }

    /// <summary>Through a phone: no bass, a clip that starts between the song's 32 ms steps, noise (owner, 7 Dec: "30 s of God's Plan and it said
    /// some random song").</summary>
    static float[] Phone(float[] song, double from, double seconds, int seed)
    {
        var c = Clip(song, from, seconds, 0.15, seed);
        // a crude high-pass (~300 Hz): the speaker and mic lose the bass
        float prev = 0, prevOut = 0; const float a = 0.8f;
        for (var i = 0; i < c.Length; i++) { var y = a * (prevOut + c[i] - prev); prev = c[i]; c[i] = prevOut = y; }
        return c;
    }

    [Fact]
    public void A_phone_heard_clip_off_the_grid_is_sure_from_the_store()
    {
        var songs = Enumerable.Range(20, 6).Select(i => ($"s{i}", (IReadOnlyList<Fingerprint.Hash>)Fingerprint.Of(Song(i, 120)))).ToList();
        var store = FingerprintStore.Build(songs);
        var m = store.Top(Fingerprint.Query(Phone(Song(23, 120), 47.0123, 5, 8)), 2)[0];
        Assert.Equal("s23", m.Id);
        Assert.True(m.Sure, $"{m}");
        Assert.InRange(m.AtSeconds, 47.0123 - 0.1, 47.0123 + 0.1);
    }

    [Fact]
    public void Built_in_two_passes_it_is_the_same_as_from_a_list()
    {
        var songs = Enumerable.Range(30, 3).Select(i => ($"s{i}", (IReadOnlyList<Fingerprint.Hash>)Fingerprint.Of(Song(i, 60)))).ToList();
        var q = Fingerprint.Query(Clip(Song(31, 60), 20.05, 5, 0.1, 2));
        Assert.Equal(FingerprintStore.Build(songs).Top(q), FingerprintStore.Build(() => songs).Top(q));
    }

    // the whole library's index is 857 MB on the server: read where it is needed, never held whole (16 Dec, work order 9)
    [Fact]
    public void A_saved_index_answers_the_same_from_disk_without_being_held_in_memory()
    {
        var rnd = new Random(5);
        List<Fingerprint.Hash> Song() => Enumerable.Range(0, 4000).Select(i => new Fingerprint.Hash((uint)rnd.Next(1 << 24), i)).ToList();
        var songs = Enumerable.Range(0, 20).Select(i => ($"song {i}", (IReadOnlyList<Fingerprint.Hash>)Song())).ToList();
        var clip = songs[7].Item2.Skip(1000).Take(300).Select(h => new Fingerprint.Hash(h.Key, h.At - 1000)).ToList();
        var built = FingerprintStore.Build(songs);
        var file = Path.GetTempFileName();
        try
        {
            built.Save(file);
            var before = GC.GetAllocatedBytesForCurrentThread();
            using var ix = FingerprintStore.Load(file)!;
            Assert.InRange(GC.GetAllocatedBytesForCurrentThread() - before, 0, 4_000_000);   // (the table of hashes alone is 64 MB)
            Assert.Equal("song 7", ix.Top(clip)[0].Id);
            Assert.Equal(built.Top(clip), ix.Top(clip));
            Assert.Equal(songs.Select(x => x.Item1), ix.Ids);
        }
        finally { File.Delete(file); }
    }

    [Fact]
    public void A_cut_short_index_file_is_not_used()
    {
        var file = Path.GetTempFileName();
        try
        {
            FingerprintStore.Build([("a", [new Fingerprint.Hash(5, 1), new Fingerprint.Hash(6, 2)])]).Save(file);
            using (var f = File.OpenWrite(file)) f.SetLength(f.Length - 4);
            Assert.Null(FingerprintStore.Load(file));
        }
        finally { File.Delete(file); }
    }
}
