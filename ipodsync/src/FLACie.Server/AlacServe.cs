using System.Collections.Concurrent;
using FLACie.Core;
using Microsoft.Net.Http.Headers;

namespace FLACie.Server;

/// <summary>What the server has learned about each .m4a (is it Apple Lossless, and where its frames are), kept so a player's many Range requests cost one look.</summary>
public sealed class AlacCache(Func<DateTime>? clockNow = null)
{
    readonly Func<DateTime> now = clockNow ?? (() => DateTime.UtcNow);
    readonly ConcurrentDictionary<string, DateTime> plain = new();
    readonly ConcurrentDictionary<string, (Task<AlacInfo?> Task, long Used)> cache = new();
    long clock;
    /// <summary>How many songs' layouts are kept in memory (each is a frame table, about 100 KB). A full cache drops the least recently used quarter, never everything at once
    /// (that made every playing .m4a read its layout from Jellyfin again).</summary>
    public const int Capacity = 1500;
    /// <summary>The look itself has its own time limit and is shared: [ct] only stops this caller's wait, so a skipped song's look still ends and serves the next play.</summary>
    public Task<AlacInfo?> Get(string key, Func<CancellationToken, Task<AlacInfo?>> make, CancellationToken ct)
    {
        if (cache.Count > Capacity)
            foreach (var old in cache.OrderBy(kv => kv.Value.Used).Take(Capacity / 4).Select(kv => kv.Key).ToList()) cache.TryRemove(old, out _);
        var used = Interlocked.Increment(ref clock);
        // a failed look (the file was busy, the network blinked, no answer) is not remembered: the next play looks again
        var t = cache.AddOrUpdate(key, _ => (Look(make), used), (_, e) => (e.Task.IsFaulted || e.Task.IsCanceled ? Look(make) : e.Task, used)).Task;
        return t.WaitAsync(ct);
    }

    /// <summary>The file and its layout, or null when it is not Apple Lossless. The layout belongs to the file as it was: kept by the file's length too, so a file replaced
    /// under the same name (a fixer's rewrite, a better copy) is looked at again. Kept by its name alone, the new file was read with the old one's layout and never played until
    /// a restart (23 Dec, behind a red 1z-viz-no-info). "Not Apple Lossless" holds for ten minutes: such a song's many Range requests must not each ask its length first.</summary>
    public async Task<(IRangeSource Src, AlacInfo Info)?> OpenAsync(string file, Func<CancellationToken, Task<IRangeSource>> open, Func<IRangeSource, CancellationToken, Task<AlacInfo?>> read, CancellationToken ct)
    {
        if (plain.TryGetValue(file, out var until) && now() < until) return null;
        var src = await open(ct);
        if (await Get(file + "|" + src.Length, look => read(src, look), ct) is { } info) return (src, info);
        if (plain.Count > Capacity * 4) plain.Clear();
        plain[file] = now().AddMinutes(10);
        return null;
    }

    static async Task<AlacInfo?> Look(Func<CancellationToken, Task<AlacInfo?>> make)
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        return await make(limit.Token);
    }
}

/// <summary>A NAS file as byte ranges.</summary>
sealed class NasRangeSource(NasAccount n, string rel, long length) : IRangeSource
{
    public long Length => length;
    public async Task<byte[]> ReadAsync(long offset, int count, CancellationToken ct)
    {
        if (offset >= length) return [];
        var ms = new MemoryStream();
        await NasClient.CopyRangeAsync(n, rel, offset, Math.Min(count, length - offset), ms, ct);
        return ms.ToArray();
    }
}

/// <summary>
/// Apple Lossless (ALAC, the .m4a of an iTunes or "(LAC)" folder) cannot be played by browsers and many phones have no decoder for it. The server decodes it itself
/// (FLACie.Core/Alac.cs, no ffmpeg and no Jellyfin conversion) and sends a WAV, which everything plays and can seek in.
/// </summary>
public static class AlacServe
{
    static readonly HashSet<string> Ext = new(StringComparer.OrdinalIgnoreCase) { "m4a", "alac", "mp4", "m4b" };

    /// <summary>The file could be Apple Lossless (by its name): the file itself says for sure.</summary>
    public static bool MayBeAlac(Track t)
    {
        var name = t.FilePath ?? t.Path; var q = name.IndexOf('?'); if (q >= 0) name = name[..q];
        return Ext.Contains(Path.GetExtension(name).TrimStart('.'));
    }

    public static async Task<(IRangeSource Src, AlacInfo Info)?> OpenAsync(UserSession s, Track t, JellyfinClient jf, IHttpClientFactory hf, AlacCache cache, CancellationToken ct)
    {
        if (t.Source == TrackSource.Jellyfin && s.Jellyfin is { } a && t.JellyfinId is { Length: > 0 } id)
        {
            var http = hf.CreateClient("media");
            return await cache.OpenAsync("jf|" + a.Server + "|" + id, async c => await HttpRangeSource.OpenAsync(http, () => jf.Authorized(a, jf.StreamUrl(a, id)), c), Mp4Alac.ReadAsync, ct);
        }
        if (t.Source == TrackSource.Nas && s.Nas is { } n)
        {
            var rel = NasClient.RelPath(n, t.Path);
            try { return await cache.OpenAsync("nas|" + n.Host + "|" + n.Share + "|" + rel, async c => new NasRangeSource(n, rel, await Task.Run(() => NasClient.Size(n, rel), c)), Mp4Alac.ReadAsync, ct); }
            catch (FileNotFoundException) { return null; }
        }
        return null;
    }

    /// <summary>Sends the song as WAV (all of it, or the Range asked for). False when it is not Apple Lossless: the caller plays the file as it is.</summary>
    public static async Task<bool> TryServeAsync(HttpContext ctx, UserSession s, Track t, JellyfinClient jf, IHttpClientFactory hf, AlacCache cache)
    {
        if (!MayBeAlac(t)) return false;
        (IRangeSource Src, AlacInfo Info)? opened;
        try { opened = await OpenAsync(s, t, jf, hf, cache, ctx.RequestAborted); }
        catch (OperationCanceledException) { throw; }
        catch (Exception) { return false; }
        if (opened is not var (src, info)) return false;
        var total = AlacWav.TotalLength(info);
        var (satisfiable, partial, from, to) = ByteRanges.Resolve(ctx.Request.Headers.Range.ToString(), total);
        if (!satisfiable) { ctx.Response.Headers.ContentRange = $"bytes */{total}"; ctx.Response.StatusCode = 416; return true; }
        ctx.Response.StatusCode = partial ? 206 : 200;
        ctx.Response.ContentType = "audio/wav";
        ctx.Response.ContentLength = to - from + 1;
        ctx.Response.Headers.AcceptRanges = "bytes";
        if (partial) ctx.Response.Headers.ContentRange = $"bytes {from}-{to}/{total}";
        try { await AlacWav.WriteAsync(ctx.Response.Body, src, info, from, to, ctx.RequestAborted); }
        catch (OperationCanceledException) { }
        return true;
    }
}

/// <summary>What a Range header asks for, of a body [size] bytes long. Only "bytes" ranges count (any other unit is ignored, as is a header that does not parse, so
/// the whole body is sent); of several ranges the first is answered. An empty body is a normal 200, not a 416.</summary>
public static class ByteRanges
{
    public static (bool Satisfiable, bool Partial, long From, long To) Resolve(string header, long size)
    {
        if (RangeHeaderValue.TryParse(header, out var h) && h.Unit.Equals("bytes", StringComparison.OrdinalIgnoreCase) && h.Ranges.FirstOrDefault() is { } r)
        {
            long from, to;
            if (r.From is null)
            {
                var last = r.To ?? 0;
                if (last <= 0) return (false, true, 0, 0);
                from = Math.Max(0, size - last); to = size - 1;
            }
            else { from = r.From.Value; to = Math.Min(r.To ?? size - 1, size - 1); }
            if (from >= size || from > to) return (false, true, 0, 0);
            return (true, true, from, to);
        }
        return (true, false, 0, size - 1);
    }
}
