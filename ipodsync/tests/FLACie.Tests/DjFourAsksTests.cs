using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>The four everyday asks the DJ got wrong when measured on 15 Dec (docs/waves/measure-speed-web.md).</summary>
public class DjFourAsksTests
{
    static Track T(string title, string artist, int year = 1985, string genre = "Pop") =>
        new($"/p/{artist}/{title}", title, artist, artist + " LP", artist, 1, 1, 200_000, year, null, 1, TrackSource.Jellyfin, JellyfinId: Guid.NewGuid().ToString("N"), Genre: genre);

    static DjAskUnderstandTests.User Person()
    {
        var u = new DjAskUnderstandTests.User();
        u.Library.AddRange(Enumerable.Range(0, 12).Select(i => T($"Song {i:00}", "Band " + i)));
        u.Hearts.AddRange(u.Library.Take(4));
        u.Top.AddRange(u.Library.Take(8));
        return u;
    }

    static Task<DjAskAnswer> Ask(DjAskUnderstandTests.User u, string said, string? current = null) => new DjAskEngine().AnswerAsync(u, said, current, []);

    [Theory]
    [InlineData("play my favourites shuffled")]
    [InlineData("Play my favourites on shuffle.")]
    public async Task Favourites_shuffled_is_my_favourites(string said)
    {
        var u = Person();
        var a = await Ask(u, said);
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.True(a.Shuffle);
        Assert.Equal(u.Hearts.Select(t => t.Path).Order(), a.Paths!.Order());
    }

    [Theory]
    [InlineData("make a playlist of upbeat 80s songs", "Upbeat 80s Songs")]
    [InlineData("make me a playlist with 80s music", "80s Music")]
    [InlineData("make a playlist called gym", "Gym")]
    public async Task A_made_playlist_is_named_for_what_is_in_it(string said, string name)
    {
        var a = await Ask(Person(), said);
        Assert.Equal(name, a.Steps!.First(s => s.Do == DjAskDo.CreatePlaylist).Playlist);
        Assert.Contains($"I've made {name} and", a.Say);
    }

    [Theory]
    [InlineData("play songs like this one but faster", "faster")]
    [InlineData("more like this but a bit slower", "slower")]
    [InlineData("play something like this only calmer", "calmer")]
    public void Like_this_but_faster_is_understood(string said, string pace)
    {
        var p = DjAskRules.Parse(DjAskRules.Normalise(said));
        Assert.Equal(AskIntent.MoreLike, p!.Intent);
        Assert.Equal(pace, p.What);
    }

    [Fact]
    public async Task Queue_most_played_but_not_favourites_then_shuffle()
    {
        var u = Person();
        var a = await Ask(u, "queue my most played songs but not my favourites then shuffle");
        Assert.Equal(DjAskDo.UpNext, a.Do);
        Assert.False(a.Replace);
        Assert.Equal(u.Library.Skip(4).Take(4).Select(t => t.Path).Order(), a.Paths!.Order());
    }

    [Fact]
    public async Task Most_played_without_favourites_plays_the_rest()
    {
        var a = await Ask(Person(), "play my most played except my favourites");
        Assert.Equal(DjAskDo.Play, a.Do);
        Assert.Equal(4, a.Paths!.Count);
    }

    [Fact]
    public async Task Nothing_left_says_so()
    {
        var u = Person(); u.Top = u.Hearts.ToList();
        var a = await Ask(u, "play my most played but not my favourites");
        Assert.Equal(DjAskDo.None, a.Do);
        Assert.Contains("liked songs", a.Say);
    }
}
