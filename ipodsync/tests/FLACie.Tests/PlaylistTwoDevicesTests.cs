using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>One playlist changed on the web and on another device before either saw the other's change: neither change is lost.</summary>
public class PlaylistTwoDevicesTests
{
    sealed class Account(string profile) : HttpMessageHandler
    {
        public JsonObject Profile => JsonNode.Parse(Stored)!.AsObject();
        public string Stored = profile;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var path = r.RequestUri!.AbsolutePath; var json = """{"Items":[],"TotalRecordCount":0}""";
            if (path.Contains("/DisplayPreferences/"))
            {
                if (r.Method == HttpMethod.Post) { Stored = JsonNode.Parse(await r.Content!.ReadAsStringAsync(ct))!["CustomPrefs"]!["ipodplayer.profile"]!.GetValue<string>(); json = ""; }
                else json = new JsonObject { ["CustomPrefs"] = new JsonObject { ["ipodplayer.profile"] = Stored } }.ToJsonString();
            }
            else if (path.EndsWith("/Users/Me")) json = """{"Policy":{"IsAdministrator":false}}""";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        }

        /// <summary>The other device: reads the account, changes the playlist, writes it back.</summary>
        public void Elsewhere(Action<JsonObject> change)
        {
            var p = Profile; var l = p["playlists"]!.AsArray().OfType<JsonObject>().Single();
            change(l); var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); l["m"] = now; p["updated"] = now;
            Stored = p.ToJsonString();
        }
        public string[] Titles => Profile["playlists"]!.AsArray().Single()!["tracks"]!.AsArray().Select(t => t!["t"]!.GetValue<string>()).ToArray();
    }

    static JsonObject Entry(string t) => new() { ["p"] = "/m/" + t, ["t"] = t, ["a"] = "Artist" };
    static Track T(string t) => new("/m/" + t, t, "Artist", "Album", "Artist", 1, 1, 200_000, 2020, null, 0, TrackSource.Local);
    static void Drop(JsonObject list, string t) { var a = list["tracks"]!.AsArray(); a.Remove(a.First(x => x!["t"]!.GetValue<string>() == t)); }

    static async Task<(UserSession S, JellyfinClient Jf, Account At)> Web()
    {
        var at = new Account(new JsonObject
        {
            ["v"] = 2, ["updated"] = 5, ["services"] = new JsonObject(), ["favorites"] = new JsonArray(), ["deleted"] = new JsonArray(), ["hidden"] = new JsonArray(),
            ["playlists"] = new JsonArray(new JsonObject { ["id"] = "gym", ["n"] = "Gym", ["m"] = 4, ["jf"] = null, ["tracks"] = new JsonArray(Entry("One"), Entry("Two"), Entry("Three")), ["pub"] = true }),
        }.ToJsonString());
        var jf = new JellyfinClient(new HttpClient(at), "dev");
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null);
        await s.LoadAsync(jf);
        return (s, jf, at);
    }
    static string[] Shown(UserSession s) => s.Playlists.Single().Entries.Select(e => e.Title).ToArray();

    [Fact]
    public async Task A_save_here_keeps_the_song_just_added_elsewhere()
    {
        var (s, jf, at) = await Web();
        at.Elsewhere(l => l["tracks"]!.AsArray().Add(Entry("Phone")));
        await Task.Delay(5);
        s.AddToPlaylist("gym", T("Web")); await s.SaveAsync(jf);
        Assert.Equal(["One", "Phone", "Three", "Two", "Web"], at.Titles.Order());
        Assert.Equal(at.Titles, Shown(s));
        // (later than both, or the other device would hold its own copy for the newer one)
        Assert.False(await s.RefreshProfileAsync(jf));
    }

    [Fact]
    public async Task A_change_elsewhere_read_in_keeps_the_song_added_here_and_not_yet_saved()
    {
        var (s, jf, at) = await Web();
        s.AddToPlaylist("gym", T("Web")); await Task.Delay(5);
        at.Elsewhere(l => l["tracks"]!.AsArray().Add(Entry("Phone")));
        Assert.True(await s.RefreshProfileAsync(jf));
        Assert.Equal(["One", "Phone", "Three", "Two", "Web"], Shown(s).Order());
        await s.SaveAsync(jf);
        Assert.Equal(Shown(s), at.Titles);
    }

    [Fact]
    public async Task A_song_taken_out_on_either_side_stays_out()
    {
        var (s, jf, at) = await Web();
        at.Elsewhere(l => Drop(l, "One"));
        await Task.Delay(5);
        s.RemoveFromPlaylist("gym", T("Two")); s.AddToPlaylist("gym", T("Web")); await s.SaveAsync(jf);
        Assert.Equal(["Three", "Web"], at.Titles);
    }

    [Fact]
    public async Task A_playlist_made_private_elsewhere_is_private_here_and_stays_so()
    {
        var (s, jf, at) = await Web();
        at.Elsewhere(l => l["pub"] = false);
        Assert.True(await s.RefreshProfileAsync(jf));
        Assert.False(s.Playlists.Single().Public);
        await Task.Delay(5);
        at.Elsewhere(l => l["with"] = new JsonArray("dad"));
        await Task.Delay(5);
        s.AddToPlaylist("gym", T("Web")); await s.SaveAsync(jf);
        var kept = at.Profile["playlists"]!.AsArray().Single()!;
        Assert.False(kept["pub"]!.GetValue<bool>());
        Assert.Equal("dad", kept["with"]!.AsArray().Single()!.GetValue<string>());
    }

    [Fact]
    public async Task Thousands_of_stars_from_another_device_are_read_in_at_once()
    {
        var (s, jf, at) = await Web();
        JsonArray Stars(int from, int stars, long when) => new(Enumerable.Range(from, 3000).Select(i => (JsonNode)new JsonObject { ["p"] = $"/{stars}/{i}", ["t"] = "Song " + i, ["a"] = "Artist " + i, ["r"] = stars, ["w"] = when }).ToArray());
        s.Profile["ratings"] = Stars(0, 2, 10);
        var p = at.Profile; p["updated"] = 6; p["ratings"] = Stars(1, 5, 20); at.Stored = p.ToJsonString();
        var sw = System.Diagnostics.Stopwatch.StartNew();
        Assert.True(await s.RefreshProfileAsync(jf));
        Assert.True(sw.ElapsedMilliseconds < 4000, $"{sw.ElapsedMilliseconds} ms");   // (every star was held against every other: 9 million titles cleaned)
        Assert.Equal(3001, s.Rated.Count);
        Assert.Equal(1, s.Rated.Count(r => r.Stars == 2));
    }

    [Fact]
    public async Task A_device_whose_clock_is_behind_is_heard_too()
    {
        var (s, jf, at) = await Web();
        s.SetLook("x", true); await s.SaveAsync(jf);   // saved here, now
        var p = at.Profile; p["updated"] = p["updated"]!.GetValue<long>() - 10_000;
        p["playlists"]!.AsArray().Add(new JsonObject { ["id"] = "new", ["n"] = "From the phone", ["m"] = 9, ["tracks"] = new JsonArray(Entry("One")) });
        at.Stored = p.ToJsonString();
        s.AddToPlaylist("gym", T("Web")); await s.SaveAsync(jf);
        Assert.Contains(at.Profile["playlists"]!.AsArray(), l => l!["id"]!.GetValue<string>() == "new");
    }
}
