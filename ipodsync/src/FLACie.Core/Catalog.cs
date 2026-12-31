using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace FLACie.Core;

public sealed record CatalogSong(string Artist, string Title, string Album, string? ArtUrl, long DurationMs, int TrackNo, int DiscNo, /* Deezer's album id, or iTunes' */ long AlbumId = 0);

/// <summary>[Id] is a Deezer album id, or an iTunes collection id when [Itunes].</summary>
public sealed record CatalogAlbum(long Id, string Artist, string Title, string? ArtUrl, int TrackCount, string Year, string Type = "", bool Itunes = false)
{
    /// <summary>"Single", "EP" or "Album" as shown in results.</summary>
    public string Kind =>
        Type == "single" || Title.EndsWith("- Single") || (Type.Length == 0 && TrackCount is >= 1 and <= 3) ? "Single"
        : Type == "ep" || Title.EndsWith("- EP") || (Type.Length == 0 && TrackCount is >= 4 and <= 6) ? "EP" : "Album";
    public string CleanTitle => Regex.Replace(Title, @"\s*-\s*(Single|EP)$", "");
}

/// <summary>
/// Search results for music that isn't in the library yet (ported from the Android app's WebCatalog). Deezer's public API
/// (free, no key) ranks by popularity, so "blinding lights" lists The Weeknd first instead of the covers that share the
/// title; iTunes Search is the fallback when Deezer can't be reached. Albums carry their tracklist, which an album download needs.
/// </summary>
public sealed class WebCatalog(HttpClient http)
{
    static readonly string[] VariantWords = ["remix", "mix", "live", "acoustic", "instrumental", "karaoke", "sped", "slowed", "reverb", "nightcore", "version", "cover", "tribute", "style", "edit", "demo", "8d", "lullaby", "piano", "jazz"];
    static readonly Regex EditionWords = new(@"\s*[(\[](deluxe|expanded|anniversary|remaster)[^)\]]*[)\]]", RegexOptions.IgnoreCase);
    static readonly Regex CoverActs = new(@"karaoke|tribute|lullaby|kidz bop|in the style of|made famous|cover|8.bit|piano version|instrumental", RegexOptions.IgnoreCase);
    static readonly Regex Brackets = new(@"[(\[]([^)\]]*)[)\]]|\s-\s(.*)$");

    /// <summary>Songs matching every typed word, most popular first, originals before remixes the user didn't type, one entry per song.</summary>
    public async Task<List<CatalogSong>> SongsAsync(string query, int limit = 30, CancellationToken ct = default)
    {
        var raw = await DeezerSongs(query, ct) ?? await ItunesSongs(query, ct) ?? [];
        var typed = Words(query); var sw = Matching.SearchWords(query);
        var coverTyped = CoverActs.IsMatch(string.Join(" ", typed));
        return raw.Where(s => SearchRank.Matches(query, s.Title, s.Artist, s.Album))
            .OrderBy(s => Variant(s.Title, typed) + (!coverTyped && CoverActs.IsMatch($"{s.Artist} {s.Album} {s.Title}") ? 2 : 0))
            .DistinctBy(s => Norm(Matching.PrimaryArtist(s.Artist)) + "|" + Norm(BaseTitle(s.Title))).Take(limit).ToList();
    }

    public async Task<List<CatalogAlbum>> AlbumsAsync(string query, int limit = 12, CancellationToken ct = default)
    {
        var raw = await DeezerAlbums(query, ct) ?? await ItunesAlbums(query, ct) ?? [];
        var sw = Matching.SearchWords(query);
        return raw.Where(a => SearchRank.Matches(query, a.Title, a.Artist))
            .DistinctBy(a => Norm(a.Artist) + "|" + Norm(EditionWords.Replace(a.CleanTitle, "")) + "|" + a.Kind).Take(limit).ToList();
    }

    /// <summary>Albums plus, first, the album the top song comes from ("blinding lights" offers After Hours, not just same-named singles).</summary>
    public async Task<List<CatalogAlbum>> AlbumsWithTopAsync(string query, CatalogSong? top, CancellationToken ct = default)
    {
        var baseList = await AlbumsAsync(query, 12, ct);
        if (top is null || top.Album.Length == 0) return baseList;
        var q = $"{top.Artist} {top.Album}";
        var own = ((await DeezerAlbums(q, ct)) ?? (await ItunesAlbums(q, ct)))?
            .FirstOrDefault(a => Norm(Matching.PrimaryArtist(a.Artist)) == Norm(Matching.PrimaryArtist(top.Artist)) && Norm(a.CleanTitle) == Norm(top.Album));
        return own is null ? baseList : new[] { own }.Concat(baseList).DistinctBy(a => a.Id).ToList();
    }

    /// <summary>
    /// The songs of an album of the library (its artist, its name, the titles here), in order; [Own]: the artist's own album, not a compilation. Asked by its name as it is,
    /// then without what stands behind it ("[24/44]", "(SHM-CD ...)": the catalog matches every word, so such an album had no more songs than the ones here, 4w3, 28 Dec), then,
    /// for a compilation under one of its artists, by its name alone: only one that has the songs here on it counts. "Various Artists" is no artist: many albums share such a
    /// name, so one of those counts only with the songs here on it, and is never someone's own (31 Dec).
    /// </summary>
    public async Task<(List<CatalogSong> Songs, bool Own)> SongsOfAsync(string artist, string album, IReadOnlyList<string> titles, CancellationToken ct = default)
    {
        var bare = BaseTitle(Regex.Replace(album, @"\s*-\s*(Single|EP)$", "", RegexOptions.IgnoreCase)); var name = Matching.NormTitle(bare); var lead = Matching.PrimaryArtist(artist);
        if (name.Length == 0) return ([], true);
        var mixed = Mixed(lead); var here = titles.Select(t => Matching.NormTitle(BaseTitle(t))).Where(t => t.Length > 0).ToHashSet();
        bool Named(CatalogAlbum a) => Matching.NormTitle(BaseTitle(a.CleanTitle)) == name;
        // (the edition with exactly this name first, else the one with the most songs: an album of 13 was shown with the 22 of its anniversary edition, 30 Dec)
        var whole = Norm(Regex.Replace(album, @"\s*-\s*(Single|EP)$", "", RegexOptions.IgnoreCase));
        foreach (var q in new[] { artist + " " + album, lead + " " + name }.Distinct(StringComparer.OrdinalIgnoreCase))
            foreach (var hit in (await AlbumsAsync(q, 10, ct)).Where(a => Named(a) && Matching.PrimaryArtist(a.Artist) == lead).OrderByDescending(a => Norm(a.CleanTitle) == whole).ThenByDescending(a => a.TrackCount).Take(3))
                if (await TracksAsync(hit, ct) is { Count: > 0 } list && (!mixed || here.Count > 0 && here.IsSubsetOf(list.Select(s => Matching.NormTitle(BaseTitle(s.Title))))))
                    return (list, !mixed);   // (a list that came back empty is no answer: the next one is asked)
        foreach (var a in (await AlbumsAsync(name, 10, ct)).Where(a => Named(a) && a.TrackCount > titles.Count).Take(3))
        {
            var songs = await TracksAsync(a, ct);
            var on = songs.Where(s => Matching.PrimaryArtist(s.Artist) == lead).Select(s => Matching.NormTitle(BaseTitle(s.Title))).ToHashSet();
            if (titles.Count > 0 && titles.All(t => on.Contains(Matching.NormTitle(BaseTitle(t))))) return (songs, false);
        }
        return await ByItsSongsAsync(lead, bare, name, titles, ct);
    }

    /// <summary>
    /// An album the catalog doesn't know by that name (4w6, 28 Dec): asked for by up to three of its songs, whose album counts when one name holds the other ("Circus" and
    /// "Circus (Special Edition Bonus Tracks)"), in Deezer, then iTunes, then by name in MusicBrainz. Whatever is found must have at least half of the songs here on it; when that is a single song,
    /// it must be by this very artist (not "Anna Maria" for "Anna"), or for a compilation the album must have this very name (31 Dec).
    /// </summary>
    async Task<(List<CatalogSong> Songs, bool Own)> ByItsSongsAsync(string lead, string bare, string name, IReadOnlyList<string> titles, CancellationToken ct)
    {
        static string T(string s) => Matching.NormTitle(BaseTitle(s));
        var mixed = Mixed(lead); var here = titles.Select(T).Where(t => t.Length > 0).Distinct().ToList();
        if (here.Count == 0) return ([], true);
        bool By(string artist) => mixed || Holds(Matching.PrimaryArtist(artist), lead);
        (List<CatalogSong>, bool)? Right(List<CatalogSong> songs, string title)
        {
            var on = songs.Where(s => By(s.Artist)).Select(s => T(s.Title)).ToHashSet(); var hits = here.Count(on.Contains);
            var sure = hits > 1 || (mixed ? T(title) == name : songs.Any(s => Matching.PrimaryArtist(s.Artist) == lead && here.Contains(T(s.Title))));
            return sure && hits * 2 >= here.Count ? (songs, !mixed && songs.Count(s => By(s.Artist)) * 2 > songs.Count) : null;
        }
        foreach (var itunes in new[] { false, true })
        {
            if (itunes)
                foreach (var a in (await ItunesAlbums($"{(mixed ? "" : lead)} {bare}", ct) ?? []).Where(a => Holds(T(a.CleanTitle), name) && (mixed || By(a.Artist))).OrderByDescending(a => T(a.CleanTitle) == name).ThenByDescending(a => a.TrackCount).Take(2))
                    if (Right(await TracksAsync(a, ct), a.CleanTitle) is { } hit) return hit;
            foreach (var title in titles.DistinctBy(T).Take(3))
            {
                var q = $"{(mixed ? bare : lead)} {BaseTitle(title)}";
                var on = ((itunes ? await ItunesSongs(q, ct) : await DeezerSongs(q, ct)) ?? []).Where(s => s.AlbumId > 0 && T(s.Title) == T(title) && By(s.Artist) && Holds(T(s.Album), name));
                foreach (var s in on.OrderByDescending(s => T(s.Album) == name).DistinctBy(s => s.AlbumId).Take(2))
                    if (Right(await TracksAsync(new CatalogAlbum(s.AlbumId, s.Artist, s.Album, s.ArtUrl, 0, "", Itunes: itunes), ct), s.Album) is { } hit) return hit;
            }
        }
        static string Q(string s) => Enc("\"" + s.Replace("\"", "").Replace("\\", "") + "\"");
        var found = (await Json($"https://musicbrainz.org/ws/2/release?query=release:{Q(bare)}{(mixed ? "" : $"%20AND%20artist:{Q(lead)}")}&fmt=json&limit=5", ct))?["releases"] as JsonArray;
        foreach (var r in (found ?? []).OfType<JsonObject>().Where(r => Holds(T(S(r, "title")), name)).Take(2))
        {
            await Retry.Delay(TimeSpan.FromSeconds(1), ct);   // (MusicBrainz asks for one question a second)
            var whole = await Json($"https://musicbrainz.org/ws/2/release/{S(r, "id")}?inc=recordings+artist-credits&fmt=json", ct);
            var songs = (whole?["media"] as JsonArray ?? []).OfType<JsonObject>().SelectMany(m => (m["tracks"] as JsonArray ?? []).OfType<JsonObject>().Select(t => new CatalogSong(
                S((t["artist-credit"] as JsonArray)?.FirstOrDefault(), "name") is { Length: > 0 } n ? n : lead, S(t, "title"), S(r, "title"), null, L(t, "length"), (int)L(t, "position"), Math.Max(1, (int)L(m, "position")))))
                .Where(s => s.Title.Length > 0).ToList();
            if (Right(songs, S(r, "title")) is { } hit) return hit;
        }
        return ([], true);
    }

    static bool Mixed(string lead) => lead is "" or "various artists" or "various";

    /// <summary>The same name, or one that has the other whole in it, word for word ("mira vale x the band" and "mira vale"; never "now 10" in "now 102").</summary>
    public static bool Holds(string a, string b) => a.Length > 0 && b.Length > 0 && (a == b || Math.Min(a.Length, b.Length) >= 4 && ($" {a} ".Contains($" {b} ") || $" {b} ".Contains($" {a} ")));

    /// <summary>
    /// A song's own album (4w7): of every release of it the catalog has, best known first, the first one <see cref="AlbumFixes.Own"/> takes whose list has the song on it and is
    /// mostly by its artist: a compilation often has a name that doesn't say so. [Known]: the catalog has the song at all.
    /// </summary>
    public async Task<(bool Known, AlbumFix? Fix)> OwnAlbumAsync(Track t, CancellationToken ct = default)
    {
        var q = $"{t.Artist} {BaseTitle(t.Title)}"; var itunes = false; var lead = Matching.PrimaryArtist(t.Artist); var core = Matching.NormTitle(BaseTitle(t.Title));
        var releases = await DeezerSongs(q, ct) ?? [];
        if (releases.Count == 0) { itunes = true; releases = await ItunesSongs(q, ct) ?? []; }
        foreach (var c in AlbumFixes.Releases(t, releases).DistinctBy(c => c.AlbumId).Take(3))
        {
            if (AlbumFixes.Own(t, [c]) is not { } fix) return (true, null);   // (it is on its own album already)
            if (c.AlbumId <= 0) continue;
            var its = await TracksAsync(new CatalogAlbum(c.AlbumId, c.Artist, c.Album, c.ArtUrl, 0, "", Itunes: itunes), ct);
            var by = its.Where(s => Matching.PrimaryArtist(s.Artist) == lead).ToList();
            if (by.Count * 2 > its.Count && by.Any(s => Matching.NormTitle(BaseTitle(s.Title)) == core)) return (true, fix);
        }
        return (releases.Count > 0, null);
    }

    /// <summary>An album's songs in disc/track order.</summary>
    public async Task<List<CatalogSong>> TracksAsync(CatalogAlbum album, CancellationToken ct = default)
    {
        if (album.Itunes)
        {
            var it = await Json($"https://itunes.apple.com/lookup?id={album.Id}&entity=song&limit=200", ct);
            return (it?["results"] as JsonArray ?? []).OfType<JsonObject>().Where(o => S(o, "wrapperType") == "track").Select(ItunesSong)
                .OrderBy(s => s.DiscNo).ThenBy(s => s.TrackNo).ToList();
        }
        var dz = await Json($"https://api.deezer.com/album/{album.Id}/tracks?limit=200", ct);
        return (dz?["data"] as JsonArray ?? []).OfType<JsonObject>().Select(o =>
                new CatalogSong(S(o["artist"], "name") is { Length: > 0 } n ? n : album.Artist, S(o, "title"), album.CleanTitle, album.ArtUrl,
                    L(o, "duration") * 1000, (int)L(o, "track_position"), Math.Max(1, (int)L(o, "disk_number"))))
            .OrderBy(s => s.DiscNo).ThenBy(s => s.TrackNo).ToList();
    }

    /// <summary>Songs that go with the given one: the artist's other well-known songs, then the best-known songs of artists listeners of this
    /// artist also play (Deezer's "related artists"), interleaved so one artist doesn't take over. Never the song itself or another release of it.</summary>
    public async Task<List<CatalogSong>> RelatedAsync(string artist, string title, int limit = 24, CancellationToken ct = default)
    {
        var lead = Matching.PrimaryArtist(artist);
        // similar artists: MusicBrainz finds the artist, ListenBrainz's listening data says who listeners of that artist also play
        var similar = new List<string>();
        try
        {
            var mb = (await Json($"https://musicbrainz.org/ws/2/artist?query=artist:{Enc("\"" + lead + "\"")}&fmt=json&limit=1", ct))?["artists"] as JsonArray;
            if (S(mb?.FirstOrDefault(), "id") is { Length: > 0 } mbid
                && await Json($"https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids={mbid}&algorithm=session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30", ct) is JsonArray sim)
                similar = sim.OfType<JsonObject>().Select(o => S(o, "name")).Where(n => n.Length > 0 && Norm(n) != Norm(lead)).Take(8).ToList();
        }
        catch (Exception) { }
        var self = Norm(BaseTitle(title));
        async Task<List<CatalogSong>> Of(string name, int take)
        {
            var j = await Json($"https://api.deezer.com/search?q={Enc(name)}&limit=40", ct);
            return (j?["data"] as JsonArray ?? []).OfType<JsonObject>().Select(o => new CatalogSong(S(o["artist"], "name"), S(o, "title"), S(o["album"], "title"),
                    S(o["album"], "cover_xl") is { Length: > 0 } c ? c : null, L(o, "duration") * 1000, 0, 0))
                .Where(s => Norm(Matching.PrimaryArtist(s.Artist)) == Norm(Matching.PrimaryArtist(name)) && Norm(BaseTitle(s.Title)) != self && !Variant(s.Title) && !CoverActs.IsMatch(s.Album + " " + s.Title))
                .DistinctBy(s => Norm(BaseTitle(s.Title))).Take(take).ToList();
        }
        var tasks = new List<Task<List<CatalogSong>>> { Of(lead, 5) };
        // one of the similar artists not answering leaves that artist out, not the whole list
        async Task<List<CatalogSong>> Try(string name) { try { return await Of(name, 3); } catch (Exception) when (!ct.IsCancellationRequested) { return []; } }
        tasks.AddRange(similar.Select(Try));
        var lists = (await Task.WhenAll(tasks)).ToList();
        var res = new List<CatalogSong>();
        for (var i = 0; res.Count < limit && lists.Any(l => i < l.Count); i++)
            foreach (var l in lists) if (i < l.Count) res.Add(l[i]);
        return res.DistinctBy(s => Norm(Matching.PrimaryArtist(s.Artist)) + "|" + Norm(BaseTitle(s.Title))).Take(limit).ToList();
    }

    static bool Variant(string title) => VariantWords.Any(w => title.Contains(w, StringComparison.OrdinalIgnoreCase)) && Brackets.IsMatch(title);

    /// <summary>The best-known songs of one artist (Deezer's top list for that artist), most popular first. Empty when the artist is not found.</summary>
    public async Task<List<string>> TopSongsAsync(string artist, int limit = 25, CancellationToken ct = default)
    {
        var lead = Matching.PrimaryArtist(artist);
        if (lead.Length == 0) return [];
        var found = (await Json($"https://api.deezer.com/search/artist?q={Enc(lead)}&limit=5", ct))?["data"] as JsonArray ?? [];
        var hit = found.OfType<JsonObject>().FirstOrDefault(o => Norm(Matching.PrimaryArtist(S(o, "name"))) == Norm(lead));
        if (hit is null) return [];
        var top = (await Json($"https://api.deezer.com/artist/{L(hit, "id")}/top?limit={limit}", ct))?["data"] as JsonArray ?? [];
        return top.OfType<JsonObject>().Select(o => S(o, "title")).Where(t => t.Length > 0 && !Variant(t)).ToList();
    }

    /// <summary>The current iTunes chart of top songs (Deezer's own chart endpoints stopped answering): 0 is overall; the other ids are
    /// 132 Pop, 116 Rap/Hip Hop, 152 Rock, 113 Dance, 165 R&amp;B, 85 Alternative, 106 Electronic.</summary>
    public async Task<List<CatalogSong>> ChartAsync(int genre = 0, int limit = 50, CancellationToken ct = default)
    {
        int? g = genre switch { 132 => 14, 116 => 18, 152 => 21, 113 => 17, 165 => 15, 85 => 20, 106 => 7, _ => null };
        var j = await Json($"https://itunes.apple.com/us/rss/topsongs/limit={limit}{(g is null ? "" : "/genre=" + g)}/json", ct);
        string Lbl(JsonNode? n, string k) => S(n?[k], "label");
        return (j?["feed"]?["entry"] as JsonArray ?? []).OfType<JsonObject>().Select(o =>
        {
            var img = (o["im:image"] as JsonArray)?.LastOrDefault();
            return new CatalogSong(Lbl(o, "im:artist"), Lbl(o, "im:name"), Lbl(o["im:collection"], "im:name"), S(img, "label") is { Length: > 0 } u ? Big(u.Replace("170x170bb", "100x100bb")) : null, 0, 0, 0);
        }).Where(s => s.Title.Length > 0).ToList();
    }

    static readonly Regex TrailingGroup = new(@"\s*[(\[]([^)\]]*)[)\]]\s*$", RegexOptions.Compiled);
    // a different recording of the song: these stay in the title (a "(Live)" or "(Remix)" is not the song itself)
    static readonly Regex VersionWord = new(@"\b(live|remix|mix|vocal|dub|club|acoustic|instrumental|demo|cover|karaoke|session|unplugged|vip|rework|bootleg|extended|sped|slowed|reverb|a cappella|acapella|nightcore|piano|orchestral|stripped|lullaby|tribute|reprise|string|strings)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex PartMarker = new(@"^\s*(pt|part)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex DashNote = new(@"\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|from\b|single version|album version|original (?:motion picture )?soundtrack|mono\b|stereo\b|bonus|deluxe|explicit|clean|(?:radio|video|single|short) (?:edit|version))[^-]*$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    /// <summary>The song's own name, for searching and matching file names: "Song (feat. X)", "Song (From "Some Movie")", "Song (Remastered 2011)",
    /// "Song - Remastered" and "Song [Deluxe]" all become "Song". A trailing "(Live)", "(Remix)", "(Acoustic)", "(Part 2)" ... is a different
    /// recording or a different song, so it stays. Leading brackets ("(Don't Fear) The Reaper") are part of the title and stay.</summary>
    public static string BaseTitle(string t)
    {
        var s = Regex.Replace(t, @"\s*[(\[](feat|ft|with|featuring)[^)\]]*[)\]]", "", RegexOptions.IgnoreCase).Trim();
        // the dash note first as well: "My Heart Beats Like A Drum (Dam Dam Dam) - Radio Edit" then loses its bracket like the file's own title does
        s = DashNote.Replace(s, "").Trim();
        for (var i = 0; i < 4; i++)
        {
            var m = TrailingGroup.Match(s);
            if (!m.Success || m.Index == 0 || VersionWord.IsMatch(m.Groups[1].Value) || PartMarker.IsMatch(m.Groups[1].Value)) break;
            s = s[..m.Index].TrimEnd();
        }
        s = DashNote.Replace(s, "").Trim();
        return s.Length > 0 ? s : t.Trim();
    }

    // ---- Deezer ----

    /// <summary>F1: the catalog's photo of an artist (Deezer's picture for the artist of that name), or null; [unasked] when Deezer could not be asked.</summary>
    public async Task<(string? Url, bool Unasked)> ArtistPictureAsync(string artist, CancellationToken ct = default)
    {
        var lead = Matching.PrimaryArtist(artist);
        if (lead.Length == 0) return (null, false);
        if (await Json($"https://api.deezer.com/search/artist?q={Enc(artist)}&limit=5", ct) is not { } j) return (null, true);
        var hit = (j["data"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(o => Matching.PrimaryArtist(S(o, "name")) == lead);
        // Deezer's stand-in for an artist without a photo has an empty hash in its address (".../artist//...")
        return (hit is not null && S(hit, "picture_xl") is { Length: > 0 } u && !u.Contains("/artist//") ? u : null, false);
    }

    /// <summary>F11: how well known a song is: Deezer's track "rank" (higher is better) for the hit with this title and lead artist; 0 when Deezer has it
    /// unranked or has nothing, null when Deezer could not be asked (then nothing is to be remembered).</summary>
    public async Task<long?> SongRankAsync(string artist, string title, CancellationToken ct = default)
    {
        var lead = Matching.PrimaryArtist(artist); var name = Matching.NormTitle(BaseTitle(title));
        if (lead.Length == 0 || name.Length == 0) return 0;
        if (await Json($"https://api.deezer.com/search?q={Enc($"artist:\"{artist}\" track:\"{BaseTitle(title)}\"")}&limit=25", ct) is not { } j) return null;
        if (j["data"] is not JsonArray arr) return j["error"] is null ? 0 : null;
        return arr.OfType<JsonObject>()
            .Where(o => Matching.NormTitle(BaseTitle(S(o, "title"))) == name && Matching.PrimaryArtist(S(o["artist"], "name")) == lead)
            .Select(o => L(o, "rank")).DefaultIfEmpty(0).Max();
    }

    /// <summary>What the catalog knows of one song, as Song info shows a song of the library: album, date, genre, label, place on the album, length, who sings
    /// (owner, 17 Dec, 1x1: the song on live radio has "…", also when you haven't got it). Null when it isn't there.</summary>
    public async Task<(Track Song, SongTags Tags)?> FactsAsync(string artist, string title, CancellationToken ct = default)
    {
        var lead = Matching.PrimaryArtist(artist); var name = Matching.NormTitle(BaseTitle(title));
        if (lead.Length == 0 || name.Length == 0) return null;
        JsonObject? hit = null;
        foreach (var q in new[] { $"artist:\"{artist}\" track:\"{BaseTitle(title)}\"", $"{lead} {BaseTitle(title)}" })
        {
            var found = (await Json($"https://api.deezer.com/search?q={Enc(q)}&limit=25", ct))?["data"] as JsonArray ?? [];
            // the very title first (a radio edit for a radio edit), then the best known
            hit = found.OfType<JsonObject>().Where(o => Matching.NormTitle(BaseTitle(S(o, "title"))) == name && Matching.PrimaryArtist(S(o["artist"], "name")) == lead)
                .OrderByDescending(o => Matching.NormTitle(S(o, "title")) == Matching.NormTitle(title)).ThenByDescending(o => L(o, "rank")).FirstOrDefault();
            if (hit is not null) break;
        }
        if (hit is null) return null;
        var more = await Json($"https://api.deezer.com/track/{L(hit, "id")}", ct); var album = await Json($"https://api.deezer.com/album/{L(hit["album"], "id")}", ct);
        string First(string key) => S(more, key) is { Length: > 0 } a ? a : S(album, key);
        var date = First("release_date"); var when = DateOnly.TryParse(date, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : (DateOnly?)null;
        var who = (more?["contributors"] as JsonArray ?? []).OfType<JsonObject>().Select(o => S(o, "name")).Where(n => n.Length > 0).Distinct().ToArray();
        var genre = string.Join(", ", (album?["genres"]?["data"] as JsonArray ?? []).OfType<JsonObject>().Select(o => S(o, "name")).Where(n => n.Length > 0).Take(3));
        var by = S(hit["artist"], "name");
        var song = new Track("catalog:" + L(hit, "id"), S(hit, "title"), by, S(hit["album"], "title"), S(album?["artist"], "name") is { Length: > 0 } aa ? aa : by,
            (int)L(more, "track_position"), (int)L(more, "disk_number"), L(hit, "duration") * 1000, when?.Year ?? 0, null, 0, TrackSource.Cloud, Genre: genre);
        return (song, new(when?.ToString("d MMM yyyy", System.Globalization.CultureInfo.InvariantCulture) ?? "", [], [], [], S(album, "label") is { Length: > 0 } l ? [l] : [], who, "", ""));
    }

    async Task<List<CatalogSong>?> DeezerSongs(string q, CancellationToken ct)
    {
        if (await Json($"https://api.deezer.com/search?q={Enc(q)}&limit=50", ct) is not { } j || j["data"] is not JsonArray arr) return null;
        return arr.OfType<JsonObject>().Select(o => new CatalogSong(S(o["artist"], "name"), S(o, "title"), S(o["album"], "title"),
            S(o["album"], "cover_xl") is { Length: > 0 } c ? c : null, L(o, "duration") * 1000, 0, 0, L(o["album"], "id"))).ToList();
    }

    async Task<List<CatalogAlbum>?> DeezerAlbums(string q, CancellationToken ct)
    {
        if (await Json($"https://api.deezer.com/search/album?q={Enc(q)}&limit=30", ct) is not { } j || j["data"] is not JsonArray arr) return null;
        return arr.OfType<JsonObject>().Select(o => new CatalogAlbum(L(o, "id"), S(o["artist"], "name"), S(o, "title"),
            S(o, "cover_xl") is { Length: > 0 } c ? c : null, (int)L(o, "nb_tracks"), "", S(o, "record_type"))).ToList();
    }

    // ---- iTunes (fallback) ----

    async Task<List<CatalogSong>?> ItunesSongs(string q, CancellationToken ct) =>
        await Json($"https://itunes.apple.com/search?term={Enc(q)}&media=music&entity=song&limit=50", ct) is { } j && j["results"] is JsonArray a ? a.OfType<JsonObject>().Select(ItunesSong).ToList() : null;

    async Task<List<CatalogAlbum>?> ItunesAlbums(string q, CancellationToken ct) =>
        await Json($"https://itunes.apple.com/search?term={Enc(q)}&media=music&entity=album&limit=30", ct) is { } j && j["results"] is JsonArray a
            ? a.OfType<JsonObject>().Select(o => new CatalogAlbum(L(o, "collectionId"), S(o, "artistName"), S(o, "collectionName"), Big(S(o, "artworkUrl100")),
                (int)L(o, "trackCount"), S(o, "releaseDate").Length >= 4 ? S(o, "releaseDate")[..4] : "", Itunes: true)).ToList() : null;

    static CatalogSong ItunesSong(JsonObject o) => new(S(o, "artistName"), S(o, "trackName"), Regex.Replace(S(o, "collectionName"), @"\s*-\s*(Single|EP)$", ""),
        Big(S(o, "artworkUrl100")), L(o, "trackTimeMillis"), (int)L(o, "trackNumber"), (int)L(o, "discNumber"), L(o, "collectionId"));

    // ---- ranking ----

    /// <summary>1 when the title has extra words in brackets or after " - " (a remix, live take, cover...) that weren't typed.</summary>
    static int Variant(string title, List<string> typed)
    {
        var extra = string.Join(" ", Brackets.Matches(title).Select(m => (m.Groups[1].Value + m.Groups[2].Value).ToLowerInvariant())
            .Where(e => !e.StartsWith("feat") && !e.StartsWith("ft.") && !e.StartsWith("with ")));
        return VariantWords.Any(extra.Contains) && !typed.Any(extra.Contains) ? 1 : 0;
    }

    static List<string> Words(string q) => q.ToLowerInvariant().Split(' ', '-').Where(w => w.Length > 0).ToList();
    static string Norm(string s) => new(s.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
    static string? Big(string u) => u.Length == 0 ? null : u.Replace("100x100bb", "600x600bb");
    static string Enc(string s) => Uri.EscapeDataString(s.Trim());
    static string S(JsonNode? o, string k) => o?[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    static long L(JsonNode? o, string k) => o?[k] is JsonValue v ? (v.TryGetValue<long>(out var l) ? l : v.TryGetValue<double>(out var d) ? (long)d : 0) : 0;

    /// <summary>How a catalog that hiccups is asked again (HttpRetry): twice at most, quickly, since a person is usually waiting (Search as they type).</summary>
    public RetryPolicy Retry { get; init; } = RetryPolicy.Quick;

    async Task<JsonNode?> Json(string url, CancellationToken ct)
    {
        try
        {
            var j = JsonNode.Parse(await HttpRetry.GetStringAsync(http, url, ct, Retry));
            // Deezer answers its quota ("Quota limit exceeded": 50 requests in 5 seconds) with a 200 and an error object: a moment later it answers again,
            // so it is asked once more before the search falls back to iTunes
            if (j is JsonObject o && o["error"] is JsonObject err && err["code"] is JsonValue code && code.TryGetValue<int>(out var c) && c == 4)
            {
                await Retry.Delay(Retry.Backoff(2), ct);
                j = JsonNode.Parse(await HttpRetry.GetStringAsync(http, url, ct, Retry));
            }
            return j;
        }
        catch (Exception) { Interlocked.Increment(ref unanswered); return null; }
    }
    int unanswered;
    /// <summary>How many questions no catalog answered so far: "not found" means little when one was away meanwhile (4w7).</summary>
    public int Unanswered => Volatile.Read(ref unanswered);
}
