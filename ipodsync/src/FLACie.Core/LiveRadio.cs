using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// Real live radio (owner, 12 Dec: "…"): the free, open
/// radio-browser.info directory. Near you first by the device's own country (its language setting, no GPS and no IP look-up), then the most liked;
/// filters for genre (tag), language and name. Ported to Kotlin (library/LiveRadio.kt) so the phone lists the same stations.
/// </summary>
public static class LiveRadio
{
    public sealed record Station(string Id, string Name, string Url, string Favicon, IReadOnlyList<string> Tags, string Country, string CountryCode,
        string Language, string Codec, int Bitrate, int Votes)
    {
        /// <summary>The area the directory files it under ("West Midlands", "Birmingham"), and where it is on the map (0, 0 when not said).</summary>
        public string State { get; init; } = "";
        public double Lat { get; init; }
        public double Lon { get; init; }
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
            // a stream on a country's own address beats a wrong label (the UK's KISS Dance is filed under Mexico, owner 13 Dec)
            var cc = S("countrycode").ToUpperInvariant(); var country = PlainCountry(S("country"));
            if (AddressCountry(url) is { Length: > 0 } ac && ac != cc) { cc = ac; country = CountryName(ac); }
            double D(string k) => e.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var n) ? n : 0;
            res.Add(new Station(id, name, url, S("favicon"), tags, country, cc, S("language"), S("codec"), I("bitrate"), I("votes")) { State = S("state"), Lat = D("geo_lat"), Lon = D("geo_long") });
        }
        return res;
    }

    /// <summary>The device's country first, then the most liked (the directory's votes). A station counts as a country's when the directory says so
    /// or its stream is on that country's own web address (owner, 13 Dec: the UK's KISS Dance is filed under Mexico, its stream is on .co.uk).</summary>
    public static List<Station> Order(IEnumerable<Station> s, string? country) =>
        s.OrderByDescending(x => country is { Length: > 0 } && (x.CountryCode.Equals(country, StringComparison.OrdinalIgnoreCase) || AddressCountry(x.Url).Equals(country, StringComparison.OrdinalIgnoreCase)))
         .ThenByDescending(x => x.Votes).ToList();

    // two-letter endings that are sold worldwide as words (.fm for radio, .tv, .io ...), not a country's
    static readonly HashSet<string> NotCountries = ["fm", "am", "tv", "io", "me", "co", "ly", "to", "cc", "ws", "la", "nu", "gg", "ai", "dj", "gs", "mu", "sh", "st", "vc", "eu"];

    /// <summary>The country of a stream's web address ("uk" is GB), "" when its ending is not a country's.</summary>
    public static string AddressCountry(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return "";
        var tld = u.Host.Split('.').LastOrDefault() ?? "";
        if (tld.Length != 2 || !tld.All(char.IsLetter) || NotCountries.Contains(tld.ToLowerInvariant())) return "";
        return tld.Equals("uk", StringComparison.OrdinalIgnoreCase) ? "GB" : tld.ToUpperInvariant();
    }

    static string CountryName(string code)
    {
        try { return code == "GB" ? "United Kingdom" : new System.Globalization.RegionInfo(code).EnglishName; } catch (ArgumentException) { return code; }
    }

    /// <summary>"Artist - Song" as a station sends it, split at the first " - " (no artist when it has none: a slogan or the station's name).</summary>
    public static (string Artist, string Title) SplitOnAir(string on)
    {
        var i = on.IndexOf(" - ", StringComparison.Ordinal);
        return i <= 0 ? ("", on.Trim()) : (on[..i].Trim(), on[(i + 3)..].Trim());
    }

    /// <summary>The song on air the right way round: stations send "Artist - Title" or "Title - Artist" (KISS); a catalog hit whose artist is one side
    /// and title the other decides it, and gives its cover. Not found: as sent, no cover.</summary>
    public static (string Artist, string Title, string? Art) Orient((string A, string B) sent, IEnumerable<CatalogSong> hits)
    {
        static string K(string x) => string.Join(' ', SearchRank.Words(x));
        static bool Same(string a, string b) { var x = K(a); var y = K(b); return x.Length > 0 && (x == y || x.StartsWith(y + " ", StringComparison.Ordinal) || y.StartsWith(x + " ", StringComparison.Ordinal)); }
        foreach (var h in hits)
        {
            if (Same(h.Artist, sent.A) && Same(h.Title, sent.B)) return (h.Artist, h.Title, h.ArtUrl);
            if (Same(h.Artist, sent.B) && Same(h.Title, sent.A)) return (h.Artist, h.Title, h.ArtUrl);
        }
        // the catalog can't tell (or isn't there): a station sending "Song - Artist" (KISS: "Waiting All Night - Rudimental ft. Ella Eyre", queue 1a5)
        // is turned round when only its second part has an artist credit
        if (Credit(sent.B) && !Credit(sent.A)) return (sent.B, sent.A, null);
        return (sent.A, sent.B, null);
    }
    /// <summary>The song on air in its network's order (artist, title) when the network names the same song the other way round; else as it was.
    /// The network's spelling is kept for the artist ("&" for "and").</summary>
    public static (string Artist, string Title) ByNetwork((string Artist, string Title) mine, (string Artist, string Title)? net)
    {
        static string K(string x) => string.Join(' ', SearchRank.Words(x.Replace("&", " and ")));
        if (net is not { } n || n.Artist.Length == 0) return mine;
        if (K(mine.Artist) == K(n.Title) && K(mine.Title) == K(n.Artist)) return (n.Artist, n.Title);
        return mine;
    }
    /// <summary>Two namings of one song, whichever way round each has artist and title.</summary>
    public static bool SameSong((string Artist, string Title) a, (string Artist, string Title)? b)
    {
        static string K(string x) => string.Join(' ', SearchRank.Words(x.Replace("&", " and ")));
        if (b is not { } n) return false;
        return K(a.Artist) == K(n.Artist) && K(a.Title) == K(n.Title) || K(a.Artist) == K(n.Title) && K(a.Title) == K(n.Artist);
    }
    static readonly System.Text.RegularExpressions.Regex credit = new(@"\s(ft\.?|feat\.?|featuring|&|x|vs\.?)\s", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
    /// <summary>A name with an artist credit in it ("A ft. B", "A feat. B", "A & B", "A x B", "A vs B").</summary>
    static bool Credit(string s) => credit.IsMatch(s);

    /// <summary>Where a station most likely is: its stream's address where that names a country, else the directory's word.</summary>
    public static string LikelyCountry(Station s) => AddressCountry(s.Url) is { Length: > 0 } c ? c : s.CountryCode;

    public static List<Station> Filter(IEnumerable<Station> s, string? tag = null, string? language = null, string? query = null, string? country = null) =>
        s.Where(x => tag is not { Length: > 0 } || x.Tags.Any(t => t.Equals(tag.Trim(), StringComparison.OrdinalIgnoreCase)))
         .Where(x => language is not { Length: > 0 } || x.Language.Split(',', StringSplitOptions.TrimEntries).Any(l => l.Equals(language.Trim(), StringComparison.OrdinalIgnoreCase)))
         .Where(x => country is not { Length: > 0 } || x.CountryCode.Equals(country.Trim(), StringComparison.OrdinalIgnoreCase))
         .Where(x => query is not { Length: > 0 } || SearchRank.Words(query).All(w => SearchRank.Words(x.Name).Any(n => n.StartsWith(w, StringComparison.Ordinal)) || x.Name.Contains(w, StringComparison.OrdinalIgnoreCase)))
         .ToList();

    /// <summary>"en-GB" -> "GB": the country part of the device's language setting ("" when it has none).</summary>
    // a time zone's country, for "near you": the clock says where the listener is better than the browser's language (a UK PC is often set to US
    // English; owner, 14 Dec: "…")
    static readonly Dictionary<string, string> ZoneCountry = new(StringComparer.OrdinalIgnoreCase) { ["Europe/London"] = "GB", ["Europe/Belfast"] = "GB", ["Europe/Dublin"] = "IE", ["Europe/Paris"] = "FR", ["Europe/Berlin"] = "DE", ["Europe/Madrid"] = "ES", ["Europe/Rome"] = "IT", ["Europe/Amsterdam"] = "NL", ["Europe/Brussels"] = "BE", ["Europe/Lisbon"] = "PT", ["Europe/Zurich"] = "CH", ["Europe/Vienna"] = "AT", ["Europe/Stockholm"] = "SE", ["Europe/Oslo"] = "NO", ["Europe/Copenhagen"] = "DK", ["Europe/Helsinki"] = "FI", ["Europe/Warsaw"] = "PL", ["Europe/Prague"] = "CZ", ["Europe/Budapest"] = "HU", ["Europe/Athens"] = "GR", ["Europe/Bucharest"] = "RO", ["Europe/Istanbul"] = "TR", ["Europe/Kiev"] = "UA", ["Europe/Kyiv"] = "UA", ["Europe/Moscow"] = "RU", ["Atlantic/Reykjavik"] = "IS", ["Europe/Luxembourg"] = "LU", ["Europe/Malta"] = "MT", ["America/New_York"] = "US", ["America/Chicago"] = "US", ["America/Denver"] = "US", ["America/Los_Angeles"] = "US", ["America/Phoenix"] = "US", ["America/Anchorage"] = "US", ["Pacific/Honolulu"] = "US", ["America/Detroit"] = "US", ["America/Toronto"] = "CA", ["America/Vancouver"] = "CA", ["America/Edmonton"] = "CA", ["America/Winnipeg"] = "CA", ["America/Halifax"] = "CA", ["America/Mexico_City"] = "MX", ["America/Sao_Paulo"] = "BR", ["America/Argentina/Buenos_Aires"] = "AR", ["Australia/Sydney"] = "AU", ["Australia/Melbourne"] = "AU", ["Australia/Brisbane"] = "AU", ["Australia/Perth"] = "AU", ["Australia/Adelaide"] = "AU", ["Pacific/Auckland"] = "NZ", ["Asia/Tokyo"] = "JP", ["Asia/Seoul"] = "KR", ["Asia/Shanghai"] = "CN", ["Asia/Hong_Kong"] = "HK", ["Asia/Singapore"] = "SG", ["Asia/Kolkata"] = "IN", ["Asia/Calcutta"] = "IN", ["Asia/Dubai"] = "AE", ["Africa/Johannesburg"] = "ZA", ["Africa/Lagos"] = "NG", ["Africa/Cairo"] = "EG", ["Asia/Jerusalem"] = "IL" };
    /// <summary>The listener's country: the time zone's, else the locale's (en-GB: GB); "" when neither says.</summary>
    public static string HomeCountry(string? timeZone, string? locale) =>
        timeZone is { Length: > 0 } z && ZoneCountry.TryGetValue(z, out var c) ? c : CountryFromLocale(locale);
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

    /// <summary>A part of a country for local radio: its name, its middle on the map, how far it reaches (km), and the towns and words stations use for it.</summary>
    public sealed record Area(string Name, double Lat, double Lon, double Km, string[] Words);

    // the UK's regions (owner, 13 Dec: "…"); other countries use the areas the directory lists
    static readonly Area[] Gb =
    [
        new("London", 51.51, -0.12, 45, ["london"]),
        new("South East", 51.25, -0.6, 110, ["south east", "kent", "sussex", "surrey", "hampshire", "berkshire", "oxford", "brighton", "southampton", "portsmouth", "reading", "milton keynes", "buckinghamshire"]),
        new("South West", 50.9, -3.4, 140, ["south west", "devon", "cornwall", "somerset", "dorset", "bristol", "bath", "plymouth", "exeter", "gloucestershire", "wiltshire", "swindon"]),
        new("East of England", 52.3, 0.6, 110, ["east of england", "east anglia", "norfolk", "suffolk", "essex", "cambridge", "norwich", "ipswich", "hertfordshire", "bedfordshire", "peterborough", "luton"]),
        new("West Midlands", 52.48, -1.9, 55, ["west midlands", "birmingham", "coventry", "wolverhampton", "walsall", "dudley", "solihull", "sandwell", "west bromwich", "black country", "brum", "warwickshire", "staffordshire", "stoke", "worcester", "shropshire", "telford", "hereford"]),
        new("East Midlands", 52.85, -1.15, 70, ["east midlands", "nottingham", "leicester", "derby", "lincoln", "northampton"]),
        new("North West", 53.6, -2.6, 75, ["north west", "manchester", "liverpool", "lancashire", "merseyside", "cheshire", "preston", "blackpool", "bolton", "cumbria"]),
        new("Yorkshire", 53.85, -1.4, 80, ["yorkshire", "leeds", "sheffield", "bradford", "york", "hull", "humber", "doncaster", "wakefield", "huddersfield"]),
        new("North East", 54.9, -1.6, 70, ["north east", "newcastle", "tyne", "sunderland", "durham", "teesside", "middlesbrough"]),
        new("Scotland", 56.5, -4.2, 230, ["scotland", "scottish", "glasgow", "edinburgh", "aberdeen", "dundee", "highland", "inverness"]),
        new("Wales", 52.3, -3.7, 120, ["wales", "welsh", "cymru", "cardiff", "swansea", "newport"]),
        new("Northern Ireland", 54.6, -6.7, 90, ["northern ireland", "belfast", "ulster", "derry"]),
    ];

    /// <summary>The regions of a country for local radio (the UK's; none known: empty).</summary>
    public static IReadOnlyList<Area> Regions(string? country) => (country ?? "").ToUpperInvariant() switch { "GB" or "UK" => Gb, _ => [] };

    public static Area? Region(string? country, string? name) => Regions(country).FirstOrDefault(r => r.Name.Equals(name?.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>The region whose middle is nearest a place (worked out here: the place never leaves the server).</summary>
    public static Area? NearestRegion(string? country, double lat, double lon) => Regions(country).MinBy(r => Km(lat, lon, r.Lat, r.Lon));

    /// <summary>A station is local to a region when the directory files it there, its area or name says one of the region's towns, or it is on
    /// the map inside it (and nearer its middle than any other region's).</summary>
    public static bool InRegion(Station st, Area r)
    {
        var text = " " + string.Join(' ', SearchRank.Words(st.State + " " + st.Name)) + " ";
        if (r.Words.Any(w => text.Contains(" " + w + " ", StringComparison.Ordinal))) return true;
        if (st.Lat == 0 && st.Lon == 0) return false;
        var d = Km(st.Lat, st.Lon, r.Lat, r.Lon);
        return d <= r.Km && Gb.Concat(Regions(st.CountryCode)).Distinct().All(o => o == r || Km(st.Lat, st.Lon, o.Lat, o.Lon) >= d);
    }

    static double Km(double lat1, double lon1, double lat2, double lon2)
    {
        double R(double x) => x * Math.PI / 180;
        var a = Math.Pow(Math.Sin(R(lat2 - lat1) / 2), 2) + Math.Cos(R(lat1)) * Math.Cos(R(lat2)) * Math.Pow(Math.Sin(R(lon2 - lon1) / 2), 2);
        return 6371 * 2 * Math.Asin(Math.Min(1, Math.Sqrt(a)));
    }

    public const string Prefix = "/api/radio/live/";

    /// <summary>A station as a song for the player: endless (no length), played through this server (an http station on an https page would be blocked).</summary>
    public static Track AsTrack(Station s) =>
        new(Prefix + Uri.EscapeDataString(s.Id), s.Name, "DAB radio" + (s.Country.Length > 0 ? " · " + s.Country : ""), "DAB radio", "DAB radio", 0, 0, 0, 0,
            s.Favicon.Length > 0 ? Art.ExternalKey(s.Favicon) : null, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), TrackSource.Cloud, Genre: s.Tags.FirstOrDefault() ?? "");

    /// <summary>The name to draw a station's picture by; null for a song.</summary>
    /// <summary>How many of the first stations stand left of the needle when nothing plays (4k7): the dial has stations on both sides from the start.</summary>
    public const int Left = 6;
    /// <summary>The place of the [n]th station on the dial: the first under the needle (0), then right and left by turns, and the rest to the right. The phone's Dial.seat.</summary>
    public static int Seat(int n) => n > Left * 2 ? n - Left : n % 2 == 1 ? (n + 1) / 2 : -(n / 2);
    /// <summary>[l] in the order of their places; its first one is then at most [Left] from the left.</summary>
    public static List<T> Seated<T>(IReadOnlyList<T> l) => l.Select((x, n) => (x, n)).OrderBy(p => Seat(p.n)).Select(p => p.x).ToList();
    public static string? NameOf(Track t) => IsLive(t) ? t.Title : null;
    public static bool IsLive(Track t) => t.Path.StartsWith(Prefix, StringComparison.Ordinal);
    /// <summary>A station's name as a presenter says it: without its slogan, its town or "24/7", and not shouted (owner, 16 Dec: "…"). "…" is "…".</summary>
    public static string SpokenName(string name)
    {
        var s = ShortName(name);
        // a word in capitals is said as a word (KISS), but two or three letters are an abbreviation (UK, FM, BBC)
        return string.Join(' ', s.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => w.Length > 3 && w.All(char.IsUpper) ? w[0] + w[1..].ToLowerInvariant() : w));
    }
    /// <summary>A station's name as it is shown where room is short: without its slogan, its place and its bit rate, in its own capitals (4t7).</summary>
    public static string ShortName(string name)
    {
        var s = System.Text.RegularExpressions.Regex.Split(name.Trim(), @"\s*[:|(\[]|\s+[-\u2013\u2014]\s+").FirstOrDefault(x => x.Trim().Length > 1)?.Trim() ?? name.Trim();
        s = System.Text.RegularExpressions.Regex.Replace(s, @"\s*\b(24/7|24 ?hrs?|(\d+ ?k(bps|b)?)|HQ|HD)\b\s*", " ", System.Text.RegularExpressions.RegexOptions.IgnoreCase).Trim(' ', ',', '!');
        return s.Length == 0 ? name.Trim() : s;
    }
    /// <summary>What two entries of one station have in common ("KISS DANCE UK: The biggest..." and "KISS DANCE (UK)"), so it stands in a list once (4z2; the phone's CarText.sameName).</summary>
    public static string SameName(string name) => string.Concat(System.Text.RegularExpressions.Regex.Split(ShortName(name).ToLowerInvariant(), @"[^\p{L}\p{N}]+").Where(w => w.Length > 0 && w is not ("uk" or "the"))) is { Length: > 0 } s ? s : name.Trim().ToLowerInvariant();
    // the directory's tags hold places, years and other languages too: only a word that is a kind of music is shown (the phone's CarText.genres, the same list)
    static readonly HashSet<string> genres = new(StringComparer.OrdinalIgnoreCase) { "pop", "rock", "dance", "hip hop", "jazz", "classical", "indie", "electronic", "chill", "country", "news", "talk", "ambient", "oldies",
        "soul", "r&b", "rnb", "reggae", "metal", "blues", "folk", "latin", "house", "techno", "trance", "alternative", "christian", "gospel", "hits", "top 40", "edm",
        "lounge", "funk", "disco", "punk", "choral", "world", "easy listening", "80s", "90s", "70s", "60s", "00s", "rap", "grime", "drum and bass", "dnb", "sport",
        "comedy", "kids", "christmas", "smooth jazz", "classic rock", "hard rock", "soundtrack", "anime", "k-pop", "kpop", "bollywood", "afrobeats", "dubstep" };
    /// <summary>The first of a station's tags that is a kind of music, in English; empty when none is (4z2).</summary>
    public static string Genre(IEnumerable<string> tags) => tags.FirstOrDefault(t => genres.Contains(t.Trim()))?.Trim().ToLowerInvariant() ?? "";
    /// <summary>What the DJ says over an ad break as it is covered by a song, and as the station comes back.</summary>
    public static string BreakLine(string station, string title, string artist) => $"{SpokenName(station)} is on an ad break, so here's {title} by {artist}. Back to the station after this.";
    public static string BackLine(string station) => $"Back to {SpokenName(station)}.";
    /// <summary>What every screen says while a song of yours covers a station's adverts (owner, 17 Dec, 1y0).</summary>
    public static string BreakWords(string station, bool ending) => ending ? $"The music is back on {SpokenName(station)}." : $"{SpokenName(station)} is on adverts.";
    /// <summary>An ad break's one song has ended and something other than the station started (Autoplay, the queue): time to go back to the
    /// station, so a break always ends (owner, 16 Dec).</summary>
    public static bool BreakOver(Track started, Track? previous, Track? cover, Track? station) =>
        cover is not null && station is not null && previous?.Path == cover.Path && started.Path != cover.Path && started.Path != station.Path;
    /// <summary>The song a menu acts on: for a station, the song on air (the library's copy, else a stand-in Search would keep, the same key, so one
    /// favourite or playlist entry either way), null when nothing is named; for anything else, itself. Never the station (owner, 16 Dec).</summary>
    public static Track? SongOf(Track t, (string Artist, string Title)? onAir, Library lib) => !IsLive(t) ? t
        : onAir is { Artist.Length: > 0, Title.Length: > 0 } a
            ? lib.Find(a.Title, a.Artist) ?? new Track("catalog:" + Matching.MatchKey(a.Title, a.Artist), a.Title, a.Artist, "", a.Artist, 0, 0, 0, 0, null, 0, TrackSource.Cloud)
            : null;
    /// <summary>The cover of the song on air: your own copy's first, when the library has the song with one; else the one that was <paramref name="found"/>
    /// for it; else what your copy is looked up by; null shows the station's logo. The phone has the same rule (LiveRadio.display, queue 1g2).</summary>
    public static string? AirArt((string Artist, string Title)? onAir, string? found, Library lib) =>
        onAir is { Artist.Length: > 0, Title.Length: > 0 } a && lib.Find(a.Title, a.Artist) is { } mine ? mine.ArtKey ?? found ?? Art.KeyFor(mine) : found;
    /// <summary>The song on air as a song, for its lyrics (no file, no length: its words are shown plain).</summary>
    public static Track OnAirSong((string Artist, string Title) a) => new("live:" + a.Artist + "|" + a.Title, a.Title, a.Artist, "", a.Artist, 0, 0, 0, 0, null, 0, TrackSource.Cloud);
    /// <summary>Whose lyrics Now Playing shows: on live radio the song on air's (once its artist is known), else the track's own. Compared with the
    /// lyrics loaded so they're asked for once per song, not on every redraw (owner, 14 Dec: on radio the words flashed up once and vanished).</summary>
    public static string LyricsKey(Track t, (string Artist, string Title)? onAir) =>
        IsLive(t) && onAir is { Artist.Length: > 0 } a ? OnAirSong(a).Path : t.Path;

    /// <summary>A live station's own logo address (https only), for the browser to show itself: the server's cover proxy only fetches music catalogs
    /// (owner, 13 Dec: "no cover"). Null for anything that isn't live radio or has no logo.</summary>
    public static string? Logo(Track t)
    {
        return IsLive(t) ? LogoOf(t.ArtKey) : null;
    }
    /// <summary>The address in a station's picture key; null when it isn't an https one.</summary>
    public static string? LogoOf(string? key)
    {
        if (key is not { Length: > 2 } k || !k.StartsWith("ex", StringComparison.Ordinal)) return null;
        var b = k[2..].Replace('-', '+').Replace('_', '/'); b = b.PadRight(b.Length + (4 - b.Length % 4) % 4, '=');
        try { return Uri.TryCreate(System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(b)), UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps ? u.ToString() : null; }
        catch (FormatException) { return null; }
    }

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
