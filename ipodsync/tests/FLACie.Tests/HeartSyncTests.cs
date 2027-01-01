using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;
using static FLACie.Core.HeartSync;

namespace FLACie.Tests;

/// <summary>Likes and Jellyfin's hearts, one account (4u8). The app's HeartSyncTest.kt holds the same rules.</summary>
public class HeartSyncTests
{
    static readonly long Now = FavouriteCopies.MixedUntilMs + 1_000_000;
    static long T(long n) => FavouriteCopies.MixedUntilMs + n;
    static Heart H(string k, string? id = null) => new(id ?? "id" + k, k);
    static Met On(params (string K, long W)[] on) => new(1, on.ToDictionary(o => o.K, o => new Both("id" + o.K, o.W)));
    static readonly State Bare = new(false, false);

    /// <summary>[there]: what Jellyfin says of the songs asked about; "?" in front of one leaves it out of the answer.</summary>
    static Plan Run(Like[] likes, Heart[] hearts, Met? was = null, Dictionary<string, long>? gone = null, Func<string, IReadOnlyList<string>>? lib = null, Func<string, State?>? said = null, bool pending = false)
    {
        lib ??= k => ["id" + k]; var asked = Ask(likes, was, hearts, lib).ToHashSet();
        return Decide(likes, gone ?? [], was, hearts, lib, id => asked.Contains(id) ? (said is null ? Bare : said(id)) : null, pending, Now);
    }
    static void Nothing(Plan p) { Assert.Empty(p.Like); Assert.Empty(p.Unlike); Assert.Empty(p.HeartOn); Assert.Empty(p.HeartOff); }

    [Fact]
    public void The_first_time_the_two_lists_are_joined_and_nothing_goes()
    {
        var p = Run([new("a", T(5)), new("b", T(6))], [H("b"), H("c"), H("d")], gone: new() { ["d"] = T(9) });
        Assert.Equal(["ida"], p.HeartOn.Select(x => x.Id));
        Assert.Equal([("c", 0L), ("d", T(9) + 1)], p.Like.Select(x => (x.Heart.Key, x.W)));   // (below the likes with a time; "d" later than its removal, or a merge takes it away again)
        Assert.Empty(p.Unlike); Assert.Empty(p.HeartOff);
        Assert.Equal(["b", "c", "d"], p.On.Keys.Order());   // ("a" once its heart is written)
    }

    [Fact]
    public void Adding_goes_both_ways_and_a_new_heart_is_of_now()
    {
        var p = Run([new("a", T(5)), new("new", T(8))], [H("a"), H("heart")], On(("a", T(5))));
        Assert.Equal("idnew", p.HeartOn.Single().Id); Assert.Equal(("heart", Now), (p.Like.Single().Heart.Key, p.Like.Single().W));
    }

    [Fact]
    public void Taking_away_goes_both_ways_for_songs_that_were_on_both()
    {
        var p = Run([new("a", T(1)), new("b", T(2))], [H("a"), H("c")], On(("a", T(1)), ("b", T(2)), ("c", T(3))), new() { ["c"] = T(9) });
        Assert.Equal("b", p.Unlike.Single().Key); Assert.Equal(["idc"], p.HeartOff.Single().Ids); Assert.Equal(["a"], p.On.Keys);
        // liked again since the two met: that is newer than the heart that went
        p = Run([new("a", T(1)), new("b", T(8))], [H("a")], On(("a", T(1)), ("b", T(2))));
        Assert.Empty(p.Unlike); Assert.Equal("idb", p.HeartOn.Single().Id);
        // given again in Jellyfin, with no removal here that is later: a like
        p = Run([], [H("c")], On(("c", T(3))), new() { ["c"] = T(2) });
        Assert.Empty(p.HeartOff); Assert.Equal("c", p.Like.Single().Heart.Key);
    }

    [Fact]
    public void An_answer_in_doubt_takes_nothing_away()
    {
        var likes = Enumerable.Range(0, 40).Select(i => new Like("s" + i, T(1))).ToArray(); var was = On(likes.Select(l => (l.Key, l.W)).ToArray());
        // an empty list
        var p = Run(likes, [], was); Nothing(p); Assert.True(p.Doubt); Assert.Equal(40, p.On.Count);
        // more than half gone at once
        p = Run(likes, likes.Take(5).Select(l => H(l.Key)).ToArray(), was); Nothing(p); Assert.Equal(40, p.On.Count);
        // the song itself was not named, or is hearted after all
        var most = likes.Skip(1).Select(l => H(l.Key)).ToArray();
        p = Run(likes, most, was, said: _ => null); Nothing(p); Assert.Equal(40, p.On.Count);
        p = Run(likes, most, was, said: _ => new(true, false)); Nothing(p); Assert.Equal(40, p.On.Count);
        // and said outright: that one goes
        Assert.Equal("s0", Run(likes, most, was).Unlike.Single().Key);
    }

    [Fact]
    public void A_song_swapped_for_another_file_keeps_its_like_and_the_new_file_gets_the_heart()
    {
        var p = Run([new("a", T(1)), new("b", T(1))], [H("b")], On(("a", T(1)), ("b", T(1))), lib: k => k == "a" ? ["better"] : ["id" + k], said: id => id == "better" ? Bare : null);
        Assert.Empty(p.Unlike); Assert.Equal("better", p.HeartOn.Single().Id);
        // the title was changed, the song is the same: no second like, no lost one
        p = Run([new("a (live)", T(1), "ida")], [H("a (live)", "ida")], On(("a", T(1))), lib: _ => ["ida"]);
        Nothing(p); Assert.Equal(["a (live)"], p.On.Keys);
    }

    [Fact]
    public void A_song_that_is_not_in_Jellyfin_stays_a_like_here()
    {
        var p = Run([new("cd", T(1)), new("a", T(1))], [H("a")], On(("a", T(1)), ("cd", T(1))), lib: k => k == "cd" ? [] : ["id" + k], said: _ => null);
        Nothing(p); Assert.Equal(["a"], p.On.Keys);
    }

    [Fact]
    public void Likes_that_may_be_another_accounts_wait_for_the_clean_up()
    {
        Like[] likes = [new("copied", 5), new("played", 6), new("since", T(1)), new("hearted", 7)];
        State? Said(string id) => id == "idplayed" ? new(false, true) : Bare;
        var p = Run(likes, [H("hearted")], said: Said, pending: true);
        Assert.Equal(["idplayed", "idsince"], p.HeartOn.Select(x => x.Id)); Assert.Equal(1, p.Held); Assert.DoesNotContain("copied", p.On.Keys); Assert.Empty(p.Unlike);
        Assert.Equal(3, Run(likes, [H("hearted")], said: Said).HeartOn.Count);   // (after it)
    }

    [Fact]
    public void Every_copy_of_a_song_loses_its_heart_with_the_like()
    {
        var p = Run([], [H("a", "one"), H("a", "two")], On(("a", T(1))), new() { ["a"] = T(2) }, _ => ["one", "two"]);
        Assert.Equal(["one", "two"], p.HeartOff.Single().Ids); Assert.Empty(p.Like);
    }

    // ---- a whole account against a made-up Jellyfin ----

    sealed class Jelly : HttpMessageHandler
    {
        public string Stored = ""; public readonly HashSet<string> Hearts = []; public readonly List<string> Wrote = []; public string Answer = "whole"; public bool Older, NoWrites;
        /// <summary>The files in the library: number and the song it is.</summary>
        public readonly Dictionary<int, int> Files = Enumerable.Range(1, 6).ToDictionary(n => n, n => n);
        public static string Id(int n) => $"{n:d32}";
        JsonObject Song(int n, bool heart) => new() { ["Id"] = Id(n), ["Name"] = "Song " + Files.GetValueOrDefault(n, n), ["AlbumArtist"] = "Artist", ["Album"] = "Album", ["Type"] = "Audio", ["RunTimeTicks"] = 2_000_000_000L, ["UserData"] = new JsonObject { ["IsFavorite"] = heart, ["PlayCount"] = 0, ["Played"] = false } };
        public JsonObject Profile => JsonNode.Parse(Stored)!.AsObject();
        public string[] Likes => Profile["favorites"]!.AsArray().OfType<JsonObject>().OrderByDescending(FavoriteSync.LikedAt).Select(o => o["t"]!.GetValue<string>()).ToArray();

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var path = r.RequestUri!.AbsolutePath; var q = Uri.UnescapeDataString(r.RequestUri.Query); var json = """{"Items":[],"TotalRecordCount":0}""";
            HttpResponseMessage Say(HttpStatusCode c, string s = "") => new(c) { Content = new StringContent(s, Encoding.UTF8, "application/json") };
            if (path.Contains("/DisplayPreferences/"))
            {
                if (r.Method == HttpMethod.Post) { Stored = JsonNode.Parse(await r.Content!.ReadAsStringAsync(ct))!["CustomPrefs"]!["ipodplayer.profile"]!.GetValue<string>(); json = ""; }
                else json = new JsonObject { ["CustomPrefs"] = new JsonObject { ["ipodplayer.profile"] = Stored } }.ToJsonString();
            }
            else if (path.Contains("FavoriteItems/"))
            {
                if (NoWrites) return Say(HttpStatusCode.Forbidden);
                if (Older && path.Contains("/UserFavoriteItems/")) return Say(HttpStatusCode.NotFound);
                var id = path[(path.LastIndexOf('/') + 1)..]; Wrote.Add((r.Method == HttpMethod.Post ? "+" : "-") + int.Parse(id));
                if (r.Method == HttpMethod.Post) Hearts.Add(id); else Hearts.Remove(id); json = "{}";
            }
            else if (path.EndsWith("/Users/Me")) json = """{"Policy":{"IsAdministrator":false}}""";
            else if (q.Contains("Filters=IsFavorite"))
            {
                if (Answer == "fails") return Say(HttpStatusCode.Forbidden);
                var on = Hearts.Order().Select(h => (JsonNode)Song(int.Parse(h), true)).ToList();
                json = Answer switch
                {
                    "empty" => json, "odd" => "{}",
                    "part" => new JsonObject { ["Items"] = q.Contains("StartIndex=0") ? new JsonArray(on.Take(1).ToArray()) : new JsonArray(), ["TotalRecordCount"] = on.Count }.ToJsonString(),
                    _ => new JsonObject { ["Items"] = new JsonArray(on.ToArray()), ["TotalRecordCount"] = on.Count }.ToJsonString(),
                };
            }
            else if (path.EndsWith("/Items") && q.Contains("Ids="))
            {
                var ids = q.Split("Ids=")[1].Split('&')[0].Split(',');
                json = new JsonObject { ["Items"] = new JsonArray(ids.Where(i => Files.ContainsKey(int.Parse(i))).Select(i => (JsonNode)Song(int.Parse(i), Hearts.Contains(i))).ToArray()), ["TotalRecordCount"] = ids.Length }.ToJsonString();
            }
            else if (path.EndsWith("/Items") && q.Contains("IncludeItemTypes=Audio"))
                json = new JsonObject { ["Items"] = q.Contains("StartIndex=0") || !q.Contains("StartIndex") ? new JsonArray(Files.Keys.Select(i => (JsonNode)Song(i, false)).ToArray()) : new JsonArray(), ["TotalRecordCount"] = Files.Count }.ToJsonString();
            return Say(HttpStatusCode.OK, json);
        }
    }

    static JsonObject Fav(int n, long w) => new() { ["p"] = "/m/" + n, ["t"] = "Song " + n, ["a"] = "Artist", ["w"] = w };
    static async Task<(UserSession S, JellyfinClient Jf, Jelly At, List<JsonObject> Kept)> Web(int[] likes, int[] hearts, bool clean = true)
    {
        var at = new Jelly(); foreach (var h in hearts) at.Hearts.Add(Jelly.Id(h));
        var p = new JsonObject { ["v"] = 2, ["updated"] = 5, ["services"] = new JsonObject(), ["deleted"] = new JsonArray(), ["hidden"] = new JsonArray(), ["playlists"] = new JsonArray(), ["favorites"] = new JsonArray(likes.Select(n => (JsonNode)Fav(n, 100 + n)).ToArray()) };
        if (clean) p[CleanField] = 1; at.Stored = p.ToJsonString();
        var kept = new List<JsonObject>(); UserSession.HeartsAfterMs = 600_000; UserSession.HeartsBackup = (_, was) => kept.Add(was);
        var jf = new JellyfinClient(new HttpClient(at), "dev"); var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null);
        await s.LoadAsync(jf); return (s, jf, at, kept);
    }
    static Track Song(UserSession s, int n) => s.Library.All.Single(t => t.Title == "Song " + n);
    static int[] On(Jelly at) => at.Hearts.Select(int.Parse).Order().ToArray();
    static async Task Quiet(Func<Task> body) { var (b, m) = (UserSession.HeartsBackup, UserSession.HeartsAfterMs); try { await body(); } finally { UserSession.HeartsBackup = b; UserSession.HeartsAfterMs = m; } }

    [Fact]
    public Task An_account_joins_then_follows_both_ways() => Quiet(async () =>
    {
        var (s, jf, at, kept) = await Web([1, 2], [2, 3]);
        Assert.True(s.HeartsDue); Assert.True(await s.SyncHeartsAsync(jf));
        Assert.Equal([1, 2, 3], On(at)); Assert.Equal(["Song 2", "Song 1", "Song 3"], at.Likes); Assert.False(s.HeartsDue);
        Assert.Equal(2, kept.Single()["favorites"]!.AsArray().Count); Assert.Equal(2, kept.Single()["hearts"]!.AsArray().Count);
        // a like and an un-like here
        s.ToggleFavorite(Song(s, 4)); s.ToggleFavorite(Song(s, 1)); await s.SaveAsync(jf); Assert.True(s.HeartsDue); await s.SyncHeartsAsync(jf);
        Assert.Equal([2, 3, 4], On(at));
        // a heart and an un-heart there, told over the socket
        at.Hearts.Add(Jelly.Id(5)); at.Hearts.Remove(Jelly.Id(2));
        JsonNode Told(int n, bool on) => new JsonObject { ["UserDataList"] = new JsonArray(new JsonObject { ["ItemId"] = Jelly.Id(n), ["IsFavorite"] = on }) };
        Assert.False(s.HeartHeard(Told(3, true))); Assert.False(s.HeartHeard(Told(6, false))); Assert.False(s.HeartsDue);   // (only a play)
        Assert.True(s.HeartHeard(Told(5, true))); Assert.True(s.HeartsDue);
        Assert.True(await s.SyncHeartsAsync(jf));
        Assert.Equal(["Song 5", "Song 4", "Song 3"], at.Likes); Assert.True(s.IsFavorite(Song(s, 5))); Assert.False(s.IsFavorite(Song(s, 2)));
        Assert.Contains(at.Profile["favgone"]!.AsArray(), g => g!["t"]!.GetValue<string>() == "Song 2");   // (so the phone does not bring it back)
        // nothing changed: nothing written, on either side
        var (stored, wrote) = (at.Stored, at.Wrote.Count); Assert.False(await s.SyncHeartsAsync(jf)); Assert.Equal(stored, at.Stored); Assert.Equal(wrote, at.Wrote.Count); Assert.Single(kept);
    });

    [Fact]
    public Task A_swapped_or_missing_song_keeps_its_like_and_its_place() => Quiet(async () =>
    {
        var (s, jf, at, _) = await Web([1, 2, 3, 4], [1, 2, 3, 4]); await s.SyncHeartsAsync(jf); Assert.Equal(["Song 4", "Song 3", "Song 2", "Song 1"], at.Likes); at.Wrote.Clear();
        // song 2 is swapped for a better file, which is a new song to Jellyfin; the file of song 3 is gone
        at.Files.Remove(2); at.Files[12] = 2; at.Files.Remove(3); at.Hearts.Remove(Jelly.Id(2)); at.Hearts.Remove(Jelly.Id(3));
        async Task<UserSession> Open() { var n = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null); await n.LoadAsync(jf); await n.SyncHeartsAsync(jf); return n; }
        s = await Open();
        Assert.Equal(["Song 4", "Song 3", "Song 2", "Song 1"], at.Likes); Assert.Equal([1, 4, 12], On(at)); Assert.Equal(["+12"], at.Wrote); Assert.True(s.IsFavorite(Song(s, 2)));
        // song 3 comes back as another file: liked as before, in its old place, and its heart with it
        at.Files[13] = 3; s = await Open();
        Assert.Equal(["Song 4", "Song 3", "Song 2", "Song 1"], at.Likes); Assert.Equal([1, 4, 12, 13], On(at)); Assert.True(s.IsFavorite(Song(s, 3)));
    });

    [Theory, InlineData("empty"), InlineData("odd"), InlineData("part"), InlineData("fails")]
    public Task A_bad_answer_changes_nothing(string answer) => Quiet(async () =>
    {
        var (s, jf, at, _) = await Web([1, 2, 3], [1, 2, 3]); await s.SyncHeartsAsync(jf);
        var (likes, on) = (at.Likes, at.Profile[Field]!.ToJsonString()); at.Hearts.Remove(Jelly.Id(1)); at.Answer = answer; at.Wrote.Clear();
        if (answer == "empty") await s.SyncHeartsAsync(jf); else { await Assert.ThrowsAnyAsync<Exception>(() => s.SyncHeartsAsync(jf)); Assert.False(s.HeartsDue); }   // (tried again later, not at once)
        Assert.Equal(likes, at.Likes); Assert.Equal(on, at.Profile[Field]!.ToJsonString()); Assert.Empty(at.Wrote);
        at.Answer = "whole"; await s.SyncHeartsAsync(jf); Assert.DoesNotContain("Song 1", at.Likes);   // (told properly: it goes)
    });

    [Fact]
    public Task A_heart_that_could_not_be_written_goes_with_the_next_try() => Quiet(async () =>
    {
        var (s, jf, at, _) = await Web([1], [2]); at.NoWrites = true;
        await Assert.ThrowsAnyAsync<Exception>(() => s.SyncHeartsAsync(jf));
        Assert.Equal(["Song 1", "Song 2"], at.Likes); Assert.Equal([2], On(at));
        at.NoWrites = false; at.Older = true; await s.SyncHeartsAsync(jf); Assert.Equal([1, 2], On(at)); Assert.Equal(["Song 1", "Song 2"], at.Likes);
    });

    [Fact]
    public Task Without_a_backup_nothing_is_joined() => Quiet(async () =>
    {
        var (s, jf, at, _) = await Web([1], [2]); UserSession.HeartsBackup = (_, _) => throw new IOException("disk full");
        await Assert.ThrowsAsync<IOException>(() => s.SyncHeartsAsync(jf)); Assert.Equal([2], On(at)); Assert.Equal(["Song 1"], at.Likes);
    });

    [Fact]
    public Task Two_accounts_stay_apart_and_copied_likes_stay_out_of_Jellyfin() => Quiet(async () =>
    {
        var (a, jfA, atA, _) = await Web([1, 2], []); var (b, jfB, atB, _) = await Web([1, 2, 3], [3], clean: false);
        await a.SyncHeartsAsync(jfA); await b.SyncHeartsAsync(jfB);
        Assert.Equal([1, 2], On(atA)); Assert.Equal([3], On(atB)); Assert.Equal(3, atB.Likes.Length); Assert.Equal(2, atA.Likes.Length);
        // the clean-up took one out as copied: the other is the account's own, and goes
        var p = atB.Profile; p["favorites"] = new JsonArray(Fav(2, 102), Fav(3, 103)); p["favgone"] = new JsonArray(Fav(1, 900)); p[CleanField] = 900; p["updated"] = 900; atB.Stored = p.ToJsonString();
        await b.SyncHeartsAsync(jfB); Assert.Equal([2, 3], On(atB)); Assert.Equal(["Song 3", "Song 2"], atB.Likes);
    });
}
