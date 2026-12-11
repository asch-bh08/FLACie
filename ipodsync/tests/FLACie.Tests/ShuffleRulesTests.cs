using FLACie.Core;
using FLACie.Server.Alexa;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

// Shuffle rules the DJ understands and keeps (PLAN-2026-12-09-speed.md section 5): "no shuffle" / "stop shuffling", "don't repeat artists back to
// back", "shuffle but favourites first". Kept per account until changed, and used on every queue the DJ makes after.
public class ShuffleRulesTests
{
    static ShuffleRules R(string said, ShuffleRules? from = null) => ((from ?? new ShuffleRules()).Change(said) ?? throw new Xunit.Sdk.XunitException("not a rule: " + said)).Rules;

    [Theory]
    [InlineData("no shuffle")]
    [InlineData("stop shuffling")]
    [InlineData("dont shuffle")]
    [InlineData("turn off shuffle")]
    [InlineData("turn shuffle off")]
    public void No_shuffle_is_kept(string said)
    {
        var r = new ShuffleRules().Change(said)!.Value;
        Assert.True(r.Rules.NoShuffle);
        Assert.False(r.ShuffleOn);
        Assert.False(R("shuffle it", r.Rules).NoShuffle);   // until asked again
    }

    [Theory]
    [InlineData("dont repeat artists back to back")]
    [InlineData("do not play the same artist twice in a row")]
    [InlineData("never repeat artists back to back")]
    [InlineData("no artist twice in a row")]
    public void Artists_spread_out_is_kept(string said)
    {
        Assert.True(R(said).SpreadArtists);
        Assert.False(R("you can repeat artists", R(said)).SpreadArtists);
    }

    [Theory]
    [InlineData("shuffle but favourites first")]
    [InlineData("shuffle but favs first")]
    [InlineData("shuffle with my favorites first")]
    [InlineData("favourites first")]
    public void Favourites_first_is_kept_and_turns_shuffle_on(string said)
    {
        var r = new ShuffleRules(NoShuffle: true).Change(said)!.Value;
        Assert.True(r.Rules.FavouritesFirst);
        Assert.False(r.Rules.NoShuffle);
        Assert.True(r.ShuffleOn);
        Assert.False(R("stop putting favourites first", r.Rules).FavouritesFirst);
    }

    [Theory]
    [InlineData("shuffle")]
    [InlineData("play my favourites")]
    [InlineData("shuffle late night songs")]
    [InlineData("shuffle again")]
    public void Other_asks_are_not_rules(string said) => Assert.Null(new ShuffleRules().Change(said));

    record S(string Title, string Artist, bool Fav = false);

    [Fact]
    public void Favourites_come_first_and_no_artist_plays_twice_in_a_row_where_it_can_be_helped()
    {
        var songs = new List<S>
        {
            new("a1", "A"), new("a2", "A"), new("a3", "A"), new("b1", "B"), new("b2", "B"), new("c1", "C", true), new("d1", "D", true), new("c2", "C"),
        };
        for (var seed = 0; seed < 20; seed++)
        {
            var o = new ShuffleRules(SpreadArtists: true, FavouritesFirst: true).Order(songs, s => s.Artist, s => s.Fav, new Random(seed));
            Assert.Equal(songs.OrderBy(s => s.Title), o.OrderBy(s => s.Title));          // the same songs, nothing added or dropped
            Assert.True(o[0].Fav && o[1].Fav, string.Join(",", o.Select(s => s.Title)));
            for (var i = 1; i < o.Count; i++) Assert.NotEqual(o[i - 1].Artist, o[i].Artist);
        }
    }

    [Fact]
    public void A_queue_all_by_one_artist_is_left_whole()
    {
        var one = Enumerable.Range(0, 5).Select(i => new S($"s{i}", "A")).ToList();
        Assert.Equal(5, new ShuffleRules(SpreadArtists: true).Order(one, s => s.Artist, _ => false, new Random(1)).Count);
    }

    [Fact]
    public void No_shuffle_keeps_the_order()
    {
        var songs = Enumerable.Range(0, 10).Select(i => new S($"s{i}", $"A{i}")).ToList();
        Assert.Equal(songs, new ShuffleRules(NoShuffle: true, SpreadArtists: true).Order(songs, s => s.Artist, _ => false, new Random(1)));
    }

    [Fact]
    public void The_rules_survive_a_restart()
    {
        var file = Path.Combine(Directory.CreateTempSubdirectory("flacie-shuffle").FullName, "rules.json");
        new ShuffleRuleBook(file).Set("ash", new ShuffleRules(SpreadArtists: true));
        Assert.True(new ShuffleRuleBook(file).For("ash").SpreadArtists);
        Assert.Equal(new ShuffleRules(), new ShuffleRuleBook(file).For("someone else"));
    }

    // ---- through the DJ ----

    sealed class User : IDjAskUser
    {
        public string Account => "ash";
        public bool Ready => true;
        public List<Track> Library = [];
        public IReadOnlyList<Track> Songs => Library;
        public IReadOnlyList<Playlist> Playlists => [];
        public Track? Find(string path) => Library.FirstOrDefault(t => t.Path == path);
        public Track? FindSong(string artist, string title) => null;
        public List<Track> Favs = [];
        public IReadOnlyList<Track> Favourites => Favs;
        public IReadOnlyList<Track> MostPlayed(int take) => [];
        public bool Heard(Track t) => true;
        public IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> session, int n) => [];
        public Vibe? VibeOf(Track t) => null;
        public Task RateAsync(Track t, int stars) => Task.CompletedTask;
        public Task<AlexaRequested?> RequestDownloadAsync(string words, CancellationToken ct) => Task.FromResult<AlexaRequested?>(null);
    }

    static User Make()
    {
        var u = new User();
        for (var i = 0; i < 12; i++) u.Library.Add(new Track($"/s/{i}", $"Song {i}", $"Artist {i % 3}", "Al", $"Artist {i % 3}", i, 1, 200_000, 0, null, 1, TrackSource.Jellyfin, $"/m/{i}.flac"));
        u.Favs = u.Library.Take(6).ToList();
        return u;
    }

    [Fact]
    public async Task The_dj_keeps_no_shuffle_for_its_own_queues()
    {
        var e = new DjAskEngine(); var u = Make();
        var said = await e.AnswerAsync(u, "stop shuffling", null, []);
        Assert.Equal(DjAskDo.Shuffle, said.Do);
        Assert.False(said.Shuffle);
        var favs = await e.AnswerAsync(u, "play my favourites", null, []);
        Assert.Equal(DjAskDo.Play, favs.Do);
        Assert.False(favs.Shuffle);                                       // it would have been shuffled before
        Assert.Equal(u.Favs.Select(t => t.Path), favs.Paths);
    }

    [Fact]
    public async Task The_dj_spreads_artists_on_the_queues_it_shuffles_from_then_on()
    {
        var e = new DjAskEngine(); var u = Make();
        await e.AnswerAsync(u, "don't repeat artists back to back", null, []);
        var a = await e.AnswerAsync(u, "shuffle", null, []);
        Assert.Equal(DjAskDo.Play, a.Do);
        var artists = a.Paths!.Select(p => u.Find(p)!.Artist).ToList();
        for (var i = 1; i < artists.Count; i++) Assert.NotEqual(artists[i - 1], artists[i]);
        Assert.Equal(12, a.Paths!.Distinct().Count());
    }

    [Fact]
    public async Task Favourites_first_puts_them_at_the_top_of_a_shuffled_library()
    {
        var e = new DjAskEngine(); var u = Make();
        var said = await e.AnswerAsync(u, "shuffle but favourites first", null, []);
        Assert.True(said.Shuffle);
        var a = await e.AnswerAsync(u, "shuffle", null, []);
        Assert.Equal(u.Favs.Select(t => t.Path).Order(), a.Paths!.Take(6).Order());
    }
}
