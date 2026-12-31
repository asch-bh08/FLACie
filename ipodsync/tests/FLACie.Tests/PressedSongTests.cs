using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>30 Dec, 4z9 and 5a0: a song pressed in Up next or in a list plays now, the songs before it still come, and nothing but Next is a skip.</summary>
public class PressedSongTests : IDisposable
{
    sealed class Js : IJSRuntime
    {
        public ValueTask<T> InvokeAsync<T>(string identifier, object?[]? args) => ValueTask.FromResult(default(T)!);
        public ValueTask<T> InvokeAsync<T>(string identifier, CancellationToken cancellationToken, object?[]? args) => ValueTask.FromResult(default(T)!);
    }
    readonly List<ListenEvent> events = [];
    readonly UserSession me = new("local", null, null) { Id = "me" };
    public PressedSongTests() { RetroHost.Listen = (_, e) => events.Add(e); RetroHost.RecommendNext = null; }
    public void Dispose() => RetroHost.Listen = null;

    static Track T(int n, string genre = "") => new($"/m/{n}.flac", $"Song {n}", "A" + n, "Al " + n, "A" + n, n, 1, 100_000, 2000, null, 0, TrackSource.Jellyfin, $"/m/{n}.flac", n.ToString("x32")) { Genre = genre };
    static List<Track> Songs(int count, string genre = "") => Enumerable.Range(1, count).Select(n => T(n, genre)).ToList();
    PlayerState Player() { var p = new PlayerState(new Js()); p.SetPlanner(me, new NoPlanner()); return p; }
    sealed class NoPlanner : IAutoplayPlanner
    {
        public Task<List<CatalogSong>> RelatedAsync(Track seed, CancellationToken ct = default) => Task.FromResult(new List<CatalogSong>());
        public IReadOnlyList<CatalogSong> Fetching(UserSession s, IEnumerable<CatalogSong> suggested) => [];
        public void Prefetch(UserSession s, IEnumerable<CatalogSong> wanted, int max, Action onEach) { }
    }
    /// <summary>"played | on | to come", by number.</summary>
    static string Say(PlayerState p)
    {
        var o = p.PlayOrder.Select(i => p.Queue[i].Title[5..]).ToList(); var at = p.PlayOrder.ToList().IndexOf(p.Index);
        return string.Join(" ", o.Take(at)) + "|" + o[at] + "|" + string.Join(" ", o.Skip(at + 1));
    }
    static void Hear(PlayerState p, int secs) { for (var s = 1; s <= secs; s++) p.OnTime(s, 100); }

    [Fact] public async Task A_song_pressed_in_a_list_plays_first_and_the_ones_before_it_still_come()
    {
        var p = Player(); await p.Play(Songs(8), 4, "Pop");
        Assert.Equal("|5|1 2 3 4 6 7 8", Say(p));
        for (var i = 0; i < 7; i++) await p.OnEnded();
        Assert.Equal("5 1 2 3 4 6 7|8|", Say(p));   // every song once
    }

    [Fact] public async Task A_song_pressed_in_Up_next_leaves_the_others_to_come_and_only_what_played_under_played()
    {
        var p = Player(); await p.Play(Songs(8), 0, "Pop"); await p.OnEnded();
        Assert.Equal("1|2|3 4 5 6 7 8", Say(p));
        await p.SkipTo(p.Queue.FindIndex(t => t.Title == "Song 5"));
        Assert.Equal("1 2|5|3 4 6 7 8", Say(p));
        await p.SkipTo(p.Queue.FindIndex(t => t.Title == "Song 1"));   // one of the played ones: it is not there twice
        Assert.Equal("2 5|1|3 4 6 7 8", Say(p));
    }

    [Fact] public async Task Pressed_in_the_list_that_is_playing_what_has_played_does_not_come_again()
    {
        var p = Player(); var l = Songs(8); await p.Play(l, 0, "Pop", "pl"); await p.OnEnded();
        await p.Play(l, 5, "Pop", "pl");
        Assert.Equal("1 2|6|3 4 5 7 8", Say(p));
        await p.Play(l, 3, "Other", "pl2");   // another list: a new queue
        Assert.Equal("|4|1 2 3 5 6 7 8", Say(p));
        for (var i = 0; i < 7; i++) await p.OnEnded();
        await p.Play(l, 2, "Other", "pl2");   // the list had come to its end: it starts again from the song pressed
        Assert.Equal("|3|1 2 4 5 6 7 8", Say(p));
        await p.PlayInOrder(l, "Other", "pl2");   // and Play is Play
        Assert.Equal("|1|2 3 4 5 6 7 8", Say(p));
    }

    [Fact] public async Task On_shuffle_the_shuffled_order_stands()
    {
        var p = Player(); var l = Songs(12); await p.ShuffleAll(l, "Pop", "pl"); await p.OnEnded();
        var before = Say(p).Split('|'); var next = before[2].Split(' ');
        await p.SkipTo(p.Queue.FindIndex(t => t.Title == "Song " + next[4]));
        Assert.Equal($"{before[0]} {before[1]}|{next[4]}|{string.Join(" ", next.Where(x => x != next[4]))}", Say(p));
        var now = Say(p).Split('|'); var after = now[2].Split(' ');
        var pick = after.Last(x => x != "1");
        await p.Play(l, int.Parse(pick) - 1, "Pop", "pl");   // the same, pressed on the playlist's own page
        Assert.True(p.Shuffle);
        Assert.Equal($"{now[0]} {now[1]}|{pick}|{string.Join(" ", after.Where(x => x != pick))}", Say(p));
    }

    static int At(PlayerState p, int n) => p.Queue.FindIndex(t => t.Title == "Song " + n);

    [Fact] public async Task A_pressed_song_does_not_come_again_by_itself()
    {
        // 5a1: 1 to 10, 5 pressed, back to the start, at 2 on to 3, then 4, then 6
        var p = Player(); await p.Play(Songs(10), 0, "Pop");
        await p.SkipTo(At(p, 5)); await p.Prev();
        Assert.Equal("5|1|2 3 4 6 7 8 9 10", Say(p));
        await p.OnEnded(); await p.Next(); await p.OnEnded(); await p.OnEnded();
        Assert.Equal("5 1 2 3 4|6|7 8 9 10", Say(p));
        await p.SkipTo(At(p, 5));                             // pressed again it plays again
        Assert.Equal("1 2 3 4 6|5|7 8 9 10", Say(p));
        await p.SkipTo(At(p, 9)); await p.Prev(); await p.Prev();   // two pressed ones left with Previous
        Assert.Equal("5 9 1 2 3 4|6|7 8 10", Say(p));
        await p.Prev(); Assert.Equal("5 9 1 2 3|4|6 7 8 10", Say(p));   // one that came by itself still follows
        for (var i = 0; i < 4; i++) await p.OnEnded();
        p.CycleRepeat(); await p.OnEnded();                      // Repeat plays them all once more
        Assert.Equal("|5|9 1 2 3 4 6 7 8 10", Say(p));
    }

    [Fact]
    public async Task The_first_song_of_the_list_pressed_does_not_bring_back_what_was_heard()
    {
        var l = Songs(6); var p = Player();
        await p.Play(l, 2, "Pop"); Assert.Equal("|3|1 2 4 5 6", Say(p));
        await p.Play(l, 0, "Pop", pressed: true); Assert.Equal("3|1|2 4 5 6", Say(p));
        await p.Play(l, 3, "Pop"); Assert.Equal("3 1|4|2 5 6", Say(p));
        await p.Play(l, 0, "Pop", pressed: true); Assert.Equal("|1|2 3 4 5 6", Say(p));   // heard already and pressed again: the list from its start
    }

    [Fact] public async Task What_played_on_shuffle_does_not_come_again_when_it_is_turned_off()
    {
        var p = Player(); await p.Play(Songs(10), 0, "Pop"); p.ToggleShuffle();
        await p.SkipTo(At(p, 8)); await p.SkipTo(At(p, 5)); await p.SkipTo(At(p, 3)); p.ToggleShuffle();
        Assert.Equal("1 2 5 8|3|4 6 7 9 10", Say(p));
        // the songs before a pressed one still come after shuffle was on for a moment
        p = Player(); await p.Play(Songs(8), 0, "Pop"); await p.SkipTo(At(p, 5)); p.ToggleShuffle(); p.ToggleShuffle();
        Assert.Equal("1|5|2 3 4 6 7 8", Say(p));
        // and Previous on shuffle
        p.ToggleShuffle(); await p.Prev();
        Assert.StartsWith("5|1|", Say(p));
    }

    [Fact] public async Task The_last_song_still_to_come_pressed_in_its_list_does_not_bring_the_played_ones_back()
    {
        var p = Player(); var l = Songs(4); await p.Play(l, 0, "Pop", "pl");
        for (var i = 1; i < 4; i++) await p.Play(l, i, "Pop", "pl");
        Assert.Equal("1 2 3|4|", Say(p));
        await p.Play(l, 1, "Pop", "pl");                      // the list is over: a press begins it again
        Assert.Equal("|2|1 3 4", Say(p));
    }

    [Fact] public async Task Chapters_keep_their_places()
    {
        var p = Player(); await p.Play(Songs(4, "Audiobook"), 2, "Book");
        Assert.Equal("1 2|3|4", Say(p));
    }

    [Fact] public async Task Only_Next_is_a_skip()
    {
        var p = Player(); var l = Songs(8); await p.Play(l, 0, "Pop");
        Hear(p, 6); await p.SkipTo(4);                     // pressed in Up next
        Hear(p, 6); await p.Play(l, 6, "Pop");             // pressed in the list
        Hear(p, 6); await p.Play(Songs(3), 1, "Other");    // another list
        Hear(p, 2); await p.Prev();
        Assert.Empty(events);
        Hear(p, 6); await p.Next();
        Assert.True(PlayCounts.IsSkip(Assert.Single(events).Heard, 100)); events.Clear();
        Hear(p, 70); await p.SkipTo(p.UpNext(9).Last().Index);   // heard for the most part: a play, as ever
        Assert.True(PlayCounts.IsReal(Assert.Single(events).Heard, 100));
    }
}
