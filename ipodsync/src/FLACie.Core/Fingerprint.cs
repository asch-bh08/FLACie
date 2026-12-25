namespace FLACie.Core;

/// <summary>
/// "What's this song?" against the owner's own library (owner, 6 Dec: "…"). Shazam's way: the loudest points of the sound's spectrum over time (peaks) are paired with peaks just after them, and each
/// pair (both frequencies and the time between them) is a hash. A song's hashes are kept with when they happen; a clip's hashes are looked up, and the
/// song where many of them line up at ONE time difference is the one playing (and that difference is where in it the clip is). A remix is a different
/// set of hashes, so the exact version is found. Pure, unit-tested; FingerprintStore keeps them, the server's RecogniseService fills it.
/// <para>Version 3 (owner, 7 Dec: "…"): version 1 took the loudest peaks,
/// and in most songs those are the bass, which a phone's speaker and mic never hear; and its peaks moved when a clip started off the song's 32 ms
/// grid. Version 3 looks from ~300 Hz up, takes each peak against its own frequency's recent level (so the mic's colour doesn't choose them), as the
/// highest point of its neighbourhood, and keeps more of them. Tried on 150 library songs through three made-up phone mics (no bass, a room, noise):
/// version 1 found 160 of 225 10 s clips; version 3 is sure of 224, none wrong, and of 201 from 4 s.</para>
/// </summary>
public static class Fingerprint
{
    /// <summary>Which way the hashes are made: an index made another way is made again (<see cref="FingerprintV1"/> answers until then).</summary>
    public const int Version = 3;
    /// <summary>Samples a second the sound is worked on at (mono).</summary>
    public const int Rate = 8000;
    const int Fft = 1024, Hop = 256;          // 128 ms windows every 32 ms
    /// <summary>Seconds a hash's time step is.</summary>
    public const double StepSeconds = Hop / (double)Rate;
    // the FFT bins (7.8 Hz each) peaks are looked for in: ~300 Hz to ~3.8 kHz, what a phone's speaker plays and its mic hears
    const int Lo = 38, Hi = 486;
    // a peak is the highest point within this many frames and bins of it, and stands this far (natural log of power) above its bin's recent level
    const int NearT = 2, NearF = 5; const float Over = 1.0f;
    const int PerFrame = 4, MaxDt = 63;
    // a song keeps a peak when fewer than [SongKeep] stronger ones are within [ThinFrames] of it (~10 a second), pairing each with the next [SongFan];
    // a clip keeps more and pairs more, so the song's own pairs are among its even when the mic lost or added some
    const int ThinFrames = 8, SongKeep = 5, SongFan = 5, ClipKeep = 9, ClipFan = 12;
    /// <summary>How many starting points a fraction of a step apart a clip is looked at from (a clip rarely starts on the song's 32 ms grid).</summary>
    public const int Shifts = 4;

    /// <summary>One hash: a pair of peaks, and when the first of them is (in steps of <see cref="StepSeconds"/>).</summary>
    public readonly record struct Hash(uint Key, int At);

    /// <summary>A song's hashes, for the index ([pcm]: mono floats at <see cref="Rate"/>).</summary>
    public static List<Hash> Of(ReadOnlySpan<float> pcm) => Pairs(Peaks(pcm, SongKeep), SongFan);

    /// <summary>
    /// A heard clip's hashes: looked at from <see cref="Shifts"/> starting points a quarter step apart, each with more peaks and pairs than a song
    /// keeps. The shifts' votes land on one time difference or its neighbour, which <see cref="FingerprintStore.Top"/> counts together.
    /// </summary>
    public static List<Hash> Query(ReadOnlySpan<float> pcm)
    {
        var all = new List<Hash>();
        for (var s = 0; s < Shifts; s++)
        {
            var off = s * Hop / Shifts;
            if (pcm.Length - off < Fft) break;
            all.AddRange(Pairs(Peaks(pcm[off..], ClipKeep), ClipFan));
        }
        return all;
    }

    static List<Hash> Pairs(List<(int T, int F)> peaks, int fan)
    {
        var hashes = new List<Hash>(peaks.Count * fan);
        for (var i = 0; i < peaks.Count; i++)
        {
            var (t1, f1) = peaks[i]; var n = 0;
            for (var j = i + 1; j < peaks.Count && n < fan; j++)
            {
                var (t2, f2) = peaks[j];
                var dt = t2 - t1;
                if (dt < 1) continue;
                if (dt > MaxDt) break;
                hashes.Add(new Hash(((uint)f1 & 511) << 15 | ((uint)f2 & 511) << 6 | (uint)dt, t1));
                n++;
            }
        }
        return hashes;
    }

    /// <summary>The spectrum's peaks (time step, bin), in time order.</summary>
    public static List<(int T, int F)> Peaks(ReadOnlySpan<float> pcm) => Peaks(pcm, SongKeep);

    static List<(int T, int F)> Peaks(ReadOnlySpan<float> pcm, int keep)
    {
        var frames = pcm.Length < Fft ? 0 : 1 + (pcm.Length - Fft) / Hop;
        const int W = Hi - Lo;
        // each bin less its own slow average ("whitened"): what stands out, whatever the speaker and mic did to the sound's colour
        var w = new float[frames * W];
        var win = Spectrum.Hann(Fft); var re = new float[Fft]; var im = new float[Fft]; var mean = new float[W];
        for (var t = 0; t < frames; t++)
        {
            var off = t * Hop;
            for (var i = 0; i < Fft; i++) { re[i] = pcm[off + i] * win[i]; im[i] = 0; }
            Spectrum.Transform(re, im);
            for (var k = 0; k < W; k++)
            {
                var b = Lo + k;
                var v = MathF.Log(1e-9f + re[b] * re[b] + im[b] * im[b]);
                mean[k] = t == 0 ? v : mean[k] * 0.95f + v * 0.05f;
                w[t * W + k] = v - mean[k];
            }
        }
        var peaks = new List<(int, int)>(frames * PerFrame); var levels = new List<float>(frames * PerFrame);
        var cand = new List<(float Level, int Bin)>();
        for (var t = NearT; t < frames - NearT; t++)
        {
            cand.Clear();
            for (var k = NearF; k < W - NearF; k++)
            {
                var x = w[t * W + k];
                if (x < Over) continue;
                var top = true;
                for (var dt = -NearT; dt <= NearT && top; dt++)
                {
                    var row = (t + dt) * W;
                    for (var dk = -NearF; dk <= NearF; dk++) if ((dt != 0 || dk != 0) && w[row + k + dk] >= x) { top = false; break; }
                }
                if (top) cand.Add((x, Lo + k));
            }
            foreach (var c in cand.OrderByDescending(c => c.Level).Take(PerFrame).OrderBy(c => c.Bin)) { peaks.Add((t, c.Bin)); levels.Add(c.Level); }
        }
        // thinned: a peak stays when fewer than [keep] stronger ones are near it in time; only its own neighbourhood counts, so a clip and the song
        // it was cut from keep the same peaks wherever the clip starts
        var kept = new List<(int, int)>(peaks.Count);
        for (int i = 0, lo = 0; i < peaks.Count; i++)
        {
            while (peaks[lo].Item1 < peaks[i].Item1 - ThinFrames) lo++;
            var louder = 0;
            for (var j = lo; j < peaks.Count && peaks[j].Item1 <= peaks[i].Item1 + ThinFrames && louder < keep; j++)
                if (levels[j] > levels[i] || (levels[j] == levels[i] && j < i)) louder++;
            if (louder < keep) kept.Add(peaks[i]);
        }
        return kept;
    }
}

/// <summary>The window and FFT the fingerprints share.</summary>
static class Spectrum
{
    public static float[] Hann(int n) { var w = new float[n]; for (var i = 0; i < n; i++) w[i] = 0.5f - 0.5f * MathF.Cos(2 * MathF.PI * i / (n - 1)); return w; }

    /// <summary>In-place radix-2 FFT.</summary>
    public static void Transform(float[] re, float[] im)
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
/// The first way of making hashes (6 Dec), kept only to read an index made that way while the library is fingerprinted again with
/// <see cref="Fingerprint"/>: the loudest peaks of nine bands from ~100 Hz. A clip is looked at from shifts, as version 3's is.
/// </summary>
public static class FingerprintV1
{
    const int Fft = 1024, Hop = 256;
    static readonly int[] Bands = [13, 25, 40, 60, 90, 130, 190, 280, 435];
    const int MaxDt = 63, ThinFrames = 8;

    public static List<Fingerprint.Hash> Of(ReadOnlySpan<float> pcm) => Pairs(Peaks(pcm, 3), 4);

    public static List<Fingerprint.Hash> Query(ReadOnlySpan<float> pcm)
    {
        var all = new List<Fingerprint.Hash>();
        for (var s = 0; s < Fingerprint.Shifts; s++)
        {
            var off = s * Hop / Fingerprint.Shifts;
            if (pcm.Length - off < Fft) break;
            all.AddRange(Pairs(Peaks(pcm[off..], 6), 10));
        }
        return all;
    }

    static List<Fingerprint.Hash> Pairs(List<(int T, int F)> peaks, int fan)
    {
        var hashes = new List<Fingerprint.Hash>(peaks.Count * fan);
        for (var i = 0; i < peaks.Count; i++)
        {
            var (t1, f1) = peaks[i]; var n = 0;
            for (var j = i + 1; j < peaks.Count && n < fan; j++)
            {
                var (t2, f2) = peaks[j]; var dt = t2 - t1;
                if (dt < 1) continue;
                if (dt > MaxDt) break;
                hashes.Add(new(((uint)f1 & 511) << 15 | ((uint)f2 & 511) << 6 | (uint)dt, t1)); n++;
            }
        }
        return hashes;
    }

    static List<(int T, int F)> Peaks(ReadOnlySpan<float> pcm, int keep)
    {
        var frames = pcm.Length < Fft ? 0 : 1 + (pcm.Length - Fft) / Hop;
        var peaks = new List<(int, int)>(frames * 3);
        var win = Spectrum.Hann(Fft);
        var re = new float[Fft]; var im = new float[Fft]; var mag = new float[Fft / 2];
        var avg = new float[Bands.Length - 1];
        var cand = new List<(float Level, int Bin)>(Bands.Length);
        var levels = new List<float>(frames * 3);
        for (var t = 0; t < frames; t++)
        {
            var off = t * Hop;
            for (var i = 0; i < Fft; i++) { re[i] = pcm[off + i] * win[i]; im[i] = 0; }
            Spectrum.Transform(re, im);
            for (var k = 1; k < Fft / 2; k++) mag[k] = MathF.Log(1e-9f + re[k] * re[k] + im[k] * im[k]);
            cand.Clear();
            for (var b = 0; b < Bands.Length - 1; b++)
            {
                var best = Bands[b];
                for (var k = Bands[b] + 1; k < Bands[b + 1]; k++) if (mag[k] > mag[best]) best = k;
                var lv = mag[best];
                if (t > 0 && lv > avg[b] + 2.0f) cand.Add((lv - avg[b], best));
                avg[b] = t == 0 ? lv : avg[b] * 0.9f + lv * 0.1f;
            }
            foreach (var c in cand.OrderByDescending(c => c.Level).Take(3).OrderBy(c => c.Bin)) { peaks.Add((t, c.Bin)); levels.Add(c.Level); }
        }
        var kept = new List<(int, int)>(peaks.Count / 4);
        for (int i = 0, lo = 0; i < peaks.Count; i++)
        {
            while (peaks[lo].Item1 < peaks[i].Item1 - ThinFrames) lo++;
            var louder = 0;
            for (var j = lo; j < peaks.Count && peaks[j].Item1 <= peaks[i].Item1 + ThinFrames && louder < keep; j++)
                if (levels[j] > levels[i] || (levels[j] == levels[i] && j < i)) louder++;
            if (louder < keep) kept.Add(peaks[i]);
        }
        return kept;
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

/// <summary>
/// The whole library's fingerprints packed for lookup (14,400 songs in a few hundred MB): a table of where each of the 2^24 possible hashes starts,
/// then every (song, time) entry as one 32-bit number (15 bits of song, 17 of time: songs up to 70 minutes). One file, which it stays in: looking up a clip reads only the few entries of the clip's own hashes (the owner's library
/// is 857 MB of them, held in memory until 16 Dec), and the system keeps the parts just read in its spare memory.
/// </summary>
public sealed class FingerprintStore : IDisposable
{
    const int Keys = 1 << 24, SongBits = 15, TimeBits = 17;
    const uint Empty = uint.MaxValue;   // (left by an index made before 22 Dec where a song went missing half way)
    const int Magic = 0x46504631;
    public const int MaxSongs = 1 << SongBits;
    readonly Microsoft.Win32.SafeHandles.SafeFileHandle disk;
    readonly long startAt, entriesAt, count;
    public IReadOnlyList<string> Ids { get; }

    FingerprintStore(Microsoft.Win32.SafeHandles.SafeFileHandle disk, long startAt, long count, IReadOnlyList<string> ids) { this.disk = disk; this.startAt = startAt; this.count = count; entriesAt = startAt + (Keys + 1) * 4L; Ids = ids; }
    public void Dispose() => disk.Dispose();

    /// <summary>Where a hash's entries start, and the entries themselves.</summary>
    (uint From, uint[] Found) At(uint key)
    {
        Span<uint> ends = stackalloc uint[2];
        Read(startAt + key * 4L, ends);
        if (ends[1] <= ends[0]) return (ends[0], []);
        var found = new uint[ends[1] - ends[0]];
        Read(entriesAt + ends[0] * 4L, found);
        return (ends[0], found);
    }

    void Read(long at, Span<uint> into)
    {
        var b = System.Runtime.InteropServices.MemoryMarshal.AsBytes(into);
        while (b.Length > 0)
        {
            var n = RandomAccess.Read(disk, b, at);
            if (n <= 0) throw new EndOfStreamException();
            b = b[n..]; at += n;
        }
    }

    /// <summary>
    /// Adds [songs] (an id each, and its hashes as <see cref="Pack"/> gives them) to the index in [file], making it when there is none, and gives the
    /// grown one; null when there is still nothing in it. The old file is copied into the new one a piece at a time with the new entries put in between,
    /// so it costs a few MB and the new songs' own entries ([atOnce] at most, 8 bytes each), not the whole library's: held in memory to be packed, 14,400
    /// songs left the server at 4 GB for good (22 Dec). Songs past <see cref="MaxSongs"/> are left out.
    /// </summary>
    public static FingerprintStore? Grow(string file, IEnumerable<(string Id, byte[] Packed)> songs, int atOnce = 8_000_000)
    {
        var old = Load(file); var ids = old?.Ids.ToList() ?? []; var had = ids.Count;
        var add = new ulong[Math.Min(atOnce, 1 << 16)]; var n = 0;   // the hash, then the entry: in the file's order once sorted
        void Put()
        {
            if (ids.Count == had) return;
            Array.Sort(add, 0, n); Merge(old, ids, add.AsSpan(0, n), file + ".tmp");
            old?.Dispose(); old = null;
            // (Windows puts no file in the place of an open one, and whoever looks songs up still has the old one open: its name goes first there)
            if (OperatingSystem.IsWindows()) File.Delete(file);
            File.Move(file + ".tmp", file, true);
            old = Load(file) ?? throw new IOException("The index just written can't be read"); had = ids.Count; n = 0;
        }
        foreach (var (id, packed) in songs)
        {
            if (ids.Count >= MaxSongs) break;
            if (n > 0 && n + packed.Length / 8 > atOnce) Put();
            if (n + packed.Length / 8 > add.Length) Array.Resize(ref add, Math.Max(n + packed.Length / 8, Math.Min(atOnce, add.Length * 2)));
            var song = (uint)ids.Count; ids.Add(id);
            for (var i = 0; i + 8 <= packed.Length; i += 8)
            {
                var t = BitConverter.ToInt32(packed, i + 4);
                if (t is >= 0 and < 1 << TimeBits) add[n++] = (ulong)(BitConverter.ToUInt32(packed, i) & (Keys - 1)) << 32 | song << TimeBits | (uint)t;
            }
        }
        Put();
        return old;
    }

    static void Merge(FingerprintStore? old, IReadOnlyList<string> ids, ReadOnlySpan<ulong> add, string tmp)
    {
        long was = old?.count ?? 0; var piece = new uint[1 << 16];
        using (var w = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20))
        {
            var head = new BinaryWriter(w);
            head.Write(Magic); head.Write(ids.Count); foreach (var id in ids) head.Write(id);
            head.Write(checked((int)(was + add.Length))); head.Flush();
            // the table: every hash starts later by the new entries before it
            for (int at = 0, j = 0; at <= Keys; at += piece.Length)
            {
                var part = piece.AsSpan(0, Math.Min(piece.Length, Keys + 1 - at));
                if (old is null) part.Clear(); else old.Read(old.startAt + at * 4L, part);
                for (var i = 0; i < part.Length; i++) { while (j < add.Length && (int)(add[j] >> 32) < at + i) j++; part[i] += (uint)j; }
                w.Write(System.Runtime.InteropServices.MemoryMarshal.AsBytes(part));
            }
            // the entries: the old ones up to the end of a hash that has new ones, then those
            long copied = 0; var ends = new uint[1 << 12]; var endsAt = -ends.Length; var held = new uint[1 << 18]; int heldAt = 0, heldN = 0;
            void Copy(long to)
            {
                while (copied < to)
                {
                    if (heldAt == heldN) { heldN = (int)Math.Min(held.Length, was - copied); heldAt = 0; old!.Read(old.entriesAt + copied * 4, held.AsSpan(0, heldN)); }
                    var k = (int)Math.Min(to - copied, heldN - heldAt);
                    w.Write(System.Runtime.InteropServices.MemoryMarshal.AsBytes(held.AsSpan(heldAt, k))); heldAt += k; copied += k;
                }
            }
            Span<byte> one = stackalloc byte[4];
            for (var j = 0; j < add.Length; j++)
            {
                var key = (int)(add[j] >> 32);
                if (old is not null && (j == 0 || (int)(add[j - 1] >> 32) != key))
                {
                    if (key + 1 >= endsAt + ends.Length) { endsAt = key + 1; old.Read(old.startAt + endsAt * 4L, ends.AsSpan(0, Math.Min(ends.Length, Keys + 1 - endsAt))); }
                    Copy(ends[key + 1 - endsAt]);
                }
                BitConverter.TryWriteBytes(one, (uint)add[j]); w.Write(one);
            }
            Copy(was);
        }
    }

    /// <summary>The songs that best match a clip, best first: how many hashes lined up, and where in the song the clip starts.</summary>
    public List<FingerprintIndex.Match> Top(IReadOnlyList<Fingerprint.Hash> clip, int n = 3)
    {
        // each song entry counts once per time difference (a clip looked at from several shifts finds the same entry more than once)
        var seen = new HashSet<long>();
        var votes = new Dictionary<long, int>();
        foreach (var h in clip)
        {
            var k = h.Key & (Keys - 1);
            var (from, found) = At(k);
            for (var j = 0; j < found.Length; j++)
            {
                var e = found[j]; if (e == Empty) continue;
                var i = from + (uint)j;
                long song = e >> TimeBits; var t = (int)(e & ((1 << TimeBits) - 1));
                var d = (uint)((t - h.At) & 0x1FFFFF);
                if (!seen.Add((long)i << 21 | d)) continue;
                var key = song << 21 | d;
                votes[key] = votes.GetValueOrDefault(key) + 1;
            }
        }
        // a time difference and its neighbours together: a clip off the song's 32 ms grid splits its votes between two
        var best = votes.GroupBy(v => v.Key >> 21).Select(g =>
        {
            var b = g.MaxBy(v => v.Value + votes.GetValueOrDefault(v.Key - 1) + votes.GetValueOrDefault(v.Key + 1));
            return (b.Key, Value: b.Value + votes.GetValueOrDefault(b.Key - 1) + votes.GetValueOrDefault(b.Key + 1));
        }).OrderByDescending(v => v.Value).Take(n + 1).ToList();
        var res = new List<FingerprintIndex.Match>();
        for (var i = 0; i < Math.Min(n, best.Count); i++)
        {
            var diff = (int)(best[i].Key & 0x1FFFFF); if (diff > 0xFFFFF) diff -= 0x200000;
            res.Add(new FingerprintIndex.Match(Ids[(int)(best[i].Key >> 21)], best[i].Value, i + 1 < best.Count ? best[i + 1].Value : 0, diff * Fingerprint.StepSeconds));
        }
        return res;
    }

    public static FingerprintStore? Load(string file)
    {
        try
        {
            string[] ids; long startAt, count;
            using (var r = new BinaryReader(File.OpenRead(file)))
            {
                if (r.ReadInt32() != Magic) return null;
                ids = new string[r.ReadInt32()]; for (var i = 0; i < ids.Length; i++) ids[i] = r.ReadString();
                count = r.ReadInt32(); startAt = r.BaseStream.Position;
                if (r.BaseStream.Length != startAt + (Keys + 1 + count) * 4L) return null;   // cut short (a full disk): made again instead
            }
            // (a newer index may take the file's place while this one is open: its own copy stays readable until it is let go)
            return new FingerprintStore(File.OpenHandle(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, FileOptions.RandomAccess), startAt, count, ids);
        }
        catch (Exception e) when (e is IOException or EndOfStreamException) { return null; }
    }

    /// <summary>A song's hashes as kept between runs (8 bytes each), and back.</summary>
    public static byte[] Pack(IReadOnlyList<Fingerprint.Hash> hs) { var b = new byte[hs.Count * 8]; for (var i = 0; i < hs.Count; i++) { BitConverter.TryWriteBytes(b.AsSpan(i * 8), hs[i].Key); BitConverter.TryWriteBytes(b.AsSpan(i * 8 + 4), hs[i].At); } return b; }
    public static List<Fingerprint.Hash> Unpack(byte[] b) { var l = new List<Fingerprint.Hash>(b.Length / 8); for (var i = 0; i + 8 <= b.Length; i += 8) l.Add(new(BitConverter.ToUInt32(b, i), BitConverter.ToInt32(b, i + 4))); return l; }
}
