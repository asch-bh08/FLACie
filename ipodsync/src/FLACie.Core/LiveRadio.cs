using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// Real live radio (owner, 12 Dec: "real radio stations through radio-browser.info ... based on location ... but can filter"): the free, open
/// radio-browser.info directory. Near you first by the device's own country (its language setting, no GPS and no IP look-up), then the most liked;
/// filters for genre (tag), language and name. Ported to Kotlin (library/LiveRadio.kt) so the phone lists the same stations.
/// </summary>
public static class LiveRadio
{
    public sealed record Station(string Id, string Name, string Url, string Favicon, IReadOnlyList<string> Tags, string Country, string CountryCode,
        string Language, string Codec, int Bitrate, int Votes)
    {
        /// <summary>"MP3 128 kbps", "AAC", or "" when the directory does not say.</summary>
        public string Quality => (Codec.Length > 0 ? Codec.ToUpperInvariant() : "") + (Bitrate > 0 ? (Codec.Length > 0 ? " " : "") + Bitrate + " kbps" : "");
    }

    /// <summary>The stations of a radio-browser answer that work (its last check passed, an id and an address): one per name, as listed.</summary>
    public static List<Station> Parse(string json)
    {
        var res = new List<Station>();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.ValueKind != JsonValueKind.Array) return res;
        foreach (var e in doc.RootElement.EnumerateArray())
        {
            string S(string k) => e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "").Trim() : "";
            int I(string k) => e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : 0;
            var id = S("stationuuid"); var name = S("name");
            var url = S("url_resolved"); if (url.Length == 0) url = S("url");
            if (id.Length == 0 || name.Length == 0 || url.Length == 0 || I("lastcheckok") != 1) continue;
            if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) continue;
            // HLS and playlist files: not every player takes them (an audio stream plays everywhere)
            if (I("hls") == 1 || url.Contains(".m3u", StringComparison.OrdinalIgnoreCase) || url.EndsWith(".pls", StringComparison.OrdinalIgnoreCase)) continue;
            if (!names.Add(name)) continue;
            var tags = S("tags").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(t => t.ToLowerInvariant()).Distinct().ToList();
            res.Add(new Station(id, name, url, S("favicon"), tags, PlainCountry(S("country")), S("countrycode").ToUpperInvariant(), S("language"), S("codec"), I("bitrate"), I("votes")));
        }
        return res;
    }

    /// <summary>The device's country first, then the most liked (the directory's votes).</summary>
    public static List<Station> Order(IEnumerable<Station> s, string? country) =>
        s.OrderByDescending(x => country is { Length: > 0 } && x.CountryCode.Equals(country, StringComparison.OrdinalIgnoreCase)).ThenByDescending(x => x.Votes).ToList();

    public static List<Station> Filter(IEnumerable<Station> s, string? tag = null, string? language = null, string? query = null, string? country = null) =>
        s.Where(x => tag is not { Length: > 0 } || x.Tags.Any(t => t.Equals(tag.Trim(), StringComparison.OrdinalIgnoreCase)))
         .Where(x => language is not { Length: > 0 } || x.Language.Split(',', StringSplitOptions.TrimEntries).Any(l => l.Equals(language.Trim(), StringComparison.OrdinalIgnoreCase)))
         .Where(x => country is not { Length: > 0 } || x.CountryCode.Equals(country.Trim(), StringComparison.OrdinalIgnoreCase))
         .Where(x => query is not { Length: > 0 } || SearchRank.Words(query).All(w => SearchRank.Words(x.Name).Any(n => n.StartsWith(w, StringComparison.Ordinal)) || x.Name.Contains(w, StringComparison.OrdinalIgnoreCase)))
         .ToList();

    /// <summary>"en-GB" -> "GB": the country part of the device's language setting ("" when it has none).</summary>
    public static string CountryFromLocale(string? locale)
    {
        if (locale is null) return "";
        var parts = locale.Replace('_', '-').Split('-', StringSplitOptions.RemoveEmptyEntries);
        var c = parts.Skip(1).FirstOrDefault(p => p.Length == 2 && p.All(char.IsLetter));
        return c?.ToUpperInvariant() ?? "";
    }

    /// <summary>The directory's search for working stations, most liked first (a server is put in front: any of its mirrors answers it).</summary>
    public static string SearchPath(string? country, string? tag = null, string? name = null, string? language = null, int limit = 120)
    {
        var q = new List<string> { "hidebroken=true", "order=votes", "reverse=true", "limit=" + limit };
        if (country is { Length: > 0 }) q.Add("countrycode=" + Uri.EscapeDataString(country.ToUpperInvariant()));
        if (tag is { Length: > 0 }) q.Add("tag=" + Uri.EscapeDataString(tag.Trim().ToLowerInvariant()));
        if (name is { Length: > 0 }) q.Add("name=" + Uri.EscapeDataString(name.Trim()));
        if (language is { Length: > 0 }) q.Add("language=" + Uri.EscapeDataString(language.Trim().ToLowerInvariant()));
        return "/json/stations/search?" + string.Join('&', q);
    }

    public const string Prefix = "/api/radio/live/";

    /// <summary>A station as a song for the player: endless (no length), played through this server (an http station on an https page would be blocked).</summary>
    public static Track AsTrack(Station s) =>
        new(Prefix + Uri.EscapeDataString(s.Id), s.Name, "Live radio" + (s.Country.Length > 0 ? " · " + s.Country : ""), "Live radio", "Live radio", 0, 0, 0, 0,
            s.Favicon.Length > 0 ? Art.ExternalKey(s.Favicon) : null, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), TrackSource.Cloud, Genre: s.Tags.FirstOrDefault() ?? "");

    public static bool IsLive(Track t) => t.Path.StartsWith(Prefix, StringComparison.Ordinal);

    /// <summary>The directory's long official country names said as people say them.</summary>
    public static string PlainCountry(string c) => c switch
    {
        "The United Kingdom Of Great Britain And Northern Ireland" => "United Kingdom",
        "The United States Of America" => "United States",
        "The Netherlands" => "Netherlands",
        "The Russian Federation" => "Russia",
        "Korea, Republic Of" or "The Republic Of Korea" => "South Korea",
        _ => c.StartsWith("The ", StringComparison.Ordinal) ? c[4..] : c,
    };

    /// <summary>The genres offered as filter chips.</summary>
    public static readonly string[] Genres = ["pop", "rock", "dance", "hip hop", "jazz", "classical", "indie", "electronic", "chill", "country", "news", "talk"];
}
