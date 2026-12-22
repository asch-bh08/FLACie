using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text;

namespace FLACie.Server;

/// <summary>
/// A SoundCloud HLS track as one plain file (9 Dec: 70% of SoundCloud's tracks are HLS only, so remixes fell back to YouTube's version):
/// the playlist's init segment (with the track's whole length added, an 'mehd' box), then every segment as it comes, one after another.
/// That is a fragmented MP4 that the web's audio element and the phone's player both play from a plain address, with Range, through the same
/// proxy as YouTube's links. (A file-wide 'sidx' index was tried first: ffmpeg, as Chrome, then took the file for 10 s long; without it, it
/// reads the length from the segments and seeks, checked on a real SoundCloud track.) Encrypted HLS is never touched (the helper skips it).
/// </summary>
public sealed class HlsFile
{
    /// <summary>One piece of the file: a URL (or the init held in memory, Bytes set), its size, and its length in milliseconds.</summary>
    public sealed record Part(string? Url, byte[]? Bytes, long Size, long Ms);

    public IReadOnlyList<Part> Parts { get; }
    public long Total { get; }
    readonly long[] starts;

    public HlsFile(IReadOnlyList<Part> parts)
    {
        Parts = parts;
        starts = new long[parts.Count];
        long at = 0;
        for (var i = 0; i < parts.Count; i++) { starts[i] = at; at += parts[i].Size; }
        Total = at;
    }

    /// <summary>The playlist's init URL (EXT-X-MAP) and its segments with their lengths (EXTINF, seconds); null for a master playlist or none.</summary>
    public static (string Init, List<(string Url, double Sec)> Segs)? ParsePlaylist(string m3u8, Uri baseUri)
    {
        string? init = null; var segs = new List<(string, double)>(); double sec = 0;
        foreach (var raw in m3u8.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0) continue;
            if (line.StartsWith("#EXT-X-STREAM-INF", StringComparison.Ordinal)) return null;   // a master playlist: the helper asks for a media one
            if (line.StartsWith("#EXT-X-KEY", StringComparison.Ordinal) && !line.Contains("METHOD=NONE", StringComparison.Ordinal)) return null;   // encrypted
            if (line.StartsWith("#EXT-X-MAP:", StringComparison.Ordinal))
            {
                var i = line.IndexOf("URI=\"", StringComparison.Ordinal);
                if (i >= 0) { var j = line.IndexOf('"', i + 5); init = new Uri(baseUri, line[(i + 5)..j]).ToString(); }
            }
            else if (line.StartsWith("#EXTINF:", StringComparison.Ordinal))
                double.TryParse(line[8..].Split(',')[0], NumberStyles.Float, CultureInfo.InvariantCulture, out sec);
            else if (!line.StartsWith('#')) { segs.Add((new Uri(baseUri, line).ToString(), sec)); sec = 0; }
        }
        return init is null || segs.Count == 0 ? null : (init, segs);
    }

    /// <summary>
    /// The init segment with an 'mehd' box (the fragments' whole length, in the movie's timescale) in its 'mvex', so a player that reads only the
    /// header (the phone's) knows how long the track is; the init as it was when it has no mvex or already says.
    /// </summary>
    public static byte[] WithLength(byte[] init, long totalMs)
    {
        int Find(string type, int from, int end)
        {
            for (var o = from; o + 8 <= end;)
            {
                var size = (int)BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(o));
                if (size < 8) return -1;
                if (Encoding.ASCII.GetString(init, o + 4, 4) == type) return o;
                o += size;
            }
            return -1;
        }
        var moov = Find("moov", 0, init.Length);
        if (moov < 0) return init;
        var moovEnd = moov + (int)BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(moov));
        var mvhd = Find("mvhd", moov + 8, moovEnd); var mvex = Find("mvex", moov + 8, moovEnd);
        if (mvhd < 0 || mvex < 0 || init[mvhd + 8] != 0) return init;   // (version 1 headers: as they are)
        var mvexEnd = mvex + (int)BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(mvex));
        if (Find("mehd", mvex + 8, mvexEnd) >= 0) return init;
        var timescale = BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(mvhd + 20));
        var mehd = new byte[16];
        BinaryPrimitives.WriteUInt32BigEndian(mehd, 16); "mehd"u8.CopyTo(mehd.AsSpan(4));
        BinaryPrimitives.WriteUInt32BigEndian(mehd.AsSpan(12), (uint)(totalMs * timescale / 1000));
        var o2 = new byte[init.Length + 16];
        init.AsSpan(0, mvex + 8).CopyTo(o2); mehd.CopyTo(o2.AsSpan(mvex + 8)); init.AsSpan(mvex + 8).CopyTo(o2.AsSpan(mvex + 24));
        BinaryPrimitives.WriteUInt32BigEndian(o2.AsSpan(moov), BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(moov)) + 16);
        BinaryPrimitives.WriteUInt32BigEndian(o2.AsSpan(mvex), BinaryPrimitives.ReadUInt32BigEndian(init.AsSpan(mvex)) + 16);
        return o2;
    }

    static readonly ConcurrentDictionary<string, (HlsFile F, DateTime At)> built = new();

    /// <summary>The file for a playlist URL: the playlist, then every piece's size at once (a 1-byte ranged read each, 16 at a time); kept 30 min.</summary>
    public static async Task<HlsFile?> Load(HttpClient http, string playlistUrl, CancellationToken ct)
    {
        if (built.TryGetValue(playlistUrl, out var hit) && DateTime.UtcNow - hit.At < TimeSpan.FromMinutes(30)) return hit.F;
        var text = await http.GetStringAsync(playlistUrl, ct);
        if (ParsePlaylist(text, new Uri(playlistUrl)) is not { } pl) return null;
        var init = await http.GetByteArrayAsync(pl.Init, ct);
        var sizes = new long[pl.Segs.Count];
        using var gate = new SemaphoreSlim(16);
        await Task.WhenAll(pl.Segs.Select(async (seg, i) =>
        {
            await gate.WaitAsync(ct);
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, seg.Url);
                req.Headers.TryAddWithoutValidation("Range", "bytes=0-0");
                using var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
                sizes[i] = res.Content.Headers.ContentRange?.Length ?? 0;
            }
            finally { gate.Release(); }
        }));
        if (sizes.Any(x => x <= 0)) return null;
        var f = Build(init, pl.Segs.Select((s, i) => (s.Url, sizes[i], (long)Math.Round(s.Sec * 1000))).ToList());
        // (each look-up of a song gives a new address, so an old one is never asked for again)
        foreach (var (k, v) in built) if (DateTime.UtcNow - v.At > TimeSpan.FromMinutes(30)) built.TryRemove(k, out _);
        built[playlistUrl] = (f, DateTime.UtcNow);
        return f;
    }

    /// <summary>The init (with its length), then the segments.</summary>
    public static HlsFile Build(byte[] init, IReadOnlyList<(string Url, long Size, long Ms)> segs)
    {
        var head = WithLength(init, segs.Sum(x => x.Ms));
        var parts = new List<Part> { new(null, head, head.Length, 0) };
        parts.AddRange(segs.Select(s => new Part(s.Url, null, s.Size, s.Ms)));
        return new HlsFile(parts);
    }

    /// <summary>Bytes a..b (inclusive) of the file, read from the pieces they fall in (closed ranges each).</summary>
    public async Task<byte[]> Read(HttpClient http, long a, long b, CancellationToken ct)
    {
        b = Math.Min(b, Total - 1);
        if (a > b) return [];
        using var ms = new MemoryStream((int)(b - a + 1));
        for (var i = 0; i < Parts.Count && a <= b; i++)
        {
            var p = Parts[i]; long ps = starts[i], pe = ps + p.Size - 1;
            if (pe < a || ps > b) continue;
            long from = Math.Max(a, ps) - ps, to = Math.Min(b, pe) - ps;
            if (p.Bytes is { } mem) ms.Write(mem, (int)from, (int)(to - from + 1));
            else
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, p.Url);
                req.Headers.TryAddWithoutValidation("Range", $"bytes={from}-{to}");
                using var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
                if ((int)res.StatusCode is not (200 or 206)) throw new HttpRequestException($"segment {(int)res.StatusCode}", null, res.StatusCode);
                await res.Content.CopyToAsync(ms, ct);
            }
            a = ps + to + 1;
        }
        return ms.ToArray();
    }
}
