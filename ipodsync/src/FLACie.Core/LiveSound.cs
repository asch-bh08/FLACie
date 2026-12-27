namespace FLACie.Core;

/// <summary>
/// Where in a song a live station is, by the sound itself (owner, 16 Dec, queue 1s7): one player's own stream keeps its last seconds, they are matched as
/// "…" matches a clip, and the answer says when the song began on this stream. It is right however the station names its songs: joined part way
/// through, the presenter talking over the start, the name sent early. Only worked out while somebody is looking at the lyrics.
/// </summary>
public sealed class LiveSound
{
    public const double ClipSecs = 10, EverySecs = 8;
    public const int MaxTries = 6;
    readonly object gate = new();
    byte[] ring = [];
    int filled, at;
    double perSec, end;
    readonly Dictionary<string, (int Tries, DateTime Last, double? Start)> songs = new(StringComparer.Ordinal);

    /// <summary>Sound that has just gone to the player: [per] bytes a second, its end [endSecs] into the stream.</summary>
    public void Keep(ReadOnlySpan<byte> b, double per, double endSecs)
    {
        lock (gate)
        {
            var size = (int)(per * ClipSecs);
            if (size <= 0) return;
            if (ring.Length != size) { ring = new byte[size]; filled = at = 0; }
            perSec = per; end = endSecs;
            if (b.Length > size) b = b[^size..];
            var first = Math.Min(b.Length, size - at);
            b[..first].CopyTo(ring.AsSpan(at)); b[first..].CopyTo(ring);
            at = (at + b.Length) % size; filled = Math.Min(size, filled + b.Length);
        }
    }

    /// <summary>The last ten seconds and where in the stream they began; null with less than eight.</summary>
    public (byte[] Sound, double From)? Clip()
    {
        lock (gate)
        {
            if (ring.Length == 0 || filled < perSec * 8) return null;
            var res = new byte[filled]; var from = (at - filled + ring.Length) % ring.Length;
            var first = Math.Min(filled, ring.Length - from);
            ring.AsSpan(from, first).CopyTo(res); ring.AsSpan(0, filled - first).CopyTo(res.AsSpan(first));
            return (res, end - filled / perSec);
        }
    }

    /// <summary>Whether [song] (as the station names it) should be matched now, [pos] into the stream.</summary>
    public bool Due(string song, double pos, DateTime now)
    {
        lock (gate)
        {
            if (!songs.TryGetValue(song, out var s)) return true;
            if (s.Start is { } st) { if (Current(st, pos)) return false; songs.Remove(song); return true; }
            return s.Tries < MaxTries && (now - s.Last).TotalSeconds >= EverySecs;
        }
    }

    public void Trying(string song, DateTime now)
    {
        lock (gate)
        {
            if (songs.Count > 50) songs.Clear();
            songs[song] = songs.TryGetValue(song, out var s) ? (s.Tries + 1, now, s.Start) : (1, now, null);
        }
    }

    /// <summary>A clip that began [from] seconds into the stream is [at] seconds into the song.</summary>
    public void Placed(string song, double from, double at)
    {
        lock (gate) songs[song] = songs.TryGetValue(song, out var s) ? (s.Tries, s.Last, from - at) : (1, DateTime.MinValue, from - at);
    }

    /// <summary>The second of the stream the song began at, as its sound says (below 0: before tuning in); null when not matched.</summary>
    public double? StartOf(string song, double pos)
    {
        lock (gate) return songs.TryGetValue(song, out var s) && s.Start is { } st && Current(st, pos) ? st : null;
    }

    /// <summary>The songs placed on the player's connection before this one, whose second 0 was [shift] seconds of sound earlier than this one's (4s1).</summary>
    public void From(LiveSound before, double shift)
    {
        List<(string Song, double Start)> had;
        lock (before.gate) had = [.. before.songs.Where(x => x.Value.Start is not null).Select(x => (x.Key, x.Value.Start!.Value))];
        lock (gate) foreach (var (song, start) in had) songs.TryAdd(song, (1, DateTime.MinValue, start - shift));
    }

    // the same song later in the day is another playing of it
    static bool Current(double start, double pos) => pos - start < 1200;

    /// <summary>The matched song is the one the station named, whichever way round it sent the two and whatever follows the title ("(feat. ...)").</summary>
    public static bool Same((string Artist, string Title) named, (string Artist, string Title) got)
    {
        static string K(string x) => string.Join(' ', SearchRank.Words(x.Replace("&", " and ")));
        static bool Like(string a, string b) => a.Length > 0 && b.Length > 0 && (a == b || a.StartsWith(b + " ", StringComparison.Ordinal) || b.StartsWith(a + " ", StringComparison.Ordinal));
        string a = K(named.Artist), t = K(named.Title), ga = K(got.Artist), gt = K(got.Title);
        // one artist in common is enough with the title the same and the sound agreeing ("Dom Dolla, Solomun and Skepta" is Shazam's "Dom Dolla & Solomun")
        HashSet<string> Each(string x) => [.. System.Text.RegularExpressions.Regex.Split(x, @"\s*(?:,|&|\+|/|\band\b|\bx\b|\bvs\b\.?|\bwith\b|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b)\s*", System.Text.RegularExpressions.RegexOptions.IgnoreCase).Select(K).Where(y => y.Length > 1)];
        return Like(t, gt) && Each(named.Artist).Overlaps(Each(got.Artist)) || Like(t, gt) && (a.Length == 0 || Like(a, ga) || a.Contains(ga, StringComparison.Ordinal) || ga.Contains(a, StringComparison.Ordinal)) || Like(t, ga) && Like(a, gt);
    }
}
