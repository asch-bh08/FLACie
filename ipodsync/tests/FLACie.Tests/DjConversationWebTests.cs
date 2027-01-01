using FLACie.Core;
using FLACie.Server;
using FLACie.Server.Alexa;
using FLACie.Server.Dj;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>F12 end to end on the web player: what is said goes through the DJ's request reader and the web runner, and the person's playlists change only
/// as the conversation says (are you sure / yes / no, make and rename, "not that one" across turns).</summary>
public class DjConversationWebTests
{
    sealed class Js : IJSRuntime
    {
        public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => ValueTask.FromResult(default(T)!);
        public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => ValueTask.FromResult(default(T)!);
    }

    /// <summary>The DJ's view of a real UserSession (its songs and playlists), as SessionAskUser gives it on the server.</summary>
    sealed class SessionUser(UserSession s) : IDjAskUser
    {
        public string Account => "u1";
        public bool Ready => true;
        public IReadOnlyList<Track> Songs => s.Extra.Values.OrderBy(t => t.Path).ToList();
        public IReadOnlyList<Playlist> Playlists => s.Playlists;
        public Track? Find(string path) => s.FindByPath(path);
        public Track? FindSong(string artist, string title) => Songs.FirstOrDefault(t => Matching.MatchKey(t) == Matching.MatchKey(title, artist));
        public IReadOnlyList<Track> Favourites => [];
        public IReadOnlyList<Track> MostPlayed(int take) => [];
        public bool Heard(Track t) => false;
        public IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> session, int n) => [];
        public Vibe? VibeOf(Track t) => null;
        public Task RateAsync(Track t, int stars) => Task.CompletedTask;
        public Task<AlexaRequested?> RequestDownloadAsync(string words, CancellationToken ct) => Task.FromResult<AlexaRequested?>(null);
        public int Popularity(Track t) => t.Artist == "Corona" ? 900 : 100;
    }

    static (PlayerState P, UserSession S) Rig()
    {
        var me = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null) { Id = "u1" };
        foreach (var t in new[] { DjAskUnderstandTests.T("Toxic", "Britney Spears"), DjAskUnderstandTests.T("Firework", "Katy Perry"), DjAskUnderstandTests.T("Roads", "Portishead"),
                     DjAskUnderstandTests.T("The Rhythm of the Night", "Corona"), DjAskUnderstandTests.T("Rhythm of the Night", "DeBarge") })
            me.Extra[t.Path] = t;
        var pop = me.CreatePlaylist("Pop");
        me.AddToPlaylist(pop.Id, me.Extra["/p/Britney Spears/Toxic"]); me.AddToPlaylist(pop.Id, me.Extra["/p/Katy Perry/Firework"]);
        var engine = new DjAskEngine();
        var user = new SessionUser(me);
        RetroHost.DjAsk = (s, text, current, recent, place, ct) => { LastPlace = place; return engine.AnswerAsync(user, text, current, recent, ct, place.Hour, place.Scene); };
        var p = new PlayerState(new Js());
        p.SetLibrary(() => new Library([.. me.Extra.Values]));
        p.SetPlanner(me, new PlayerDjLiveTests.NoPlanner());
        return (p, me);
    }

    static DjAskPlace? LastPlace;

    // ---- the DJ's tools on the web player, and "undo that" (4q8) ----

    /// <summary>The next ask is answered by these tools, as the model would choose them.</summary>
    static void Next(UserSession me, params (string Tool, string Args)[] tools) => RetroHost.DjAsk = async (s, text, current, recent, place, ct) =>
    {
        var e = new DjAskEngine(null); var run = new DjToolRun(new SessionUser(me), text, current, recent, place.Scene, 12, ct);
        foreach (var (tool, args) in tools) Assert.True((await e.UseAsync(run, tool, DjArgs.Of(System.Text.Json.Nodes.JsonNode.Parse(args)!.AsObject()))) is { Ok: true }, tool);
        return run.Answer()!;
    };
    static List<string> Coming(PlayerState p) => p.UpNext(50).Select(x => x.Track.Title).ToList();
    static Track S(UserSession s, string title) => s.Extra.Values.First(t => t.Title == title);

    [Fact]
    public async Task One_song_is_moved_and_one_taken_out_of_the_queue_and_undo_puts_both_back()
    {
        var (p, s) = Rig(); var undo = RetroHost.DjAsk;
        await p.Play([S(s, "Toxic"), S(s, "Firework"), S(s, "Roads"), S(s, "The Rhythm of the Night")], 0, "Mine");
        Next(s, ("queue_move", """{"what":"the rhythm of the night","place":"top"}"""), ("queue_remove", """{"what":"portishead"}"""));
        await p.AskDjAsync("the corona one next, and drop portishead");
        Assert.Equal(["The Rhythm of the Night", "Firework"], Coming(p));
        Assert.Equal("Toxic", p.Current!.Title);
        RetroHost.DjAsk = undo;
        var a = await p.AskDjAsync("no, undo that");
        Assert.Equal(["Firework", "Roads", "The Rhythm of the Night"], Coming(p));
        Assert.Equal("Mine", p.Context);
        Assert.Contains("how it was", a!.Say);
        Assert.Contains("nothing of mine", (await p.AskDjAsync("undo"))!.Say);
    }

    [Fact]
    public async Task Undo_after_play_goes_back_to_the_queue_and_leaves_what_was_changed_by_hand()
    {
        var (p, s) = Rig(); var undo = RetroHost.DjAsk;
        await p.Play([S(s, "Toxic"), S(s, "Firework")], 1, "Mine");
        Next(s, ("play", """{"what":"roads","kind":"song"}"""), ("like", "{}"));
        await p.AskDjAsync("play roads and like it");
        Assert.Equal("Roads", p.Current!.Title); Assert.True(s.IsFavorite(S(s, "Roads")));
        await p.SetVolumeAsync(0);
        RetroHost.DjAsk = undo; var loud = p.Volume;
        await p.AskDjAsync("undo that");
        Assert.Equal("Firework", p.Current!.Title); Assert.False(s.IsFavorite(S(s, "Roads")));
        Assert.Equal(loud, p.Volume);
    }

    [Fact]
    public async Task Undo_brings_a_deleted_playlist_back_and_never_overwrites_one_changed_since()
    {
        var (p, s) = Rig(); var usual = RetroHost.DjAsk;
        await p.AskDjAsync("delete my pop playlist"); await p.AskDjAsync("yes");
        Assert.DoesNotContain(s.Playlists, x => x.Name == "Pop");
        await p.AskDjAsync("put it back");
        Assert.Equal(["Toxic", "Firework"], Pop(s));
        Next(s, ("playlist_add", """{"what":"roads","playlist":"pop"}"""));
        await p.AskDjAsync("roads in pop"); Assert.Equal(3, Pop(s).Count);
        s.AddToPlaylist(s.Playlists.First(x => x.Name == "Pop").Id, S(s, "The Rhythm of the Night"));
        RetroHost.DjAsk = usual;
        Assert.Contains("changed since", (await p.AskDjAsync("undo"))!.Say);
        Assert.Equal(4, Pop(s).Count);
    }

    [Fact]
    public async Task The_player_sends_what_is_coming_up_and_the_page()
    {
        var (p, s) = Rig(); p.PageNow = () => "/playlist/abc?from=x";
        await p.Play([S(s, "Toxic"), S(s, "Firework"), S(s, "Roads")], 0, "Mine");
        await p.AskDjAsync("whats this");
        Assert.Equal(["/p/Katy Perry/Firework", "/p/Portishead/Roads"], LastPlace!.Scene!.UpNext!);
        Assert.Equal("/playlist/abc", LastPlace.Scene.Page); Assert.True(LastPlace.Scene.Hands);
    }

    static List<string> Pop(UserSession s) => s.Playlists.First(x => x.Name == "Pop").Entries.Select(e => e.Title).ToList();

    [Fact]
    public async Task Remove_asks_first_yes_removes_and_no_keeps()
    {
        var (p, s) = Rig();
        await p.Play([s.Extra["/p/Britney Spears/Toxic"]], 0, "Pop");
        var q = await p.AskDjAsync("remove this from the playlist");
        Assert.Contains("sure", q!.Say);
        Assert.Equal(DjTurn.ListenAgain, DjConversation.After(q, 1));
        Assert.True(DjConversation.AskedBack(q));
        Assert.Equal(["Toxic", "Firework"], Pop(s));
        await p.AskDjAsync("no");
        Assert.Equal(["Toxic", "Firework"], Pop(s));
        await p.AskDjAsync("remove this from my pop playlist");
        await p.AskDjAsync("yes");
        Assert.Equal(["Firework"], Pop(s));
    }

    [Fact]
    public async Task Make_a_playlist_names_it_then_call_it_renames_it()
    {
        var (p, s) = Rig();
        var a = await p.AskDjAsync("make a backroads playlist");
        Assert.True(DjConversation.AskedBack(a!));
        var made = Assert.Single(s.Playlists, x => x.Name == "Backroads");
        Assert.NotEmpty(made.Entries);
        Assert.NotNull(p.Current);   // and it plays
        await p.AskDjAsync("call it Country Roads");
        Assert.DoesNotContain(s.Playlists, x => x.Name == "Backroads");
        Assert.Equal(made.Entries.Count, Assert.Single(s.Playlists, x => x.Name == "Country Roads").Entries.Count);
    }

    [Fact]
    public async Task Not_that_one_across_turns_plays_the_other_version()
    {
        var (p, _) = Rig();
        await p.AskDjAsync("play rhythm of the night");
        Assert.Equal("Corona", p.Current!.Artist);
        await p.AskDjAsync("not that one");
        Assert.Equal("DeBarge", p.Current!.Artist);
    }

    // ---- B13 (owner, 25 Nov: "…"): the same engine, the same multi-step answers and follow-ups ----

    [Fact]
    public async Task The_web_asks_with_the_listeners_hour_and_its_surface_as_the_phone_does()
    {
        var (p, _) = Rig();
        await p.AskDjAsync("what's this");
        Assert.NotNull(LastPlace);
        Assert.Equal(DjSwitches.LocalTime(DateTime.UtcNow, null).Hour, LastPlace!.Hour);
        Assert.Equal(DjSurface.Web, LastPlace.Surface);
    }

    [Fact]
    public async Task Play_this_then_that_on_the_web_plays_the_first_and_the_second_is_next()
    {
        var (p, _) = Rig();
        await p.AskDjAsync("play toxic then firework");
        Assert.Equal("Toxic", p.Current!.Title);
        Assert.Equal("Firework", p.Queue[p.Index + 1].Title);
    }

    [Fact]
    public async Task Which_playlist_then_the_second_one_on_the_web()
    {
        var (p, s) = Rig();
        s.CreatePlaylist("Chill");
        await p.Play([s.Extra["/p/Portishead/Roads"]], 0, "x");
        var q = await p.AskDjAsync("add this to a playlist");
        Assert.True(DjConversation.AskedBack(q!));
        // the playlists as the DJ offered them ("Pop or Chill?"): the second of those
        var offered = q!.Say[(q.Say.IndexOf('?') + 1)..].Trim().TrimEnd('?').Split([", ", " or "], StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(2, offered.Length);
        await p.AskDjAsync("the second one");
        Assert.Contains("Roads", s.Playlists.First(x => x.Name == offered[1]).Entries.Select(e => e.Title));
        Assert.DoesNotContain("Roads", s.Playlists.First(x => x.Name == offered[0]).Entries.Select(e => e.Title));
    }

    [Fact]
    public async Task Moods_on_the_web_are_moods()
    {
        var (p, _) = Rig();
        var a = await p.AskDjAsync("play late night music");
        Assert.Equal("Mood", a!.Intent);
    }

    [Fact]
    public async Task The_web_runner_runs_every_step_kind()
    {
        var (p, s) = Rig();
        var toxic = "/p/Britney Spears/Toxic"; var roads = "/p/Portishead/Roads";
        var answer = new DjAskAnswer(DjAskDo.None, "")
        {
            Steps = [new(DjAskDo.Play, [toxic, roads], "Mix"), new(DjAskDo.UpNext, ["/p/Katy Perry/Firework"]), DjAskStep.AddTo("Pop", [roads]),
                DjAskStep.RemoveFrom("Pop", [toxic]), DjAskStep.Create("Trip", [roads, toxic]), new(DjAskDo.RenamePlaylist, Title: "Road Trip", Playlist: "Trip"),
                new(DjAskDo.VolumeDown), new(DjAskDo.Next), new(DjAskDo.Pause), new(DjAskDo.Resume), new(DjAskDo.Shuffle, Shuffle: true), DjAskStep.Question("Anything else?")],
        };
        RetroHost.DjAsk = (_, _, _, _, _, _) => Task.FromResult(answer);
        await p.AskDjAsync("do it all");
        Assert.Equal(["Firework", "Roads"], Pop(s));
        Assert.Equal(["Roads", "Toxic"], Assert.Single(s.Playlists, x => x.Name == "Road Trip").Entries.Select(e => e.Title));
        Assert.True(p.Shuffle);
        Assert.True(p.Volume < 1);
        Assert.Equal("Firework", p.Current!.Title);   // Up next, then Next (shuffle after it leaves the current song alone)
        Assert.True(DjConversation.AskedBack(answer));
    }

    // ---- 4i7: late answers, songs that land later, one voice at a time ----

    static async Task Until(Func<bool> ok) { for (var i = 0; i < 200 && !ok(); i++) await Task.Delay(10); Assert.True(ok()); }

    [Fact]
    public async Task An_answer_that_comes_late_or_after_something_else_was_started_is_not_carried_out()
    {
        var (p, s) = Rig(); long at = 0; p.AskGate = new(() => at);
        var toxic = s.Extra["/p/Britney Spears/Toxic"]; var roads = s.Extra["/p/Portishead/Roads"];
        TaskCompletionSource<DjAskAnswer> answer = new();
        RetroHost.DjAsk = (_, _, _, _, _, _) => answer.Task;
        await p.Play([toxic], 0);
        // started something else meanwhile
        var asking = p.AskDjAsync("play firework"); await p.Play([roads], 0);
        answer.SetResult(new(DjAskDo.Play, "Firework.", ["/p/Katy Perry/Firework"], "Firework"));
        Assert.Null(await asking); Assert.Equal("Roads", p.Current!.Title);
        // too late
        answer = new(); asking = p.AskDjAsync("play firework"); at += DjAskGate.StaleMs + 1;
        answer.SetResult(new(DjAskDo.Play, "Firework.", ["/p/Katy Perry/Firework"], "Firework"));
        Assert.Null(await asking); Assert.Equal("Roads", p.Current!.Title);
        // in time
        answer = new(); asking = p.AskDjAsync("play firework"); answer.SetResult(new(DjAskDo.Play, "Firework.", ["/p/Katy Perry/Firework"], "Firework"));
        Assert.NotNull(await asking); Assert.Equal("Firework", p.Current!.Title);
    }

    [Theory]
    [InlineData(20_000, false, "Firework", 0)]       // soon: played
    [InlineData(120_000, false, "Toxic", 1)]         // later: up next
    [InlineData(20_000, true, "Roads", 0)]           // something else was started: left alone
    public async Task A_fetched_song_plays_only_when_it_lands_soon(int after, bool startedOther, string playing, int upNext)
    {
        var (p, s) = Rig(); long at = 0; p.AskGate = new(() => at);
        var step = new TaskCompletionSource(); var said = new List<string>(); p.DjAskSaid += said.Add;
        p.DjWait = (_, _) => step.Task;
        RetroHost.DjLanded = (_, _, _) => "/p/Katy Perry/Firework";
        RetroHost.DjAsk = (_, _, _, _, _, _) => Task.FromResult(new DjAskAnswer(DjAskDo.None, "Getting it.", Wait: new("Katy Perry", "Firework")));
        await p.Play([s.Extra["/p/Britney Spears/Toxic"]], 0);
        await p.AskDjAsync("play firework");
        if (startedOther) await p.Play([s.Extra["/p/Portishead/Roads"]], 0);
        at += after; step.SetResult();
        await Until(() => p.DjState != DjBarState.Downloading);
        Assert.Equal(playing, p.Current!.Title); Assert.Equal(upNext, p.Queue.Count - 1 - p.Index);
        if (upNext == 1) Assert.Equal("Firework", p.Queue[p.Index + 1].Title);
        Assert.Equal(startedOther ? 0 : 1, said.Count);
    }

    [Fact]
    public async Task A_fetched_song_still_goes_into_the_playlist_it_was_asked_for()
    {
        var (p, s) = Rig(); var step = new TaskCompletionSource(); p.DjWait = (_, _) => step.Task;
        RetroHost.DjLanded = (_, _, _) => "/p/Portishead/Roads";
        RetroHost.DjAsk = (_, _, _, _, _, _) => Task.FromResult(new DjAskAnswer(DjAskDo.None, "Getting it.", Wait: new("Portishead", "Roads", "Pop")));
        await p.AskDjAsync("add roads to pop"); await p.Play([s.Extra["/p/Britney Spears/Toxic"]], 0);
        step.SetResult(); await Until(() => p.DjState != DjBarState.Downloading);
        Assert.Contains("Roads", Pop(s)); Assert.Equal("Toxic", p.Current!.Title);
    }
}
