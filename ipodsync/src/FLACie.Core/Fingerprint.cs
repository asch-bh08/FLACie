namespace FLACie.Core;

/// <summary>
/// "What's this song?" against the owner's own library (owner, 6 Dec: "like Shazam: listen to songs playing and identify them, then play that song,
/// the same remix version"). Shazam's way: the loudest points of the sound's spectrum over time (peaks) are paired with peaks just after them, and each
/// pair (both frequencies and the time between them) is a hash. A song's hashes are kept with when they happen; a clip's hashes are looked up, and the
/// song where many of them line up at ONE time difference is the one playing (and that difference is where in it the clip is). Noise and a phone's mic
/// lose some peaks but rarely move them, and a remix is a different set of hashes, so the exact version is found. Pure, unit-tested; FingerprintIndex
/// keeps them, the server's RecogniseService fills it from the library.
/// </summary>
public static class Fingerprint
{
    /// <summary>Samples a second the sound is worked on at (mono).</summary>
    public const int Rate = 8000;
    const int Fft = 1024, Hop = 256;          // 128 ms windows every 32 ms
    /// <summary>Seconds a hash's time step is.</summary>
    public const double StepSeconds = Hop / (double)Rate;
    // the bands peaks are looked for in (FFT bins of 7.8 Hz): ~100 Hz to ~3.4 kHz, where melodies and voices are and a phone's mic hears well
    static readonly int[] Bands = [13, 25, 40, 60, 90, 130, 190, 280, 435];
    const int FanOut = 5, MaxDt = 63, MinDt = 1;

    /// <summary>One hash: a pair of peaks, and when the first of them is (in steps of <see cref="StepSeconds"/>).</summary>
    public readonly record struct Hash(uint Key, int At);

    /// <summary>The hashes of [pcm] (mono floats at <see cref="Rate"/>).</summary>
    public static List<Hash> Of(ReadOnlySpan<float> pcm)
    {
        var peaks = Peaks(pcm);
        var hashes = new List<Hash>(peaks.Count * FanOut);
        for (var i = 0; i < peaks.Count; i++)
        {
            var (t1, f1) = peaks[i]; var n = 0;
            for (var j = i + 1; j < peaks.Count && n < FanOut; j++)
            {
                var (t2, f2) = peaks[j];
                var dt = t2 - t1;
                if (dt < MinDt) continue;
                if (dt > MaxDt) break;
                hashes.Add(new Hash(((uint)f1 & 511) << 15 | ((uint)f2 & 511) << 6 | (uint)dt, t1));
                n++;
            }
        }
        return hashes;
    }

    /// <summary>
    /// The spectrum's peaks (time step, bin), in time order: in each band of each frame its loudest bin, kept when it stands out from that band's
    /// recent level; at most 3 a frame (the loudest), so quiet passages and loud ones give about as many.
    /// </summary>
    public static List<(int T, int F)> Peaks(ReadOnlySpan<float> pcm)
    {
        var frames = pcm.Length < Fft ? 0 : 1 + (pcm.Length - Fft) / Hop;
        var peaks = new List<(int, int)>(frames * 3);
        var win = new float[Fft]; for (var i = 0; i < Fft; i++) win[i] = 0.5f - 0.5f * MathF.Cos(2 * MathF.PI * i / (Fft - 1));
        var re = new float[Fft]; var im = new float[Fft]; var mag = new float[Fft / 2];
        var avg = new float[Bands.Length - 1];
        var cand = new List<(float Level, int Bin)>(Bands.Length);
        for (var t = 0; t < frames; t++)
        {
            var off = t * Hop;
            for (var i = 0; i < Fft; i++) { re[i] = pcm[off + i] * win[i]; im[i] = 0; }
            Transform(re, im);
            for (var k = 1; k < Fft / 2; k++) mag[k] = MathF.Log(1e-9f + re[k] * re[k] + im[k] * im[k]);
            cand.Clear();
            for (var b = 0; b < Bands.Length - 1; b++)
            {
                var best = Bands[b];
                for (var k = Bands[b] + 1; k < Bands[b + 1]; k++) if (mag[k] > mag[best]) best = k;
                var lv = mag[best];
                // stands out from what this band has been doing lately (a slow average), so a held note gives one peak, not one a frame
                if (t > 0 && lv > avg[b] + 2.0f) cand.Add((lv - avg[b], best));
                avg[b] = t == 0 ? lv : avg[b] * 0.9f + lv * 0.1f;
            }
            foreach (var c in cand.OrderByDescending(c => c.Level).Take(3).OrderBy(c => c.Bin)) peaks.Add((t, c.Bin));
        }
        return peaks;
    }

    /// <summary>In-place radix-2 FFT.</summary>
    static void Transform(float[] re, float[] im)
    {
        var n = re.Length;
        for (int i = 1, j = 0; i < n; i++)
        {
            var bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) { (re[i], re[j]) = (re[j], re[i]); (im[i], im[j]) = (im[j], im[i]); }
        }
        for (var len = 2; len <= n; len <<= 1)
        {
            var ang = -2 * Math.PI / len; float wr = (float)Math.Cos(ang), wi = (float)Math.Sin(ang);
            for (var i = 0; i < n; i += len)
            {
                float cr = 1, ci = 0;
                for (var k = 0; k < len / 2; k++)
                {
                    int a = i + k, b = a + len / 2;
                    float xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
                    re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
                    var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
                }
            }
        }
    }
}

/// <summary>
/// Every library song's <see cref="Fingerprint"/> hashes, looked up by hash. Songs are numbered as they are added; a clip's best match is the song
/// whose hashes line up with the clip's at one time difference the most times.
/// </summary>
public sealed class FingerprintIndex
{
    readonly Dictionary<uint, List<long>> byKey = [];     // hash -> (song << 20 | at)
    readonly List<string> songs = [];

    public int Songs => songs.Count;

    /// <summary>Adds a song's hashes under [id] (the server uses the track's path).</summary>
    public void Add(string id, IEnumerable<Fingerprint.Hash> hashes)
    {
        var n = songs.Count; songs.Add(id);
        foreach (var h in hashes)
        {
            if (!byKey.TryGetValue(h.Key, out var l)) byKey[h.Key] = l = [];
            l.Add((long)n << 20 | (uint)(h.At & 0xFFFFF));
        }
    }

    /// <summary>The best match for a clip: the song, how many hashes lined up, the runner-up's count, and where in the song the clip starts (s).</summary>
    public sealed record Match(string Id, int Score, int Next, double AtSeconds)
    {
        /// <summary>Enough hashes agree, and clearly more than for any other song: a real match, not a coincidence.</summary>
        public bool Sure => Score >= 12 && Score >= Next * 2 + 4;
    }

    public Match? Best(IReadOnlyList<Fingerprint.Hash> clip)
    {
        var votes = new Dictionary<long, int>();   // (song, time difference) -> count
        foreach (var h in clip)
        {
            if (!byKey.TryGetValue(h.Key, out var l)) continue;
            foreach (var e in l)
            {
                var song = e >> 20; var at = (int)(e & 0xFFFFF);
                var k = song << 21 | (uint)((at - h.At) & 0x1FFFFF);
                votes[k] = votes.GetValueOrDefault(k) + 1;
            }
        }
        if (votes.Count == 0) return null;
        // the best time difference per song, then the two best songs
        var perSong = votes.GroupBy(v => v.Key >> 21).Select(g => g.MaxBy(v => v.Value)).OrderByDescending(v => v.Value).Take(2).ToList();
        var top = perSong[0];
        var diff = (int)(top.Key & 0x1FFFFF); if (diff > 0xFFFFF) diff -= 0x200000;
        return new Match(songs[(int)(top.Key >> 21)], top.Value, perSong.Count > 1 ? perSong[1].Value : 0, diff * Fingerprint.StepSeconds);
    }
}
