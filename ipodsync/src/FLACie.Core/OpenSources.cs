using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>A file one of the open sources offers for a song: a plain https URL the file mover can fetch. <see cref="Source"/> is the tag shown
/// with the download ("archive", "jamendo", "audius").</summary>
public sealed record OpenHit(string Source, string Label, string Url, string Ext, long DurationSec);

/// <summary>Supplementary download sources that only offer music which is free to fetch: the Internet Archive's curated live-music and netlabel
/// collections, Jamendo (only tracks whose artist allows downloads) and Audius. They look for a match at the same time and the first one that
/// has the song wins; the rest are cancelled. They never download anything themselves (that happens only if Soulseek found nothing), so
/// they cannot slow or block the Soulseek/Lidarr path.</summary>
public static class OpenSources
{
    /// <summary>Hosts the file mover is allowed to be pointed at. Anything else a source returns is ignored.</summary>
    static readonly string[] AllowedHostSuffixes = ["archive.org", "jamendo.com", "audius.co", "audius.org"];

    /// <summary>Audius serves from whichever discovery node api.audius.co names, so any https host is fine for it.</summary>
    public static bool Allowed(OpenHit hit) => hit.Source == "audius" ? Uri.TryCreate(hit.Url, UriKind.Absolute, out var a) && a.Scheme == Uri.UriSchemeHttps : AllowedHost(hit.Url);

    static bool AllowedHost(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps &&
        AllowedHostSuffixes.Any(s => u.Host == s || u.Host.EndsWith("." + s, StringComparison.OrdinalIgnoreCase));

    /// <summary>The finders (not yt-dlp, which downloads in one go) running for one song; dispose or <see cref="Cancel"/> when the song is settled.</summary>
    public sealed class Finders(IReadOnlyDictionary<string, Task<OpenHit?>> tasks, CancellationTokenSource cts) : IDisposable
    {
        public IReadOnlyDictionary<string, Task<OpenHit?>> Tasks => tasks;
        public void Cancel() { try { cts.Cancel(); } catch (ObjectDisposedException) { } }
        public void Dispose() { Cancel(); cts.Dispose(); }
    }

    /// <summary>Starts a search in every enabled finder source (Internet Archive, Audius, Jamendo) at once, each answering on its own task.</summary>
    public static Finders Start(HttpClient http, string artist, string title, int durationSec, OpenSourceSettings cfg, TimeSpan budget, CancellationToken ct)
    {
        var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(budget);
        var tasks = new Dictionary<string, Task<OpenHit?>>();
        foreach (var id in cfg.Active)
            switch (id)
            {
                case OpenSourceSettings.ArchiveId: tasks[id] = Guard(() => ArchiveOrg.FindAsync(http, artist, title, durationSec, cts.Token)); break;
                case OpenSourceSettings.AudiusId: tasks[id] = Guard(() => Audius.FindAsync(http, artist, title, durationSec, cts.Token)); break;
                case OpenSourceSettings.JamendoSourceId: tasks[id] = Guard(() => Jamendo.FindAsync(http, cfg.JamendoId, artist, title, durationSec, cts.Token)); break;
            }
        return new Finders(tasks, cts);
    }

    /// <summary>Takes the hit of the highest-priority finder source that has the song (settings order): the first-ranked source's answer is waited
    /// for, and only if it has nothing the next one's (already running) is used. Null when nobody has it or the time ran out.</summary>
    public static async Task<OpenHit?> FindAsync(HttpClient http, string artist, string title, int durationSec, OpenSourceSettings cfg, TimeSpan budget, CancellationToken ct)
    {
        using var finders = Start(http, artist, title, durationSec, cfg, budget, ct);
        foreach (var id in cfg.Active)
            if (finders.Tasks.TryGetValue(id, out var task) && await task is { } hit && Allowed(hit)) return hit;
        return null;
    }

    static async Task<OpenHit?> Guard(Func<Task<OpenHit?>> f)
    {
        try { return await f(); }
        catch (Exception) { return null; }
    }

    /// <summary>Same song: the title (feat. and punctuation ignored) equal, the artist's lead name equal, and a length within 8 seconds when both are known.</summary>
    public static bool Matches(string wantArtist, string wantTitle, int wantSec, string gotArtist, string gotTitle, int gotSec)
    {
        if (Matching.NormTitle(WebCatalog.BaseTitle(wantTitle)) != Matching.NormTitle(WebCatalog.BaseTitle(gotTitle))) return false;
        var a = Matching.PrimaryArtist(wantArtist); var b = Matching.PrimaryArtist(gotArtist);
        if (a.Length == 0 || b.Length == 0 || !(a == b || a.Contains(b) || b.Contains(a))) return false;
        return wantSec <= 0 || gotSec <= 0 || Math.Abs(wantSec - gotSec) <= 8;
    }

    /// <summary>A catalog's JSON, asked again after a hiccup (archive.org often answers 502 or 503 for a moment; HttpRetry, within the finder's own budget).</summary>
    static async Task<JsonNode?> GetJson(HttpClient http, string url, CancellationToken ct)
    {
        using var res = await HttpRetry.SendAsync(http, () =>
        {
            var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.TryAddWithoutValidation("User-Agent", "FLACie/1.0 (personal music player)");
            return req;
        }, RetryPolicy.Quick, ct);
        if (!res.IsSuccessStatusCode) return null;
        return JsonNode.Parse(await res.Content.ReadAsStringAsync(ct));
    }

    static int Sec(JsonNode? n) => n is JsonValue v ? (v.TryGetValue<double>(out var d) ? (int)d : v.TryGetValue<string>(out var s) ? ParseLength(s) : 0) : 0;
    /// <summary>"213.5", "3:33" or "01:03:33" to seconds.</summary>
    internal static int ParseLength(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return 0;
        if (double.TryParse(s, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d)) return (int)d;
        var p = s.Split(':'); var total = 0;
        foreach (var x in p) { if (!int.TryParse(x, out var n)) return 0; total = total * 60 + n; }
        return total;
    }

    /// <summary>Internet Archive, restricted to the curated music collections (the Live Music Archive "etree" and the "netlabels" releases), never a
    /// general search: items by the artist in those collections, then the file whose title is the song (FLAC preferred, else MP3).</summary>
    public static class ArchiveOrg
    {
        public static async Task<OpenHit?> FindAsync(HttpClient http, string artist, string title, int durationSec, CancellationToken ct)
        {
            var who = Lucene(Matching.PrimaryArtist(artist));
            if (who.Length == 0) return null;
            // "etree" is concert tapes: only a known length tells one from the song itself (a chart gives none, and a live taping came as the song)
            var q = $"({(durationSec > 0 ? "collection:etree OR " : "")}collection:netlabels) AND (mediatype:etree OR mediatype:audio) AND creator:({who})";
            var url = $"https://archive.org/advancedsearch.php?q={Uri.EscapeDataString(q)}&fl%5B%5D=identifier&fl%5B%5D=creator&sort%5B%5D=downloads+desc&rows=6&output=json";
            var docs = (await GetJson(http, url, ct))?["response"]?["docs"] as JsonArray;
            if (docs is null) return null;
            foreach (var d in docs)
            {
                if (d?["identifier"]?.GetValue<string>() is not { Length: > 0 } id) continue;
                var files = (await GetJson(http, $"https://archive.org/metadata/{Uri.EscapeDataString(id)}/files", ct))?["result"] as JsonArray;
                if (files is null) continue;
                OpenHit? best = null; var bestRank = 0;
                foreach (var f in files)
                {
                    var name = f?["name"]?.GetValue<string>(); var fmt = f?["format"]?.GetValue<string>() ?? "";
                    var ft = f?["title"]?.GetValue<string>();
                    if (name is null || ft is null) continue;
                    var rank = fmt.Equals("Flac", StringComparison.OrdinalIgnoreCase) || fmt.Equals("24bit Flac", StringComparison.OrdinalIgnoreCase) ? 3
                        : fmt.Contains("MP3", StringComparison.OrdinalIgnoreCase) && !fmt.Contains("64Kbps") ? 2 : 0;
                    if (rank <= bestRank) continue;
                    if (!Matches(artist, title, durationSec, artist, ft, Sec(f?["length"]))) continue;
                    best = new OpenHit("archive", "the Internet Archive", $"https://archive.org/download/{Uri.EscapeDataString(id)}/{string.Join('/', name.Split('/').Select(Uri.EscapeDataString))}",
                        name[(name.LastIndexOf('.') + 1)..].ToLowerInvariant(), Sec(f?["length"]));
                    bestRank = rank;
                }
                if (best is not null) return best;
            }
            return null;
        }

        static string Lucene(string s) => System.Text.RegularExpressions.Regex.Replace(s, @"[^\p{L}\p{N} ]", " ").Trim();
    }

    /// <summary>Jamendo, only tracks the artist allows to be downloaded (<c>audiodownload_allowed</c>). Needs a free client id (FLACIE_JAMENDO_CLIENT_ID).</summary>
    public static class Jamendo
    {
        public static async Task<OpenHit?> FindAsync(HttpClient http, string clientId, string artist, string title, int durationSec, CancellationToken ct)
        {
            var url = $"https://api.jamendo.com/v3.0/tracks/?client_id={Uri.EscapeDataString(clientId)}&format=json&limit=10" +
                      $"&namesearch={Uri.EscapeDataString(Matching.NormTitle(WebCatalog.BaseTitle(title)))}&artist_name={Uri.EscapeDataString(Matching.PrimaryArtist(artist))}";
            var results = (await GetJson(http, url, ct))?["results"] as JsonArray;
            if (results is null) return null;
            foreach (var r in results)
            {
                // the filter is asked for in the query and checked again: a track that does not say so explicitly is not downloaded
                if (r?["audiodownload_allowed"] is not JsonValue ok || !(ok.TryGetValue<bool>(out var b) && b)) continue;
                if (r["audiodownload"]?.GetValue<string>() is not { Length: > 0 } dl) continue;
                if (!Matches(artist, title, durationSec, r["artist_name"]?.GetValue<string>() ?? "", r["name"]?.GetValue<string>() ?? "", Sec(r["duration"]))) continue;
                return new OpenHit("jamendo", "Jamendo", dl, "mp3", Sec(r["duration"]));
            }
            return null;
        }
    }

    /// <summary>Audius: the public REST API, no key. A host is picked from api.audius.co, tracks are found by search and fetched from the stream endpoint.</summary>
    public static class Audius
    {
        public static async Task<OpenHit?> FindAsync(HttpClient http, string artist, string title, int durationSec, CancellationToken ct)
        {
            var hosts = (await GetJson(http, "https://api.audius.co", ct))?["data"] as JsonArray;
            var host = hosts?.Select(h => h?.GetValue<string>()).FirstOrDefault(h => !string.IsNullOrEmpty(h) && h!.StartsWith("https://"));
            if (host is null) return null;
            var q = $"{Matching.PrimaryArtist(artist)} {Matching.NormTitle(WebCatalog.BaseTitle(title))}";
            var results = (await GetJson(http, $"{host.TrimEnd('/')}/v1/tracks/search?query={Uri.EscapeDataString(q)}&app_name=FLACie&limit=10", ct))?["data"] as JsonArray;
            if (results is null) return null;
            foreach (var r in results)
            {
                if (r?["id"]?.GetValue<string>() is not { Length: > 0 } id) continue;
                if (r["is_streamable"] is JsonValue s && s.TryGetValue<bool>(out var streamable) && !streamable) continue;
                if (!Matches(artist, title, durationSec, r["user"]?["name"]?.GetValue<string>() ?? "", r["title"]?.GetValue<string>() ?? "", Sec(r["duration"]))) continue;
                return new OpenHit("audius", "Audius", $"{host.TrimEnd('/')}/v1/tracks/{id}/stream?app_name=FLACie", "mp3", Sec(r["duration"]));
            }
            return null;
        }
    }
}

/// <summary>Which open sources are on and in what order they are preferred, kept in the profile's <c>services.opensources</c> (the Jamendo client id in
/// <c>services.jamendo.id</c>), so the phone, the Windows app and the web page share one setup. Jamendo only counts as on with a client id.</summary>
public sealed record OpenSourceSettings(bool Archive, bool Audius, bool Jamendo, string JamendoId, IReadOnlyList<string> Order, bool Ytdl = false)
{
    public const string ArchiveId = "archive", AudiusId = "audius", JamendoSourceId = "jamendo", YtdlId = "ytdl";
    public static readonly string[] AllIds = [ArchiveId, AudiusId, JamendoSourceId, YtdlId];
    /// <summary>How a source is named for people ("Internet Archive", "YouTube", ...), also for the download log.</summary>
    public static string Name(string id) => id switch { ArchiveId => "Internet Archive", AudiusId => "Audius", JamendoSourceId => "Jamendo", YtdlId => "YouTube", "soulseek" => "Soulseek", "lidarr" => "Lidarr", _ => id };
    public static OpenSourceSettings Default => new(true, true, true, "", AllIds);

    /// <summary>The saved order with anything unknown dropped and anything missing appended, so every source appears exactly once.</summary>
    public IReadOnlyList<string> FullOrder => Order.Where(AllIds.Contains).Distinct().Concat(AllIds.Except(Order)).ToList();
    // The YouTube source (yt-dlp behind the file mover) is not offered on any screen or in the docs any more. It still works, quietly, where the
    // profile already had it switched on, or when the server is started with FLACIE_YOUTUBE=on (YtdlByHost); that switch is never written into a profile.
    /// <summary>Set by the host (FLACIE_YOUTUBE=on), not saved: the YouTube source counts as on even though the profile says off.</summary>
    public bool YtdlByHost { get; init; }
    /// <summary>F7: SoundCloud races beside YouTube when the host says so (FLACIE_SOUNDCLOUD=on), once its yt-dlp service knows "source": "soundcloud";
    /// an older service would ignore it and fetch YouTube's copy twice.</summary>
    public bool SoundCloudByHost { get; init; }
    public bool IsOn(string id) => id switch { ArchiveId => Archive, AudiusId => Audius, YtdlId => Ytdl || YtdlByHost, _ => Jamendo };
    /// <summary>The sources that will actually be searched, best first.</summary>
    public IEnumerable<string> Active => FullOrder.Where(id => IsOn(id) && (id != JamendoSourceId || JamendoId.Length > 0));
    public bool Any => Active.Any();

    /// <summary>What FLACIE_YOUTUBE says: on for "on", "true", "1" or "yes", otherwise off.</summary>
    public static bool HostSwitch(string? value) => (value ?? "").Trim().ToLowerInvariant() is "on" or "true" or "1" or "yes";

    public static OpenSourceSettings From(JsonObject? services, string? fallbackJamendoId = null, bool youtubeByHost = false) => Read(services, fallbackJamendoId) with { YtdlByHost = youtubeByHost };

    static OpenSourceSettings Read(JsonObject? services, string? fallbackJamendoId)
    {
        var o = services?["opensources"] as JsonObject;
        bool B(string k, bool dflt = true) => o?[k] is JsonValue v && v.TryGetValue<bool>(out var b) ? b : dflt;
        var order = (o?["order"] as JsonArray)?.Select(n => n?.GetValue<string>() ?? "").Where(s => s.Length > 0).ToList() ?? [];
        var id = services?["jamendo"]?["id"] is JsonValue j && j.TryGetValue<string>(out var s) ? s.Trim() : "";
        return new(B(ArchiveId), B(AudiusId), B(JamendoSourceId), id.Length > 0 ? id : (fallbackJamendoId ?? "").Trim(), order, B(YtdlId, false));
    }

    public void WriteTo(JsonObject services)
    {
        services["opensources"] = new JsonObject
        {
            [ArchiveId] = Archive, [AudiusId] = Audius, [JamendoSourceId] = Jamendo, [YtdlId] = Ytdl,
            ["order"] = new JsonArray(FullOrder.Select(x => (JsonNode)JsonValue.Create(x)!).ToArray()),
        };
        if (JamendoId.Length > 0) services["jamendo"] = new JsonObject { ["id"] = JamendoId }; else services.Remove("jamendo");
    }
}
