using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;
using Xunit.Abstractions;
using User = FLACie.Tests.DjAskUnderstandTests.User;

namespace FLACie.Tests;

/// <summary>
/// 4q8: requests as people say them (dj/requests.json: vague, long, several at once, follow-ups, corrections, slips), judged by what the player really ends up doing.
/// No network and no real model: a stand-in gives the replies written beside each request ("m"), and only when what is needed to understand it ("needs") was in what
/// the model is sent. So this proves the tools, the context handed along and the loop; it does not prove that a real model understands the words.
/// A turn without "m" is a plain command: the model must not be asked at all.
/// </summary>
public class DjSpokenRequestsTests(ITestOutputHelper output)
{
    static string FilePath([CallerFilePath] string at = "") => Path.Combine(Path.GetDirectoryName(at)!, "dj", "requests.json");
    static List<JsonObject> Cases() => JsonNode.Parse(File.ReadAllText(FilePath()))!.AsArray().Select(x => x!.AsObject()).ToList();

    static User Lib()
    {
        var u = new User { Fetch = w => Regex.IsMatch(w, "teardrop", RegexOptions.IgnoreCase) ? new("Massive Attack", "Teardrop") : null };
        void Album(string artist, string album, string genre, int year, params string[] titles)
        {
            for (var i = 0; i < titles.Length; i++) u.Library.Add(DjAskUnderstandTests.T(titles[i], artist) with { Album = album, Genre = genre, Year = year, TrackNo = i + 1 });
        }
        Album("Radiohead", "Pablo Honey", "Rock", 1993, "Creep"); Album("Radiohead", "OK Computer", "Rock", 1997, "Paranoid Android", "Karma Police", "No Surprises");
        Album("Avicii", "True", "EDM", 2011, "Levels", "Wake Me Up"); Album("Fleetwood Mac", "Rumours", "Rock", 1977, "Dreams", "The Chain");
        Album("Miles Davis", "Kind of Blue", "Jazz", 1959, "So What", "Blue in Green"); Album("Adele", "25", "Pop", 2015, "Hello", "Someone Like You");
        Album("Norah Jones", "Feels Like Home", "Vocal", 2004, "Sunrise", "Those Sweet Words"); Album("Daft Punk", "Discovery", "Electronic", 2001, "One More Time", "Digital Love");
        Album("Lady Gaga", "The Fame", "Pop", 2008, "Just Dance", "Poker Face", "LoveGame"); Album("Metallica", "Metallica", "Metal", 1991, "Enter Sandman");
        void List(string id, string name, params string[] titles) => u.Lists.Add(new(id, name, 1, null, [.. titles.Select(t => S(u, t)).Select(t => new PlaylistEntry(t.Path, t.Title, t.Artist))]));
        List("pl1", "Gym", "Levels"); List("pl2", "Dinner", "Sunrise", "Those Sweet Words"); List("pl3", "Road Trip", "Wake Me Up", "The Chain");
        u.Top = [S(u, "Karma Police"), S(u, "Levels"), S(u, "Dreams")];
        return u;
    }
    static Track S(User u, string title) => u.Library.First(t => t.Title == title);

    /// <summary>Gives the written replies, one a round, and only when the model was told what it needs.</summary>
    sealed class StandIn : IDjAskModel
    {
        public Queue<string> Replies = new(); public List<string> Needs = []; public int Calls; public List<string> Missing = [];
        public Task<string?> AskAsync(string system, string user, CancellationToken ct) => Task.FromResult<string?>(null);
        public Task<string?> DecideAsync(string system, string user, int maxTokens, CancellationToken ct)
        {
            Calls++;
            // the words of this very request are not context
            var told = user[..user.LastIndexOf("END OF DATA", StringComparison.Ordinal)]; var said = user[told.Length..];
            Missing.AddRange(Needs.Where(n => !(n.EndsWith("finished", StringComparison.Ordinal) ? said : told).Contains(n, StringComparison.OrdinalIgnoreCase)));
            return Task.FromResult(Missing.Count > 0 ? null : Replies.TryDequeue(out var r) ? r : "{}");
        }
    }

    /// <summary>A player as the web and the phone have it: what is on, what comes, the lists and hearts, and undo.</summary>
    sealed class Player(User u) : IDjAskPlayer
    {
        public Track? Now; public List<Track> Next = []; public bool Paused, Dj = true, Shuffled = true, Reshuffled; public double Vol = 50; public string From = "";
        public List<string> Did = [], Opened = [], Asked = [], Heard = [];
        readonly Stack<Action> undo = new();
        static List<Playlist> Copy(User u) => u.Lists.Select(p => p with { Entries = [.. p.Entries] }).ToList();

        public string State() => string.Join("\n", Now?.Path, string.Join(",", Next.Select(t => t.Path)), Paused, Dj, Shuffled, Vol, string.Join(",", u.Hearts.Select(t => t.Path)),
            string.Join(";", u.Lists.Select(p => p.Name + ":" + string.Join(",", p.Entries.Select(e => e.Path)))), string.Join(",", Did), string.Join(",", Opened), u.MadeStations.Count, u.Log.Count);

        public async Task RunAsync(DjAskAnswer a)
        {
            var (now, next, paused, dj, shuffled, vol, from) = (Now, Next.ToList(), Paused, Dj, Shuffled, Vol, From); var lists = Copy(u); var hearts = u.Hearts.ToList(); var was = State();
            var undoing = a.AllSteps.Any(s => s.Title == DjQueueWords.Undo);
            await DjAskRunner.RunAsync(this, a);
            if (!undoing && State() != was) undo.Push(() => { (Now, Next, Paused, Dj, Shuffled, Vol, From) = (now, next, paused, dj, shuffled, vol, from); u.Lists.Clear(); u.Lists.AddRange(lists); u.Hearts.Clear(); u.Hearts.AddRange(hearts); });
        }

        List<Track> Of(IEnumerable<string> paths) => paths.Select(u.Find).OfType<Track>().ToList();
        public Task PlayAsync(IReadOnlyList<string> paths, string title, bool shuffle) { var l = Of(paths); Now = l[0]; Next = l.Skip(1).ToList(); From = title; Paused = false; return Task.CompletedTask; }
        public Task UpNextAsync(IReadOnlyList<string> paths, bool replace) { Next = replace ? Of(paths) : [.. Of(paths), .. Next]; return Task.CompletedTask; }
        public Task NextAsync() { Now = Next.FirstOrDefault(); if (Next.Count > 0) Next.RemoveAt(0); return Task.CompletedTask; }
        public Task PauseAsync() { Paused = true; return Task.CompletedTask; }
        public Task ResumeAsync() { Paused = false; return Task.CompletedTask; }
        public Task NudgeVolumeAsync(double delta) { Vol = Math.Clamp(Vol + delta * 100, 0, 100); return Task.CompletedTask; }
        public Task SetDjAsync(bool on) { Dj = on; return Task.CompletedTask; }
        int At(string name) { var i = u.Lists.FindIndex(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase)); if (i < 0) { u.Lists.Add(new("pl" + (u.Lists.Count + 10), name, 1, null, [])); i = u.Lists.Count - 1; } return i; }
        public Task AddToPlaylistAsync(string playlist, IReadOnlyList<string> paths) { u.Lists[At(playlist)].Entries.AddRange(Of(paths).Select(t => new PlaylistEntry(t.Path, t.Title, t.Artist))); return Task.CompletedTask; }
        public Task RemoveFromPlaylistAsync(string playlist, IReadOnlyList<string> paths) { u.Lists[At(playlist)].Entries.RemoveAll(e => paths.Contains(e.Path)); return Task.CompletedTask; }
        public Task CreatePlaylistAsync(string name, IReadOnlyList<string> paths) => AddToPlaylistAsync(name, paths);
        public Task RenamePlaylistAsync(string playlist, string name) { var i = At(playlist); u.Lists[i] = u.Lists[i] with { Name = name }; return Task.CompletedTask; }
        public Task AskAsync(string question) { Asked.Add(question); return Task.CompletedTask; }
        public Task ShuffleAsync(bool on) { Shuffled = on; return Task.CompletedTask; }
        public Task ReshuffleAsync(bool fromStart) { Reshuffled = true; return Task.CompletedTask; }
        public Task FavouriteAsync(IReadOnlyList<string> paths, bool on) { foreach (var t in Of(paths)) { u.Hearts.Remove(t); if (on) u.Hearts.Add(t); } return Task.CompletedTask; }
        public Task StationAsync(string kind, string id) { Now = null; Next = []; From = kind + ":" + id; return Task.CompletedTask; }
        public Task RepeatAsync(string mode) { Did.Add("repeat:" + mode); return Task.CompletedTask; }
        public Task<string?> ControlAsync(string what, string arg)
        {
            string? say = null;
            switch (what)
            {
                case "volume": Vol = double.Parse(arg, System.Globalization.CultureInfo.InvariantCulture); break;
                case "clearqueue": Next = []; break;
                case "deleteplaylist": u.Lists.RemoveAll(p => p.Name == arg); break;
                case "whatsnext": say = Next.Count > 0 ? "Next is " + Next[0].Title : "Nothing's lined up."; break;
                case "open": Opened.Add(Uri.UnescapeDataString(arg)); break;
                case DjQueueWords.Remove: Next.RemoveAll(t => t.Path == arg); break;
                case DjQueueWords.Move:
                    if (DjQueueWords.ReadMove(arg) is { } m && Next.FindIndex(t => t.Path == m.Path) is >= 0 and var i)
                    { var t = Next[i]; Next.RemoveAt(i); Next.Insert(m.Place switch { "top" => 0, "up" => Math.Max(0, i - 1), "down" => Math.Min(Next.Count, i + 1), _ => Next.Count }, t); }
                    break;
                case DjQueueWords.Undo: if (undo.TryPop(out var back)) { back(); say = "It's how it was."; } else say = "There's nothing of mine to undo."; break;
                default: Did.Add(what + ":" + arg); break;
            }
            if (say is not null) Heard.Add(say);
            return Task.FromResult(say);
        }
    }

    /// <summary>What is wrong after a turn, or null.</summary>
    static string? Wrong(string want, User u, Player p, DjAskAnswer a, string before, Track? first, double vol, DjAskEngine e, DjContexts ctx, DateTime at, int fetched)
    {
        var say = string.Join(" ", p.Heard.Prepend(a.Say)); var eq = want.IndexOf('=');
        var key = eq < 0 ? want : want[..eq]; var arg = eq < 0 ? "" : want[(eq + 1)..];
        Playlist? L(string n) => u.Lists.FirstOrDefault(x => x.Name.Equals(n, StringComparison.OrdinalIgnoreCase));
        bool Liked(string t) => u.Hearts.Any(x => x.Title == t);
        var ok = key switch
        {
            "paused" => p.Paused, "playing" => !p.Paused && p.Now is not null, "now" => arg.Split('|').Contains(p.Now?.Title), "by" => p.Now?.Artist == arg, "genre" => p.Now?.Genre == arg,
            "notby" => p.Next.Append(p.Now).All(t => t?.Artist != arg), "notgenre" => p.Next.Append(p.Now).All(t => t?.Genre != arg), "from" => p.From == arg,
            "next" => arg.Split('|') is var n && p.Next.Take(n.Length).Select(t => t.Title).SequenceEqual(n), "coming" => p.Next.Any(t => t.Title == arg), "gone" => p.Next.Append(p.Now).All(t => t?.Title != arg),
            "next!" => p.Now is not null && p.Now == first, "vol>" => p.Vol > vol, "vol<" => p.Vol < vol, "vol" => Math.Abs(p.Vol - double.Parse(arg)) < 0.01,
            "did" => p.Did.Contains(arg), "didnt" => !p.Did.Contains(arg), "reshuffled" => p.Reshuffled, "unshuffled" => !p.Shuffled, "open" => p.Opened.Contains(arg),
            "liked" => Liked(arg), "unliked" => !Liked(arg), "haslist" => L(arg) is not null, "nolist" => L(arg) is null,
            "says" => Regex.IsMatch(say, arg), "silent" => !Regex.IsMatch(say, arg), "same" => p.State() == before, "ask" => p.Asked.Count > 0 || a.Intent == "Clarify", "dj" => !p.Dj,
            "wanted" => !ctx.For(u.Account).Unwanted(at).Contains(arg), "never" => u.Log.Any(x => x.Kind == ListenKind.ThumbDown && x.Title == arg),
            "rule" => e.ShuffleBook.For(u.Account).SpreadArtists, "norule" => !e.ShuffleBook.For(u.Account).SpreadArtists, "stations" => u.MadeStations.Count == int.Parse(arg),
            "fetched" => u.Fetched.Any(f => Regex.IsMatch(f, arg)), "nofetch" => u.Fetched.Count == fetched, "nowait" => a.Wait is null,
            _ when key.StartsWith("list:", StringComparison.Ordinal) => L(key[5..])?.Entries.Any(x => x.Title == arg[1..]) == (arg[0] == '+'),
            _ => throw new InvalidOperationException("what is " + want),
        };
        return ok ? null : $"{want} (said: {say} | on: {p.Now?.Title} | next: {string.Join(", ", p.Next.Take(4).Select(t => t.Title))})";
    }

    static async Task<string?> RunAsync(JsonObject c, bool tools, bool phone = false)
    {
        var u = Lib(); var at = new DateTime(2026, 6, 1, 12, 0, 0, DateTimeKind.Utc); var ctx = new DjContexts(); var model = new StandIn();
        var e = new DjAskEngine(tools ? model : null, ctx, () => at) { Mode = tools ? DjToolsMode.Tools : DjToolsMode.Off };
        var p = new Player(u) { Now = c["now"] is { } now ? S(u, (string)now!) : null, Next = (c["next"]?.AsArray() ?? []).Select(x => S(u, (string)x!)).ToList() };
        var recent = (c["before"]?.AsArray() ?? []).Select(x => S(u, (string)x!).Path).ToList();
        if ((string?)c["unwanted"] is { } no) ctx.For(u.Account).TurnedDown(no, at);
        var page = ((string?)c["page"])?.Split(':', 2) is [var kind, var name] ? "/" + kind + "/" + Uri.EscapeDataString(kind switch { "album" => u.Library.First(t => t.Album == name).AlbumKey, "playlist" => u.Lists.First(l => l.Name == name).Id, _ => name }) : "/";
        foreach (var t in c["turns"]!.AsArray().Select(x => x!.AsObject()))
        {
            var say = (string)t["say"]!; var plain = t["m"] is null;
            model.Calls = 0; model.Missing.Clear(); model.Needs = (t["needs"]?.AsArray() ?? []).Select(x => (string)x!).ToList(); model.Replies = new((t["m"]?.AsArray() ?? []).Select(x => x!.ToJsonString()));
            p.Heard.Clear(); p.Asked.Clear();
            var before = p.State(); var first = p.Next.FirstOrDefault(); var vol = p.Vol; var fetched = u.Fetched.Count;
            // each request comes alone, as it does over the wire: nothing of the last one is left in the flow
            // (a playlist by its name: its id is the phone's own; DjPages.pathOf)
            string? PhonePage() => page is { } g && g.StartsWith("/playlist/") && u.Playlists.FirstOrDefault(x => x.Id == Uri.UnescapeDataString(g[10..])) is { } pl ? "/playlist/" + Uri.EscapeDataString(pl.Name) : page;
            DjScene Scene()
            {
                if (!phone) return new(p.Next.Select(x => x.Path).ToList(), page, true, p.Paused);
                // as the phone sends it (DjAskAnswer.body): its queue by Jellyfin's ids, for its paths are its own
                var body = new JsonObject { ["text"] = say, ["queue"] = new JsonArray(p.Next.Select(x => (JsonNode)$"/Audio/{x.JellyfinId}/").ToArray()), ["page"] = PhonePage(), ["paused"] = p.Paused, ["hands"] = true };
                return DjAskEndpoints.SceneOf(body, q => DjAskEndpoints.Known(q, u.Find, id => u.Library.FirstOrDefault(x => x.JellyfinId == id)));
            }
            Task<DjAskAnswer> asked;
            using (ExecutionContext.SuppressFlow()) asked = Task.Run(() => e.AnswerAsync(u, say, p.Now?.Path, recent, default, (int?)c["hour"] ?? 12, Scene()));
            var a = await asked;
            await p.RunAsync(a);
            // the phone finds its own copy of a song by its title and artist: they have to be there
            if (phone && DjAskService.Json(a, u.Find)["steps"] is JsonArray steps && steps.OfType<JsonObject>().Any(x => (string?)x["title"] is DjQueueWords.Remove or DjQueueWords.Move && (string?)x["songs"]?[0]?["title"] is not { Length: > 0 }))
                return "the phone was not told which song";
            string At(string why) => $"\"{(say.Length > 60 ? say[..60] + "…" : say)}\": {why}";
            if (plain && model.Calls > 0) return At("a plain command waited for the model");
            if (tools && model.Missing.Count > 0) return At("the model was not told: " + string.Join(", ", model.Missing));
            foreach (var want in t["want"]!.AsArray().Select(x => (string)x!))
                if (Wrong(want, u, p, a, before, first, vol, e, ctx, at, fetched) is { } bad) return At(bad);
            if (DjToolPrompt.Claims(a.Say) && p.State() == before && p.Asked.Count == 0) return At("said it did something, and nothing changed: " + a.Say);
            at = at.AddSeconds(40);
        }
        return null;
    }

    [Fact]
    public async Task The_spoken_requests_do_what_was_meant()
    {
        var cases = Cases(); var table = new StringBuilder(); var bad = new List<string>(); var rules = new Dictionary<string, int>(); var tools = new Dictionary<string, int>();
        foreach (var c in cases)
        {
            var g = (string)c["group"]!; rules.TryAdd(g, 0); tools.TryAdd(g, 0);
            if (await RunAsync(c, false) is null) rules[g]++;
            if (await RunAsync(c, true) is { } why) bad.Add($"{c["id"]} {why}"); else tools[g]++;
            if (await RunAsync(c, true, phone: true) is { } onPhone) bad.Add($"{c["id"]} on the phone: {onPhone}");
        }
        table.AppendLine($"{"group",-16}{"asked",6}{"rules",7}{"tools",7}");
        foreach (var g in tools.Keys) table.AppendLine($"{g,-16}{cases.Count(c => (string)c["group"]! == g),6}{rules[g],7}{tools[g],7}");
        table.AppendLine($"{"all",-16}{cases.Count,6}{rules.Values.Sum(),7}{tools.Values.Sum(),7}");
        output.WriteLine(table.ToString());
        Assert.True(bad.Count == 0, table + string.Join("\n", bad));
    }
}
