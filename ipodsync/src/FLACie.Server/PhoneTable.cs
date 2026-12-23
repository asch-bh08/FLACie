using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;

namespace FLACie.Server;

/// <summary>
/// A whole table the phone asks for each time it opens (what every song's file is, the library's fixes): with a mark of what is in it (ETag), so a phone
/// that has the same one is told so (304) instead of being sent it again, and packed for one that can unpack it (3y8, 23 Dec: 1.8 MB with 30,000 songs, at
/// every start, though it seldom changes). Packing is safe for these (BREACH, see Program.cs): nothing the caller sends comes back in them, and no secret is in them.
/// </summary>
public static class PhoneTable
{
    /// <summary>Smaller than this is sent as it is.</summary>
    public const int PackFrom = 1400;

    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<object, Made> made = new();
    sealed record Made(object State, string Tag);

    /// <summary>The same, for a table that follows from [of] (a library: a change makes a new one) and [state]: the one the caller has is known without making it again.</summary>
    public static IResult Answer(HttpContext ctx, object of, object state, Func<object> table)
    {
        if (made.TryGetValue(of, out var m) && m.State.Equals(state) && Same(ctx.Request.Headers.IfNoneMatch.ToString(), m.Tag))
        {
            Mark(ctx, m.Tag);
            return Results.StatusCode(StatusCodes.Status304NotModified);
        }
        var answer = Answer(ctx, table());
        made.AddOrUpdate(of, new(state, ctx.Response.Headers.ETag.ToString()));
        return answer;
    }

    static void Mark(HttpContext ctx, string tag)
    {
        ctx.Response.Headers.ETag = tag;
        ctx.Response.Headers.CacheControl = "private, no-cache";
        ctx.Response.Headers.Vary = "Accept-Encoding";
    }

    public static IResult Answer(HttpContext ctx, object table)
    {
        var json = JsonSerializer.SerializeToUtf8Bytes(table, JsonSerializerOptions.Web);
        // (weak: the same mark whether it is sent packed or not; what is in the way, a proxy that packs, may write it so as well)
        var tag = $"W/\"{Convert.ToHexString(SHA256.HashData(json), 0, 12)}\"";
        Mark(ctx, tag);
        if (Same(ctx.Request.Headers.IfNoneMatch.ToString(), tag)) return Results.StatusCode(StatusCodes.Status304NotModified);
        if (json.Length < PackFrom || !ctx.Request.Headers.AcceptEncoding.ToString().Contains("gzip", StringComparison.OrdinalIgnoreCase)) return Results.Bytes(json, "application/json; charset=utf-8");
        using var packed = new MemoryStream(json.Length / 6);
        using (var zip = new GZipStream(packed, CompressionLevel.Fastest)) zip.Write(json);
        ctx.Response.Headers.ContentEncoding = "gzip";
        return Results.Bytes(packed.ToArray(), "application/json; charset=utf-8");
    }

    static string Bare(string tag) => tag.StartsWith("W/", StringComparison.Ordinal) ? tag[2..] : tag;
    /// <summary>One of the marks the caller has is this one.</summary>
    public static bool Same(string asked, string tag) => asked.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Any(a => Bare(a) == Bare(tag));
}
