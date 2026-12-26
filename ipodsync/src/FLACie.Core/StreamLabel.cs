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

    /// <summary>An album row's label once a song that is no file here can be heard (4l8): "Streaming · 131 kbps · AAC", from the address its stream was found at.</summary>
    public static string Row(string url)
    {
        var q = System.Web.HttpUtility.ParseQueryString(url.StartsWith(Prefix, StringComparison.Ordinal) ? url[Prefix.Length..] : "");
        return Row(q["fmt"] ?? "", int.TryParse(q["kbps"], out var k) ? k : 0);
    }
    public static string Row(string format, int kbps) =>
        string.Join(" · ", new[] { "Streaming", kbps > 0 ? kbps + " kbps" : "", format.Trim().ToUpperInvariant() }.Where(x => x.Length > 0));

    public static string Of(Track t)
    {
        if (LiveRadio.IsLive(t)) return "DAB radio · on air";
        if (!IsStream(t)) return SourceLabel.NewDownload;
        var q = System.Web.HttpUtility.ParseQueryString(t.Path[Prefix.Length..]);
        var src = (q["src"] ?? "").ToLowerInvariant() switch { "youtube" => "YouTube", "soundcloud" => "SoundCloud", "" => null, var s => s };
        var fmt = string.Join(" ", new[] { q["fmt"] ?? "", int.TryParse(q["kbps"], out var k) && k > 0 ? k + "k" : "" }.Where(x => x.Length > 0));
        return string.Join(" · ", new[] { "Streaming", src, fmt.Length > 0 ? fmt : null }.Where(x => x is not null));
    }
}
