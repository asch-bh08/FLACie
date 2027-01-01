namespace FLACie.Core;

/// <summary>The codec and the rate (kbps, 0 = not known) of a song as it is being streamed.</summary>
public sealed record StreamFacts(string Codec, int Kbps)
{
    /// <summary>What an answer really carries: the codec from its own type ([promised] names it only where the type fits it), the rate measured from its whole size and
    /// length (0 while either is not known: the finder's number is the highest rate of the song, or a guess).</summary>
    public static StreamFacts Of(string? type, string promised, long bytes, long ms)
    {
        var t = (type ?? "").ToLowerInvariant(); var p = MediaInfo.PlainFormat(promised, "");
        var codec = t.Contains("mpeg") ? "MP3" : t.Contains("flac") ? "FLAC" : t.Contains("wav") ? "WAV" : t.Contains("webm") || t.Contains("ogg") ? p is "OPUS" or "OGG" ? p : "" : t.Contains("mp4") || t.Contains("aac") ? p is "ALAC" or "OPUS" or "FLAC" ? p : "AAC" : p;
        return new(codec, bytes > 0 && ms > 0 ? (int)Math.Round(bytes * 8.0 / ms) : 0);
    }
}

/// <summary>
/// Tap-to-ear's live badge on the web: a stream song's path is its /api/stream address. Now Playing names the real stream, as the server sent it:
/// "Streaming AAC 131 kbps" (the address's own fmt and kbps are what the finder promised, so they are never shown as fact; 5c7).
/// </summary>
public static class StreamLabel
{
    public const string Prefix = "/api/stream?";

    public static bool IsStream(Track t) => t.Path.StartsWith(Prefix, StringComparison.Ordinal);
    /// <summary>A song played from this server's own address as it is (a stream, a live radio station), not a library file through /stream.</summary>
    public static bool IsDirect(Track t) => t.Path.StartsWith("/api/", StringComparison.Ordinal);

    /// <summary>What a row of an album says of a song that is not here yet but can be heard: "Streaming · AAC 131k" (4l8).</summary>
    public static string Row(string path)
    {
        if (!path.StartsWith(Prefix, StringComparison.Ordinal)) return SourceLabel.NewDownload;
        var fmt = Format(System.Web.HttpUtility.ParseQueryString(path[Prefix.Length..]));
        return fmt.Length > 0 ? "Streaming · " + fmt : "Streaming";
    }
    static string Format(System.Collections.Specialized.NameValueCollection q) =>
        string.Join(" ", new[] { q["fmt"] ?? "", int.TryParse(q["kbps"], out var k) && k > 0 ? k + "k" : "" }.Where(x => x.Length > 0));

    /// <summary>What Now Playing says after "Streaming": the codec and the rate really being streamed ("AAC 131 kbps"), or nothing while neither is known (5c7).
    /// [sent]: what the server is sending of a stream. [file]: a song just downloaded plays as the file it is, once that was read (its name's ending is no fact).</summary>
    public static string Facts(Track t, MediaInfo? file, StreamFacts? sent = null)
    {
        var (codec, kbps) = IsStream(t) ? (sent?.Codec ?? "", sent?.Kbps ?? 0) : file is { Known: true } ? (file.Format, file.BitrateKbps) : ("", 0);
        return string.Join(" ", new[] { codec, kbps > 0 ? kbps + " kbps" : "" }.Where(x => x.Length > 0));
    }
}
