namespace FLACie.Core;

/// <summary>
/// Which of a Jellyfin song's cover keys can be trusted (the same rule as the Android app's CoverVetting.kt). A song's own picture ("jf" + its own item id) is always right.
/// A song without one points at its album's picture (the AlbumId item), and on a real Jellyfin AlbumId is not reliable: files of many different albums (or with no album at
/// all) end up under one AlbumId, and all of them then show that one album's picture (on the owner's library 1,807 of 10,325 songs). A fallback is therefore kept only for
/// songs that really belong to the album the picture is of, which the library itself can tell: among the songs that point at one album picture there must be exactly one album
/// name (not blank, not "Unknown"), and only the songs with that name keep it. Every other song gets the catalog lookup (its own artist / album / title) instead of another album's cover.
/// </summary>
public static class CoverVetting
{
    static bool Blank(string albumNorm) => albumNorm.Length == 0 || albumNorm is "unknown" or "unknownalbum" or "notitle" or "untitled";

    /// <summary>The key's item id when it is a Jellyfin picture key ("jf" + id [+ "~" + tag]), else null.</summary>
    static string? JellyfinKeyId(string? key) => key is { Length: > 2 } && key.StartsWith("jf", StringComparison.Ordinal) ? key[2..].Split('~')[0].Replace("-", "").ToLowerInvariant() : null;

    static bool IsOwn(Track t, string id) => string.Equals((t.JellyfinId ?? "").Replace("-", ""), id, StringComparison.OrdinalIgnoreCase);

    /// <summary>The same songs with the doubtful album fallbacks replaced (the list itself when nothing changes).</summary>
    static string? FolderOf(Track t) => t.FilePath is { Length: > 0 } p && p.LastIndexOf('/') is > 0 and var i ? p[..i] : null;

    /// <summary>A song with a picture of its own starts from that picture every time. The library is judged again at each change, and a cover an earlier round had
    /// put in its place (its album's, or a lookup) was then taken for a doubtful one: Paper Planes went from its album's cover to a remix single's (4y6).</summary>
    static IReadOnlyList<Track> FromOwn(IReadOnlyList<Track> tracks)
    {
        List<Track>? result = null;
        for (var i = 0; i < tracks.Count; i++)
        {
            var t = tracks[i];
            if (t.Source != TrackSource.Jellyfin || t.PictureHash is not { Length: > 0 } || t.JellyfinId is not { Length: > 0 } own || t.ArtKey is not { } k) continue;
            if (JellyfinKeyId(k) is { } id ? IsOwn(t, id) : !k.StartsWith("it", StringComparison.Ordinal)) continue;
            result ??= [.. tracks];
            result[i] = t with { ArtKey = "jf" + own };
        }
        return result ?? tracks;
    }

    public static IReadOnlyList<Track> Vet(IReadOnlyList<Track> tracks)
    {
        tracks = FromOwn(tracks);
        // album picture item -> the album names of the songs that point at it as a fallback
        Dictionary<string, HashSet<string>>? groups = null;
        foreach (var t in tracks)
        {
            if (t.Source != TrackSource.Jellyfin || JellyfinKeyId(t.ArtKey) is not { } id || IsOwn(t, id)) continue;
            (groups ??= []).TryAdd(id, []);
            groups[id].Add(Matching.AlbumNorm(t.Album));
        }
        if (groups is null) return OwnAlbum(tracks);
        // the album every fallback picture is of: the one non-blank name its songs share, or none when they disagree
        var owner = new Dictionary<string, string>();
        foreach (var (id, names) in groups) { var real = names.Where(n => !Blank(n)).ToList(); if (real.Count == 1) owner[id] = real[0]; }
        // the folders holding more than one album, counting every song in them (also those with a picture of their own): a playlist folder Jellyfin made one
        // album of. A song there without its own picture was the only one pointing at the "album" picture, so nothing disagreed (owner, 2 Nov: Wham! with Sia's)
        var folderNames = new Dictionary<string, HashSet<string>>();
        foreach (var t in tracks)
            if (t.Source == TrackSource.Jellyfin && FolderOf(t) is { } f && Matching.AlbumNorm(t.Album) is var n && !Blank(n)) { folderNames.TryAdd(f, []); folderNames[f].Add(n); }
        bool Mixed(Track t) => FolderOf(t) is { } f && folderNames.TryGetValue(f, out var names) && names.Count > 1;
        var changed = false;
        var result = new List<Track>(tracks.Count);
        foreach (var t in tracks)
        {
            if (t.Source == TrackSource.Jellyfin && JellyfinKeyId(t.ArtKey) is { } id && !IsOwn(t, id) && (!(owner.TryGetValue(id, out var o) && o == Matching.AlbumNorm(t.Album)) || Mixed(t)))
            // (a song in a playlist folder: by the song itself, its album tag is often a compilation's: George Michael's Careless Whisper got a Wham! cover)
            // (the doubtful picture rides along in the key and is shown only when the catalog has nothing at all: a hoodtrap remix that is in no catalog shows
            // its folder's picture instead of none; owner, 5 Nov)
            { result.Add(t with { ArtKey = Mixed(t) || groups[id].Count(n => !Blank(n)) > 1 ? Art.LookupKey(t.Artist, "", t.Title, t.ArtKey) : Art.LookupKey(t.Artist, t.Album, t.Title, t.ArtKey) }); changed = true; }
            else result.Add(t);
        }
        return OwnAlbum(changed ? result : tracks);
    }

    /// <summary>
    /// Queue item 7 (owner, 10 Dec: "…" showed a compilation's art, "…"). A song's own picture is kept unless
    /// (1) the rest of its album (3 or more songs with pictures) mostly share one picture and this one differs: it takes the album's; or
    /// (2) the same picture belongs to another album (more of the songs carrying it are on that album): it is looked up for the song's own album, its own
    /// picture still the last resort. Pictures are told apart by the blur hash Jellyfin works out from the pixels.
    /// </summary>
    public static IReadOnlyList<Track> OwnAlbum(IReadOnlyList<Track> tracks)
    {
        static bool Own(Track t) => t.Source == TrackSource.Jellyfin && t.PictureHash is { Length: > 0 } && JellyfinKeyId(t.ArtKey) is { } id && IsOwn(t, id);
        var own = tracks.Where(Own).ToList();
        if (own.Count == 0) return tracks;
        // (1) each album's picture: the one most of its songs carry, when that is more than half of them and there are 3 or more
        var albumPick = new Dictionary<string, Track>();
        foreach (var g in own.Where(t => !Blank(Matching.AlbumNorm(t.Album))).GroupBy(t => t.AlbumKey))
        {
            var songs = g.ToList();
            if (songs.Count < 3) continue;
            var top = songs.GroupBy(t => t.PictureHash).OrderByDescending(h => h.Count()).First();
            if (top.Count() * 2 > songs.Count) albumPick[g.Key] = top.First();
        }
        // (2) each picture's album: the album most of the songs carrying it are on
        var hashAlbums = own.GroupBy(t => t.PictureHash!).ToDictionary(g => g.Key, g => g.GroupBy(t => Matching.AlbumNorm(t.Album)).ToDictionary(a => a.Key, a => a.Count()));
        var changed = false;
        var result = new List<Track>(tracks.Count);
        foreach (var t in tracks)
        {
            if (!Own(t)) { result.Add(t); continue; }
            if (albumPick.TryGetValue(t.AlbumKey, out var pick) && pick.PictureHash != t.PictureHash) { result.Add(t with { ArtKey = pick.ArtKey }); changed = true; continue; }
            var counts = hashAlbums[t.PictureHash!];
            var mine = counts.GetValueOrDefault(Matching.AlbumNorm(t.Album));
            if (counts.Any(c => c.Key != Matching.AlbumNorm(t.Album) && !Blank(c.Key) && c.Value > mine))
            { result.Add(t with { ArtKey = Art.LookupKey(t.Artist, t.Album, t.Title, t.ArtKey) }); changed = true; continue; }
            result.Add(t);
        }
        return changed ? result : tracks;
    }
}
