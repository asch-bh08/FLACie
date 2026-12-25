using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>4i7 (25 Dec): everyday asks that did something else than asked, found by talking to the DJ without its model. The phone's twins are in OfflineAskTest.kt.</summary>
public class DjFreshEyesTests
{
    static DjAskUnderstandTests.User Library() => DjProbeTests.Library();
    static async Task<(DjAskUnderstandTests.User U, DjAskAnswer A)> Ask(string said)
    {
        var u = Library(); return (u, await new DjAskEngine().AnswerAsync(u, said, u.Library[3].Path, []));
    }
    static List<Track> Songs(DjAskUnderstandTests.User u, DjAskAnswer a) => (a.Paths ?? []).Select(u.Find).OfType<Track>().ToList();

    [Theory]
    [InlineData("play anything but country", "Country")][InlineData("play something that isnt country", "Country")][InlineData("no rap please", "Hip-Hop")][InlineData("play something that isn't sad", "Ambient")]
    public async Task What_is_ruled_out_is_not_played(string said, string genre)
    {
        var (u, a) = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.True(a.Paths!.Count >= 10);
        if (said.Contains("sad")) Assert.Equal("No sad", a.Title); else Assert.DoesNotContain(Songs(u, a), t => t.Genre == genre);
    }

    [Theory]
    [InlineData("play that one from titanic")][InlineData("play the song from the film")][InlineData("play the one that goes i bless the rains")][InlineData("play track 3")][InlineData("play number 1")]
    [InlineData("play that again")][InlineData("play that last one again")][InlineData("play whatever")][InlineData("surprise me")][InlineData("play five songs")][InlineData("play songs from 2015")][InlineData("play the best of the prodigy")][InlineData("play adele and the killers")]
    public async Task Words_that_are_not_a_name_fetch_nothing(string said) => Assert.Empty((await Ask(said)).U.Fetched);

    [Theory]
    [InlineData("could you possibly play some adele please mate thank you", "Adele")][InlineData("no, play the killers", "The Killers")][InlineData("no i meant kendrick", "Kendrick Lamar")][InlineData("eh play the prodigy", "The Prodigy")]
    [InlineData("uh yeah so like play um adele or whatever", "Adele")][InlineData("bang on some adele", "Adele")][InlineData("stick some adele on", "Adele")][InlineData("play the best of the prodigy", "The Prodigy")][InlineData("play adele you know", "Adele")]
    public async Task The_artist_asked_for_plays(string said, string artist)
    {
        var (u, a) = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.All(Songs(u, a), t => Assert.Equal(artist, t.Artist));
    }

    [Theory]
    [InlineData("play mate")][InlineData("play bruv")]
    public void A_name_is_not_dropped_as_politeness(string said) => Assert.Equal(said, DjAskRules.Normalise(said));

    [Theory]
    [InlineData("turn it up and skip")][InlineData("skip and turn it up")]
    public async Task Two_buttons_in_one_breath_are_both_done(string said)
    {
        var (_, a) = await Ask(said);
        Assert.Contains(a.AllSteps, s => s.Do == DjAskDo.Next); Assert.Contains(a.AllSteps, s => s.Do == DjAskDo.VolumeUp);
    }

    [Fact]
    public async Task A_like_and_a_skip_are_both_done()
    {
        var (_, a) = await Ask("like this and skip");
        Assert.Contains(a.AllSteps, s => s.Do == DjAskDo.Favourite); Assert.Contains(a.AllSteps, s => s.Do == DjAskDo.Next);
    }

    [Fact]
    public async Task Adding_what_is_played_does_not_play_the_playlist_instead()
    {
        var (u, a) = await Ask("play the killers and add them to the gym mix");
        Assert.All(Songs(u, Assert.Single([a])), t => Assert.Equal("The Killers", t.Artist));
    }

    [Fact]
    public async Task A_new_playlist_is_called_what_was_said()
    {
        var (_, a) = await Ask("add this to a new playlist called summer");
        Assert.Equal("Summer", Assert.Single(a.AllSteps).Playlist);
    }

    [Theory]
    [InlineData("play the prodigy", "no not that one")][InlineData("play some kendrick", "not that one")]
    public async Task Not_that_one_after_an_artist_is_another_song(string first, string then)
    {
        var u = Library(); var dj = new DjAskEngine();
        var a = await dj.AnswerAsync(u, first, u.Library[3].Path, []);
        Assert.Equal(DjAskDo.Next, (await dj.AnswerAsync(u, then, a.Paths![0], [])).Do);
    }

    [Theory]
    [InlineData("go back", "previous", "")][InlineData("play that last one again", "previous", "")][InlineData("play that again", "seek", "0")][InlineData("sleep timer 30 minutes", "sleep", "30")]
    public void Controls_said_short(string said, string what, string arg)
    {
        var c = DjControls.Read(said); Assert.Equal(what, c?.What); Assert.Equal(arg, c?.Arg);
    }
}
