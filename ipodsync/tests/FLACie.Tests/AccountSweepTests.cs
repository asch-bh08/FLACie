using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>What another device changed in the account is folded in, and never written over with this server's older copy.</summary>
public class AccountSweepProfileTests
{
    internal sealed class Jellyfin(string profile) : HttpMessageHandler
    {
        public volatile string Stored = profile;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var json = """{"Items":[],"TotalRecordCount":0}""";
            if (r.RequestUri!.AbsolutePath.Contains("/DisplayPreferences/"))
            {
                if (r.Method == HttpMethod.Post) { Stored = JsonNode.Parse(await r.Content!.ReadAsStringAsync(ct))!["CustomPrefs"]!["ipodplayer.profile"]!.GetValue<string>(); json = ""; }
                else json = new JsonObject { ["Id"] = "x", ["CustomPrefs"] = new JsonObject { ["ipodplayer.profile"] = Stored } }.ToJsonString();
            }
            return new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        }
    }

    const string Start = """{"v":2,"updated":5,"services":{},"favorites":[],"deleted":[],"hidden":[],"history":[{"p":"/web","t":"Web Song","a":"A","w":10}],"settings":{"ipod":{"json":"old","at":10}},"playlists":[{"id":"pl","n":"Mine","m":10,"jf":null,"tracks":[],"pub":true,"with":["friend"]}]}""";

    static async Task<(UserSession S, JellyfinClient Jf, Jellyfin Net)> Rig()
    {
        var net = new Jellyfin(Start); var jf = new JellyfinClient(new HttpClient(net), "dev");
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null);
        await s.LoadAsync(jf);
        return (s, jf, net);
    }
    // (a stamp of its own for each save, as on a real phone: with everything done inside one millisecond the second save looked like the first, and the test failed)
    static long stamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 1000;
    static void Phone(Jellyfin net, Action<JsonObject> change)
    {
        var o = JsonNode.Parse(net.Stored)!.AsObject(); o["updated"] = Interlocked.Increment(ref stamp); change(o); net.Stored = o.ToJsonString();
    }

    [Fact]
    public async Task A_playlist_made_private_on_the_phone_stays_private()
    {
        var (s, jf, net) = await Rig();
        Assert.True(s.Playlists[0].Public);
        Phone(net, o => { var p = o["playlists"]![0]!; p["pub"] = false; p["with"] = new JsonArray(); p["m"] = 20; });
        Assert.True(await s.RefreshProfileAsync(jf));
        Assert.False(s.Playlists[0].Public);
        Assert.Empty(s.Playlists[0].With);
        await s.SaveAsync(jf);
        Assert.False(JsonNode.Parse(net.Stored)!["playlists"]![0]!["pub"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Settings_and_plays_from_another_device_are_kept()
    {
        var (s, jf, net) = await Rig();
        s.SetSetting("mine", "here", 30);
        Phone(net, o =>
        {
            o["settings"] = new JsonObject { ["ipod"] = new JsonObject { ["json"] = "new", ["at"] = 20 }, ["mine"] = new JsonObject { ["json"] = "there", ["at"] = 5 } };
            o["oldLooks"] = new JsonArray(Looks.All[0].Id);
            o["history"] = new JsonArray(new JsonObject { ["p"] = "/phone", ["t"] = "Phone Song", ["a"] = "A", ["w"] = 20 }, new JsonObject { ["p"] = "/web2", ["t"] = "Web Song", ["a"] = "A", ["w"] = 10 });
        });
        Assert.True(await s.RefreshProfileAsync(jf));
        await s.SaveAsync(jf);
        Assert.Equal(("new", 20L), s.GetSetting("ipod"));
        Assert.Equal(("here", 30L), s.GetSetting("mine"));
        Assert.Equal(["/phone", "/web"], s.History.Select(h => h.Path));
        Assert.Equal([Looks.All[0].Id], s.OldLooks);
        Assert.Equal("new", JsonNode.Parse(net.Stored)!["settings"]!["ipod"]!["json"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_look_switched_here_is_not_undone_by_what_another_device_saved_meanwhile()
    {
        var (s, jf, net) = await Rig(); var here = Looks.All[0].Id;
        Phone(net, o => { o["oldLooks"] = new JsonArray(); });
        s.SetLook(here, false);
        await s.SaveAsync(jf);
        Assert.False(s.LookOn(here));
        Assert.Contains(here, JsonNode.Parse(net.Stored)!["oldLooks"]!.ToJsonString());
        Phone(net, o => o["oldLooks"] = new JsonArray());   // and turned back on there later: followed
        Assert.True(await s.RefreshProfileAsync(jf));
        Assert.True(s.LookOn(here));
    }

    [Fact]
    public async Task Saving_while_songs_start_never_fails()
    {
        var (s, jf, _) = await Rig(); using var stop = new CancellationTokenSource();
        Track Song(int i) => new($"/s{i}", $"Song {i}", "A", "B", "A", 0, 0, 1000, 0, null, 0, TrackSource.Jellyfin);
        for (var i = 0; i < 200; i++) s.RecordPlay(Song(i), true);
        var plays = Task.Run(() => { for (var i = 0; !stop.IsCancellationRequested; i++) { s.RecordPlay(Song(i), true); s.AddRecentSearch("search " + i % 50); } });
        try { for (var i = 0; i < 300; i++) { await s.SaveAsync(jf); _ = s.History; _ = s.RecentSearches; } }
        finally { stop.Cancel(); }
        await plays;
    }
}

/// <summary>Signing out on one device, and a sign-in Jellyfin dropped, leave the person's other devices signed in.</summary>
public class AccountSweepSignInTests
{
    sealed class Jellyfin : HttpMessageHandler
    {
        public readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> Good = new();
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var token = System.Text.RegularExpressions.Regex.Match(string.Join("", r.Headers.GetValues("Authorization")), "Token=\"([^\"]*)\"").Groups[1].Value;
            if (!Good.ContainsKey(token)) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized));
            if (r.RequestUri!.AbsolutePath.EndsWith("/Sessions/Logout")) Good.TryRemove(token, out _);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("""{"Items":[],"TotalRecordCount":0}""", Encoding.UTF8, "application/json") });
        }
    }
    sealed class Factory(HttpMessageHandler h) : IHttpClientFactory { public HttpClient CreateClient(string name) => new(h, false); }

    static (SessionStore Store, Jellyfin Net, JellyfinClient Jf) Rig(params string[] good)
    {
        var net = new Jellyfin(); foreach (var g in good) net.Good[g] = true;
        var paths = new DataPaths(Directory.CreateTempSubdirectory("flacie-acc").FullName); var dp = new EphemeralDataProtectionProvider();
        var jf = new JellyfinClient(new HttpClient(net), "dev"); var hf = new Factory(net); var states = new UserStateStore(paths, dp); var activity = new ActivityLog();
        var downloads = new DownloadManager(hf, new WebCatalog(new HttpClient(net, false)), new DownloadLog(paths), jf, new DownloadDigest((_, _) => { }));
        var notify = new Notifier(paths, hf, dp, new ConfigurationBuilder().Build(), NullLogger<Notifier>.Instance, activity);
        var imports = new ImportManager(downloads, states, new StorageGuard(states), jf, NullLogger<ImportManager>.Instance, notify, activity);
        var store = new SessionStore(jf, NullLogger<SessionStore>.Instance, imports, states, paths, new TokenCache());
        jf.TokenRefused += store.TokenRefused;
        return (store, net, jf);
    }
    static ClaimsPrincipal Dad(string token) => SessionStore.Principal(new JellyfinAccount("http://jf.test", "u1", "Dad", token), null);

    [Fact]
    public async Task Signing_out_here_ends_this_sign_in_and_not_the_phones()
    {
        var (store, net, _) = Rig("phone", "web");
        var s = store.For(Dad("phone"));   // the phone asked first after a restart: the account's session stands on its sign-in
        Assert.Same(s, store.For(Dad("web")));
        await store.SignOutAsync(Dad("web"));
        Assert.True(net.Good.ContainsKey("phone")); Assert.False(net.Good.ContainsKey("web"));
        Assert.Same(s, store.For(Dad("phone")));
        await store.SignOutAsync(Dad("phone"));
        Assert.False(net.Good.ContainsKey("phone")); Assert.Empty(store.Active);
    }

    [Fact]
    public void A_dropped_sign_in_of_one_device_does_not_sign_out_another()
    {
        var (store, net, _) = Rig("phone", "web");
        store.For(Dad("phone")); net.Good.TryRemove("phone", out _);
        store.MarkDead(Dad("web"));   // a song asked for by the web was refused: with the phone's sign-in, not the web's
        Assert.False(store.IsDead(Dad("web"))); Assert.True(store.IsDead(Dad("phone")));
        Assert.Equal("web", store.For(Dad("web")).Jellyfin!.Token);
        store.MarkDead(Dad("web"));
        Assert.True(store.IsDead(Dad("web")));
    }

    [Fact]
    public async Task The_phone_signed_in_again_is_not_left_on_its_old_sign_in()
    {
        var (store, net, jf) = Rig("old", "new");
        var s = store.For(Dad("old"));
        for (var i = 0; i < 200 && s.LoadedAt == default; i++) await Task.Delay(20);
        net.Good.TryRemove("old", out _);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => jf.GetAsync(s.Jellyfin!, "/Sessions"));
        Assert.Same(s, store.For(Dad("new")));   // a cookie nobody checked changes nothing
        Assert.Equal("new", store.For(Dad("new"), proven: true).Jellyfin!.Token);
    }

    [Fact]
    public void A_device_id_lost_to_a_crash_is_made_again()
    {
        var f = Path.Combine(Directory.CreateTempSubdirectory("flacie-dev").FullName, "device-id");
        File.WriteAllText(f, "");
        var id = ServerDeviceId.Read(f);
        Assert.Equal(32, id.Length); Assert.Equal(id, ServerDeviceId.Read(f));
    }
}

/// <summary>Listening together ends with the sign-in, and invites leave nothing behind.</summary>
public class AccountSweepTogetherTests
{
    [Fact]
    public void Signing_out_ends_the_jam_here()
    {
        var id = Guid.NewGuid().ToString("N");
        var c = new Connect(new JellyfinClient(new HttpClient(new AccountSweepProfileTests.Jellyfin("{}")), "dev"), new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = id });
        var jam = new Jam(c);
        var said = (Action<string, JsonNode?>)typeof(Connect).GetField("Message", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(c)!;
        said("SyncPlayGroupUpdate", new JsonObject { ["Type"] = "GroupJoined", ["GroupId"] = "g1", ["Data"] = new JsonObject { ["GroupName"] = "Dad's Jam" } });
        Assert.True(jam.InJam); Assert.NotNull(OnNow.Of(id, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()));
        c.Dispose();
        Assert.False(jam.InJam); Assert.Null(OnNow.Of(id, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()));
    }

    [Fact]
    public void An_invite_that_ran_out_or_was_sent_again_is_forgotten_whole()
    {
        var book = new InviteBook();
        var a = book.Send("me", "Alex", "dad", "jam", "g", "J", at: 0); book.Seen("dad", a.Id);
        var b = book.Send("me", "Alex", "dad", "jam", "g", "J", at: 1); book.Seen("dad", b.Id);
        Assert.False(book.IsSeen(a.Id)); Assert.True(book.IsSeen(b.Id));
        Assert.Empty(book.For("dad", InviteBook.LifeMs + 2));
        Assert.False(book.IsSeen(b.Id));
    }
}
