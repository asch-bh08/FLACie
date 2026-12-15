using FLACie.Core;

namespace FLACie.Server;

/// <summary>Where a song's file came from (the web Info panel's "Came from"), for the phone's Info panel: a download (from which source, when),
/// already in the library, or on the NAS. Matched on the file the library has for the song, as the web does.</summary>
public static class OriginApi
{
    public sealed record Answer(string Origin, string Source, DateTime? At);

    public static Answer Of(IEnumerable<Track> songs, string path, Func<string, DownloadRecord?> findByFile)
    {
        var list = songs as IReadOnlyCollection<Track> ?? songs.ToList();
        // the phone may reach Jellyfin by another address: the same song by its Jellyfin id
        var t = list.FirstOrDefault(x => x.Path == path) ?? list.FirstOrDefault(x => x.JellyfinId is { Length: > 0 } id && path.Contains("/" + id, StringComparison.OrdinalIgnoreCase));
        var rec = findByFile(t?.FilePath is { Length: > 0 } f ? f : path);
        if (rec is not null) return new("downloaded", rec.Source is { Length: > 0 } s ? OpenSourceSettings.Name(s) : "", rec.FinishedAt);
        return new(t?.Source == TrackSource.Cloud ? "downloaded" : t?.Source == TrackSource.Nas ? "nas" : "library", "", null);
    }
}
