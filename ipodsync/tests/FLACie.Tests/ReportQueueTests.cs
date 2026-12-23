using System.Net;
using System.Reflection;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// 3y8, 23 Dec: Jellyfin looks up every song of a queue it is told, again each second until the next report. It is told a queue once, and again only when it changed
public class ReportQueueTests
{
    sealed class Jellyfin : HttpMessageHandler
    {
        public readonly List<(string Path, JsonNode Body)> Told = []; public bool Down;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            if (r.Content is not null && await r.Content.ReadAsStringAsync(ct) is { Length: > 2 } s) lock (Told) Told.Add((r.RequestUri!.AbsolutePath, JsonNode.Parse(s)!));
            return new(Down ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.NoContent);
        }
    }
    sealed class Player : IPlayerHost
    {
        public List<Track> Songs = [.. Enumerable.Range(1, 30).Select(Song)]; public bool On = true;
        public Track? Current => Songs[0]; public IReadOnlyList<Track> Queue => Songs; public bool Playing => On; public long PositionMs => 0; public int Repeat => 0;
        public Task<bool> IsBufferedAsync() => Task.FromResult(true);
        public Task PlayFromAsync(IReadOnlyList<Track> tracks, int index, long positionMs, bool paused) => Task.CompletedTask;
        public Task PauseAsync() => Task.CompletedTask; public Task ResumeAsync() => Task.CompletedTask; public Task ToggleAsync() => Task.CompletedTask;
        public Task NextAsync() => Task.CompletedTask; public Task PrevAsync() => Task.CompletedTask; public Task SeekRawAsync(long ms) => Task.CompletedTask;
        public void AddNext(Track x) { } public void AddLast(Track x) { }
        public IPlayInterceptor? Interceptor { get; set; } public Action? OnAutoAdvance { get; set; }
        public event Action? Changed { add { } remove { } }
    }
    static Track Song(int n) => new($"/p/{n}", "Song " + n, "A", "", "A", 0, 0, 200_000, 0, null, 0, TrackSource.Jellyfin, JellyfinId: "s" + n);

    [Fact]
    public async Task The_queue_goes_along_once_and_again_when_it_changed_or_never_got_there()
    {
        var jf = new Jellyfin(); var p = new Player();
        using var c = new Connect(new JellyfinClient(new HttpClient(jf), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "T", "tok"), null) { Id = "u1" });
        const BindingFlags In = BindingFlags.NonPublic | BindingFlags.Instance;
        typeof(Connect).GetField("host", In)!.SetValue(c, p); typeof(Connect).GetField("cts", In)!.SetValue(c, new CancellationTokenSource());
        async Task<JsonNode> Say()
        {
            var n = jf.Told.Count; typeof(Connect).GetMethod("Report", In)!.Invoke(c, [false]);
            for (var i = 0; i < 400 && jf.Told.Count == n; i++) await Task.Delay(5);
            await Task.Delay(40); Assert.Equal(n + 1, jf.Told.Count); return jf.Told[^1].Body;
        }
        int? Songs(JsonNode b) => (b["NowPlayingQueue"] as JsonArray)?.Count;
        Assert.Equal(30, Songs(await Say()));
        p.On = false; var pause = await Say(); Assert.Null(Songs(pause)); Assert.Equal("Pause", pause["EventName"]!.GetValue<string>());
        p.Songs.Add(Song(31)); p.On = true; Assert.Equal(31, Songs(await Say()));
        p.Songs.Add(Song(32)); p.On = false; jf.Down = true; Assert.Equal(32, Songs(await Say()));
        jf.Down = false; p.On = true; Assert.Equal(32, Songs(await Say()));
        p.On = false; Assert.Null(Songs(await Say()));
    }
}
