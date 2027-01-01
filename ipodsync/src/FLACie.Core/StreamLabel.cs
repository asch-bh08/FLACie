namespace FLACie.Core;

/// <summary>
/// Tap-to-ear's live badge on the web: a stream song's path is its /api/stream address, which also carries what FLACie Web found
/// (src, fmt, kbps), so Now Playing names the real stream: "Streaming AAC 131 kbps".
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

    /// <summary>What Now Playing says after "Streaming": the codec and the rate really being streamed ("AAC 131 kbps"), or nothing while neither is known (5c7).</summary>
    public static string Facts(Track t, MediaInfo? file)
    {
        var q = IsStream(t) ? System.Web.HttpUtility.ParseQueryString(t.Path[Prefix.Length..]) : null;
        var (codec, kbps) = q is null ? (file?.Format ?? "", file?.BitrateKbps ?? 0) : (q["fmt"] ?? "", int.TryParse(q["kbps"], out var k) ? k : 0);
        return string.Join(" ", new[] { codec, kbps > 0 ? kbps + " kbps" : "" }.Where(x => x.Length > 0));
    }
}
