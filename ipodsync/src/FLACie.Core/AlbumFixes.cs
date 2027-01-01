using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>A song's own album, found in the catalog for a file whose album tag is really a playlist's name.</summary>
public sealed record AlbumFix(string Album, string AlbumArtist, string? ArtUrl, int Year);

/// <summary>
/// Songs filed under a playlist's name instead of their album (owner, 13 Nov: "Grenade" showed "Pop Megahits" and "Airplanes" "2010s bops", with those
/// playlists' pictures: files from a ripped mix). The server looks each one up in the catalog (VersionNames-style, in the background) and the library
/// shows the song's own album, artist and cover over the tags; the files are not changed. Real albums, an artist's own best-of, remixes and other
/// versions keep what they have.
/// </summary>
public static partial class AlbumFixes
{
    /// <summary>The fix for a file (by its file path, else its stream path), null when there is none.</summary>
    public static Func<string, AlbumFix?>? Lookup { get; set; }

    [GeneratedRegex(@"\b(?:bangers?|bops|hits|megahits|throwbacks?|party|playlist|mix(?:tape)?|vibes|anthems|classics|essentials|favou?rites|top\s*\d+|\d0'?s|\d{4}'?s|songs|tunes|bangerz|summer|workout|gym|chill)\b", RegexOptions.IgnoreCase)]
    private static partial Regex PlaylistName();

    /// <summary>Songs whose album looks like a playlist: a playlist-like name ("2010s Bangers - 100 Hits", "Pop Megahits", "party bangers") held by one
    /// song alone or by songs of several artists. One artist's own album of several songs ("Greatest Hits" by Queen) is a real album; a remix or other
    /// version keeps its album.</summary>
    public static List<Track> Candidates(IEnumerable<Track> songs)
    {
        var list = songs.ToList();
        // (by album and its artist: Black Sabbath's "Greatest Hits" and Fleetwood Mac's are two albums, not one album of two artists)
        var byAlbum = list.GroupBy(t => t.AlbumKey).ToDictionary(g => g.Key, g => g.ToList());
        return list.Where(t =>
        {
            if (t.Album.Length == 0 || !PlaylistName().IsMatch(t.Album) || Matching.Recording(t.Title).Length > 0) return false;
            var g = byAlbum[t.AlbumKey];
            return g.Count == 1 || g.Select(x => Matching.PrimaryArtist(x.Artist)).Distinct().Count() > 1;
        }).ToList();
    }

    /// <summary>Songs that may be under an album that isn't one (4w7, 28 Dec): alone on it, or up to three by different artists. They only move when no catalog knows the album.
    /// An artist's own album with several songs here is never among them, nor a remix, live take or other version.</summary>
    public static List<Track> Lone(IEnumerable<Track> songs)
    {
        var list = songs.ToList();
        return list.Where(t => t.Album.Length > 0).GroupBy(t => t.AlbumKey)
            .Where(g => g.Count() == 1 || g.Count() <= 3 && g.Select(x => Matching.PrimaryArtist(x.Artist)).Distinct().Count() > 1)
            .SelectMany(g => g).Where(t => Matching.NormTitle(t.Album).Length > 0 /* ("+": no catalog can be asked for it) */ && Matching.Recording(t.Title).Length == 0 && Matching.Recording(t.Album).Length == 0).ToList();
    }

    /// <summary>The [releases] that are this song by this artist, within 4 s (a length that isn't known proves nothing: 31 Dec), on no best-of or compilation.</summary>
    public static IEnumerable<CatalogSong> Releases(Track t, IEnumerable<CatalogSong> releases)
    {
        var core = Matching.NormTitle(WebCatalog.BaseTitle(t.Title)); var lead = Matching.PrimaryArtist(t.Artist);
        if (core.Length == 0 || lead.Length == 0) return [];
        return releases.Where(c => Matching.PrimaryArtist(c.Artist) == lead && Matching.NormTitle(WebCatalog.BaseTitle(c.Title)) == core && Matching.Recording(c.Title).Length == 0
            && c.Album.Length > 0 && !Matching.IsCompilationName(c.Album) && !PlaylistName().IsMatch(c.Album) /* never from one collection to another: "The Workout Mix" (4y6) */
            && t.DurationMs > 0 && c.DurationMs > 0 && Math.Abs(c.DurationMs - t.DurationMs) <= 4000);
    }

    /// <summary>The song's own album: the first of its <see cref="Releases"/>; null when there is none, or it is the one it has.</summary>
    public static AlbumFix? Own(Track t, IEnumerable<CatalogSong> releases) =>
        Releases(t, releases).FirstOrDefault() is not { } hit || Matching.AlbumNorm(hit.Album) == Matching.AlbumNorm(t.Album) ? null : new AlbumFix(hit.Album, hit.Artist, hit.ArtUrl, 0);

    /// <summary>Which remembered answers still stand: a song shown with its fix keeps it (its album looks right only because of the fix), and one that still qualifies.</summary>
    public static HashSet<string> Standing(IEnumerable<Track> shown, Func<string, AlbumFix?> fix)
    {
        var list = shown.ToList(); static string K(Track t) => t.FilePath ?? t.Path;
        return [.. Candidates(list).Concat(Lone(list)).Select(K).Concat(list.Where(t => fix(K(t)) is { } f && f.Album == t.Album).Select(K)).Where(k => fix(k) is not { } f || !PlaylistName().IsMatch(f.Album))];
    }

    /// <summary>The songs with their fixes over them (the same list when there are none).</summary>
    public static IReadOnlyList<Track> Apply(IReadOnlyList<Track> tracks)
    {
        if (Lookup is not { } look) return tracks;
        List<Track>? result = null;
        for (var i = 0; i < tracks.Count; i++)
        {
            var t = tracks[i];
            if (look(t.FilePath ?? t.Path) is not { } f) continue;
            result ??= [.. tracks];
            result[i] = t with { Album = f.Album, AlbumArtist = f.AlbumArtist, Year = f.Year > 0 ? f.Year : t.Year, ArtKey = f.ArtUrl is { } u ? Art.ExternalKey(u) : t.ArtKey };
        }
        return result ?? tracks;
    }
}
