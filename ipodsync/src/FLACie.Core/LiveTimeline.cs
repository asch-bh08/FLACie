using System.Globalization;
using System.Text;

namespace FLACie.Core;

/// <summary>
/// What a live station said is on, along one player's own stream: each name or advert at the second of sound it came with. The station's words
/// reach the server before the player plays that moment (its cushion of banked sound), so what to show is asked by the player's own position
/// (owner, 16 Dec: "…").
/// </summary>
public sealed class LiveTimeline
{
    /// <summary>What is heard at one moment: the name as sent ("" when none), the address sent with it, whether it is an advert, the second the
    /// song began at (below 0: before tuning in; null: not known) and, with no name, the second the quiet began at. [AdsEnd]: the station said its
    /// adverts are over and has named nothing since: that is the radio, whatever it is. [SongAt]: with no name, the second the station says its next song begins at.</summary>
    public sealed record Moment(string Raw, string Url, bool Ad, double? Start, double? QuietFrom, bool AdsEnd = false, double? SongAt = null);

    /// <summary>Stations leave the name out for a moment between two songs (KISS: about 3 s): the song before stays shown that long.</summary>
    public const double ShortGapSecs = 5;
    /// <summary>After the adverts, this long with nothing named and no advert is the radio again.</summary>
    public const double UnnamedSecs = 20;
    /// <summary>No song for this long by the station's own list is an ad break, not a presenter between two songs ...</summary>
    public const double LongGapSecs = 75;
    /// <summary>... and is taken for one this long after the last song (<see cref="QuietHabit"/>'s shortest wait), so a presenter's goodbye to it is heard.</summary>
    public const double LongGapWaitSecs = 8;
    /// <summary>Whether [m], heard at [pos], is adverts by the station's list of songs (Heart, Capital and Smooth mark none, but say when the next song comes; 4m4).</summary>
    public static bool LongGap(Moment m, double pos) => m is { Raw.Length: 0, Ad: false, AdsEnd: false, SongAt: { } next, QuietFrom: { } quiet } && next - quiet >= LongGapSecs && pos >= quiet + LongGapWaitSecs;
    const int Keep = 200;
    readonly List<(double At, string Key, Moment M)> list = [];
    bool network;   // (a station of the network that sends an address with every song, and one for "nothing on")

    /// <summary>The station's words [meta] (StreamTitle='...'; and whatever else it sends) came [secs] into the sound.</summary>
    public void Add(string meta, double secs)
    {
        if (meta.Length == 0) return;
        string raw = IcyMetaReader.Title(meta), url = IcyMetaReader.Url(meta);
        // a name without a letter in it (Times Radio: "_") is none, and from a station that never named a song it says nothing at all: no quiet, so no adverts (4v5)
        if (NoName(raw)) { lock (list) if (list.Count == 0) return; raw = ""; }
        var over = IsAdsEnd(raw);
        var ad = !over && IsAd(raw) || raw.Length == 0 && IcyMetaReader.Field(meta, "adw_ad='") == "true";
        // no name and no address at all, where the address is always there between songs: the first advert or two of a break, 9 to 30 s before the first one it
        // marks (eight breaks of eight on seven of its stations, 27 Dec; 4m4). A presenter comes with the address for "nothing on"
        network |= PlanetRadio.IsNetwork(url);
        ad |= network && raw.Length == 0 && meta.Contains("StreamUrl='';", StringComparison.OrdinalIgnoreCase);
        // an advert's own name is no song's, and the address with it is still the song's before
        if (ad || over) raw = url = "";
        lock (list)
        {
            var last = list.Count > 0 ? list[^1].M : null;
            over = over || !ad && raw.Length == 0 && last?.AdsEnd == true;
            var key = raw + "|" + (raw.Length > 0 ? "" : ad ? "ad" : over ? "end" + url : url);
            if (last is not null && list[^1].Key == key) return;
            // (adverts after the word that they were over are the next break, not the one before going on)
            var quiet = raw.Length > 0 ? (double?)null : last is { Raw.Length: 0 } && last.AdsEnd == over ? last.QuietFrom : secs;
            // the first name on a connection is the song already playing: its start only when the station says it
            var said = SaidStarts(meta, secs);
            var start = raw.Length == 0 ? null : said.On ?? (list.Count == 0 ? null : secs);
            list.Add((secs, key, new(raw, url, ad, start, quiet, over, raw.Length == 0 && !ad ? said.Next : null)));
            if (list.Count > Keep) list.RemoveAt(0);
        }
    }

    /// <summary>What the player hears [pos] seconds into the sound; null when the station has said nothing.</summary>
    public Moment? Heard(double pos)
    {
        lock (list)
        {
            if (list.Count == 0) return null;
            var i = list.FindLastIndex(x => x.At <= pos);
            if (i < 0) return list[0].M;
            var m = list[i].M;
            if (m.Raw.Length > 0 || m.Ad || m.QuietFrom is not { } q || pos - q >= ShortGapSecs) return m;
            var before = list.FindLastIndex(i, x => x.M.Raw.Length > 0 || x.M.Ad);
            return before >= 0 && !list[before].M.Ad ? list[before].M : m;
        }
    }

    /// <summary>The second of sound after [pos] at which what is heard changes next, null when nothing more has been said yet.</summary>
    public double? NextAfter(double pos)
    {
        lock (list)
        {
            for (var i = 0; i < list.Count; i++)
            {
                var (at, _, m) = list[i];
                // a name left out: the song before stays for a moment, so the change is heard at its end, unless a name comes first (Heard)
                if (m.Raw.Length == 0 && !m.Ad && i > 0 && m.QuietFrom is { } q)
                {
                    at = Math.Max(at, q + ShortGapSecs);
                    if (i + 1 < list.Count && list[i + 1].At <= at) continue;
                }
                if (at > pos) return at;
            }
            return null;
        }
    }

    /// <summary>Where to come back to after the break heard at second [from]: the first song named after it, or the presenter talking into it, and when it was
    /// named. [kind] says what a moment is ("ad", "jingle", "talk", "song", "" not known). Null: nothing but the break so far, or adverts again since.</summary>
    public (double At, double Named)? BackAfter(double from, Func<Moment, string> kind, double now = 0)
    {
        lock (list)
        {
            var begins = -1;
            for (var i = 0; i < list.Count; i++)
            {
                if (list[i].At <= from) continue;
                var m = list[i].M; var k = m.Ad ? "ad" : kind(m);
                if (k == "talk") { if (begins < 0) begins = i; continue; }
                if (m.Raw.Length == 0 || k is "ad" or "jingle") { if (k != "jingle") begins = -1; continue; }
                // a name with an advert straight after it was no song
                if (i + 1 < list.Count && list[i + 1].At - list[i].At < LiveTape.SureSecs && (list[i + 1].M.Ad || kind(list[i + 1].M) == "ad")) { begins = -1; continue; }
                var named = list[i].At; var at = m.Start is { } st && st > from && st < named + 1 ? Math.Min(st, named) : named;
                if (begins >= 0) at = Math.Min(at, list[begins].At);
                // a station that doesn't mark its adverts names a song a moment late: a little more before it, so its first bar is there
                else if (i > 0 && !list[i - 1].M.Ad && kind(list[i - 1].M) == "") at = Math.Max(from, at - 2);
                return (Math.Max(0, at), named);
            }
            // the adverts are over and no song is named: the presenter, or songs the station doesn't name (KISS, for minutes on end; 17 Dec, 2a9). The radio
            // all the same, so it is gone back to rather than waiting for a name
            return begins >= 0 && now - list[begins].At >= UnnamedSecs ? (list[begins].At, list[begins].At) : null;
        }
    }

    /// <summary>Something is sent as a name, without one letter or digit in it.</summary>
    public static bool NoName(string name) => name.Length > 0 && !name.Any(char.IsLetterOrDigit);

    /// <summary>A name that marks an advert, not a song (Greatest Hits Radio: "AD 6", "STOP ADBREAK 1").</summary>
    public static bool IsAd(string name) => System.Text.RegularExpressions.Regex.IsMatch(name, @"^(AD \d+|(START|STOP|END) AD ?BREAK( \d+)?|.*\bcontinues? after (this|the) (short )?break\b.*)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>A station's own words sent as a song's "artist - title" (its name with a slogan or a jingle, or a web address): no song. [found]: the
    /// catalog or the station's network has a picture for it, so it is one whatever it is called (the band of the same name on that station).</summary>
    public static bool IsStationWords(string artist, string title, string station, bool found = false)
    {
        if (found) return false;
        static string[] Words(string x) => [.. System.Text.RegularExpressions.Regex.Split(x.ToLowerInvariant().Replace("'", "").Replace("\u2019", ""), @"[^\p{L}\p{N}]+").Where(w => w.Length > 0 && w is not ("uk" or "the" or "24" or "7"))];
        var full = Words(station);
        var name = Words(LiveRadio.ShortName(station));
        // the station's name, and each longer part of what it calls itself (its slogan)
        var own = System.Text.RegularExpressions.Regex.Split(station, @"\s*[:|(\[\])]|\s+[-\u2013\u2014]\s+").Select(Words).Where(p => p.Length >= 3).Append(name).Where(p => p.Length > 0).Select(p => string.Join(' ', p)).ToHashSet();
        bool Own(string side)
        {
            if (System.Text.RegularExpressions.Regex.IsMatch(side, @"\bwww\.|\.(com|co\.uk|net|org|fm)\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) return true;
            var w = Words(side);
            // "Lab FM" of "Lab FM London"
            return own.Contains(string.Join(' ', w)) || w.Length > 1 && w.Any(x => x is "fm" or "radio") && full.Take(w.Length).SequenceEqual(w);
        }
        return Own(artist) || Own(title);
    }

    /// <summary>The word that the adverts are over ("STOP ADBREAK 1"). Some stations leave it up for ten minutes, over songs they don't name (KISSTORY, 27 Dec): taken for
    /// an advert, that break never ended, and the next one was not covered (4m4).</summary>
    public static bool IsAdsEnd(string name) => System.Text.RegularExpressions.Regex.IsMatch(name, @"^(STOP|END) AD ?BREAK( \d+)?$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>The station's latest words are an advert: one is on, or about to be heard (so the DJ's line can be made ready).</summary>
    public bool AdNext { get { lock (list) return list.Count > 0 && list[^1].M.Ad; } }

    /// <summary>A network's word for what is on, as one of "song", "ad", "jingle", "talk" ("" when it says nothing we know).</summary>
    public static string Kind(string type)
    {
        bool Has(params string[] words) => words.Any(w => type.Contains(w, StringComparison.OrdinalIgnoreCase));
        return Has("song", "music") ? "song" : Has("advert", "commercial", "spot") ? "ad" : Has("jingle", "sweeper", "promo", "ident") ? "jingle" : Has("link", "talk", "voice", "news", "speech") ? "talk" : "";
    }

    // Global's stations (Heart, Capital, Smooth) send the songs around now with their start times, and the clock of this moment of the sound: the
    // latest one begun by then is the song on air, and the first one after it the next
    static (double? On, double? Next) SaidStarts(string meta, double secs)
    {
        var info = IcyMetaReader.Field(meta, "track_info='");
        if (info.Length == 0 || !DateTime.TryParseExact(IcyMetaReader.Field(meta, "UTC='"), "yyyyMMdd'T'HHmmss.fff", CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var at)) return default;
        var now = (at - DateTime.UnixEpoch).TotalSeconds;
        var bytes = new byte[info.Length];
        if (!Convert.TryFromBase64String(info.PadRight((info.Length + 3) / 4 * 4, '='), bytes, out var n)) return default;
        double? best = null, next = null;
        try
        {
            var p = 0;
            if (Pack(bytes.AsSpan(0, n), ref p) is not List<object?> items) return default;
            foreach (var o in items.OfType<Dictionary<string, object?>>())
            {
                if (o.GetValueOrDefault("@") is not long t) continue;
                if (t <= now + 1) best = best is null || t > best ? t : best; else next = next is null || t < next ? t : next;
            }
        }
        catch (Exception e) when (e is IndexOutOfRangeException or ArgumentException or InvalidDataException) { return default; }
        // a start more than 20 minutes back isn't this song's
        return (best is { } b && now - b < 1200 ? secs - (now - b) : null, next is { } x && x - now < 1200 ? secs + (x - now) : null);
    }

    // the little of MessagePack those stations use: lists, maps, short text and numbers
    static object? Pack(ReadOnlySpan<byte> b, ref int p, int deep = 0)
    {
        if (deep > 4) throw new InvalidDataException();
        var c = b[p++];
        if (c < 0x80) return (long)c;
        if (c < 0x90) { var d = new Dictionary<string, object?>(); for (var i = c & 15; i > 0; i--) { var k = Pack(b, ref p, deep + 1) as string ?? throw new InvalidDataException(); d[k] = Pack(b, ref p, deep + 1); } return d; }
        if (c < 0xa0) { var l = new List<object?>(); for (var i = c & 15; i > 0; i--) l.Add(Pack(b, ref p, deep + 1)); return l; }
        if (c < 0xc0) { var s = Encoding.UTF8.GetString(b.Slice(p, c & 31)); p += c & 31; return s; }
        if (c == 0xc0) return null;
        if (c is 0xc2 or 0xc3) return c == 0xc3;
        if (c is >= 0xcc and <= 0xd3) { var n = 1 << (c & 3); long v = 0; for (var i = 0; i < n; i++) v = v << 8 | b[p++]; return v; }
        if (c == 0xd9) { int n = b[p++]; var s = Encoding.UTF8.GetString(b.Slice(p, n)); p += n; return s; }
        throw new InvalidDataException();
    }
}
