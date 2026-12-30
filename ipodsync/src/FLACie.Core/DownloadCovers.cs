using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// The cover a song was found with in search, kept for it once it is downloaded (owner, 6 Nov: The Rhythm of the Night showed one cover in search and
/// another once downloaded, from the picture inside the Hi-Res copy's file, often a compilation's). By the song's match key, saved to disk; the library
/// shows it (<see cref="Apply"/>) and the cover address answers it for the song's Jellyfin picture, so the phone sees it too.
/// </summary>
public sealed class DownloadCovers
{
    public static DownloadCovers? Current { get; set; }

    readonly KeptFile<Dictionary<string, string>> kept;
    readonly object lk = new();
    Dictionary<string, string>? byKey;

    public DownloadCovers(string path) { kept = new(path); }

    Dictionary<string, string> Load()
    {
        return byKey ??= kept.Load() ?? [];
    }

    /// <summary>Remembers [artUrl] (a catalogue picture's http(s) address) as the cover of that song.</summary>
    public void Remember(string title, string artist, string? artUrl)
    {
        if (artUrl is not { Length: > 0 } || !Uri.TryCreate(artUrl, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")) return;
        var key = Matching.MatchKey(title, artist);
        lock (lk)
        {
            var m = Load();
            if (m.TryGetValue(key, out var had) && had == artUrl) return;
            m[key] = artUrl;
            kept.Save(() => m, adopt: d => { foreach (var (k, v) in d) m.TryAdd(k, v); });
        }
    }

    /// <summary>The cover of the release the song belongs to is known (<see cref="CoverVetting"/>): that one is shown everywhere, whatever a search showed (4y6: Gold Dust on
    /// Kryptonite showed another record's cover; 5a3). A song from a compilation, or with a picture nothing is known about, still gets the one it was found with.</summary>
    static bool HasRightCover(Track t)
    {
        if (Art.OnCompilation(t.Artist, t.AlbumArtist, t.Album) || t.ArtKey is not { } key) return false;
        if (Art.ParseLookupKey(key) is { } look) return look is { Album.Length: > 0, Title.Length: 0 };   // the one lookup its whole album shares
        var own = !key.StartsWith("jf", StringComparison.Ordinal) || key[2..].Split('~')[0].Equals(t.JellyfinId, StringComparison.OrdinalIgnoreCase);
        return !own || t.PictureHash is { Length: > 0 };
    }

    /// <summary>The cover key the song was found with, or null.</summary>
    public string? For(Track t)
    {
        if (HasRightCover(t)) return null;
        return Kept(t);
    }

    string? Kept(Track t) { lock (lk) return Load().TryGetValue(Matching.MatchKey(t), out var url) ? Art.ExternalKey(url) : null; }

    /// <summary>The songs with their remembered covers (the list itself when none has one).</summary>
    public IReadOnlyList<Track> Apply(IReadOnlyList<Track> tracks)
    {
        lock (lk) if (Load().Count == 0) return tracks;
        List<Track>? result = null;
        for (var i = 0; i < tracks.Count; i++)
        {
            var k = For(tracks[i]);
            // a list kept from before still has the search's cover on it: back to the song's own
            if (k is null && tracks[i] is { JellyfinId: { Length: > 0 } id, ArtKey: { } had } t && Kept(t) == had) k = "jf" + id;
            if (k is null || k == tracks[i].ArtKey) continue;
            result ??= [.. tracks];
            result[i] = tracks[i] with { ArtKey = k };
        }
        return result ?? tracks;
    }
}
