namespace FLACie.Core;

/// <summary>A song's one label (4u6): where it plays from (the mark in front) and its quality, or for a song that is not in the library its state.
/// <see cref="Kind"/> is the colour (hires, lossless, lossy, cloud, dl), <see cref="Mark"/> the sign in front (jf, nas, cloud, dl), <see cref="More"/> what only a wide row adds.</summary>
public sealed record SongLabel(string Kind, string Mark, string Word, string More, string Hint);

/// <summary>What that label says, the one rule for every list on the web (the phone's: SongLabels.kt, tested the same way).</summary>
public static class SongLabels
{
    /// <param name="fmt">The short format as <c>QuickFormats</c> gives it ("FLAC", "HI-RES", "").</param>
    /// <param name="heard">Album pages: the stream a song that is no file here can be heard from, once there is one (4l8).</param>
    /// <param name="album">An album's page: a song that is no file here says nothing until it can be heard or comes in, and a file just in says no Streaming (4l0, 4l8).</param>
    /// <param name="plain">A list that never says where a song comes from (4l0): only the library's own songs have a label.</param>
    public static SongLabel? Of(Track t, string fmt, DownloadTagStatus dl = default, string? heard = null, bool album = false, bool plain = false)
    {
        var stream = StreamLabel.IsStream(t);
        if (stream && plain) return null;
        if (t.Source == TrackSource.Cloud || stream)
        {
            if (dl.State == DownloadTagState.Downloading && !plain)
                return new("dl", "dl", DownloadTags.Percent(dl.Message) is { } p ? p + " %" : DownloadTags.DownloadingWord, "", DownloadTags.DownloadingText(dl.Message));
            if (stream && album && heard is null) return null;
            if (!album && !plain || stream)
            {
                var more = stream ? StreamLabel.Quality(heard ?? t.Path) : Word(fmt);
                return new("cloud", "cloud", SourceLabel.NewDownload, more, stream ? "Not in the library: it streams" : SourceLabel.StreamingHint);
            }
            // a file just in: it is on the server, and looks like the songs round it
            return fmt.Length == 0 ? null : new(Colour(fmt), "nas", Word(fmt), "", "From your server");
        }
        var from = t.Source == TrackSource.Jellyfin ? "In your Jellyfin library" : "From " + SourceLabel.Short(t.Source);
        return new(Colour(fmt), t.Source == TrackSource.Jellyfin ? "jf" : "nas", Word(fmt), "", fmt == "HI-RES" ? from + ", more than CD quality" : from);
    }

    static string Word(string fmt) => fmt == "HI-RES" ? "Hi-Res" : fmt;
    static string Colour(string fmt) => fmt == "HI-RES" ? "hires" : fmt.Length == 0 || MediaInfo.LosslessCodecs.Contains(fmt.ToLowerInvariant()) ? "lossless" : "lossy";
}
