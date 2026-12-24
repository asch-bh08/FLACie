namespace FLACie.Core;

/// <summary>
/// More to show around a search's hits (owner, 30 Nov, "bubble gum": "…"): the artists and albums of the songs
/// found, more songs by those artists, and, for a search of several words, songs that hold one of the words. Each comes after the real hits, never
/// before, and nothing already found is repeated.
/// </summary>
public static class SearchMore
{
    public const int MaxSongs = 24, PerArtist = 6, MaxAlbums = 12, MaxArtists = 8;

    public sealed record Found(IReadOnlyList<Track> Songs, IReadOnlyList<Group> Albums, IReadOnlyList<Group> Artists);

    static string ArtistName(Track t) => t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist.Length > 0 ? t.Artist : "Unknown Artist";

    public static Found Around(Library lib, IReadOnlyList<Track> hits, IReadOnlyCollection<Group> albumsShown, IReadOnlyCollection<Group> artistsShown, string query, Func<Track, bool>? allows = null)
    {
        allows ??= _ => true;
        var lead = hits.Take(20).ToList();
        // (looked up in the library's own index, made once: at every draw of the page it was made again from all artists and albums, 3y8, 23 Dec. Of an artist
        // spelled two ways, "Ace Of Base" and "Ace of Base", the first one counts: that once crashed the page's live connection, 2 Dec)
        var artists = lead.Select(ArtistName).Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(n => lib.ArtistNamed(n)).OfType<Group>().Where(g => !artistsShown.Contains(g) && g.Tracks.Any(allows)).Take(MaxArtists).ToList();
        var albums = lead.Select(t => lib.AlbumOf(t.AlbumKey)).OfType<Group>().Distinct()
            .Where(g => !albumsShown.Contains(g) && g.Tracks.Any(allows)).Take(MaxAlbums).ToList();

        // songs by the artists of the hits, a few from each in turn so one artist does not fill the row
        var seen = hits.Select(t => t.Path).ToHashSet();
        var seenSong = hits.Select(t => Matching.SongKey(t.Title, t.Artist)).ToHashSet();
        bool Fresh(Track t) => allows(t) && !lib.IsDuplicate(t) && !seen.Contains(t.Path) && seenSong.Add(Matching.SongKey(t.Title, t.Artist)) && seen.Add(t.Path);
        var queues = lead.Select(ArtistName).Distinct(StringComparer.OrdinalIgnoreCase).Select(n => lib.ArtistNamed(n)).OfType<Group>()
            .Select(g => new Queue<Track>(g.Tracks)).ToList();
        var songs = new List<Track>();
        for (var round = 0; round < PerArtist && songs.Count < MaxSongs; round++)
            foreach (var q in queues)
            {
                while (q.Count > 0) { var t = q.Dequeue(); if (Fresh(t)) { songs.Add(t); break; } }
                if (songs.Count >= MaxSongs) break;
            }
        // several words typed: songs that hold one of them ("bubble gum": songs with "bubble" or "gum"), longest word first
        var words = SearchRank.Words(query).Where(w => w.Length >= 3).Distinct().OrderByDescending(w => w.Length).ToList();
        if (words.Count >= 2)
            foreach (var w in words)
                foreach (var t in lib.Search(w).Songs)
                {
                    if (songs.Count >= MaxSongs) break;
                    if (Fresh(t)) songs.Add(t);
                }
        return new(songs, albums, artists);
    }
}
