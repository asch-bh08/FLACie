using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>The fingerprints on real songs: run with FLACIE_FP_DIR set to a folder of 16 kHz mono s16 .raw files (skipped otherwise).</summary>
public class FingerprintRealTests(ITestOutputHelper out_)
{
    static float[] Load(string f)
    {
        var b = File.ReadAllBytes(f); var n = b.Length / 4;   // 16 kHz s16 -> 8 kHz: every other sample, averaged
        var x = new float[n];
        for (var i = 0; i < n; i++) x[i] = (BitConverter.ToInt16(b, i * 4) + BitConverter.ToInt16(b, i * 4 + 2)) / 65536f;
        return x;
    }

    [Fact]
    public void Real_songs_with_noise_are_found()
    {
        var dir = Environment.GetEnvironmentVariable("FLACIE_FP_DIR");
        if (dir is null || !Directory.Exists(dir)) return;
        var songs = Directory.GetFiles(dir, "*.raw").ToDictionary(Path.GetFileNameWithoutExtension, Load);
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var hashed = songs.Select(kv => (kv.Key, (IReadOnlyList<Fingerprint.Hash>)Fingerprint.Of(kv.Value))).ToList();
        out_.WriteLine($"indexed {songs.Count} songs in {sw.ElapsedMilliseconds} ms, {hashed.Sum(h => h.Item2.Count) / songs.Values.Sum(v => v.Length / (double)Fingerprint.Rate):0} hashes a second");
        var file = Path.GetTempFileName();
        var ix = FingerprintStore.Grow(file, hashed.Select(h => (h.Key, FingerprintStore.Pack(h.Item2))))!; File.Delete(file);
        var rnd = new Random(3);
        foreach (var (k, pcm) in songs)
            foreach (var at in new[] { 20.0, 75.0, 140.0 })
                foreach (var noise in new[] { 0.0, 0.05, 0.15 })
                {
                    var a = (int)(at * Fingerprint.Rate); var n = 8 * Fingerprint.Rate;
                    var clip = new float[n];
                    for (var i = 0; i < n; i++) clip[i] = 0.5f * pcm[a + i] + (float)((rnd.NextDouble() - .5) * 2 * noise);
                    var m = ix.Top(Fingerprint.Of(clip)).FirstOrDefault();
                    out_.WriteLine($"{k} at {at}s noise {noise}: {m}");
                    Assert.Equal(k, m!.Id);
                }
    }
}
