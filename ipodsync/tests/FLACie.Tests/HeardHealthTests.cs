using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>4m7 (27 Dec): the server's own answer about dropped radio and vanished playlists, asked by the watcher on another machine.</summary>
public class HeardHealthTests
{
    static readonly DateTime Noon = new(2026, 12, 27, 12, 0, 0, DateTimeKind.Utc);
    const string Pause = "the station sent nothing for 20.0 s";

    [Fact]
    public void Silences_close_together_are_told_and_forgotten_again()
    {
        var t = Noon; var h = new HeardHealth(null, () => t);
        h.Silent(Pause, false); h.Silent(LiveGap.Their, false); Assert.Equal("ok", h.State);
        h.Silent(Pause, true); Assert.Equal("radio", h.State);
        t += HeardHealth.Window + TimeSpan.FromMinutes(1); Assert.Equal("ok", h.State);
    }

    [Fact]
    public void A_phone_that_loses_its_line_and_a_restart_are_no_fault_here()
    {
        var h = new HeardHealth(null, () => Noon);
        for (var i = 0; i < 9; i++) { h.Silent(LiveGap.Their, true); h.Silent(LiveGap.Restarted, false); }
        Assert.Equal("ok", h.State);
    }

    [Fact]
    public void Playlists_gone_without_being_deleted_are_told_also_across_a_restart()
    {
        var d = Directory.CreateTempSubdirectory("heard-"); var f = Path.Combine(d.FullName, "heard.json");
        try
        {
            var h = new HeardHealth(f, () => Noon);
            h.Held("one", ["a", "b", "c", "d"], []); h.Held("two", ["x"], []);
            h.Held("one", ["a"], ["b", "c", "d"]); Assert.Equal("ok", h.State);         // deleted by the person
            h.Held("one", ["a", "e", "f"], []); h.Held("one", ["a", "e"], []); Assert.Equal("ok", h.State);
            h.Held("one", ["a", "e", "f"], []);
            h = new HeardHealth(f, () => Noon); h.Held("one", ["a"], []); Assert.Equal("playlists", h.State);
            Assert.Equal("playlists", new HeardHealth(f, () => Noon).State);
            Assert.Equal("ok", new HeardHealth(f, () => Noon + HeardHealth.TellFor).State);
            Assert.DoesNotContain("one", File.ReadAllText(f));
        }
        finally { d.Delete(true); }
    }

    sealed class Account(string profile) : HttpMessageHandler
    {
        public string Stored = profile;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(r.RequestUri!.AbsolutePath.Contains("/DisplayPreferences/") ? new JsonObject { ["Id"] = "ipodplayer", ["CustomPrefs"] = new JsonObject { ["ipodplayer.profile"] = Stored } }.ToJsonString()
                : """{"Items":[],"TotalRecordCount":0}""", Encoding.UTF8, "application/json")
        });
    }

    [Fact]
    public async Task An_account_read_with_fewer_playlists_reaches_it()
    {
        static string P(long at, string lists, string gone = "") => $$"""{"v":2,"updated":{{at}},"services":{},"favorites":[],"playlists":[{{lists}}],"deleted":[{{gone}}],"hidden":[]}""";
        static string L(string id) => $$"""{"id":"{{id}}","name":"{{id}}","entries":[]}""";
        var h = new HeardHealth(null, () => Noon); var was = UserSession.ListsHeld;
        var me = Guid.NewGuid().ToString("N");
        UserSession.ListsHeld = (u, ids, del) => { if (u.EndsWith(me)) h.Held(u, ids, del); };
        try
        {
            var fake = new Account(P(5, $"{L("a")},{L("b")},{L("c")}")); var jf = new JellyfinClient(new HttpClient(fake), "dev");
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", me, "Listener", "made-up"), null);
            await s.LoadAsync(jf); Assert.Equal("ok", h.State);
            fake.Stored = P(6, L("a"), "\"b\",\"c\""); await s.RefreshProfileAsync(jf); Assert.Equal("ok", h.State);
            fake.Stored = P(7, $"{L("a")},{L("d")},{L("e")}"); await s.RefreshProfileAsync(jf);
            fake.Stored = P(8, L("a")); await s.RefreshProfileAsync(jf); Assert.Equal("playlists", h.State);
        }
        finally { UserSession.ListsHeld = was; }
    }
}
