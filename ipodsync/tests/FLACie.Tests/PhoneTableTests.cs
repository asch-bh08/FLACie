using System.IO.Compression;
using System.Text;
using FLACie.Server;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace FLACie.Tests;

/// <summary>The phone's tables are sent once, packed, and then only when they changed (3y8, 23 Dec).</summary>
public class PhoneTableTests
{
    static async Task<(int Code, byte[] Body, IHeaderDictionary Headers)> Ask(object table, string? known = null, string? packing = null)
    {
        var ctx = new DefaultHttpContext { RequestServices = new ServiceCollection().AddLogging().BuildServiceProvider() };
        if (known is not null) ctx.Request.Headers.IfNoneMatch = known;
        if (packing is not null) ctx.Request.Headers.AcceptEncoding = packing;
        var body = new MemoryStream(); ctx.Response.Body = body;
        await PhoneTable.Answer(ctx, table).ExecuteAsync(ctx);
        return (ctx.Response.StatusCode, body.ToArray(), ctx.Response.Headers);
    }
    static object Table(int n) => new { pending = 0, facts = Enumerable.Range(0, n).ToDictionary(i => "Artist/Song " + i, i => new object[] { "flac", 44100, 16, 900 }) };

    [Fact]
    public async Task The_same_table_is_not_sent_twice()
    {
        var first = await Ask(Table(500)); var tag = first.Headers.ETag.ToString();
        Assert.Equal(200, first.Code); Assert.StartsWith("{\"pending\":0,\"facts\":{\"Artist/Song 0\":[\"flac\",44100,16,900]", Encoding.UTF8.GetString(first.Body));
        var again = await Ask(Table(500), tag, "gzip");
        Assert.Equal(304, again.Code); Assert.Empty(again.Body); Assert.Equal(tag, again.Headers.ETag.ToString());
        Assert.Equal(304, (await Ask(Table(500), "\"other\", " + tag[2..])).Code);   // (a proxy may drop the W/)
        Assert.Equal(200, (await Ask(Table(501), tag)).Code);
    }

    [Fact]
    public async Task It_is_packed_for_who_can_unpack_it()
    {
        var plain = await Ask(Table(500)); var packed = await Ask(Table(500), null, "gzip, deflate");
        Assert.Equal("gzip", packed.Headers.ContentEncoding.ToString()); Assert.True(packed.Body.Length < plain.Body.Length / 5);
        using var zip = new GZipStream(new MemoryStream(packed.Body), CompressionMode.Decompress); var open = new MemoryStream(); zip.CopyTo(open);
        Assert.Equal(plain.Body, open.ToArray());
        Assert.False((await Ask(Table(3), null, "gzip")).Headers.ContainsKey("Content-Encoding"));
    }

    [Fact]
    public void A_table_already_known_is_not_made_again()
    {
        var library = new object(); var made = 0; string tag = "";
        int Ask(object state, string? known)
        {
            var ctx = new DefaultHttpContext(); if (known is not null) ctx.Request.Headers.IfNoneMatch = known;
            var r = PhoneTable.Answer(ctx, library, state, () => { made++; return new { state = state.ToString() }; }); tag = ctx.Response.Headers.ETag.ToString();
            return (r as IStatusCodeHttpResult)?.StatusCode ?? 200;
        }
        Assert.Equal(200, Ask((1, 0), null)); var first = tag;
        Assert.Equal(304, Ask((1, 0), first)); Assert.Equal(first, tag); Assert.Equal(1, made);
        Assert.Equal(200, Ask((2, 0), first)); Assert.NotEqual(first, tag); Assert.Equal(2, made);   // a fact came in
        Assert.Equal(200, Ask((2, 0), first)); Assert.Equal(3, made);   // a phone that still has the old one is sent the new one
    }
}
