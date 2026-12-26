using System.Net;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// 3s4: a jam's new queue is looked up a dozen songs at a time, and an older queue still being looked up never replaces a newer one
public class JamQueueTests
{
    /// <summary>A Jellyfin that takes [Takes] to tell about a song ("slow..." ones wait for [Go]).</summary>
    sealed class Jellyfin : HttpMessageHandler
    {
        public TimeSpan Takes = TimeSpan.Zero; public readonly TaskCompletionSource Go = new();
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = r.RequestUri!.ToString();
            if (r.Method != HttpMethod.Get || !u.Contains("song")) return new(HttpStatusCode.OK) { Content = new StringContent("{}") };
            var id = System.Text.RegularExpressions.Regex.Match(u, @"(slow)?song\d+").Value;
            if (id.StartsWith("slow")) await Go.Task; else await Task.Delay(Takes, ct);
            var item = $"{{\"Id\":\"{id}\",\"Name\":\"{id}\",\"Type\":\"Audio\",\"MediaType\":\"Audio\",\"Artists\":[\"A\"],\"RunTimeTicks\":2000000000}}";
            return new(HttpStatusCode.OK) { Content = new StringContent(u.Contains("Ids=", StringComparison.OrdinalIgnoreCase) ? $"{{\"Items\":[{item}],\"TotalRecordCount\":1}}" : item) };
        }
    }
    sealed class Player : IPlayerHost
    {
        public readonly List<string> Played = [];
        public Track? Current => null; public IReadOnlyList<Track> Queue => []; public bool Playing => false; public long PositionMs => 0; public int Repeat => 0;
        public Task<bool> IsBufferedAsync() => Task.FromResult(true);
        public Task PlayFromAsync(IReadOnlyList<Track> tracks, int index, long positionMs, bool paused) { lock (Played) Played.Add($"{tracks[index].JellyfinId} of {tracks.Count}"); return Task.CompletedTask; }
        public Task PauseAsync() => Task.CompletedTask;
        public Task ResumeAsync() => Task.CompletedTask;
        public Task ToggleAsync() => Task.CompletedTask;
        public Task NextAsync() => Task.CompletedTask;
        public Task PrevAsync() => Task.CompletedTask;
        public Task SeekRawAsync(long ms) => Task.CompletedTask;
        public void AddNext(Track x) { }
        public void AddLast(Track x) { }
        public IPlayInterceptor? Interceptor { get; set; }
        public Action? OnAutoAdvance { get; set; }
        public event Action? Changed { add { } remove { } }
    }

    static (Connect C, Player P, Action<string[]> Queue) Rig(Jellyfin jf)
    {
        var c = new Connect(new JellyfinClient(new HttpClient(jf), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" });
        var p = new Player(); c.Host = p; _ = new Jam(c);
        var said = (Action<string, JsonNode?>)typeof(Connect).GetField("Message", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(c)!;
        var n = 0;
        return (c, p, ids => said("SyncPlayGroupUpdate", new JsonObject
        {
            ["Type"] = "PlayQueue", ["Data"] = new JsonObject { ["Reason"] = "NewPlaylist", ["PlayingItemIndex"] = 0, ["Playlist"] = new JsonArray([.. ids.Select(i => (JsonNode)new JsonObject { ["ItemId"] = i, ["PlaylistItemId"] = "p" + n++ })]) },
        }));
    }
    static async Task<double> Until(Player p, int count) { var w = System.Diagnostics.Stopwatch.StartNew(); while (w.ElapsedMilliseconds < 8000) { lock (p.Played) if (p.Played.Count >= count) break; await Task.Delay(5); } return w.Elapsed.TotalSeconds; }

    [Fact]
    public async Task A_long_queue_of_new_songs_is_ready_in_a_moment()
    {
        var jf = new Jellyfin { Takes = TimeSpan.FromMilliseconds(100) }; var (c, p, queue) = Rig(jf); using var _ = c;
        queue([.. Enumerable.Range(1, 48).Select(i => "song" + i)]);
        var took = await Until(p, 1);
        Assert.Equal(["song1 of 48"], p.Played);
        Assert.True(took < 2.5, $"{took:0.0} s");   // one by one: 4.8 s and more
    }

    // 3v2: a press on Start a Jam or Look again answers at once, takes no second press meanwhile, and one that works takes the last failure's words away
    sealed class Lists : HttpMessageHandler
    {
        public bool Fails = true; public int Asked, New; public TaskCompletionSource Go = new();
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var u = r.RequestUri!.ToString();
            if (u.Contains("/SyncPlay/List")) { Asked++; await Go.Task; }
            if (u.Contains("/SyncPlay/New")) { New++; await Go.Task; }
            return Fails ? new(HttpStatusCode.InternalServerError) : new(HttpStatusCode.OK) { Content = new StringContent(u.Contains("List") ? "[]" : "{}") };
        }
    }

    [Fact]
    public async Task The_jam_pages_buttons_say_that_they_are_busy_and_an_old_failure_goes_away()
    {
        var jf = new Lists();
        using var c = new Connect(new JellyfinClient(new HttpClient(jf), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" });
        var jam = new Jam(c);
        var look = jam.LoadGroupsAsync();
        Assert.True(jam.Looking); await jam.LoadGroupsAsync(); Assert.Equal(1, jf.Asked);
        jf.Go.SetResult(); await look;
        Assert.False(jam.Looking); Assert.NotNull(jam.Status);
        jf.Fails = false; await jam.LoadGroupsAsync();
        Assert.Null(jam.Status);

        jf.Fails = true; await jam.StartAsync(); Assert.NotNull(jam.Status); Assert.False(jam.Starting);
        await jam.LoadGroupsAsync(); jf.Fails = false; jf.Go = new(); jf.New = 0;
        var start = jam.StartAsync();
        Assert.True(jam.Starting); Assert.Null(jam.Status); await jam.StartAsync();
        jf.Go.SetResult(); await start;
        Assert.False(jam.Starting); Assert.Equal(1, jf.New);
    }

    [Fact]
    public async Task An_older_queue_never_replaces_a_newer_one()
    {
        var jf = new Jellyfin(); var (c, p, queue) = Rig(jf); using var _ = c;
        queue(["slowsong1"]); queue(["song2"]);
        await Until(p, 1);
        jf.Go.SetResult(); await Task.Delay(300);
        Assert.Equal(["song2 of 1"], p.Played);
    }

    [Fact]
    public async Task Joining_a_jam_that_is_over_says_so()
    {
        var c = new Connect(new JellyfinClient(new HttpClient(new Jellyfin()), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" }); using var _ = c;
        var jam = new Jam(c);
        Assert.True(await jam.JoinAsync(new("gone", "Mum's Jam", [])));
        var said = (Action<string, JsonNode?>)typeof(Connect).GetField("Message", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(c)!;
        said("SyncPlayGroupUpdate", new JsonObject { ["Type"] = "GroupDoesNotExist" });
        Assert.False(jam.InJam); Assert.Contains("over", jam.Status);
    }
}
