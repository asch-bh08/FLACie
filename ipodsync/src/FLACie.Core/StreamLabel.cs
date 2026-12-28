namespace FLACie.Core;

/// <summary>
/// Tap-to-ear's live badge on the web: a stream song's path is its /api/stream address, which also carries what FLACie Web found
/// (src, fmt, kbps), so the badge names the real stream: "Streaming · YouTube · AAC 131k". Anything else: plain "Streaming".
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
    /// <summary>A stream's format and rate alone: "AAC 131k", or nothing when it is not known.</summary>
    public static string Quality(string path) => path.StartsWith(Prefix, StringComparison.Ordinal) ? Format(System.Web.HttpUtility.ParseQueryString(path[Prefix.Length..])) : "";
    static string Format(System.Collections.Specialized.NameValueCollection q) =>
        string.Join(" ", new[] { q["fmt"] ?? "", int.TryParse(q["kbps"], out var k) && k > 0 ? k + "k" : "" }.Where(x => x.Length > 0));

    public static string Of(Track t)
    {
        if (LiveRadio.IsLive(t)) return "DAB radio · on air";
        if (!IsStream(t)) return SourceLabel.NewDownload;
        var q = System.Web.HttpUtility.ParseQueryString(t.Path[Prefix.Length..]);
        var src = (q["src"] ?? "").ToLowerInvariant() switch { "youtube" => "YouTube", "soundcloud" => "SoundCloud", "" => null, var s => s };
        var fmt = Format(q);
        return string.Join(" · ", new[] { "Streaming", src, fmt.Length > 0 ? fmt : null }.Where(x => x is not null));
    }
}
