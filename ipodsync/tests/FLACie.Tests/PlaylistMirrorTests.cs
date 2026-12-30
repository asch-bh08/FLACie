using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// The web carries the account's playlists to Jellyfin itself, no phone in between (2d1 and 1y5, 25 Dec): what one person shares the other sees, taken back it is gone, and
/// nobody else's playlist is ever written. The Jellyfin here answers as 10.9 and later do: a playlist has an owner it never names, and refuses anybody else's change.
/// </summary>
public class PlaylistMirrorTests
{
    /// <summary>Every test has a Jellyfin of its own with the same ids: who made "pl1" in the one before must not be known in the next (red or green by their order, 25 Dec).</summary>
    public PlaylistMirrorTests() => ListOwners.Shared = new();

    sealed class List { public string Id = "", Name = "", Owner = ""; public bool Open; public List<string> Shares = [], Ids = []; public DateTime Made; }

    sealed class Server : HttpMessageHandler
    {
        public readonly List<List> Lists = []; public readonly ConcurrentDictionary<string, string> Profiles = new(); public readonly List<string> Writes = [];
        public bool Down, Shut, Refuse; public Action? Listed, Making; int next;
        static HttpResponseMessage Say(HttpStatusCode c, string json = "") => new(c) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        public List Add(string owner, string name, bool open = false, string[]? shares = null, params string[] ids) { var l = new List { Id = "pl" + ++next, Name = name, Owner = owner, Open = open, Shares = [.. shares ?? []], Ids = [.. ids], Made = new DateTime(2026, 12, 25, 8, 0, 0, DateTimeKind.Utc).AddMilliseconds(next * 10) }; Lists.Add(l); return l; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var who = System.Text.RegularExpressions.Regex.Match(r.Headers.GetValues("Authorization").First(), "Token=\"tok-(\\w+)\"").Groups[1].Value;
            var path = r.RequestUri!.AbsolutePath; var q = r.RequestUri.Query; var body = r.Content is null ? null : await r.Content.ReadAsStringAsync(ct);
            lock (Lists)
            {
                if (path.Contains("/DisplayPreferences/"))
                {
                    if (Shut && r.Method == HttpMethod.Post) return Say(HttpStatusCode.BadRequest);
                    if (r.Method == HttpMethod.Post) { Profiles[who] = JsonNode.Parse(body!)!["CustomPrefs"]!["ipodplayer.profile"]!.GetValue<string>(); return Say(HttpStatusCode.NoContent); }
                    return Say(HttpStatusCode.OK, new JsonObject { ["CustomPrefs"] = new JsonObject { ["ipodplayer.profile"] = Profiles.GetValueOrDefault(who, "null") } }.ToJsonString());
                }
                bool Sees(List l) => l.Owner == who || l.Open || l.Shares.Contains(who);
                if (Down && path.Contains("/Playlists")) return Say(HttpStatusCode.BadRequest);
                if (Refuse && path.Contains("/Playlists") && r.Method == HttpMethod.Post) return Say(HttpStatusCode.Forbidden);
                if (path.EndsWith("/Items") && q.Contains("IncludeItemTypes=Playlist"))
                {
                    var now = Say(HttpStatusCode.OK, new JsonObject { ["Items"] = new JsonArray(Lists.Where(Sees).Select(l => (JsonNode)new JsonObject { ["Id"] = l.Id, ["Name"] = l.Name, ["MediaType"] = "Audio", ["DateCreated"] = l.Made.ToString("O") }).ToArray()) }.ToJsonString());
                    var then = Listed; Listed = null; then?.Invoke(); return now;
                }
                if (path.EndsWith("/Items") && q.Contains("IncludeItemTypes=Audio"))
                {
                    var songs = q.Contains("StartIndex=0") || !q.Contains("StartIndex") ? Enumerable.Range(1, 5).Select(i => (JsonNode)new JsonObject { ["Id"] = $"{i:d32}", ["Name"] = "Song " + i, ["AlbumArtist"] = "Artist", ["Album"] = "Album", ["MediaType"] = "Audio", ["RunTimeTicks"] = 2_000_000_000L }).ToArray() : [];
                    return Say(HttpStatusCode.OK, new JsonObject { ["Items"] = new JsonArray(songs), ["TotalRecordCount"] = 5 }.ToJsonString());
                }
                if (path.EndsWith("/Playlists") && r.Method == HttpMethod.Post)
                {
                    var b = JsonNode.Parse(body!)!; Writes.Add($"{who} makes {b["Name"]}");
                    var just = Making; Making = null; just?.Invoke();
                    var l = Add(who, b["Name"]!.GetValue<string>(), b["IsPublic"]!.GetValue<bool>(), b["Users"]!.AsArray().Select(u => u!["UserId"]!.GetValue<string>()).ToArray(), b["Ids"]!.AsArray().Select(i => i!.GetValue<string>()).ToArray());
                    return Say(HttpStatusCode.OK, $$"""{"Id":"{{l.Id}}"}""");
                }
                if (path.Contains("/Playlists/"))
                {
                    var parts = path.Split('/'); var l = Lists.FirstOrDefault(x => x.Id == parts[2] && Sees(x)); if (l is null) return Say(HttpStatusCode.NotFound);
                    if (r.Method == HttpMethod.Post)
                    {
                        Writes.Add($"{who} writes {l.Name}"); if (l.Owner != who) return Say(HttpStatusCode.Forbidden);
                        var b = JsonNode.Parse(body!)!;
                        if (b["Name"] is { } n) l.Name = n.GetValue<string>(); if (b["IsPublic"] is { } o) l.Open = o.GetValue<bool>();
                        if (b["Users"] is JsonArray us) l.Shares = us.Select(u => u!["UserId"]!.GetValue<string>()).ToList(); if (b["Ids"] is JsonArray ids) l.Ids = ids.Select(i => i!.GetValue<string>()).Distinct().ToList();
                        return Say(HttpStatusCode.NoContent);
                    }
                    if (parts.Length == 5) return l.Owner == who ? Say(HttpStatusCode.OK, """{"CanEdit":true}""") : l.Shares.Contains(who) ? Say(HttpStatusCode.OK, """{"CanEdit":false}""") : Say(HttpStatusCode.NotFound);
                    return Say(HttpStatusCode.OK, new JsonObject { ["OpenAccess"] = l.Open, ["Shares"] = new JsonArray(l.Shares.Select(s => (JsonNode)new JsonObject { ["UserId"] = s, ["CanEdit"] = false }).ToArray()), ["ItemIds"] = new JsonArray(l.Ids.Select(i => (JsonNode)i!).ToArray()) }.ToJsonString());
                }
                if (r.Method == HttpMethod.Delete && path.StartsWith("/Items/")) { var l = Lists.First(x => x.Id == path.Split('/')[2]); Writes.Add($"{who} deletes {l.Name}"); Lists.Remove(l); return Say(HttpStatusCode.NoContent); }
                return Say(HttpStatusCode.OK, path.EndsWith("/Users/Me") ? """{"Policy":{"IsAdministrator":true}}""" : """{"Items":[],"TotalRecordCount":0}""");
            }
        }
    }

    static string Song(int i) => $"http://jf.test/Audio/{i:d32}/stream?static=true";
    static JsonObject Entry(int i) => new() { ["p"] = Song(i), ["t"] = "Song " + i, ["a"] = "Artist" };
    static JsonObject Kept(string id, string name, string? jf, bool pub, params int[] songs) => new() { ["id"] = id, ["n"] = name, ["m"] = 50L, ["jf"] = jf, ["pub"] = pub, ["with"] = new JsonArray(), ["tracks"] = new JsonArray(songs.Select(i => (JsonNode)Entry(i)).ToArray()) };
    static string Account(params JsonObject[] lists) => new JsonObject { ["v"] = 2, ["updated"] = 5L, ["services"] = new JsonObject(), ["favorites"] = new JsonArray(), ["deleted"] = new JsonArray(), ["hidden"] = new JsonArray(), ["playlists"] = new JsonArray(lists) }.ToJsonString();

    static async Task<(UserSession S, JellyfinClient Jf)> In(Server at, string who)
    {
        var jf = new JellyfinClient(new HttpClient(at), "dev"); at.Profiles.TryAdd(who, Account());
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", who, who, "tok-" + who), null) { Id = who };
        await s.LoadAsync(jf); await s.LookAtListsAsync(jf);
        Assert.Equal(5, s.Library.Songs.Count); Assert.False(s.ListsBehind);
        return (s, jf);
    }
    static async Task<string[]> Sees(UserSession s, JellyfinClient jf) { await s.RefreshSharedAsync(jf); return PlaylistOwner.Groups(s.Playlists, s.SharedPlaylists).SharedToYou.Select(p => p.Name).ToArray(); }

    [Fact]
    public async Task Shared_on_the_web_the_other_sees_it_and_taken_back_it_is_gone()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad"); var (sam, sj) = await In(at, "sam"); var (eve, ej) = await In(at, "eve");
        var p = dad.CreatePlaylist("Road trip"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(2))!); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); await dad.SaveAsync(dj);
        Assert.Empty(await Sees(sam, sj));   // a new one is the person's own
        dad.SharePlaylist(p.Id, "sam", true);
        Assert.True(await dad.SaveSharedAsync(dj, p.Id));
        Assert.Equal(["Road trip"], await Sees(sam, sj)); Assert.Equal([Song(2), Song(1)], sam.SharedPlaylists.Single().Entries.Select(e => e.Path)); Assert.Empty(await Sees(eve, ej));
        // the account knows its Jellyfin copy, so the phone does not make a second one
        Assert.Equal(at.Lists.Single().Id, JsonNode.Parse(at.Profiles["dad"])!["playlists"]![0]!["jf"]!.GetValue<string>());
        dad.SharePlaylist(p.Id, "sam", false);
        Assert.True(await dad.SaveSharedAsync(dj, p.Id));
        Assert.Empty(await Sees(sam, sj)); Assert.Empty(sam.Playlists);
        Assert.All(at.Writes, w => Assert.StartsWith("dad ", w));
    }

    /// <summary>Background work waits for as long as anybody on the server is listening. Sharing did too, and kept every other save of the account waiting behind it (25 Dec).</summary>
    [Fact]
    public async Task Somebody_listening_holds_up_neither_sharing_nor_a_save()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad"); var (sam, sj) = await In(at, "sam"); var soon = TimeSpan.FromSeconds(5);
        dj.Gate.Streaming = sj.Gate.Streaming = () => true;
        // the phone put it in the account, and FLACie Web hears of it
        var p = dad.CreatePlaylist("Road trip"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); dad.SharePlaylist(p.Id, "sam", true);
        await dad.CarryListsAsync(dj).WaitAsync(soon);
        using (JellyfinGate.Use(GatePriority.Background)) await sam.RefreshSharedAsync(sj).WaitAsync(soon);   // (told from the other one's background work)
        Assert.Equal("Road trip", Assert.Single(sam.SharedPlaylists).Name);
        // a first look at everything, with one still to go, and a save beside it
        var q = dad.CreatePlaylist("Second"); dad.AddToPlaylist(q.Id, dad.Library.ByPath(Song(2))!); dad.SharePlaylist(q.Id, "sam", true);
        Task look; using (JellyfinGate.Use(GatePriority.Background)) look = dad.LookAtListsAsync(dj);
        await dad.SaveAsync(dj).WaitAsync(soon); await look.WaitAsync(soon);
        Assert.Equal(2, at.Lists.Count);
    }

    [Fact]
    public async Task Who_made_a_shared_one_is_named_to_those_who_see_it_and_nobody_is_made_up()   // 4k5
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad"); var (sam, sj) = await In(at, "sam");
        at.Add("aunt", "Never used FLACie", shares: ["sam"]);
        var p = dad.CreatePlaylist("Road trip"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); dad.SharePlaylist(p.Id, "sam", true); Assert.True(await dad.SaveSharedAsync(dj, p.Id));
        Assert.Equal(2, (await Sees(sam, sj)).Length);
        Assert.Equal("dad", sam.MadeBy(sam.SharedPlaylists.Single(x => x.Name == "Road trip"))); Assert.Null(sam.MadeBy(sam.SharedPlaylists.Single(x => x.Name == "Never used FLACie")));
        Assert.Null(dad.MadeBy(dad.Playlists.Single()));   // your own says nothing
        // open to everyone on the server: nobody gave it to you, so it is not "From" anybody (4y9)
        at.Lists.Single(l => l.Name == "Road trip").Open = true;
        await Sees(sam, sj); Assert.Null(sam.MadeBy(sam.SharedPlaylists.Single(x => x.Name == "Road trip")));
    }

    [Fact]
    public void Owners_are_known_after_a_restart_and_a_deleted_one_is_forgotten()   // 4k5
    {
        var f = Path.Combine(Path.GetTempPath(), "owners-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            JellyfinAccount dad = new("http://jf.test", "dad", "Dad", "t"), sam = new("http://jf.test/", "sam", "Sam", "t"), other = new("http://elsewhere.test", "sam", "Sam", "t");
            new ListOwners(f).Set(dad, ["AA-1", "b2"]);
            var again = new ListOwners(f); Assert.Equal("Dad", again.NameOf(sam, "aa1")); Assert.Null(again.NameOf(dad, "aa1")); Assert.Null(again.NameOf(other, "aa1"));
            again.Set(dad, ["b2"]); Assert.Null(new ListOwners(f).NameOf(sam, "aa1")); Assert.Equal("Dad", new ListOwners(f).NameOf(sam, "b2"));
            File.WriteAllText(f, "{ half"); Assert.Null(new ListOwners(f).NameOf(sam, "b2"));   // damaged: starts empty, nothing breaks
        }
        finally { File.Delete(f); File.Delete(f + ".damaged"); }
    }

    [Fact]
    public async Task Make_public_a_new_name_other_songs_and_deleting_go_along()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad"); var (eve, ej) = await In(at, "eve");
        var p = dad.CreatePlaylist("Gym"); dad.SetPlaylistPublic(p.Id, true); Assert.True(await dad.SaveSharedAsync(dj, p.Id));   // (still empty: it is there for everyone, and its songs follow)
        await eve.RefreshSharedAsync(ej); Assert.Equal("Gym", PlaylistOwner.Groups(eve.Playlists, eve.SharedPlaylists).Yours.Single().Name);
        dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(3))!); dad.RenamePlaylist(p.Id, "Gym two"); await dad.SaveAsync(dj); await dad.CarryListsAsync(dj);
        var l = at.Lists.Single(); Assert.Equal("Gym two", l.Name); Assert.Equal([$"{3:d32}"], l.Ids); Assert.True(l.Open);
        dad.DeletePlaylist(p.Id); await dad.SaveAsync(dj); await dad.CarryListsAsync(dj);
        Assert.Empty(at.Lists); await eve.RefreshSharedAsync(ej);   // (its answer is not asked: another look may have been first)
        Assert.Empty(eve.SharedPlaylists);
    }

    [Fact]
    public async Task Somebody_elses_is_never_written_even_when_the_account_holds_it()
    {
        var at = new Server(); var theirs = at.Add("eve", "Eve's mix", true, null, $"{1:d32}"); var named = at.Add("eve", "For dad", false, ["dad"], $"{4:d32}");
        // the phone keeps the ones it was shown in the account, under these ids
        at.Profiles["dad"] = Account(Kept("jf" + theirs.Id, "Eve's mix", theirs.Id, true, 1), Kept("jf" + named.Id, "For dad", named.Id, true, 4), Kept("mine", "Mine", null, false, 5));
        var (dad, dj) = await In(at, "dad");
        Assert.Equal(["Mine"], dad.Playlists.Select(p => p.Name)); Assert.Equal(["Eve's mix", "For dad"], dad.SharedPlaylists.Select(p => p.Name).Order());
        dad.RenamePlaylist("jf" + theirs.Id, "Stolen"); dad.SharePlaylist("jf" + named.Id, "sam", true); dad.DeletePlaylist("jf" + theirs.Id); await dad.SaveAsync(dj); await dad.CarryListsAsync(dj);
        Assert.All(at.Writes, w => Assert.DoesNotContain("Eve", w)); Assert.All(at.Writes, w => Assert.DoesNotContain("For dad", w));
        Assert.Equal("Eve's mix", theirs.Name); Assert.Equal(["dad"], named.Shares);
        // taken back: gone for dad too, not left behind as one of dad's own
        named.Shares.Clear(); Assert.Empty(await Sees(dad, dj)); Assert.Equal(["Mine"], dad.Playlists.Select(p => p.Name));
    }

    [Fact]
    public async Task A_copy_the_phone_made_is_taken_up_not_made_again()
    {
        var at = new Server(); at.Profiles["dad"] = Account(Kept("trip", "Trip", null, false, 1, 2)); at.Add("dad", "Trip", false, null, $"{1:d32}", $"{2:d32}");
        var (dad, _) = await In(at, "dad");
        Assert.Single(at.Lists); Assert.Equal(at.Lists[0].Id, dad.Playlists.Single().JellyfinId);
    }

    /// <summary>At the first sign-in the phone makes its copy just after the web has read Jellyfin's playlists: there were two of the same name, and the one that was shared was not the one the phone kept.</summary>
    [Fact]
    public async Task A_copy_the_phone_makes_while_the_web_looks_is_taken_up_too()
    {
        var at = new Server(); at.Profiles["dad"] = Account(Kept("trip", "Trip", null, false, 1, 2));
        at.Listed = () => at.Add("dad", "Trip", false, null, $"{1:d32}", $"{2:d32}");
        var (dad, _) = await In(at, "dad");
        Assert.Single(at.Lists); Assert.Equal(at.Lists[0].Id, dad.Playlists.Single().JellyfinId);
    }

    /// <summary>Both looked, both found none, both made one: the later one goes, whoever made it, and the older one gets what is in the account (25 Dec).</summary>
    [Fact]
    public async Task Two_copies_made_in_the_same_moment_end_as_one()
    {
        var at = new Server(); at.Profiles["dad"] = Account(Kept("trip", "Trip", null, true, 1, 2)); List? phones = null;
        at.Making = () => phones = at.Add("dad", "Trip", false, null, $"{1:d32}");
        var (dad, _) = await In(at, "dad");
        Assert.Same(phones, Assert.Single(at.Lists)); Assert.Equal(phones!.Id, dad.Playlists.Single().JellyfinId); Assert.Equal(2, phones.Ids.Count); Assert.True(phones.Open);
    }

    /// <summary>Another playlist that only has the same name is never taken for a copy, nor does one made later take ours away.</summary>
    [Fact]
    public async Task One_of_the_same_name_with_other_songs_stays_beside_it()
    {
        var at = new Server(); at.Profiles["dad"] = Account(Kept("trip", "Trip", null, false, 1, 2));
        at.Making = () => at.Add("dad", "Trip", false, null, $"{3:d32}");
        await In(at, "dad");
        Assert.Equal(2, at.Lists.Count); Assert.DoesNotContain(at.Writes, w => w.Contains("deletes"));
    }

    /// <summary>A refusal is not a server that is away: it is said as it is, not asked again every minute, and goes once Jellyfin takes the next change (25 Dec, 1y5).</summary>
    [Fact]
    public async Task What_Jellyfin_refuses_is_said_and_not_asked_again_by_itself()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad");
        var p = dad.CreatePlaylist("Refused"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); Assert.True(await dad.SaveSharedAsync(dj, p.Id));
        at.Refuse = true; dad.SharePlaylist(p.Id, "sam", true); Assert.False(await dad.SaveSharedAsync(dj, p.Id));
        Assert.True(dad.TurnedDown(p.Id)); Assert.False(dad.StillToGo(p.Id)); Assert.False(dad.ListsBehind);
        at.Refuse = false; dad.SetPlaylistPublic(p.Id, true); Assert.True(await dad.SaveSharedAsync(dj, p.Id)); Assert.False(dad.TurnedDown(p.Id)); Assert.Equal(["sam"], at.Lists.Single().Shares);
        // a new one that is refused says so too
        at.Refuse = true; var q = dad.CreatePlaylist("New"); dad.SetPlaylistPublic(q.Id, true); Assert.False(await dad.SaveSharedAsync(dj, q.Id)); Assert.True(dad.TurnedDown(q.Id));
    }

    [Fact]
    public async Task One_made_in_Jellyfin_shows_here_stays_private_and_follows_Jellyfin()
    {
        var at = new Server(); var l = at.Add("dad", "From Jellyfin", false, null, $"{1:d32}");
        var (dad, dj) = await In(at, "dad"); var p = dad.Playlists.Single();
        Assert.Equal("From Jellyfin", p.Name); Assert.False(p.Public);
        l.Ids.Add($"{2:d32}"); await dad.LookAtListsAsync(dj);
        Assert.Equal(2, dad.Playlists.Single().Entries.Count); Assert.Empty(at.Writes);
    }

    [Fact]
    public async Task Deleted_in_Jellyfin_stays_deleted_there_until_it_is_changed_here()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad");
        var p = dad.CreatePlaylist("Gone"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); Assert.True(await dad.SaveSharedAsync(dj, p.Id));
        at.Lists.Clear(); await dad.LookAtListsAsync(dj); await dad.LookAtListsAsync(dj);
        Assert.Empty(at.Lists); Assert.Single(dad.Playlists);
        dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(2))!); Assert.True(await dad.SaveSharedAsync(dj, p.Id));
        Assert.Equal(2, at.Lists.Single().Ids.Count);
    }

    [Fact]
    public async Task Jellyfin_away_says_so_and_it_goes_later_by_itself()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad");
        var p = dad.CreatePlaylist("Later"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); dad.SharePlaylist(p.Id, "sam", true);
        at.Down = true; Assert.False(await dad.SaveSharedAsync(dj, p.Id)); Assert.True(dad.ListsBehind); Assert.True(dad.CarryDue);
        at.Down = false; await dad.CarryAgainAsync(dj);
        Assert.Equal(["sam"], at.Lists.Single().Shares); Assert.False(dad.ListsBehind); Assert.True(await dad.SaveSharedAsync(dj, p.Id));
    }

    /// <summary>The Share sheet's words follow this: they come when a try failed and go, with the page drawn again, when a later one worked.</summary>
    [Fact]
    public async Task What_could_not_go_is_said_until_it_has_gone_and_no_longer()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad");
        var p = dad.CreatePlaylist("Said"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); Assert.True(await dad.SaveSharedAsync(dj, p.Id)); Assert.False(dad.StillToGo(p.Id));
        at.Down = true; dad.SharePlaylist(p.Id, "sam", true); Assert.False(await dad.SaveSharedAsync(dj, p.Id)); Assert.True(dad.StillToGo(p.Id));
        var drawn = 0; dad.Changed += () => drawn++;
        at.Down = false; await dad.CarryAgainAsync(dj); Assert.False(dad.StillToGo(p.Id)); Assert.True(drawn > 0);
        // the account itself could not be saved: that is a change nobody has either, and it is saved with the next try
        at.Shut = true; dad.SharePlaylist(p.Id, "sam", false); Assert.False(await dad.SaveSharedAsync(dj, p.Id)); Assert.True(dad.StillToGo(p.Id));
        at.Shut = false; await dad.CarryAgainAsync(dj); Assert.False(dad.StillToGo(p.Id));
        Assert.Empty(JsonNode.Parse(at.Profiles["dad"])!["playlists"]![0]!["with"]!.AsArray()); Assert.Empty(at.Lists.Single().Shares);
    }

    /// <summary>A moment's fault of a playlist that is there already was read as "an old Jellyfin": nothing was shared or deleted any more until the next start.</summary>
    [Fact]
    public async Task A_moments_fault_does_not_end_sharing()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad");
        var p = dad.CreatePlaylist("There"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); await dad.SaveAsync(dj); await dad.CarryListsAsync(dj); Assert.Single(at.Lists);
        at.Down = true; dad.SharePlaylist(p.Id, "sam", true); Assert.False(await dad.SaveSharedAsync(dj, p.Id)); Assert.True(dad.ListsBehind);
        at.Down = false; Assert.True(await dad.SaveSharedAsync(dj, p.Id)); Assert.Equal(["sam"], at.Lists.Single().Shares);
        dad.DeletePlaylist(p.Id); await dad.SaveAsync(dj); await dad.CarryListsAsync(dj); Assert.Empty(at.Lists);
    }

    /// <summary>Shared on the phone, which carries it itself: the web finds it right at its first look, and the other person's open page still has to hear of it (25 Dec, 2d1).</summary>
    [Fact]
    public async Task Shared_on_the_phone_a_moment_ago_the_others_are_told_and_an_old_one_is_no_news()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad"); var told = 0;
        var p = dad.CreatePlaylist("By phone"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); dad.SharePlaylist(p.Id, "sam", true); await dad.SaveSharedAsync(dj, p.Id);
        UserSession.ListsShared = (from, _) => { if (!ReferenceEquals(from, dad)) told++; };
        try
        {
            await In(at, "dad"); Assert.Equal(1, told);   // (a new session: its first look is in In)
            var old = JsonNode.Parse(at.Profiles["dad"])!; old["playlists"]![0]!["m"] = DateTimeOffset.UtcNow.AddHours(-1).ToUnixTimeMilliseconds(); at.Profiles["dad"] = old.ToJsonString();
            await In(at, "dad"); Assert.Equal(1, told);
        }
        finally { UserSession.ListsShared = null; }
    }

    /// <summary>A song only on the owner's own files does not reach the others: the Share sheet counts it (25 Dec, 1y5).</summary>
    [Fact]
    public async Task Songs_the_others_do_not_get_are_counted()
    {
        var at = new Server(); var l = Kept("p1", "Mixed", null, false, 1, 2);
        ((JsonArray)l["tracks"]!).Add(new JsonObject { ["p"] = "/music/own.flac", ["t"] = "Only here", ["a"] = "Nobody" }); at.Profiles["dad"] = Account(l);
        var (dad, _) = await In(at, "dad"); Assert.Equal(1, dad.NotOnJellyfin(dad.Playlists.Single(p => p.Id == "p1")));
    }

    [Fact]
    public async Task Those_it_is_about_are_told_and_only_when_something_changed()
    {
        var at = new Server(); var (dad, dj) = await In(at, "dad"); var told = new List<string>();
        UserSession.ListsShared = (from, who) => { if (ReferenceEquals(from, dad)) lock (told) told.Add(who is null ? "all" : string.Join(',', who)); };
        try
        {
            var p = dad.CreatePlaylist("Told"); dad.AddToPlaylist(p.Id, dad.Library.ByPath(Song(1))!); await dad.SaveSharedAsync(dj, p.Id); Assert.Empty(told);
            dad.SharePlaylist(p.Id, "sam", true); await dad.SaveSharedAsync(dj, p.Id); await dad.SaveSharedAsync(dj, p.Id);
            dad.SharePlaylist(p.Id, "sam", false); await dad.SaveSharedAsync(dj, p.Id);
            dad.SetPlaylistPublic(p.Id, true); await dad.SaveSharedAsync(dj, p.Id);
            Assert.Equal(["sam", "sam", "all"], told);
        }
        finally { UserSession.ListsShared = null; }
    }
}
