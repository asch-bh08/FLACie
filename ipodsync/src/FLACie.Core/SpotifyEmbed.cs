using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>One song of a playlist from outside (title, lead artist, length in ms; 0 when not known).</summary>
public sealed record WebTrack(string Title, string Artist, long DurationMs = 0)
{
    /// <summary>
    /// A song under an upload's name ("Artist - Song feat Guest") as every other song is written: the artist is not repeated before the title and a guest stands
    /// in brackets (4x8, 29 Dec). As it was, a list found online said "not downloaded" of songs the library has. Only the artist's own name is taken off:
    /// "Song - Live" and "Someone else - Song" stay whole.
    /// </summary>
    public static WebTrack FromUpload(string title, string artist, long durationMs = 0)
    {
        var t = title.Trim();
        while (t.IndexOf(" - ", StringComparison.Ordinal) is > 0 and var at && t[(at + 3)..].Trim() is { Length: > 0 } rest && Same(t[..at], artist)) t = rest;
        var guest = System.Text.RegularExpressions.Regex.Match(t, @"^(?<song>[^(\[]*\S)\s+(?:feat|ft|featuring)\.?\s+(?<who>[^()\[\]]+)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return new(guest.Success ? $"{guest.Groups["song"].Value} (feat. {guest.Groups["who"].Value.Trim()})" : t, artist, durationMs);
    }
    static bool Same(string a, string b) => Letters(a) is { Length: > 0 } x && x == Letters(b);
    static string Letters(string s) => string.Concat(s.Where(char.IsLetterOrDigit)).ToLowerInvariant();
}

/// <summary>What a playlist is for: an artist's best-of, a decade, a genre, a chart, or anything else (a mix, a remix set).</summary>
public enum WebPlaylistKind { Artist, Decade, Genre, Chart, Other }

/// <summary>
/// F23: a playlist from Spotify, Deezer, SoundCloud or FLACie's own. Only text is kept: names and titles capped at 200 characters. [Subject] is what the
/// purpose is about (the artist's name, "1990", "rock", the chart's name). SoundCloud's [Likes], [Plays], [Reposts], [PostedUtc] and [Verified] rank it.
/// </summary>
public sealed record WebPlaylist(string Source, string Id, string Name, WebPlaylistKind Kind, string Subject, IReadOnlyList<WebTrack> Tracks,
    long Likes = 0, long Plays = 0, long Reposts = 0, DateTime? PostedUtc = null, bool Verified = false, bool Editor = false, int Size = 0, string? Picture = null)
{
    // (500 songs: a SoundCloud playlist found by name can be long, 325 in the owner's example; Spotify's embed gives 100 at most anyway)
    public const int MaxText = 200, MaxTracks = 500;
    /// <summary>What Spotify's embed and Deezer's open API give at once: 100 songs.</summary>
    public const int PageTracks = 100;
    /// <summary>What it is for: one list per purpose is shown (<see cref="WebPlaylistPick.OnePerPurpose"/>).</summary>
    public string Purpose => Kind switch { WebPlaylistKind.Other => $"other:{Source}:{Id}", _ => $"{Kind}:{Matching.NormTitle(Subject)}".ToLowerInvariant() };
}

/// <summary>
/// F23.1: Spotify's public embed page (open.spotify.com/embed/playlist/&lt;id&gt;, no key): its __NEXT_DATA__ JSON holds the playlist's name and its first
/// 100 songs (title, artists, length). Only this host is ever asked, only for an id of Spotify's own shape.
/// </summary>
public static partial class SpotifyEmbed
{
    public const string Host = "open.spotify.com";
    [GeneratedRegex(@"^[A-Za-z0-9]{22}$")] private static partial Regex IdRx();
    [GeneratedRegex(@"<script[^>]*id=""__NEXT_DATA__""[^>]*>(.*?)</script>", RegexOptions.Singleline)] private static partial Regex NextData();
    [GeneratedRegex(@"[\p{C}]")] private static partial Regex Control();

    public static bool ValidId(string id) => IdRx().IsMatch(id);
    public static string? Url(string id) => ValidId(id) ? $"https://{Host}/embed/playlist/{id}" : null;

    /// <summary>Text from outside, made safe to keep and show: no control characters, trimmed, at most 200 characters.</summary>
    public static string Clean(string? s)
    {
        var t = Control().Replace(s ?? "", " ").Trim();
        return t.Length > WebPlaylist.MaxText ? t[..WebPlaylist.MaxText] : t;
    }

    /// <summary>The playlist's name and songs, or null when the page holds none (Spotify changed it, or it was not a playlist).</summary>
    public static (string Name, List<WebTrack> Tracks)? Parse(string html)
    {
        if (NextData().Match(html ?? "") is not { Success: true } m) return null;
        JsonNode? root;
        try { root = JsonNode.Parse(System.Net.WebUtility.HtmlDecode(m.Groups[1].Value)); } catch (JsonException) { return null; }
        if (Find(root, 0) is not { } entity || entity["trackList"] is not JsonArray list) return null;
        static string S(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
        var tracks = list.OfType<JsonObject>()
            .Select(t => new WebTrack(Clean(S(t["title"])), Clean(LeadArtist(S(t["subtitle"]))), t["duration"] is JsonValue d && d.TryGetValue<double>(out var ms) ? (long)ms : 0))
            .Where(t => t.Title.Length > 0 && t.Artist.Length > 0).Take(WebPlaylist.PageTracks).ToList();
        var name = Clean(S(entity["name"]) is { Length: > 0 } n ? n : S(entity["title"]));
        return name.Length == 0 || tracks.Count == 0 ? null : (name, tracks);
    }

    /// <summary>The first object holding a "trackList" (Spotify moves it about between versions of the page).</summary>
    static JsonObject? Find(JsonNode? n, int depth)
    {
        if (depth > 12 || n is null) return null;
        if (n is JsonObject o)
        {
            if (o["trackList"] is JsonArray) return o;
            foreach (var kv in o) if (Find(kv.Value, depth + 1) is { } f) return f;
        }
        else if (n is JsonArray a) foreach (var x in a) if (Find(x, depth + 1) is { } f) return f;
        return null;
    }

    /// <summary>The first of a song's artists. Spotify puts a comma and a no-break space between two of them; a comma and a plain space, or "&amp;", is part
    /// of one name ("Earth, Wind &amp; Fire", "Tyler, The Creator" were read as Earth and Tyler).</summary>
    internal static string LeadArtist(string s) => s.Split([",\u00a0", ",&nbsp;"], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";
}

/// <summary>
/// F23 protections: each source (spotify, deezer, soundcloud) is asked at most once a second, has an on/off switch, and after a block, an error or a
/// rate limit is left alone for <see cref="Rest"/> with no retry loop.
/// </summary>
public sealed class WebSourceGate(Func<DateTime> now)
{
    public static readonly TimeSpan Gap = TimeSpan.FromSeconds(1), Rest = TimeSpan.FromHours(6);
    readonly Dictionary<string, DateTime> last = [], restUntil = [];
    readonly HashSet<string> off = [];
    bool loaded; KeptFile<List<string>>? kept;

    /// <summary>Where the switches are kept (Server admin), or null to keep them in memory only.</summary>
    public string? File { get; init; }

    public void Switch(string source, bool on)
    {
        lock (off)
        {
            Load();
            if (on) off.Remove(source); else off.Add(source);
            // a file that could not be read before: the other sources it had off stay off
            kept!.Save(() => [.. off], adopt: l => off.UnionWith(l.Where(x => x != source)));
        }
    }

    void Load()
    {
        if (loaded) return; loaded = true;
        kept = new(File); off.UnionWith(kept.Load() ?? []);
    }
    public bool IsOn(string source) { lock (off) { Load(); return !off.Contains(source); } }

    /// <summary>Whether [source] may be asked now (taking the turn); false while it is off, resting, or was asked under a second ago.</summary>
    public bool TryTake(string source)
    {
        lock (off)
        {
            Load();
            var t = now();
            if (off.Contains(source) || (restUntil.TryGetValue(source, out var r) && t < r)) return false;
            if (last.TryGetValue(source, out var l) && t - l < Gap) return false;
            last[source] = t; return true;
        }
    }

    /// <summary>The source refused or failed: leave it alone for six hours.</summary>
    public void Failed(string source) { lock (off) restUntil[source] = now() + Rest; }
    public DateTime? RestingUntil(string source) { lock (off) return restUntil.TryGetValue(source, out var r) && r > now() ? r : null; }
}

/// <summary>
/// F23 protections: the playlists known, in one small store (not a file per list): at most <see cref="Max"/>; a list nobody searched, opened or played
/// for <see cref="Unused"/> is dropped; a list is re-read at most daily (<see cref="Stale"/>).
/// </summary>
public sealed class WebPlaylistStore(string? file, Func<DateTime> now)
{
    public const int Max = 2000;
    public static readonly TimeSpan Unused = TimeSpan.FromDays(30), Stale = TimeSpan.FromDays(1), Refresh = TimeSpan.FromDays(7);
    sealed record Entry(WebPlaylist List, DateTime Fetched, DateTime Used);
    readonly KeptFile<List<Entry>> kept = new(file, copy: false);   // lists read from the web, read again when they are opened
    Dictionary<string, Entry>? read;
    Dictionary<string, Entry> lists => LazyInitializer.EnsureInitialized(ref read, () => ByKey((kept.Load() ?? []).Select(Named).ToList()));
    // (lists kept from before 29 Dec have their songs under the uploads' names, 4x8)
    static Entry Named(Entry e) => e.List.Source is "soundcloud" or "youtube" && e.List.Tracks is { Count: > 0 } ts ? e with { List = e.List with { Tracks = ts.Select(t => WebTrack.FromUpload(t.Title, t.Artist, t.DurationMs)).ToList() } } : e;

    static string Key(string source, string id) => source + ":" + id;
    public int Count { get { lock (lists) return lists.Count; } }

    public void Put(WebPlaylist p)
    {
        lock (lists) { lists[Key(p.Source, p.Id)] = new(p, now(), now()); Prune(); }
    }

    /// <summary>The list, marked as used (searched, opened or played); null when unknown.</summary>
    public WebPlaylist? Use(string source, string id)
    {
        lock (lists) { if (!lists.TryGetValue(Key(source, id), out var e)) return null; lists[Key(source, id)] = e with { Used = now() }; return e.List; }
    }

    /// <summary>Whether the list should be read again (unknown, or read over a day ago).</summary>
    public bool NeedsFetch(string source, string id) { lock (lists) return !lists.TryGetValue(Key(source, id), out var e) || now() - e.Fetched > Stale; }

    /// <summary>A list already read whose songs are over a week old: read it again from its source when it is next opened or played (the
    /// list someone saw on SoundCloud or YouTube grows; owner, 12 Nov: "refresh weekly"). False for a list not read yet.</summary>
    public bool NeedsRefresh(string source, string id) { lock (lists) return lists.TryGetValue(Key(source, id), out var e) && e.List.Tracks.Count > 0 && now() - e.Fetched > Refresh; }

    public IReadOnlyList<WebPlaylist> All { get { lock (lists) return lists.Values.Select(e => e.List).ToList(); } }

    void Prune()
    {
        var t = now();
        foreach (var k in lists.Where(kv => t - kv.Value.Used > Unused).Select(kv => kv.Key).ToList()) lists.Remove(k);
        if (lists.Count > Max) foreach (var k in lists.OrderBy(kv => kv.Value.Used).Take(lists.Count - Max).Select(kv => kv.Key).ToList()) lists.Remove(k);
    }

    public void Save()
    {
        kept.Save(() => { Prune(); return lists.Values.ToList(); }, lists, l => { lock (lists) foreach (var (k, e) in ByKey(l)) lists.TryAdd(k, e); });
    }

    static Dictionary<string, Entry> ByKey(List<Entry> saved) =>
        saved.Take(Max).GroupBy(e => Key(e.List.Source, e.List.Id)).ToDictionary(g => g.Key, g => g.First());   // (the same list saved twice threw)
}
