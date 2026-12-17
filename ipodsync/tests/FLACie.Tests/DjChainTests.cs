using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>Several things asked of the DJ in one go (owner, 16 Dec, queue 1r2): a source, what to leave out, then favourite, save, name, play, shuffle,
/// repeat. These sentences are the finish line; "every possible combination" is each of their parts working with the others.</summary>
public class DjChainTests
{
    static Track T(int i, string artist, int year, string genre) =>
        new($"/p/{i}", $"Song {i:00}", artist, artist + " LP", artist, 1, 1, 200_000, year, null, i, TrackSource.Jellyfin, JellyfinId: Guid.NewGuid().ToString("N"), Genre: genre);

    static DjAskUnderstandTests.User Person()
    {
        var u = new DjAskUnderstandTests.User();
        for (var i = 0; i < 24; i++) u.Library.Add(T(i, i % 3 == 0 ? "Queen" : i % 3 == 1 ? "Eminem" : "Corona", i % 2 == 0 ? 1985 : 2004, i % 3 == 1 ? "Hip-Hop" : "Rock"));
        u.Hearts.AddRange(u.Library.Take(4));
        u.Top.AddRange(u.Library.Take(12));
        u.Lists.Add(new Playlist("g", "Gym", 1, null, u.Library.Skip(10).Take(5).Select(t => new PlaylistEntry(t.Path, t.Title, t.Artist)).ToList()));
        return u;
    }

    static string Steps(DjAskAnswer a) => string.Join(" ", a.AllSteps.Select(s => s.Do + (s.Paths is { } p ? ":" + p.Count : "") + (s.Shuffle ? "+shuffle" : "") + (s.Do == DjAskDo.Repeat && s.Title is { } t ? ":" + t : "")));

    [Theory]
    // the owner's own sentence, as said
    [InlineData("make a que of my frequently played but not including my favs then fav them all unless I say un fav when that ones playing and then make a playlist and auto name it from the favs then play it shuffling repeating", "Favourite:8 CreatePlaylist:8 Play:8+shuffle Repeat:all")]
    [InlineData("play my most played but not my favourites and repeat it", "Play:8 Repeat:all")]
    [InlineData("shuffle my most played and repeat", "Play:12+shuffle Repeat:all")]
    [InlineData("make a playlist of my most played called Bangers and play it shuffled", "CreatePlaylist:12 Play:12+shuffle")]
    [InlineData("queue my favourites without Queen then save them as a playlist called No Queen", "CreatePlaylist:2 UpNext:2")]
    [InlineData("favourite my most played", "Favourite:12")]
    [InlineData("take my favourites, add my gym playlist, shuffle them and play on repeat", "Play:9+shuffle Repeat:all")]
    [InlineData("play my gym playlist except Eminem then turn it up", "Play:3 VolumeUp")]
    [InlineData("play 5 of my most played then fav them", "Favourite:5 Play:5")]
    [InlineData("make a playlist from my favourites and my most played without Corona and call it Best Two and play it", "CreatePlaylist:8 Play:8")]
    [InlineData("add my favourites to my gym playlist and play it shuffled", "AddToPlaylist:4 Play:9+shuffle")]
    [InlineData("play my most played, fav them all, and turn the dj off", "Favourite:12 Play:12 DjOff")]
    [InlineData("get my most played, leave out my favourites, make a playlist", "CreatePlaylist:8")]
    [InlineData("play songs by Queen and loop them", "Play:8 Repeat:all")]
    [InlineData("shuffle songs by Queen without my favourites and repeat", "Play:6+shuffle Repeat:all")]
    [InlineData("unfav my gym playlist", "Unfavourite:5")]
    [InlineData("play my favourites then repeat this one", "Play:4 Repeat:one")]
    [InlineData("make a playlist called Road Trip from my most played and put it on repeat", "CreatePlaylist:12 Play:12 Repeat:all")]
    [InlineData("play an hour of my most played and save it as a playlist", "CreatePlaylist:12 Play:12")]
    [InlineData("play ten minutes of my most played and fav them all", "Favourite:3 Play:3")]
    public async Task Each_part_is_done_in_order(string said, string steps) =>
        Assert.Equal(steps, Steps(await new DjAskEngine().AnswerAsync(Person(), said, null, [])));

    [Fact]
    public async Task The_answer_says_what_it_did_and_names_the_playlist_from_its_songs()
    {
        var u = Person();
        var a = await new DjAskEngine().AnswerAsync(u, "make a queue of my most played without Eminem and Corona, fav them all and make a playlist and auto name it, then play it", null, []);
        var name = a.Steps!.First(s => s.Do == DjAskDo.CreatePlaylist).Playlist!;
        Assert.Contains("Queen", name);
        Assert.Contains(name, a.Say);
        Assert.Contains("liked songs", a.Say);
        Assert.DoesNotContain("Frequently", name);
    }

    [Fact]
    public async Task A_name_already_taken_never_replaces_that_playlist()
    {
        var a = await new DjAskEngine().AnswerAsync(Person(), "make a playlist of my favourites called Gym and play it", null, []);
        Assert.DoesNotContain(a.AllSteps, s => s.Do == DjAskDo.CreatePlaylist && s.Playlist == "Gym");
    }

    [Fact]
    public async Task Unfav_while_one_plays_takes_that_song_out_of_the_favourites_and_out_of_the_playlist_just_made()
    {
        var u = Person(); var e = new DjAskEngine();
        var made = await e.AnswerAsync(u, "make a queue of my most played but not my favs then fav them all then make a playlist called Keepers then play it", null, []);
        Assert.Equal("Keepers", made.Steps!.First(s => s.Do == DjAskDo.CreatePlaylist).Playlist);
        var a = await e.AnswerAsync(u, "unfav", "/p/6", []);
        Assert.Equal([DjAskDo.Unfavourite, DjAskDo.RemoveFromPlaylist], a.AllSteps.Select(s => s.Do));
        Assert.All(a.AllSteps, s => Assert.Equal(["/p/6"], s.Paths));
        Assert.Equal("Keepers", a.AllSteps[1].Playlist);
        // another song: only the heart
        Assert.Equal([DjAskDo.Unfavourite], (await e.AnswerAsync(u, "un fav this one", "/p/0", [])).AllSteps.Select(s => s.Do));
        // "them" afterwards still means that set, without the one taken out
        Assert.Equal("Play:7+shuffle", Steps(await e.AnswerAsync(u, "play them again and shuffle them", null, [])));
    }

    [Theory]
    [InlineData("fav this", "Favourite:1")]
    [InlineData("add this to my favourites", "Favourite:1")]
    [InlineData("take this out of my favourites", "Unfavourite:1")]
    [InlineData("repeat this song", "Repeat:one")]
    [InlineData("stop repeating", "Repeat:off")]
    public async Task One_thing_about_the_song_playing(string said, string steps) =>
        Assert.Equal(steps, Steps(await new DjAskEngine().AnswerAsync(Person(), said, "/p/20", [])));

    [Theory]   // what the DJ already did well stays as it was
    [InlineData("play Song 05 and add it to gym")]
    [InlineData("play my favourites")]
    [InlineData("next")]
    [InlineData("make a playlist called gym")]
    [InlineData("shuffle again")]
    [InlineData("play songs like this one but faster")]
    [InlineData("play Rock and Roll")]
    [InlineData("what is this song")]
    public async Task Single_asks_are_left_to_the_rules_that_know_them(string said) => Assert.Null(await new DjAskEngine().ChainAsync(Person(), said, "/p/20", [], default));

    [Fact]
    public async Task A_part_it_does_not_understand_is_asked_about_before_anything_is_changed()
    {
        var a = await new DjAskEngine().AnswerAsync(Person(), "take my most played then flurble them into soup then fav them all", null, []);
        Assert.DoesNotContain(a.AllSteps, s => s.Do is DjAskDo.Favourite or DjAskDo.CreatePlaylist);
        Assert.Contains("flurble them into soup", a.Say);
    }

    [Theory]
    [InlineData("play my frequently played")]
    [InlineData("play my frequently played songs and repeat it")]
    public async Task Frequently_played_is_the_row_on_Home_not_the_all_time_count(string said)
    {
        var u = Person(); u.Often.AddRange(u.Library.Skip(20).Take(3));
        var a = await new DjAskEngine().AnswerAsync(u, said, null, []);
        Assert.Equal(u.Often.Select(t => t.Path), a.Paths);
    }

    [Fact]
    public async Task What_they_listened_to_yesterday_can_be_played_again()
    {
        var u = Person(); var now = new DateTime(2026, 12, 16, 12, 0, 0, DateTimeKind.Utc);
        void Heard(int song, double hoursAgo) => u.Log.Add(ListenEvent.Of(ListenKind.Play, u.Library[song], 200, 200) with { At = new DateTimeOffset(now.AddHours(-hoursAgo)).ToUnixTimeMilliseconds() });
        Heard(1, 2); Heard(2, 20); Heard(3, 22); Heard(4, 60);
        var e = new DjAskEngine(clock: () => now);
        Assert.Equal(["/p/2", "/p/3"], (await e.AnswerAsync(u, "play what i listened to yesterday", null, [])).Paths);
        Assert.Equal(["/p/1"], (await e.AnswerAsync(u, "shuffle the songs I played today", null, [])).Paths);
        Assert.Equal(["/p/1", "/p/2", "/p/3", "/p/4"], (await e.AnswerAsync(u, "play my listening history without Queen", null, [])).Paths!.Concat(["/p/3"]).Order());
    }

    [Fact]
    public async Task The_player_is_told_to_favourite_and_repeat()
    {
        var log = new List<string>();
        await DjAskRunner.RunAsync(new P(log), new DjAskAnswer(DjAskDo.None, "") { Steps = [new(DjAskDo.Favourite, ["/a"]), new(DjAskDo.Unfavourite, ["/b"]), new(DjAskDo.Repeat, Title: "one")] });
        Assert.Equal(["fav True /a", "fav False /b", "repeat one"], log);
    }

    sealed class P(List<string> log) : IDjAskPlayer
    {
        public Task PlayAsync(IReadOnlyList<string> paths, string title, bool shuffle) => Task.CompletedTask;
        public Task UpNextAsync(IReadOnlyList<string> paths, bool replace) => Task.CompletedTask;
        public Task NextAsync() => Task.CompletedTask;
        public Task PauseAsync() => Task.CompletedTask;
        public Task ResumeAsync() => Task.CompletedTask;
        public Task NudgeVolumeAsync(double delta) => Task.CompletedTask;
        public Task SetDjAsync(bool on) => Task.CompletedTask;
        public Task FavouriteAsync(IReadOnlyList<string> paths, bool on) { log.Add($"fav {on} {string.Join(",", paths)}"); return Task.CompletedTask; }
        public Task RepeatAsync(string mode) { log.Add("repeat " + mode); return Task.CompletedTask; }
    }
}
