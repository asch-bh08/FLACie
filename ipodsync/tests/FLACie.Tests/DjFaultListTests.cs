using FLACie.Core;
using FLACie.Server.Alexa;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// 4i7 (24 Dec): the 22 points the DJ is held to, by neutral names, and where each is proved. The phone's twins are in DjFaultListTest.kt.
/// Understanding: 1 misheard names, 2 moods and feelings, 3 follow-ups, 4 clipped speech, 5 everyday controls (DjProbeTests, here).
/// Sound and queue: 6 the right song and version (DjPickTests, DjVersionTests, here), 7 no silence after an ask (here), 8 no late voice (DjConversationWebTests, PlayerDjTests),
/// 9 one voice at a time (PlayerDjTests), 10 smooth volume (DjVoiceVolumeTests, DjSoundsTests), 11 the queue in the order asked for (DjChainTests, here).
/// Script: 12 names said right (DjNamesSaidTests), 13 no line twice (DjPlannerTests, DjServiceTests), 14 facts only (DjWriterTests), 15 the mood words fit the song
/// (DjPlannerTests), 16 the time of day (DjPlannerTests, DjSwitches).
/// Actions: 17 only songs that exist (here), 18 playlist names (here), 19 a like never undoes one (here), 20 full mixes, 21 varied mixes (here), 22 never hangs (here).
/// </summary>
public class DjFaultListTests
{
    static DjAskUnderstandTests.User Library() => DjProbeTests.Library();
    static async Task<(DjAskUnderstandTests.User U, DjAskAnswer A)> Ask(string said, Action<DjAskUnderstandTests.User>? with = null)
    {
        var u = Library(); with?.Invoke(u);
        return (u, await new DjAskEngine().AnswerAsync(u, said, u.Library[3].Path, []));
    }
    static List<Track> Songs(DjAskUnderstandTests.User u, DjAskAnswer a) => a.AllSteps.SelectMany(s => s.Paths ?? []).Select(u.Find).OfType<Track>().ToList();
    static Playlist List(string name, params Track[] songs) => new("x-" + name, name, 1, null, [.. songs.Select(t => new PlaylistEntry(t.Path, t.Title, t.Artist))]);

    // 1: a letter or two out, or the same by ear, is the name; anything further off is another name
    [Theory]
    [InlineData("play the prodgy", "The Prodigy")][InlineData("play kendrik lamar", "Kendrick Lamar")][InlineData("play bilie eilish", "Billie Eilish")][InlineData("play the neighborhood", "The Neighbourhood")]
    public async Task A_name_a_letter_or_two_out_is_still_the_name(string said, string artist)
    {
        var (u, a) = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.Equal(artist, Songs(u, a)[0].Artist); Assert.Empty(u.Fetched);
    }

    // 2
    [Theory]
    [InlineData("play some rap", "Hip-Hop")][InlineData("play some hip hop", "Rap")][InlineData("play rap music", "Hip-Hop")]
    public async Task Rap_and_hip_hop_are_the_same_shelf(string said, string tag)
    {
        var (u, a) = await Ask(said, x => { for (var i = 0; i < x.Library.Count; i++) if (x.Library[i].Genre == "Hip-Hop") x.Library[i] = x.Library[i] with { Genre = tag }; });
        Assert.True(Songs(u, a).Count >= 10); Assert.All(Songs(u, a), t => Assert.Equal(tag, t.Genre));
    }

    // 2: the feeling alone, and two kinds of music mixed
    [Theory]
    [InlineData("chill", "Chill")][InlineData("party", "Party")][InlineData("make me a mix of country and dance", "Country and dance")][InlineData("play a mix of pop and rap", "Pop and rap")]
    public async Task A_feeling_said_alone_or_a_mix_of_two_kinds_plays(string said, string title)
    {
        var (u, a) = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.Equal(title, a.Title); Assert.True(a.Paths!.Count >= 10); Assert.Empty(u.Fetched);
        if (title.Contains(" and ")) Assert.True(Songs(u, a).Select(t => t.Genre).Distinct().Count() >= 2);
    }

    // 5
    [Theory]
    [InlineData("shuffle my music")][InlineData("shuffle all my songs")][InlineData("shuffle my whole library")]
    public async Task Shuffling_my_music_is_the_library_not_a_song_by_that_name(string said)
    {
        var (u, a) = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.Equal("Your library", a.Title); Assert.Empty(u.Fetched);
    }

    // 11
    [Fact]
    public async Task Two_songs_queued_come_in_the_order_said()
    {
        var (u, a) = await Ask("queue humble then n95");
        Assert.Equal(DjAskDo.UpNext, a.Do); Assert.Equal(["HUMBLE.", "N95"], Songs(u, a).Select(t => t.Title));
        Assert.Empty(u.Fetched);
    }

    [Theory]
    [InlineData("play humble and then turn it up", DjAskDo.VolumeUp)][InlineData("play something chill and turn it down", DjAskDo.VolumeDown)]
    public async Task A_song_and_then_the_volume_is_both(string said, DjAskDo volume)
    {
        var (u, a) = await Ask(said);
        Assert.Equal([DjAskDo.Play, volume], a.AllSteps.Select(s => s.Do)); Assert.Empty(u.Fetched); Assert.DoesNotContain("couldn't", a.Say);
    }

    // 3: said straight after "play the prodigy"
    [Theory]
    [InlineData("play more by them")][InlineData("more of them")][InlineData("another one by them")][InlineData("play something else by them")][InlineData("play another of theirs")][InlineData("play their other songs")][InlineData("play the rest of their stuff")]
    public async Task A_follow_up_means_the_artist_just_talked_about(string said)
    {
        var u = Library(); var dj = new DjAskEngine();
        await dj.AnswerAsync(u, "play the prodigy", u.Library[7].Path, []);
        var a = await dj.AnswerAsync(u, said, u.Library[7].Path, []);
        Assert.True(a.Do is DjAskDo.Play or DjAskDo.UpNext, $"{a.Do} {a.Say}"); Assert.All(Songs(u, a), t => Assert.Equal("The Prodigy", t.Artist));
        // and not the song already playing
        var b = await dj.AnswerAsync(u, said, u.Library[3].Path, []);
        Assert.DoesNotContain(u.Library[3].Path, b.Paths!);
    }

    // 4
    [Theory]
    [InlineData("lay the prodigy", "The Prodigy")][InlineData("the prodigy", "The Prodigy")][InlineData("played the prodigy", "The Prodigy")][InlineData("lab four", "Rico Ace")][InlineData("ut on some adele", "Adele")][InlineData("uh lay uh kendrick lamar", "Kendrick Lamar")][InlineData("play breathe by", "The Prodigy")]
    public async Task Words_the_mic_cut_off_still_play_what_was_meant(string said, string artist)
    {
        var (u, a) = await Ask(said);
        Assert.Equal(DjAskDo.Play, a.Do); Assert.Equal(artist, Songs(u, a)[0].Artist); Assert.Empty(u.Fetched);
    }

    [Theory]
    [InlineData("play the")][InlineData("play my")][InlineData("play by the")][InlineData("add this to my")]
    public async Task An_ask_cut_off_before_the_name_fetches_nothing(string said)
    {
        var (u, a) = await Ask(said);
        Assert.Empty(u.Fetched); Assert.NotEqual(DjAskDo.Play, a.Do); Assert.DoesNotContain(a.AllSteps, s => s.Do is DjAskDo.AddToPlaylist or DjAskDo.CreatePlaylist);
    }

    [Theory]
    [InlineData("play uh huh", "uh huh")][InlineData("play uh oh", "uh oh")][InlineData("play um adele", "play adele")]
    public void Only_words_said_while_thinking_are_dropped(string said, string kept) => Assert.EndsWith(kept, DjAskRules.Normalise(said));

    // 17 + 7: nothing is said to play that is not there, and an ask that finds nothing leaves the music alone
    [Fact]
    public async Task What_it_says_it_plays_is_in_the_answer()
    {
        foreach (var said in new[] { "play the prodigy", "play something chill", "play some rap", "play my gym playlist", "play lab four", "play driving songs", "play liked songs" })
        {
            var (u, a) = await Ask(said);
            Assert.True(a.Do == DjAskDo.Play && a.Paths is { Count: > 0 }, said); Assert.All(a.Paths!, p => Assert.NotNull(u.Find(p)));
        }
    }

    // 18
    [Theory]
    [InlineData("add this to my jim playlist", "GYM MIX 2026")][InlineData("add this to drivin", "Driving")][InlineData("add this to the back roads playlist", "Backroads 🚗")][InlineData("play my jim playlist", "GYM MIX 2026")]
    public async Task A_playlist_name_misheard_is_the_one_they_have(string said, string name)
    {
        var (_, a) = await Ask(said);
        Assert.Contains(a.AllSteps, s => (s.Playlist ?? s.Title) == name); Assert.DoesNotContain(a.AllSteps, s => s.Do == DjAskDo.CreatePlaylist);
    }

    [Fact]
    public async Task A_playlist_made_never_takes_the_place_of_one_they_have()
    {
        var u = Library(); u.Lists.Add(List("Country", u.Library[0]));
        var a = await new DjAskEngine().AnswerAsync(u, "make a country playlist", null, []);
        Assert.Equal("Country 2", Assert.Single(a.AllSteps, s => s.Do == DjAskDo.CreatePlaylist).Playlist); Assert.Contains("Country 2", a.Say);
        // and the new name goes to the new one
        Assert.Equal("Country 3", Assert.Single((await new DjAskEngine().AnswerAsync(With(u, "Country 2"), "make a country playlist", null, [])).AllSteps, s => s.Do == DjAskDo.CreatePlaylist).Playlist);
        static DjAskUnderstandTests.User With(DjAskUnderstandTests.User x, string n) { x.Lists.Add(List(n, x.Library[0])); return x; }
    }

    [Fact]
    public async Task The_longest_name_said_is_the_playlist_chosen()
    {
        var u = Library(); u.Lists.Clear(); u.Lists.AddRange([List("Pop", u.Library[0]), List("Pop Punk", u.Library[1]), List("Rock", u.Library[2])]);
        var dj = new DjAskEngine();
        await dj.AnswerAsync(u, "add this to a playlist", u.Library[3].Path, []);
        var a = await dj.AnswerAsync(u, "pop punk", u.Library[3].Path, []);
        Assert.Equal("Pop Punk", Assert.Single(a.AllSteps).Playlist);
    }

    // 19
    [Theory]
    [InlineData("like this")][InlineData("i love this song")][InlineData("save this one")][InlineData("heart this")][InlineData("add this to my liked songs")]
    public async Task A_like_is_only_ever_put_on(string said)
    {
        var (u, a) = await Ask(said, x => x.Hearts.Add(x.Library[3]));   // liked already
        Assert.DoesNotContain(a.AllSteps, s => s.Do == DjAskDo.Unfavourite); Assert.Contains(a.AllSteps, s => s.Do == DjAskDo.Favourite);
    }

    // 20, 21
    [Theory]
    [InlineData("play country music")][InlineData("play some rap")][InlineData("play something chill")][InlineData("play some bangers")][InlineData("play some 90s dance")][InlineData("just play anything")]
    public async Task A_mix_is_full_and_no_artist_comes_twice_in_a_row(string said)
    {
        for (var round = 0; round < 5; round++)
        {
            var (u, a) = await Ask(said, x => { for (var i = 0; i < 24; i++) x.Library.Add(DjProbeTests.G($"Old Floor {i}", $"Nineties Act {i % 4}", "Dance", 1994)); });
            var songs = Songs(u, a);
            Assert.True(songs.Count >= 20, $"{said}: {songs.Count}"); Assert.Equal(songs.Count, songs.DistinctBy(t => t.Path).Count());
            Assert.All(songs.Zip(songs.Skip(1)), p => Assert.NotEqual(p.First.Artist, p.Second.Artist));
        }
    }

    // 22: the catalog never answers, and the ask is over inside the phone's own wait all the same; nothing is claimed about the song
    [Theory]
    [InlineData("play halo by beyonce")][InlineData("add halo by beyonce to driving")][InlineData("play thriller and play halo and play hotel california")]
    public async Task An_ask_is_answered_in_time_when_the_search_hangs(string said)
    {
        var u = Library(); u.Hang = true;
        var took = System.Diagnostics.Stopwatch.StartNew();
        var a = await new DjAskEngine { AskTime = TimeSpan.FromMilliseconds(400) }.AnswerAsync(u, said, null, []).WaitAsync(TimeSpan.FromSeconds(10));
        Assert.True(took.ElapsedMilliseconds < 4000, $"{took.ElapsedMilliseconds} ms"); Assert.NotEqual("", a.Say); Assert.DoesNotContain("anywhere", a.Say); Assert.Null(a.Wait);
    }

    // 17, 18: what the phone is told about a song being fetched: the playlist it goes into and the shuffle after it
    [Fact]
    public void The_phone_is_told_which_playlist_a_fetched_song_goes_into()
    {
        var w = DjAskService.Json(new DjAskAnswer(DjAskDo.None, "Getting it.", Wait: new("Corona", "Baby Baby", "Pop", true)))["wait"]!;
        Assert.Equal("Pop", (string?)w["addTo"]); Assert.True((bool)w["shuffle"]!);
        var plain = DjAskService.Json(new DjAskAnswer(DjAskDo.None, "Getting it.", Wait: new("Corona", "Baby Baby")))["wait"]!;
        Assert.Null(plain["addTo"]); Assert.Null(plain["shuffle"]);
    }

    // 21: the phone's own addresses of songs played lately are found here, so a mix does not begin with what has just been heard
    [Fact]
    public void Songs_played_lately_on_the_phone_are_known_by_their_Jellyfin_item()
    {
        var t = DjProbeTests.G("Breathe", "The Prodigy", "Electronic");
        var known = DjAskEndpoints.Known([t.Path, $"http://music.test/Audio/{t.JellyfinId}/stream?static=true", "/storage/Music/unknown.flac"], p => p == t.Path ? t : null, id => id == t.JellyfinId ? t : null);
        Assert.Equal([t.Path, t.Path], known);
    }
}
