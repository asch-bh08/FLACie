namespace FLACie.Core;

/// <summary>
/// Which of a Jellyfin song's cover keys can be trusted (the same rule as the Android app's CoverVetting.kt). A song's own picture ("jf" + its own item id) is always right.
/// A song without one points at its album's picture (the AlbumId item), and on a real Jellyfin AlbumId is not reliable: files of many different albums (or with no album at
/// all) end up under one AlbumId, and all of them then show that one album's picture (on the owner's library 1,807 of 10,325 songs). A fallback is therefore kept only for
/// songs that really belong to the album the picture is of, which the library itself can tell: among the songs that point at one album picture there must be exactly one album
/// name (not blank, not "Unknown"), and only the songs with that name keep it. Every other song gets the catalog lookup (its own artist / album / title) instead of another album's cover.
/// </summary>
public static partial class CoverVetting
{
    static bool Blank(string albumNorm) => albumNorm.Length == 0 || albumNorm is "unknown" or "unknownalbum" or "notitle" or "untitled";

    /// <summary>The key's item id when it is a Jellyfin picture key ("jf" + id [+ "~" + tag]), else null.</summary>
    static string? JellyfinKeyId(string? key) => key is { Length: > 2 } && key.StartsWith("jf", StringComparison.Ordinal) ? key[2..].Split('~')[0].Replace("-", "").ToLowerInvariant() : null;

    static bool IsOwn(Track t, string id) => string.Equals((t.JellyfinId ?? "").Replace("-", ""), id, StringComparison.OrdinalIgnoreCase);

    /// <summary>The same songs with the doubtful album fallbacks replaced (the list itself when nothing changes).</summary>
    static string? FolderOf(Track t) => t.FilePath is { Length: > 0 } p && p.LastIndexOf('/') is > 0 and var i ? p[..i] : null;

    /// <summary>A song with a picture of its own is judged from that picture every time. The library is judged again at each change, and a cover an earlier round had
    /// put in its place (its album's, or a lookup) was then taken for a doubtful one: Paper Planes went from its album's cover to a remix single's (4y6).</summary>
    static IReadOnlyList<Track> FromOwn(IReadOnlyList<Track> tracks)
    {
        List<Track>? result = null;
        for (var i = 0; i < tracks.Count; i++)
        {
            var t = tracks[i];
            if (t.Source != TrackSource.Jellyfin || t.PictureHash is not { Length: > 0 } || t.JellyfinId is not { Length: > 0 } own || t.ArtKey is not { } k) continue;
            if (JellyfinKeyId(k) is { } id ? IsOwn(t, id) : !k.StartsWith("it", StringComparison.Ordinal) && !k.StartsWith("ex", StringComparison.Ordinal)) continue;
            result ??= [.. tracks];
            // (with its picture's tag where the lookup carries it, so the next judgement gives the very same key)
            result[i] = t with { ArtKey = Art.LookupFallbacks(k).FirstOrDefault(f => JellyfinKeyId(f) is { } x && IsOwn(t, x)) ?? "jf" + own };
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
    /// The cover a song has is the one of the release it belongs to, as a streaming app shows it (5a3; before that queue item 7 and 4y6). The picture in the file is kept
    /// only where it is that cover, or nothing better is known:
    /// (1) a song on a compilation or on a playlist saved as an album: that is not its album, so its own release is looked up;
    /// (2) the songs of one album have one cover: the picture most of them carry, or one lookup for all of them when no picture is the album's;
    /// (3) the same picture belongs to another album (more of the songs carrying it are on that album): it is looked up for the song's own album.
    /// The song's own picture is the last resort each time. Pictures are told apart by the blur hash Jellyfin works out from the pixels.
    /// </summary>
    public static IReadOnlyList<Track> OwnAlbum(IReadOnlyList<Track> tracks)
    {
        static bool Pictured(Track t) => t.Source == TrackSource.Jellyfin && t.PictureHash is { Length: > 0 } && JellyfinKeyId(t.ArtKey) is { } id && IsOwn(t, id);
        var own = tracks.Where(Pictured).ToList();
        if (own.Count == 0) return tracks;
        // a playlist saved as an album: one name and one picture on songs of three or more album artists
        var listLike = own.Where(t => !Blank(Matching.AlbumNorm(t.Album))).GroupBy(t => (Matching.AlbumNorm(t.Album), t.PictureHash!))
            .Where(g => g.Select(t => Matching.PrimaryArtist(t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist)).Distinct().Skip(2).Any()).Select(g => g.Key).ToHashSet();
        bool Collection(Track t) => Art.OnCompilation(t.Artist, t.AlbumArtist, t.Album) || listLike.Contains((Matching.AlbumNorm(t.Album), t.PictureHash!));
        // each picture's album: the album most of the songs carrying it are on
        var hashAlbums = own.GroupBy(t => t.PictureHash!).ToDictionary(g => g.Key, g => g.GroupBy(t => Matching.AlbumNorm(t.Album)).ToDictionary(a => a.Key, a => a.Count()));
        bool Foreign(Track t)
        {
            var mine = Matching.AlbumNorm(t.Album); var counts = hashAlbums[t.PictureHash!]; var n = counts.GetValueOrDefault(mine);
            return counts.Any(c => c.Key != mine && !Blank(c.Key) && c.Value > n);
        }
        // each album's one cover, where its songs carry different pictures. Three or more that each carry one of their own are left alone: singles under one name
        var albumPick = new Dictionary<string, (string Key, string? Picture)>();
        foreach (var g in own.Where(t => !Blank(Matching.AlbumNorm(t.Album)) && !Collection(t)).GroupBy(Release))
        {
            var pictures = g.GroupBy(t => t.PictureHash).OrderByDescending(h => h.Count()).ToList();
            if (pictures.Count < 2) continue;
            var songs = g.Count(); var top = pictures[0];
            if (songs > 2 && top.Count() == 1) continue;
            if (songs > 2 && top.Count() * 2 > songs && !Foreign(top.First())) { albumPick[g.Key] = (top.First().ArtKey!, top.Key); continue; }
            // (the same song every time, whatever order the library comes in, so the cover never changes by itself)
            var first = g.OrderBy(t => t.JellyfinId, StringComparer.Ordinal).First();
            if (Art.LookupKey(first.AlbumArtist.Length > 0 ? first.AlbumArtist : first.Artist, first.Album, "", first.ArtKey) is { } key) albumPick[g.Key] = (key, null);
        }
        var changed = false;
        var result = new List<Track>(tracks.Count);
        foreach (var t in tracks)
        {
            var key = t.ArtKey;
            if (Pictured(t))
            {
                if (Collection(t)) key = Art.LookupKey(t.Artist, "", t.Title, t.ArtKey) ?? key;
                else if (albumPick.TryGetValue(Release(t), out var pick)) { if (pick.Picture != t.PictureHash) key = pick.Key; }   // (a song that carries the album's picture itself keeps its own key: nothing is fetched again)
                else if (Foreign(t)) key = Art.LookupKey(t.Artist, t.Album, t.Title, t.ArtKey) ?? key;
            }
            if (key == t.ArtKey) result.Add(t); else { result.Add(t with { ArtKey = key }); changed = true; }
        }
        return changed ? result : tracks;
    }

    /// <summary>The release a song is on: its album, but a single, an EP or a remix release named after an album is one of its own.</summary>
    static string Release(Track t) => ReleaseWord().IsMatch(t.Album) ? t.AlbumKey + "|" + new string(t.Album.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray()) : t.AlbumKey;
    [System.Text.RegularExpressions.GeneratedRegex(@"\b(?:single|ep|remix(?:es)?)\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase)] private static partial System.Text.RegularExpressions.Regex ReleaseWord();

    /// <summary>The cover of an album's own card and page: a compilation shows its own picture there, not the one of its first song's release.</summary>
    public static string? AlbumArt(IEnumerable<Track> songs) => songs.FirstOrDefault(t => t.ArtKey is not null) is not { ArtKey: { } key } t ? null
        : Art.ParseLookupKey(key) is { Album.Length: 0 } && Art.LookupFallback(key) is { } own && JellyfinKeyId(own) is { } id && IsOwn(t, id) ? own : key;
}
