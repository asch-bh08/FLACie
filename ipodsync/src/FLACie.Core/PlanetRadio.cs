using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// Song names for stations whose stream names nothing (queue 1a9a, owner 13 Dec: "is there not a reliable way to check"). KISS and the other
/// Bauer stations send an empty StreamTitle; their network lists every station's song on air in one answer (listenapi.planetradio.co.uk), with
/// when it started and how long it is. A song counts only while it is on (a finished one shows the station's own name instead).
/// </summary>
public static class PlanetRadio
{
    public const string ListUrl = "https://listenapi.planetradio.co.uk/api9.2/stations/GB?premium=1";

    public sealed record Song(string Artist, string Title, string Image, DateTime StartUtc, int Seconds);
    public sealed record Station(string Code, string Name, string Logo, IReadOnlyList<(string Host, string Stem)> Streams, Song? Now);

    /// <summary>One of the network's events, as a station's stream points to it: [Type] is "Song" for a song (anything else: an advert, a jingle, talk).</summary>
    public sealed record Event(string Artist, string Title, string Image, string Type, DateTime? StartUtc = null);

    /// <summary>An address the stream gave that is one of the network's own events (https, its host, a real event number): the only kind ever asked.</summary>
    public static bool IsEventUrl(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps && u.Host == "listenapi.planetradio.co.uk"
        && System.Text.RegularExpressions.Regex.IsMatch(u.AbsolutePath, @"^/api[\d.]+/eventdata/\d+$");

    /// <summary>Any address of the network's in the stream, also the one with no event (".../eventdata/-1"): this station marks its adverts.</summary>
    public static bool IsNetwork(string? url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Host == "listenapi.planetradio.co.uk";

    public static Event? ParseEvent(string json)
    {
        try
        {
            using var d = JsonDocument.Parse(json);
            var r = d.RootElement;
            string S(string n) => r.ValueKind == JsonValueKind.Object && r.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
            var type = S("eventType");
            return type.Length == 0 ? null : new Event(S("eventSongArtist"), S("eventSongTitle"), S("eventImageUrl"), type, UkToUtc(S("eventStart")));
        }
        catch (JsonException) { return null; }
    }

    public static List<Station> Parse(string json)
    {
        var res = new List<Station>();
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return res;
            foreach (var e in doc.RootElement.EnumerateArray())
            {
                static string S(JsonElement o, string k) => o.ValueKind == JsonValueKind.Object && o.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
                var code = S(e, "stationCode");
                if (code.Length == 0) continue;
                var streams = new List<(string, string)>();
                if (e.TryGetProperty("stationStreams", out var ss) && ss.ValueKind == JsonValueKind.Array)
                    foreach (var s in ss.EnumerateArray())
                        if (Key(S(s, "streamUrl")) is { } k) streams.Add(k);
                Song? now = null;
                if (e.TryGetProperty("stationNowPlaying", out var np) && np.ValueKind == JsonValueKind.Object && S(np, "nowPlayingTrack") is { Length: > 0 } title)
                {
                    var secs = np.TryGetProperty("nowPlayingDuration", out var d) && d.ValueKind == JsonValueKind.Number && d.TryGetInt32(out var n) ? n : 0;
                    if (UkToUtc(S(np, "nowPlayingTime")) is { } at && secs > 0)
                        now = new Song(S(np, "nowPlayingArtist"), title, S(np, "nowPlayingImage"), at, secs);
                }
                res.Add(new Station(code, S(e, "stationName"), S(e, "stationListenBarLogo"), streams, now));
            }
        }
        catch (JsonException) { }
        return res;
    }

    /// <summary>A stream address as host + file name without its ending or the paid-for suffix ("kissdance.aac", "kissdance_premhigh.aac" -> kissdance).</summary>
    static (string Host, string Stem)? Key(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return null;
        var file = u.Segments.LastOrDefault()?.Trim('/') ?? "";
        var dot = file.LastIndexOf('.'); if (dot > 0) file = file[..dot];
        foreach (var tail in new[] { "_premhigh", "_premlow", "_prem", "_high", "_low", "_mob" })
            if (file.EndsWith(tail, StringComparison.OrdinalIgnoreCase)) { file = file[..^tail.Length]; break; }
        return file.Length == 0 ? null : (u.Host.ToLowerInvariant(), file.ToLowerInvariant());
    }

    /// <summary>The network's station that a live stream belongs to: the same server and the same stream file name.</summary>
    public static Station? Match(string streamUrl, IEnumerable<Station> all) =>
        Key(streamUrl) is { } k ? all.FirstOrDefault(s => s.Streams.Any(x => x.Host == k.Host && x.Stem == k.Stem)) : null;

    /// <summary>Whether the song is on now (from its start to its end, plus 30 s for a list that's a little late).</summary>
    public static bool IsCurrent(Song s, DateTime utcNow) => utcNow >= s.StartUtc && utcNow <= s.StartUtc.AddSeconds(s.Seconds + 30);

    /// <summary>"2026-12-13 22:23:18" in UK time (the network's clock) as UTC.</summary>
    public static DateTime? UkToUtc(string text)
    {
        if (!DateTime.TryParseExact(text, "yyyy-MM-dd HH:mm:ss", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var local)) return null;
        // UK summer time by its own rule (last Sunday of March to last Sunday of October, at 01:00 UTC), so a server without time-zone data agrees
        static DateTime LastSunday(int y, int m) { var d = new DateTime(y, m, DateTime.DaysInMonth(y, m), 1, 0, 0, DateTimeKind.Utc); return d.AddDays(-(int)d.DayOfWeek); }
        var asUtc = DateTime.SpecifyKind(local, DateTimeKind.Utc);
        var summer = asUtc.AddHours(-1) >= LastSunday(local.Year, 3) && asUtc.AddHours(-1) < LastSunday(local.Year, 10);
        return summer ? asUtc.AddHours(-1) : asUtc;
    }
}
