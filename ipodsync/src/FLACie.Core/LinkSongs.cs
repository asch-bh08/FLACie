using System.Net;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// Any song link pasted into search (owner, 11 Dec: "…"): which service it is from, the one address
/// that names its title and artist without an account or a key, and how to read that answer. The song is then found and played like any search hit.
///   Deezer: its open API. Apple Music: iTunes' lookup. Spotify: its public embed page. SoundCloud and YouTube: their oEmbed answers.
///   Tidal and Amazon Music: their public page's title and description tags (best effort: neither offers an open lookup).
/// Pure: the server fetches; only these hosts are ever asked, for ids of each service's own shape.
/// </summary>
public static partial class LinkSongs
{
    public sealed record Ask(string Service, string FetchUrl, Kind How, string Url);
    public enum Kind { DeezerApi, ItunesLookup, SpotifyEmbed, OEmbed, PageMeta, DeezerArtist, ItunesArtist, DeezerProfile, Redirect }

    /// <summary>What a link other than a song or a list is (owner, 11 Dec 09:45: "…"):
    /// an artist's page (opens that artist in FLACie), a person's profile (their public playlists), or a short share link (followed once, then read again).</summary>
    public enum What { Artist, Profile, Short }
    public sealed record Other(string Service, What Is, string FetchUrl, Kind How, string Url);
    /// <summary>A profile's public playlist: its name, its link (read like any playlist link) and how many songs.</summary>
    public sealed record ProfileList(string Name, string Url, int Count);

    [GeneratedRegex(@"^https://(?:spotify\.link|spotify\.app\.link|deezer\.page\.link|link\.deezer\.com|on\.soundcloud\.com|apple\.co|tidal\.link|amzn\.to)/[A-Za-z0-9_/-]{3,80}(?:[?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex ShortLink();
    [GeneratedRegex(@"^https://open\.spotify\.com/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?(artist|user)/([A-Za-z0-9._-]{2,64})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex SpotifyOther();
    [GeneratedRegex(@"^https://(?:www\.)?deezer\.com/(?:[a-z]{2}/)?(artist|profile)/(\d{1,20})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex DeezerOther();
    [GeneratedRegex(@"^https://(?:geo\.)?music\.apple\.com/[a-z]{2}/artist/(?:[^/?#]*/)?(\d{1,20})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex AppleArtist();
    [GeneratedRegex(@"^https://(?:listen\.|www\.)?tidal\.com/(?:browse/)?artist/(\d{1,20})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex TidalArtist();
    [GeneratedRegex(@"^https://music\.amazon\.[a-z.]{2,6}/artists/(B[0-9A-Z]{9})(?:[/?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex AmazonArtist();
    [GeneratedRegex(@"^https://(?:www\.|m\.|music\.)?youtube\.com/(?:@[A-Za-z0-9._-]{2,64}|channel/[A-Za-z0-9_-]{10,40}|c/[A-Za-z0-9._-]{2,64}|user/[A-Za-z0-9._-]{2,64})(?:/(?:featured|videos|playlists|releases|music)?)?/?(?:[?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex YouTubeChannel();
    [GeneratedRegex(@"^https://(?:www\.|m\.)?soundcloud\.com/([A-Za-z0-9_-]{2,64})(?:/(?:tracks|sets|albums|popular-tracks|reposts)?)?/?(?:[?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex SoundCloudUser();
    [GeneratedRegex(@"^https://([a-z0-9-]{2,63})\.bandcamp\.com/?(?:music/?)?(?:[?#].*)?$", RegexOptions.IgnoreCase)] private static partial Regex BandcampArtist();
    static readonly HashSet<string> SoundCloudNotUsers = new(StringComparer.OrdinalIgnoreCase) { "discover", "search", "you", "stream", "charts", "upload", "settings", "messages", "notifications", "people", "pages", "terms-of-use", "pro", "mobile", "oembed" };

    /// <summary>An artist page, a profile or a short share link, else null.</summary>
    public static Other? RecogniseOther(string? text)
    {
        var u = (text ?? "").Trim();
        if (u.Length == 0 || u.Contains(' ')) return null;
        if (ShortLink().IsMatch(u)) return new(ShortName(new Uri(u).Host), What.Short, u, Kind.Redirect, u);
        if (SpotifyOther().Match(u) is { Success: true } sp)
            return sp.Groups[1].Value.Equals("artist", StringComparison.OrdinalIgnoreCase)
                ? new("Spotify", What.Artist, $"https://open.spotify.com/embed/artist/{sp.Groups[2].Value}", Kind.PageMeta, u)
                : new("Spotify", What.Profile, $"https://open.spotify.com/user/{sp.Groups[2].Value}", Kind.PageMeta, u);
        if (DeezerOther().Match(u) is { Success: true } dz)
            return dz.Groups[1].Value.Equals("artist", StringComparison.OrdinalIgnoreCase)
                ? new("Deezer", What.Artist, $"https://api.deezer.com/artist/{dz.Groups[2].Value}", Kind.DeezerArtist, u)
                : new("Deezer", What.Profile, $"https://api.deezer.com/user/{dz.Groups[2].Value}/playlists?limit=100", Kind.DeezerProfile, u);
        if (AppleArtist().Match(u) is { Success: true } ap) return new("Apple Music", What.Artist, $"https://itunes.apple.com/lookup?id={ap.Groups[1].Value}", Kind.ItunesArtist, u);
        if (TidalArtist().Match(u) is { Success: true } td) return new("Tidal", What.Artist, $"https://tidal.com/browse/artist/{td.Groups[1].Value}", Kind.PageMeta, u);
        if (AmazonArtist().IsMatch(u)) return new("Amazon Music", What.Artist, u.Split('?', '#')[0], Kind.PageMeta, u);
        if (YouTubeChannel().IsMatch(u)) return new(u.Contains("music.youtube", StringComparison.OrdinalIgnoreCase) ? "YouTube Music" : "YouTube", What.Artist, u.Split('?', '#')[0], Kind.PageMeta, u);
        if (SoundCloudUser().Match(u) is { Success: true } sc && !SoundCloudNotUsers.Contains(sc.Groups[1].Value))
            return new("SoundCloud", What.Artist, $"https://soundcloud.com/oembed?format=json&url={Uri.EscapeDataString("https://soundcloud.com/" + sc.Groups[1].Value)}", Kind.OEmbed, u);
        if (BandcampArtist().Match(u) is { Success: true } bc && bc.Groups[1].Value is not ("www" or "daily")) return new("Bandcamp", What.Artist, $"https://{bc.Groups[1].Value}.bandcamp.com/", Kind.PageMeta, u);
        return null;
    }
    static string ShortName(string host) => host.ToLowerInvariant() switch
    {
        var h when h.Contains("spotify") => "Spotify", var h when h.Contains("deezer") => "Deezer", var h when h.Contains("soundcloud") => "SoundCloud",
        "apple.co" => "Apple Music", "tidal.link" => "Tidal", _ => "Amazon Music",
    };

    /// <summary>Where a short link may lead: only these hosts are read after it (a short link to anywhere else is not followed).</summary>
    public static bool MusicHost(string url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps && u.IsDefaultPort && u.UserInfo.Length == 0
        && (u.Host.ToLowerInvariant() is var h) && (h is "open.spotify.com" or "www.deezer.com" or "deezer.com" or "music.apple.com" or "geo.music.apple.com" or "tidal.com" or "listen.tidal.com"
            or "soundcloud.com" or "www.soundcloud.com" or "m.soundcloud.com" or "www.youtube.com" or "youtube.com" or "music.youtube.com" or "youtu.be" || h.StartsWith("music.amazon.", StringComparison.Ordinal));

    /// <summary>An artist's or profile's name from the answer to <see cref="Other.FetchUrl"/>, or null.</summary>
    public static string? NameOf(Other o, string body)
    {
        try
        {
            switch (o.How)
            {
                case Kind.DeezerArtist: return Clean((string?)JsonNode.Parse(body)?["name"]);
                case Kind.ItunesArtist: return Clean((string?)(JsonNode.Parse(body)?["results"] as JsonArray)?.FirstOrDefault(x => (string?)x?["wrapperType"] == "artist")?["artistName"]);
                case Kind.OEmbed: return Clean((string?)JsonNode.Parse(body)?["author_name"] ?? (string?)JsonNode.Parse(body)?["title"]);
                default:
                    var m = Regex.Match(body, @"<meta[^>]+property=""og:title""[^>]+content=""([^""]*)""", RegexOptions.IgnoreCase);
                    var t = m.Success ? WebUtility.HtmlDecode(m.Groups[1].Value) : Regex.Match(body, @"<title>([^<]*)</title>", RegexOptions.IgnoreCase) is { Success: true } tt ? WebUtility.HtmlDecode(tt.Groups[1].Value) : null;
                    return Clean(t is null ? null : Regex.Replace(t, @"\s*(?:[|·•-]\s*(?:Spotify|YouTube Music|YouTube|Apple Music|TIDAL|Tidal|Amazon Music|Bandcamp|Deezer)|on (?:Spotify|Apple Music|TIDAL|Amazon Music))\s*$", "", RegexOptions.IgnoreCase));
            }
        }
        catch (Exception) { return null; }
    }
    static string? Clean(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    /// <summary>A Deezer profile's public playlists (api.deezer.com/user/ID/playlists), each readable as a playlist link.</summary>
    public static List<ProfileList> ProfileLists(string body)
    {
        try
        {
            return ((JsonNode.Parse(body)?["data"] as JsonArray) ?? []).Select(p => (Id: (long?)p?["id"], Name: (string?)p?["title"], N: (int?)p?["nb_tracks"] ?? 0))
                .Where(p => p.Id is not null && !string.IsNullOrWhiteSpace(p.Name)).Select(p => new ProfileList(p.Name!, $"https://www.deezer.com/playlist/{p.Id}", p.N)).ToList();
        }
        catch (Exception) { return []; }
    }
    public sealed record Found(string Artist, string Title, long DurationMs, string? ArtUrl);

    [GeneratedRegex(@"\s+(?:feat\.?|ft\.?|featuring|with|x|&)\s+|,|;", RegexOptions.IgnoreCase)] private static partial Regex Guests();
    /// <summary>What a song link is searched as: its name and its lead artist, written as the service writes them (twin of LinkAnswers.searchFor on the phone;
    /// the page said "nova lane" for Nova Lane, 25 Dec, 1d2).</summary>
    public static string SearchFor(Found f) => $"{TitleOf(f)} {Guests().Split(f.Artist)[0].Trim()}".Trim();

    /// <summary>The song's name as a person would type it, no "(feat. X)" or "- Remastered 2011": what is searched after "name artist" (4l2; the phone's titleOf).</summary>
    public static string TitleOf(Found f) => WebCatalog.BaseTitle(f.Title);

    /// <summary>What a linked album's or playlist's name is searched as under it (4l2), "" for nothing: an album always (without "(Deluxe)" or "- EP"), a playlist
    /// only when its name says something ("My playlist" or "Liked songs" would find everything and nothing).</summary>
    public static string ListSearch(string name, bool album)
    {
        var n = ReleaseKind().Replace(WebCatalog.BaseTitle(name.Trim()), "").Trim();
        var words = Matching.SearchWords(n);
        if (words.Sum(w => w.Length) < 2) return album && words.Count > 0 ? n : "";
        return album || words.Any(w => !SaysNothing.Contains(w) && !w.All(char.IsDigit)) ? n : "";
    }
    [GeneratedRegex(@"\s+-\s+(?:Single|EP)$", RegexOptions.IgnoreCase)] private static partial Regex ReleaseKind();
    static readonly HashSet<string> SaysNothing = new(StringComparer.OrdinalIgnoreCase)
        { "my", "the", "a", "an", "all", "new", "no", "of", "and", "for", "me", "playlist", "playlists", "list", "mix", "mixtape", "song", "songs", "music", "tracks", "liked", "likes", "favorite", "favorites", "favourite", "favourites",
          "favs", "best", "good", "untitled", "various", "stuff", "random", "watch", "later", "uploads", "spotify", "deezer", "youtube", "soundcloud", "apple" };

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
                    return new(artist!, title!, (long?)e["duration"] ?? 0, Picture(e));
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

    /// <summary>YouTube names a 4:3 picture for every video, with black bars over and under the film (1d2, 25 Dec: a pasted link's cover had them). Two others have
    /// none: the sharp one, which only videos in HD have, and a small one that is always there. Null for any other picture.</summary>
    public static (string Sharp, string Always)? WithoutBars(string? picture) =>
        picture is not null && YouTubePicture().Match(picture) is { Success: true } m ? ($"{m.Groups[1].Value}maxresdefault.jpg", $"{m.Groups[1].Value}mqdefault.jpg") : null;
    [GeneratedRegex(@"^(https://i\d?\.ytimg\.com/vi/[\w-]+/)(?:hq|sd)?default\.jpg(?:\?.*)?$")] private static partial Regex YouTubePicture();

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

    /// <summary>The song's cover on Spotify's own page, the biggest one (1d2, 24 Dec: a Spotify link stood there with an empty cover until the catalogue knew it).</summary>
    static string? Picture(JsonObject track) =>
        (((track["visualIdentity"] as JsonObject)?["image"] as JsonArray) ?? []).Select(x => (Url: (string?)x?["url"], Size: (int?)x?["maxHeight"] ?? 0))
        .Concat((((track["coverArt"] as JsonObject)?["sources"] as JsonArray) ?? []).Select(x => (Url: (string?)x?["url"], Size: (int?)x?["height"] ?? 0)))
        .Where(x => x.Url is { Length: > 0 and <= 400 } u && u.StartsWith("https://", StringComparison.Ordinal)).OrderByDescending(x => x.Size).FirstOrDefault().Url;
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
