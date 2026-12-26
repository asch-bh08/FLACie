using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>(26 Dec, 4i7) Asks somebody new to the DJ tried, that it got wrong: each one here did the wrong thing or nothing before. No model (it may be slow or away).</summary>
public class DjEverydayTests
{
    static DjAskEngine Engine() => new();
    static DjAskUnderstandTests.User User() => DjProbeTests.Library();
    static string Playing(DjAskUnderstandTests.User u) => u.Songs.First(t => t.Title == "Firestarter").Path;

    static async Task<DjAskAnswer> Ask(params string[] said)
    {
        var u = User(); var e = Engine(); DjAskAnswer a = DjAskAnswer.Said("");
        foreach (var s in said) a = await e.AnswerAsync(u, s, Playing(u), []);
        return a;
    }

    [Theory]
    [InlineData("play some music")]
    [InlineData("put some tunes on")]
    [InlineData("play a song")]
    [InlineData("i'm bored")]
    [InlineData("i'm going for a run")]
    [InlineData("we're having a party")]
    [InlineData("i'm driving")]
    [InlineData("play something harder")]
    [InlineData("play a banger")]
    [InlineData("play music for sleeping")]
    [InlineData("play some background music")]
    public async Task Plays_something_and_looks_for_no_song_called_that(string said)
    {
        var a = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.True(a.Paths!.Count > 1, said);
    }

    [Theory]
    [InlineData("play a song by adele", "Adele")]
    [InlineData("play all my adele", "Adele")]
    [InlineData("play something good by adele", "Adele")]
    [InlineData("play that corona song", "Corona")]
    [InlineData("play all the kendrick lamar songs", "Kendrick Lamar")]
    [InlineData("play play adele", "Adele")]
    [InlineData("okay play adele then", "Adele")]
    public async Task Plays_that_artist(string said, string artist)
    {
        var a = await Ask(said); var u = User();
        Assert.Equal(DjAskDo.Play, a.Do); Assert.All(a.Paths!, p => Assert.Equal(artist, u.Find(p)!.Artist));
    }

    [Fact] public async Task That_artists_song_by_name() => Assert.Contains("Breathe", (await Ask("play that prodigy song breathe")).Paths![0]);

    [Fact] public async Task The_latest_by_an_artist_is_the_newest() => Assert.Contains("N95", (await Ask("play the latest by kendrick lamar")).Paths![0]);

    [Fact]
    public async Task On_repeat_plays_the_song_and_repeats_it()
    {
        var a = await Ask("play sweater weather on repeat");
        Assert.Equal([DjAskDo.Play, DjAskDo.Repeat], a.AllSteps.Select(s => s.Do)); Assert.Equal("one", a.AllSteps[1].Title);
    }

    [Theory]
    [InlineData("play adele", "no the killers", "The Killers")]
    [InlineData("play adele", "actually kendrick lamar", "Kendrick Lamar")]
    [InlineData("play the killers", "play more", "The Killers")]
    [InlineData("play kendrick lamar", "play his best song", "Kendrick Lamar")]
    public async Task What_was_said_before_counts(string first, string then, string artist)
    {
        var a = await Ask(first, then); var u = User();
        Assert.Equal(DjAskDo.Play, a.Do); Assert.All(a.Paths!, p => Assert.Equal(artist, u.Find(p)!.Artist));
    }

    [Theory]
    [InlineData("play adele", "no adele")]
    [InlineData("play adele", "not her")]
    public async Task Ruled_out_is_kept_out(string first, string then)
    {
        var a = await Ask(first, then); var u = User();
        Assert.Equal(DjAskDo.Play, a.Do); Assert.DoesNotContain(a.Paths!, p => u.Find(p)!.Artist == "Adele");
    }

    [Fact] public async Task Less_sad_is_not_sad() => Assert.Contains("nothing sad", (await Ask("play something less sad")).Say);

    [Theory]
    [InlineData("what album is this", "Album")]
    [InlineData("what year is this from", "1996")]
    [InlineData("when did this come out", "1996")]
    [InlineData("how long is this song", "3 minutes 20")]
    [InlineData("hello", "What shall I play")]
    [InlineData("what can you do", "Ask me for")]
    [InlineData("cancel", "Anytime")]
    [InlineData("play the radio", "Which station")]
    public async Task Answers_at_once(string said, string has) { var a = await Ask(said); Assert.Contains(has, a.Say); Assert.NotEqual(DjAskDo.Play, a.Do); }

    [Fact]
    public async Task A_song_with_no_year_is_said_so_never_guessed()
    {
        var u = User(); u.Library = [.. u.Library.Select(t => t with { Year = 0 })];
        Assert.Equal("Its year isn't written down.", (await Engine().AnswerAsync(u, "what year is this from", Playing(u), [])).Say);
    }

    [Theory]
    [InlineData("turn it up to 80", "volume", "80")]
    [InlineData("turn it up to eleven", "volume", "100")]
    [InlineData("rewind", "skip", "-15")]
    [InlineData("fast forward", "skip", "30")]
    public void Controls(string said, string what, string arg) { var c = DjControls.Read(said); Assert.Equal((what, arg), (c?.What, c?.Arg)); }

    [Fact] public async Task Two_songs_are_skipped() => Assert.Equal([DjAskDo.Next, DjAskDo.Next], (await Ask("skip two songs")).AllSteps.Select(s => s.Do));
    [Fact] public async Task Never_again_is_a_thumbs_down() => Assert.Equal("ThumbsDown", (await Ask("never play this again")).Intent);
    [Fact] public async Task Quiet_and_play_does_both() => Assert.Equal([DjAskDo.DjOff, DjAskDo.Resume], (await Ask("shut up and play")).AllSteps.Select(s => s.Do));

    [Fact]
    public async Task A_yes_after_never_mind_deletes_nothing()
    {
        var u = User(); 
        var e = Engine(); DjAskAnswer a = DjAskAnswer.Said("");
        foreach (var s in new[] { "delete my driving playlist", "cancel", "yes" }) a = await e.AnswerAsync(u, s, Playing(u), []);
        Assert.DoesNotContain(a.AllSteps, s => s.Do == DjAskDo.Control); Assert.Contains(u.Playlists, p => p.Name == "Driving");
    }

    [Theory]
    [InlineData("cheer me up", "happy")]
    [InlineData("help me sleep", "chill")]
    [InlineData("i need energy", "energetic")]
    [InlineData("let's party", "party")]
    [InlineData("help me focus", "focus")]
    public async Task A_need_is_the_mood_it_means(string said, string mood) { var a = await Ask(said); Assert.Equal(DjAskDo.Play, a.Do); Assert.Contains(mood, a.Say); }

    [Theory]
    [InlineData("boring", DjAskDo.Next)]
    [InlineData("change the song", DjAskDo.Next)]
    [InlineData("turn the music off", DjAskDo.Pause)]
    [InlineData("stop talking between songs", DjAskDo.DjOff)]
    [InlineData("play a random song", DjAskDo.Play)]
    [InlineData("find adele", DjAskDo.Play)]
    [InlineData("play sweater weather from the start", DjAskDo.Play)]
    public async Task Other_words_for_the_same(string said, DjAskDo what) => Assert.Equal(what, (await Ask(said)).Do);

    [Theory]
    [InlineData("have i got sweater weather", "Yes, Sweater Weather")]
    [InlineData("do i have any adele", "Yes, 1 song by Adele.")]
    [InlineData("is adele in my library", "Yes, 1 song by Adele.")]
    [InlineData("have i got any coldplay", "can't see Coldplay")]
    [InlineData("what genre is this", "Electronic")]
    public async Task What_is_there_is_said_as_it_is(string said, string has) => Assert.Contains(has, (await Ask(said)).Say);

    [Theory]
    [InlineData("play adele or kendrick")]
    [InlineData("play kendrick lamar or adele")]
    public async Task One_of_two(string said)
    {
        var u = User(); var a = await Ask(said); Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Contains(Assert.Single(a.Paths!.Select(p => u.Find(p)!.Artist).Distinct()), new[] { "Adele", "Kendrick Lamar" });
    }

    [Theory]
    [InlineData("play humble then breathe then sweater weather")]
    [InlineData("play humble and then breathe and then sweater weather")]
    public async Task Three_songs_in_their_order(string said)
    {
        var u = User(); var a = await Ask(said); Assert.Equal(DjAskDo.Play, a.Do); Assert.False(a.Shuffle);
        var got = a.Paths!.Select(p => u.Find(p)!.Title.ToLowerInvariant().TrimEnd('.')).ToList(); Assert.Equal(["humble", "breathe", "sweater weather"], got.Take(3));
    }

    [Fact] public async Task A_first_name_as_it_sounds() => Assert.Contains("HUMBLE", string.Join(' ', (await Ask("play kendrik")).Paths!));
    [Fact]
    public async Task Two_artists_one_by_part_of_the_name()
    {
        var u = User(); Assert.Equal(["Adele", "Kendrick Lamar"], (await Ask("play adele and kendrick")).Paths!.Select(p => u.Find(p)!.Artist).Distinct().Order());
    }
}
