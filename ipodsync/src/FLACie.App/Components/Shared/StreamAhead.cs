using System.Collections.Concurrent;
using FLACie.Core;
using Microsoft.JSInterop;

namespace FLACie.Server.Components.Shared;

/// <summary>
/// The cold tap on the web (9 Dec): the stream links of search rows the library doesn't have are found while the rows are on screen (the browser's
/// flacie.aheadWatch says which), three at a time through <see cref="AheadQueue"/>, and a row's Download starts its own the moment the mouse or finger
/// goes down. The click's own ask then joins the one on its way on the server (StreamLinks), so it waits only for what is left of it, or nothing.
/// Rows carry data-ahead="@Group" (kind plus a number), so Search's catalog rows and the remix rows each watch their own.
/// </summary>
public sealed class StreamAhead(IJSRuntime js, string kind) : IAsyncDisposable
{
    readonly ConcurrentDictionary<string, Func<CancellationToken, Task>> asks = new();
    AheadQueue? queue;
    AheadQueue Queue => queue ??= new AheadQueue((k, ct) => asks.TryGetValue(k, out var a) ? a(ct) : Task.CompletedTask);
    DotNetObjectReference<StreamAhead>? self;

    // one group per page instance: a page left and a new one opened (Search inside Home, then /search) never stop each other's watching
    static int made;
    public string Group { get; } = kind + "-" + Interlocked.Increment(ref made);

    /// <summary>The key a row carries in data-ahead-key: artist and title (plus the exact upload, for a remix).</summary>
    public static string Key(string artist, string title, string url = "") => artist + "\n" + title + "\n" + url;

    /// <summary>New results: asks for songs no longer shown stop (those in both are kept), and these rows can be asked for (once on screen, or pressed).</summary>
    public void Rows(IEnumerable<(string Key, Func<CancellationToken, Task> Ask)> rows)
    {
        var list = rows.ToList();
        var keys = list.Select(r => r.Key).ToHashSet();
        foreach (var k in asks.Keys) if (!keys.Contains(k)) asks.TryRemove(k, out _);
        foreach (var (k, a) in list) asks[k] = async ct => { try { var t = a(ct); await t; if (t is Task<string?> { Result: { Length: > 0 } url } && !ct.IsCancellationRequested) await js.InvokeVoidAsync("flacie.aheadReady", ct, k, url); } catch (Exception) { /* nothing plays ahead; the tap asks again */ } };
        Queue.Retain(keys);
        // rows the browser reported before they were registered here: the screen as last seen counts for them
        if (lastSeen.Any(keys.Contains)) Seen(lastSeen);
        // the browser has not said yet which rows are on screen: the first three are, and their links are asked for a round trip sooner (4r7)
        else Queue.Show([.. list.Take(3).Select(r => r.Key)]);
    }
    volatile string[] lastSeen = [];

    /// <summary>The mouse or finger went down on this row's Download.</summary>
    public void Down(string key) { if (asks.ContainsKey(key)) Queue.Now(key); }

    /// <summary>From the browser: the rows on screen now, top to bottom (only this search's rows count: a late report about the old ones is ignored).
    /// A row whose song landed a moment ago has no key any more and comes as null: that stopped the whole page while an album's songs came in (4w3, 28 Dec).</summary>
    [JSInvokable] public void Seen(string?[] seen) { string[] keys = [.. seen.OfType<string>()]; lastSeen = keys; Queue.Show(keys.Where(asks.ContainsKey).ToList()); }

    /// <summary>Starts the browser watching this group's rows (after the first render).</summary>
    public async Task Watch()
    {
        self ??= DotNetObjectReference.Create(this);
        try { await js.InvokeVoidAsync("flacie.aheadWatch", Group, self); } catch (Exception) { /* no watching: the press still asks ahead */ }
    }

    public async ValueTask DisposeAsync()
    {
        queue?.Reset();
        try { await js.InvokeVoidAsync("flacie.aheadStop", Group); } catch (Exception) { /* the page is gone already */ }
        self?.Dispose();
    }
}
