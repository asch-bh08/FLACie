using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>4u8: an account's hearts in Jellyfin and its liked songs in FLACie are one thing, both ways; the first time joins, and nothing goes that was not taken away by that same account.</summary>
public class HeartSyncTests
{
    static string Id(int n) => n.ToString("x32");
    const string Server = "http://jf.test";
    static string PathOf(int n) => $"{Server}/Audio/{Id(n)}/stream?static=true";

    /// <summary>One Jellyfin with two people: songs 1 to 9 ("Song n"), each person's hearts and saved profile.</summary>
    sealed class Jelly : HttpMessageHandler
    {
        public readonly Dictionary<string, HashSet<string>> Hearts = new() { ["u1"] = [], ["u2"] = [] };
        public readonly Dictionary<string, string> Profiles = [];
        public readonly HashSet<string> Songs = Enumerable.Range(1, 9).Select(Id).ToHashSet();
        public readonly List<string> Writes = [];
        /// <summary>What the list of hearts says instead of the truth: "down", "none", "part".</summary>
        public string Lies = "";
        readonly object gate = new();

        JsonObject Song(string id, string u) => new()
        {
            ["Id"] = id, ["Name"] = "Song " + Convert.ToInt32(id, 16), ["Artists"] = new JsonArray("Artist"), ["Album"] = "Album " + id, ["AlbumArtist"] = "Artist", ["RunTimeTicks"] = 2_000_000_000L,
            ["DateLastSaved"] = "2026-01-01T00:00:00Z", ["UserData"] = new JsonObject { ["IsFavorite"] = Hearts[u].Contains(id) },
        };
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var body = r.Content is null ? "" : await r.Content.ReadAsStringAsync(ct);
            lock (gate)
            {
                var path = r.RequestUri!.AbsolutePath; var q = System.Web.HttpUtility.ParseQueryString(r.RequestUri.Query); var json = "{}";
                // (each person's token is good for that person only)
                var token = r.Headers.GetValues("Authorization").Single(); var u = token.Contains("tok-u1") ? "u1" : "u2"; var other = u == "u1" ? "u2" : "u1";
                if (path.Contains($"/Users/{other}/") || q["userId"] == other) return new(HttpStatusCode.Forbidden) { Content = new StringContent("") };
                if (path.Contains("/DisplayPreferences/"))
                {
                    if (r.Method == HttpMethod.Post) { Profiles[u] = JsonNode.Parse(body)!["CustomPrefs"]!["ipodplayer.profile"]!.GetValue<string>(); json = ""; }
                    else json = new JsonObject { ["CustomPrefs"] = new JsonObject { ["ipodplayer.profile"] = Profiles.GetValueOrDefault(u) } }.ToJsonString();
                }
                else if (path.StartsWith("/UserFavoriteItems/")) return new(HttpStatusCode.NotFound) { Content = new StringContent("") };   // (a Jellyfin from before that endpoint)
                else if (path.Contains("/FavoriteItems/"))
                {
                    var id = path.Split('/')[^1]; if (!Songs.Contains(id)) return new(HttpStatusCode.NotFound) { Content = new StringContent("") };
                    if (r.Method == HttpMethod.Delete) Hearts[u].Remove(id); else Hearts[u].Add(id);
                    Writes.Add($"{u} {(r.Method == HttpMethod.Delete ? "-" : "+")}{Convert.ToInt32(id, 16)}");
                }
                else if (path == "/Users/Me") json = """{"Policy":{"IsAdministrator":false}}""";
                else if (path.EndsWith("/Items"))
                {
                    var fav = q["Filters"] == "IsFavorite";
                    if (fav && Lies == "down") return new(HttpStatusCode.NotFound) { Content = new StringContent("") };
                    IEnumerable<string> ids = q["IncludeItemTypes"] == "Playlist" ? [] : q["Ids"] is { } some ? some.Split(',').Where(Songs.Contains) : fav ? Lies == "none" ? [] : Hearts[u].Where(Songs.Contains) : Songs;
                    var all = ids.Order().ToList(); if (fav && Lies == "part") all = all.Take(1).ToList();
                    json = new JsonObject { ["Items"] = new JsonArray(all.Skip(int.Parse(q["StartIndex"] ?? "0")).Select(i => (JsonNode)Song(i, u)).ToArray()), ["TotalRecordCount"] = all.Count }.ToJsonString();
                }
                return new(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
            }
        }

        public void Save(string u, JsonArray likes, JsonArray? gone = null, JsonNode? hearts = null)
        {
            var p = new JsonObject { ["v"] = 2, ["updated"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + ++saves, ["services"] = new JsonObject(), ["favorites"] = likes, ["favgone"] = gone ?? [], ["playlists"] = new JsonArray(), ["deleted"] = new JsonArray(), ["hidden"] = new JsonArray() };
            if (hearts is not null) p["hearts"] = hearts;
            lock (gate) Profiles[u] = p.ToJsonString();
        }
        int saves;
        public JsonObject Saved(string u) { lock (gate) return JsonNode.Parse(Profiles[u])!.AsObject(); }
        public int[] HeartsOf(string u) { lock (gate) return Hearts[u].Select(i => Convert.ToInt32(i, 16)).Order().ToArray(); }
    }

    static JsonObject L(int n, long w) => new() { ["p"] = PathOf(n), ["t"] = "Song " + n, ["a"] = "Artist", ["w"] = w };
    static int[] Liked(UserSession s) => s.Favorites.Select(f => int.Parse(f.Title[5..])).Order().ToArray();
    static Track T(UserSession s, int n) => s.Library.Songs.Single(t => t.Title == "Song " + n);
    static async Task<(UserSession, JellyfinClient)> SignIn(Jelly j, string u, string? cache = null)
    {
        UserSession.HeartsAfterMs = 600_000;   // (the tests say when)
        var jf = new JellyfinClient(new HttpClient(j), "dev");
        var s = new UserSession("jellyfin", new JellyfinAccount(Server, u, u, "tok-" + u), null) { Id = u, CachePath = cache };
        await s.LoadAsync(jf);
        Assert.Equal(9, s.Library.Songs.Count);
        return (s, jf);
    }

    [Fact]
    public async Task The_first_time_the_two_are_joined_and_nothing_goes_on_either_side()
    {
        var j = new Jelly(); j.Hearts["u1"].UnionWith([Id(1), Id(2)]);
        // (song 2 was un-liked here once: when its heart was given is not known, so it is kept)
        j.Save("u1", new JsonArray(L(3, 300), L(1, 100)), new JsonArray(L(2, 50)));
        var (s, jf) = await SignIn(j, "u1");
        Assert.True(await s.SyncHeartsAsync(jf));
        Assert.Equal([1, 2, 3], Liked(s)); Assert.Equal([1, 2, 3], j.HeartsOf("u1"));
        Assert.Equal(["u1 +3"], j.Writes);
        // the copy keeps each like's own time, the newest first; a heart without one stands below
        Assert.Equal(["Song 3", "Song 1", "Song 2"], s.Favorites.Select(f => f.Title));
        Assert.Equal([1, 2, 3], j.Saved("u1")["favorites"]!.AsArray().Select(f => int.Parse(f!["t"]!.GetValue<string>()[5..])).Order());
        Assert.False(await s.SyncHeartsAsync(jf)); Assert.Single(j.Writes);
    }

    [Fact]
    public async Task A_like_and_an_unlike_go_both_ways()
    {
        var j = new Jelly(); j.Hearts["u1"].UnionWith([Id(1), Id(2)]); j.Save("u1", new JsonArray(L(4, 10)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        Assert.Equal([1, 2, 4], Liked(s));
        s.ToggleFavorite(T(s, 5)); s.ToggleFavorite(T(s, 1)); await s.SyncHeartsAsync(jf);
        Assert.Equal([2, 4, 5], j.HeartsOf("u1"));
        j.Hearts["u1"].Add(Id(6)); j.Hearts["u1"].Remove(Id(2)); await s.SyncHeartsAsync(jf);
        Assert.Equal([4, 5, 6], Liked(s)); Assert.Equal([4, 5, 6], j.HeartsOf("u1"));
        Assert.Equal("Song 6", s.Favorites[0].Title);   // (seen now: the newest)
        // and an un-like is one for good, also for another device that still has the like
        Assert.Contains(j.Saved("u1")["favgone"]!.AsArray(), g => g!["t"]!.GetValue<string>() == "Song 2");
        // un-liked and liked again, either way round
        s.ToggleFavorite(T(s, 1)); await s.SyncHeartsAsync(jf); Assert.Contains(1, j.HeartsOf("u1"));
        j.Hearts["u1"].Add(Id(2)); await s.SyncHeartsAsync(jf); Assert.Contains(2, Liked(s));
    }

    [Theory] [InlineData("down")] [InlineData("none")] [InlineData("part")]
    public async Task A_jellyfin_that_fails_or_shows_too_little_takes_no_like_away(string lie)
    {
        var j = new Jelly(); j.Save("u1", new JsonArray(L(1, 1), L(2, 2), L(3, 3), L(4, 4)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        Assert.Equal([1, 2, 3, 4], j.HeartsOf("u1"));
        j.Lies = lie;
        try { await s.SyncHeartsAsync(jf); } catch (HttpRequestException) when (lie == "down") { }
        Assert.Equal([1, 2, 3, 4], Liked(s));
        j.Lies = ""; await s.SyncHeartsAsync(jf);
        Assert.Equal([1, 2, 3, 4], Liked(s)); Assert.Equal([1, 2, 3, 4], j.HeartsOf("u1"));
    }

    [Fact]
    public async Task A_jellyfin_that_lost_its_hearts_gets_them_back()
    {
        var j = new Jelly(); j.Save("u1", new JsonArray(L(1, 1), L(2, 2), L(3, 3), L(4, 4)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        j.Hearts["u1"].Clear(); await s.SyncHeartsAsync(jf); Assert.Equal([1, 2, 3, 4], Liked(s));
        j.Hearts["u1"].Add(Id(9)); await s.SyncHeartsAsync(jf);
        Assert.Equal([1, 2, 3, 4, 9], Liked(s)); Assert.Equal([1, 2, 3, 4, 9], j.HeartsOf("u1"));
    }

    [Fact]
    public async Task The_only_heart_taken_away_in_jellyfin_goes_once_there_is_another()
    {
        var j = new Jelly(); j.Save("u1", new JsonArray(L(1, 1)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        j.Hearts["u1"].Clear(); await s.SyncHeartsAsync(jf); Assert.Equal([1], Liked(s)); Assert.Empty(j.HeartsOf("u1"));
        s.ToggleFavorite(T(s, 2)); await s.SyncHeartsAsync(jf); await s.SyncHeartsAsync(jf);
        Assert.Equal([2], Liked(s)); Assert.Equal([2], j.HeartsOf("u1"));
    }

    [Fact]
    public async Task A_song_jellyfin_no_longer_has_stays_liked()
    {
        var j = new Jelly(); j.Save("u1", new JsonArray(L(1, 1), L(2, 2)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        j.Songs.Remove(Id(1)); await s.SyncHeartsAsync(jf);
        Assert.Equal([1, 2], Liked(s));
    }

    [Fact]
    public async Task A_profile_that_lost_its_likes_gets_them_back_from_the_hearts()
    {
        var j = new Jelly(); j.Save("u1", new JsonArray(L(1, 1), L(2, 2)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        var agreed = j.Saved("u1")["hearts"]!.DeepClone();
        j.Save("u1", [], [], agreed);
        var (again, jf2) = await SignIn(j, "u1"); await again.SyncHeartsAsync(jf2);
        Assert.Equal([1, 2], Liked(again)); Assert.Equal([1, 2], j.HeartsOf("u1"));
    }

    [Fact]
    public async Task Two_accounts_on_one_server_never_share_a_like_or_a_heart()
    {
        var j = new Jelly(); j.Hearts["u1"].Add(Id(1)); j.Hearts["u2"].Add(Id(2));
        j.Save("u1", new JsonArray(L(3, 3))); j.Save("u2", new JsonArray(L(4, 4)));
        var (a, jfA) = await SignIn(j, "u1"); var (b, jfB) = await SignIn(j, "u2");
        await Task.WhenAll(a.SyncHeartsAsync(jfA), b.SyncHeartsAsync(jfB));
        a.ToggleFavorite(T(a, 5)); await a.SaveAsync(jfA); await a.SyncHeartsAsync(jfA); await b.SyncHeartsAsync(jfB);
        Assert.Equal([1, 3, 5], Liked(a)); Assert.Equal([1, 3, 5], j.HeartsOf("u1"));
        Assert.Equal([2, 4], Liked(b)); Assert.Equal([2, 4], j.HeartsOf("u2"));
    }

    [Fact]
    public async Task What_another_account_agreed_on_counts_for_nothing_here()
    {
        // (a profile once copied from u2: read as u1's own, the missing hearts would have taken u1's likes, and u1's hearts u2's un-likes)
        var j = new Jelly(); j.Hearts["u1"].Add(Id(1));
        j.Save("u1", new JsonArray(L(2, 2)), [], HeartSync.ToJson("u2", new(5, [Id(1), Id(2)], [])));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        Assert.Equal([1, 2], Liked(s)); Assert.Equal([1, 2], j.HeartsOf("u1"));
        Assert.Equal("u1", j.Saved("u1")["hearts"]!["u"]!.GetValue<string>());
    }

    [Fact]
    public void A_guest_logins_likes_do_not_go_into_the_jellyfin_account_added_to_it()
    {
        var s = new UserSession("nas", null, new NasAccount("nas", "music", "", "", ""));
        s.Profile["favorites"] = new JsonArray(L(1, 1));
        s.AddJellyfin(new(Server, "u1", "u1", "tok-u1"));
        Assert.Empty(s.Favorites); Assert.Single(s.Profile["guest-favorites"]!.AsArray());
        var named = new UserSession("nas", null, new NasAccount("nas", "music", "", "anna", ""));
        named.Profile["favorites"] = new JsonArray(L(1, 1));
        named.AddJellyfin(new(Server, "u1", "u1", "tok-u1"));
        Assert.Single(named.Favorites);
    }

    [Fact]
    public async Task Both_lists_are_kept_as_they_were_before_the_first_time()
    {
        var dir = Directory.CreateTempSubdirectory("hearts");
        try
        {
            var j = new Jelly(); j.Hearts["u1"].Add(Id(1)); j.Save("u1", new JsonArray(L(2, 2)));
            var (s, jf) = await SignIn(j, "u1", Path.Combine(dir.FullName, "u1.v3.json")); await s.SyncHeartsAsync(jf);
            s.ToggleFavorite(T(s, 3)); await s.SyncHeartsAsync(jf);
            var kept = JsonNode.Parse(File.ReadAllText(Path.Combine(dir.FullName, "u1.likes-before.json")))!;
            Assert.Equal("Song 2", kept["favorites"]!.AsArray().Single()!["t"]!.GetValue<string>());
            Assert.Equal(Id(1), kept["hearts"]!.AsArray().Single()!["id"]!.GetValue<string>());
        }
        finally { dir.Delete(true); }
    }

    /// <summary>The clean-up of copied likes keeps what the person hearted in Jellyfin; a heart FLACie gave for the copied like itself is no such sign, whichever runs first.</summary>
    [Fact]
    public async Task A_heart_flacie_gave_does_not_count_as_the_persons_own_and_goes_with_the_like()
    {
        var j = new Jelly(); j.Hearts["u2"].Add(Id(1)); j.Save("u2", new JsonArray(L(1, 1), L(2, 2)));
        var (s, jf) = await SignIn(j, "u2"); await s.SyncHeartsAsync(jf);
        Assert.Equal([Id(2)], FavouriteCopies.HeartedByFlacie(j.Saved("u2"), "u2"));
        var (cleaned, removed) = FavouriteCopies.RemoveCopied(new JsonObject { ["favorites"] = new JsonArray(L(2, 2)) }, j.Saved("u2"), DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 5);
        Assert.Equal(1, removed);
        await jf.PushProfileAsync(new(Server, "u2", "u2", "tok-u2"), cleaned);
        await s.SyncHeartsAsync(jf);
        Assert.Equal([1], Liked(s)); Assert.Equal([1], j.HeartsOf("u2"));
    }

    [Fact]
    public async Task Only_a_heart_that_is_not_as_agreed_makes_it_look()
    {
        var j = new Jelly(); j.Save("u1", new JsonArray(L(1, 1)));
        var (s, jf) = await SignIn(j, "u1"); await s.SyncHeartsAsync(jf);
        JsonObject Said(int n, bool on, string u = "u1") => new() { ["UserId"] = u, ["UserDataList"] = new JsonArray(new JsonObject { ["ItemId"] = Id(n), ["IsFavorite"] = on, ["PlayCount"] = 3 }) };
        s.HeardHearts(Said(1, true)); s.HeardHearts(Said(2, false)); s.HeardHearts(Said(2, true, "u2")); Assert.False(s.HeartsDue);
        s.HeardHearts(Said(2, true)); Assert.True(s.HeartsDue);
    }
}
