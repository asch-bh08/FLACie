using System.Net;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// Any song link pasted into search (owner, 11 Dec: "the ability to search a link in the search bar"): which service it is from, the one address
/// that names its title and artist without an account or a key, and how to read that answer. The song is then found and played like any search hit.
///   Deezer: its open API. Apple Music: iTunes' lookup. Spotify: its public embed page. SoundCloud and YouTube: their oEmbed answers.
///   Tidal and Amazon Music: their public page's title and description tags (best effort: neither offers an open lookup).
/// Pure: the server fetches; only these hosts are ever asked, for ids of each service's own shape.
/// </summary>
public static partial class LinkSongs
{
    public sealed record Ask(string Service, string FetchUrl, Kind How, string Url);
    public enum Kind { DeezerApi, ItunesLookup, SpotifyEmbed, OEmbed, PageMeta }
    public sealed record Found(string Artist, string Title, long DurationMs, string? ArtUrl);

    /// <summary>Services whose link is the very upload to play (flacie-ytdl reads it); the rest are looked up by name.</summary>
    public static bool ExactUpload(Ask a) => a.Service is not ("Spotify" or "Deezer" or "Apple Music" or "Tidal" or "Amazon Music");

    [GeneratedRegex(@"^https://open\.spotify\.com/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?(?:embed/)?track/([A-Za-z0-9]{22})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex Spotify();
    [GeneratedRegex(@"^https://(?:www\.)?deezer\.com/(?:[a-z]{2}/)?track/(\d{1,20})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex Deezer();
    [GeneratedRegex(@"^https://(?:geo\.)?music\.apple\.com/[a-z]{2}/(?:album/[^/?#]*/\d{1,20}\?(?:[^#]*&)?i=(\d{1,20})|song/(?:[^/?#]*/)?(\d{1,20}))", RegexOptions.IgnoreCase)] private static partial Regex Apple();
    [GeneratedRegex(@"^https://(?:listen\.|www\.)?tidal\.com/(?:browse/)?track/(\d{1,20})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex Tidal();
    [GeneratedRegex(@"^https://music\.amazon\.(?:com|co\.uk|de|fr|it|es|ca|com\.au|co\.jp|in|com\.br|com\.mx)/(?:tracks/(B[0-9A-Z]{9})|albums/(B[0-9A-Z]{9})\?(?:[^#]*&)?trackAsin=(B[0-9A-Z]{9}))", RegexOptions.IgnoreCase)] private static partial Regex Amazon();

    /// <summary>What to ask about a pasted song link, or null when it is not one (a playlist, an album, a profile, anything else).</summary>
    public static Ask? Recognise(string? text)
    {
        var u = (text ?? "").Trim();
        if (u.Length == 0 || u.Contains(' ')) return null;
        if (Spotify().Match(u) is { Success: true } s) return new("Spotify", $"https://open.spotify.com/embed/track/{s.Groups[1].Value}", Kind.SpotifyEmbed, u);
        if (Deezer().Match(u) is { Success: true } d) return new("Deezer", $"https://api.deezer.com/track/{d.Groups[1].Value}", Kind.DeezerApi, u);
        if (Apple().Match(u) is { Success: true } a) return new("Apple Music", $"https://itunes.apple.com/lookup?id={(a.Groups[1].Success ? a.Groups[1].Value : a.Groups[2].Value)}&entity=song", Kind.ItunesLookup, u);
        if (Tidal().Match(u) is { Success: true } t) return new("Tidal", $"https://tidal.com/browse/track/{t.Groups[1].Value}", Kind.PageMeta, u);
        if (Amazon().Match(u) is { Success: true } z)
        {
            var host = new Uri(u).Host;
            var id = z.Groups[1].Success ? z.Groups[1].Value : z.Groups[3].Value;
            return new("Amazon Music", $"https://{host}/tracks/{id}", Kind.PageMeta, u);
        }
        if (PlaylistLinks.SongLink(u) is not { } song) return null;
        if (song.Service is "SoundCloud" or "YouTube")
            return new(song.Service, song.Service == "SoundCloud"
                ? $"https://soundcloud.com/oembed?format=json&url={Uri.EscapeDataString(song.Url)}"
                : $"https://www.youtube.com/oembed?format=json&url={Uri.EscapeDataString(song.Url)}", Kind.OEmbed, song.Url);
        // one of the other sites flacie-ytdl plays (Bandcamp, Mixcloud, ...): its own page's title tags
        return new(song.Service, song.Url, Kind.PageMeta, song.Url);
    }

    /// <summary>The answer to <see cref="Ask.FetchUrl"/> as a song, or null when it names none.</summary>
    public static Found? Read(Ask ask, string body)
    {
        try
        {
            switch (ask.How)
            {
                case Kind.DeezerApi:
                {
                    var j = JsonNode.Parse(body);
                    var title = (string?)j?["title"]; var artist = (string?)j?["artist"]?["name"];
                    if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(artist)) return null;
                    return new(artist!, title!, ((long?)j?["duration"] ?? 0) * 1000, (string?)j?["album"]?["cover_xl"]);
                }
                case Kind.ItunesLookup:
                {
                    var r = (JsonNode.Parse(body)?["results"] as JsonArray)?.FirstOrDefault(x => (string?)x?["wrapperType"] == "track");
                    var title = (string?)r?["trackName"]; var artist = (string?)r?["artistName"];
                    if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(artist)) return null;
                    return new(artist!, title!, (long?)r?["trackTimeMillis"] ?? 0, ((string?)r?["artworkUrl100"])?.Replace("100x100", "600x600"));
                }
                case Kind.SpotifyEmbed:
                {
                    var m = NextData().Match(body);
                    if (!m.Success) return null;
                    var e = FindTrack(JsonNode.Parse(m.Groups[1].Value));
                    if (e is null) return null;
                    var title = (string?)e["name"] ?? (string?)e["title"];
                    var artist = (e["artists"] as JsonArray)?.Select(a => (string?)a?["name"]).FirstOrDefault(n => !string.IsNullOrWhiteSpace(n)) ?? (string?)e["subtitle"];
                    if (string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(artist)) return null;
                    return new(artist!, title!, (long?)e["duration"] ?? 0, null);
                }
                case Kind.OEmbed:
                {
                    var j = JsonNode.Parse(body);
                    var title = (string?)j?["title"] ?? ""; var author = (string?)j?["author_name"] ?? "";
                    if (title.Length == 0) return null;
                    if (ask.Service == "YouTube") { var (a, t) = PlaylistLinks.CleanYouTube(title, author); return new(a, t, 0, (string?)j?["thumbnail_url"]); }
                    // SoundCloud's title is "Song by Artist"
                    var by = title.LastIndexOf(" by ", StringComparison.Ordinal);
                    return by > 0 ? new(title[(by + 4)..].Trim(), title[..by].Trim(), 0, (string?)j?["thumbnail_url"]) : new(author, title, 0, (string?)j?["thumbnail_url"]);
                }
                default:
                    return FromPage(body);
            }
        }
        catch (Exception) { return null; }
    }

    /// <summary>When an upload's own lookup can't be reached: the names in its address ("soundcloud.com/some-dj/dreamer-remix" is "Dreamer Remix" by
    /// "Some Dj"), so the row still shows and plays from the link. Null for an address that names nothing (a YouTube video id).</summary>
    public static Found? FromAddress(Ask ask)
    {
        if (!ExactUpload(ask) || !Uri.TryCreate(ask.Url, UriKind.Absolute, out var u)) return null;
        var parts = u.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2 || u.Host.Contains("youtu", StringComparison.OrdinalIgnoreCase)) return null;
        static string Pretty(string slug) => string.Join(' ', Uri.UnescapeDataString(slug).Split('-', '_').Where(w => w.Length > 0).Select(w => char.ToUpperInvariant(w[0]) + w[1..]));
        return new(Pretty(parts[0]), Pretty(parts[^1]), 0, null);
    }

    /// <summary>A song's public page: its og:title and og:description ("Song - Artist", "Song by Artist", "Listen to Song by Artist on ...").</summary>
    public static Found? FromPage(string html)
    {
        string? Meta(string prop) { var m = Regex.Match(html, $@"<meta[^>]+(?:property|name)=""{Regex.Escape(prop)}""[^>]+content=""([^""]*)""", RegexOptions.IgnoreCase); return m.Success ? WebUtility.HtmlDecode(m.Groups[1].Value).Trim() : null; }
        var title = Meta("og:title") ?? ""; var desc = Meta("og:description") ?? "";
        var musician = Meta("music:musician_description") ?? Meta("twitter:audio:artist_name");
        var art = Meta("og:image");
        if (musician is { Length: > 0 } && title.Length > 0) return new(musician, StripBy(title), 0, art);
        foreach (var s in new[] { title, desc })
        {
            var m = Regex.Match(s, @"^(?:Listen to\s+)?(.+?)\s+by\s+(.+?)(?:\s+on\s+.+)?$", RegexOptions.IgnoreCase);
            if (m.Success) return new(m.Groups[2].Value.Trim(), m.Groups[1].Value.Trim(), 0, art);
        }
        var dash = Regex.Match(title, @"^(.+?)\s+[-–]\s+(.+)$");
        return dash.Success ? new(dash.Groups[2].Value.Trim(), dash.Groups[1].Value.Trim(), 0, art) : null;
    }
    static string StripBy(string t) { var i = t.LastIndexOf(" by ", StringComparison.OrdinalIgnoreCase); return i > 0 ? t[..i].Trim() : t; }

    static JsonObject? FindTrack(JsonNode? n)
    {
        if (n is JsonObject o)
        {
            if ((o["name"] is not null || o["title"] is not null) && o["artists"] is JsonArray) return o;
            foreach (var kv in o) if (FindTrack(kv.Value) is { } hit) return hit;
        }
        else if (n is JsonArray a) foreach (var x in a) if (FindTrack(x) is { } hit) return hit;
        return null;
    }
    [GeneratedRegex(@"<script[^>]*id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.Singleline)] private static partial Regex NextData();
}
