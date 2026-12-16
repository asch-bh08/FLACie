using System.Net.Security;
using System.Net.Sockets;
using System.Text;

namespace FLACie.Core;

/// <summary>Internet radio streams (owner, 13 Dec: "it couldn't even play them"): many old Shoutcast servers answer "ICY 200 OK" instead of
/// "HTTP/1.1 200 OK", which .NET's HTTP client refuses; this reads such a stream over a plain socket. It also asks for the song names the
/// station sends inside the sound (Icy-MetaData) and takes them back out (<see cref="IcyMetaReader"/>), so the player can show what is on air.</summary>
public static class IcyStream
{
    /// <summary>[Kbps]: the stream's own bitrate (icy-br), 0 when it doesn't say.</summary>
    public sealed record Opened(Stream Body, string? ContentType, int MetaInt, IDisposable Owner, int Kbps = 0);

    public static async Task<Opened?> OpenAsync(Uri url, CancellationToken ct, int redirects = 3)
    {
        var tcp = new TcpClient();
        try
        {
            await tcp.ConnectAsync(url.Host, url.Port, ct);
            Stream net = tcp.GetStream();
            if (url.Scheme == Uri.UriSchemeHttps)
            {
                var ssl = new SslStream(net, false);
                await ssl.AuthenticateAsClientAsync(new SslClientAuthenticationOptions { TargetHost = url.Host }, ct);
                net = ssl;
            }
            var req = $"GET {url.PathAndQuery} HTTP/1.0\r\nHost: {url.Host}\r\nUser-Agent: FLACie/1.0\r\nIcy-MetaData: 1\r\nAccept: */*\r\nConnection: close\r\n\r\n";
            await net.WriteAsync(Encoding.ASCII.GetBytes(req), ct);
            var head = await ReadHeadAsync(net, ct);
            if (head is null) { tcp.Dispose(); return null; }
            var lines = head.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
            var status = lines.FirstOrDefault() ?? "";
            var parts = status.Split(' ', 3);
            var code = parts.Length > 1 && int.TryParse(parts[1], out var c) ? c : 0;
            string? H(string name) => lines.Skip(1).Select(l => l.Split(':', 2)).Where(p => p.Length == 2 && p[0].Trim().Equals(name, StringComparison.OrdinalIgnoreCase)).Select(p => p[1].Trim()).FirstOrDefault();
            if (code is 301 or 302 or 303 or 307 or 308 && redirects > 0 && H("location") is { } loc && Uri.TryCreate(url, loc, out var next)
                && (next.Scheme == Uri.UriSchemeHttp || next.Scheme == Uri.UriSchemeHttps))
            {
                tcp.Dispose();
                return await OpenAsync(next, ct, redirects - 1);
            }
            if (code != 200) { tcp.Dispose(); return null; }
            var metaInt = int.TryParse(H("icy-metaint"), out var mi) && mi > 0 ? mi : 0;
            return new Opened(net, H("content-type"), metaInt, tcp, int.TryParse((H("icy-br") ?? "").Split(',')[0], out var kb) ? kb : 0);
        }
        catch { tcp.Dispose(); throw; }
    }

    // the head ends at the first blank line; read a byte at a time so none of the sound after it is lost (heads are a few hundred bytes)
    static async Task<string?> ReadHeadAsync(Stream s, CancellationToken ct)
    {
        var sb = new StringBuilder();
        var one = new byte[1];
        while (sb.Length < 16 * 1024)
        {
            if (await s.ReadAsync(one, ct) == 0) return null;
            sb.Append((char)one[0]);
            if (sb.Length >= 4 && sb[^1] == '\n' && sb[^2] == '\r' && sb[^3] == '\n' && sb[^4] == '\r') return sb.ToString();
            if (sb.Length >= 2 && sb[^1] == '\n' && sb[^2] == '\n') return sb.ToString().Replace("\n", "\r\n");
        }
        return null;
    }
}

/// <summary>The sound of a stream with the station's song names taken out: every [metaInt] bytes of sound the station puts one length byte
/// (times 16) and that much text ("StreamTitle='Artist - Song';"); each new title is handed to [onTitle], and all the text, every time, to [onMeta].</summary>
public sealed class IcyMetaReader(Stream inner, int metaInt, Action<string> onTitle, Action<string>? onMeta = null) : Stream
{
    int left = metaInt;
    string lastTitle = "";
    /// <summary>How much sound (not the song names) has been passed on so far: with the stream's bitrate, how many seconds into it.</summary>
    public long AudioBytes { get; private set; }
    /// <summary>The address sent with the latest song name (StreamUrl), "" when none.</summary>
    public string LastUrl { get; private set; } = "";
    public override int Read(byte[] buffer, int offset, int count) => ReadAsync(buffer, offset, count).GetAwaiter().GetResult();
    public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken ct = default)
    {
        if (metaInt <= 0) { var all = await inner.ReadAsync(buffer, ct); AudioBytes += all; return all; }
        if (left == 0)
        {
            var lenByte = new byte[1];
            if (await ReadFully(lenByte, ct) == 0) return 0;
            var len = lenByte[0] * 16;
            if (len > 0)
            {
                var meta = new byte[len];
                if (await ReadFully(meta, ct) < len) return 0;
                var text = Encoding.UTF8.GetString(meta).TrimEnd('\0');
                LastUrl = Url(text);
                onMeta?.Invoke(text);
                // a song's name every time; an empty one once, right after a song (a long one is an ad break)
                var t = Title(text);
                if (t.Length > 0 || lastTitle.Length > 0) onTitle(t);
                lastTitle = t;
            }
            left = metaInt;
        }
        var n = await inner.ReadAsync(buffer[..Math.Min(buffer.Length, left)], ct);
        left -= n; AudioBytes += n;
        return n;
    }
    public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken ct) => ReadAsync(buffer.AsMemory(offset, count), ct).AsTask();

    async Task<int> ReadFully(byte[] b, CancellationToken ct)
    {
        var got = 0;
        while (got < b.Length) { var n = await inner.ReadAsync(b.AsMemory(got), ct); if (n == 0) break; got += n; }
        return got;
    }

    /// <summary>StreamTitle='Artist - Song'; -> "Artist - Song" ("" when it has none).</summary>
    public static string Title(string meta) => Field(meta, "StreamTitle='");
    /// <summary>StreamUrl='...'; -> the address the station gives with the song (KISS: its network's event for it); "" when none.</summary>
    public static string Url(string meta) => Field(meta, "StreamUrl='");
    internal static string Field(string meta, string key)
    {
        var i = meta.IndexOf(key, StringComparison.OrdinalIgnoreCase);
        if (i < 0) return "";
        var start = i + key.Length;
        var end = meta.IndexOf("';", start, StringComparison.Ordinal);
        return (end < 0 ? meta[start..] : meta[start..end]).Trim();
    }

    public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
    public override long Length => throw new NotSupportedException(); public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
    public override void Flush() { }
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();
    public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
}
