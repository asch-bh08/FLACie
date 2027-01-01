using FLACie.Core;
using FLACie.Server.Dj;
using FLACie.Server.Alexa;
using Xunit;

namespace FLACie.Tests;

/// <summary>The three kinds of station, asked of the DJ (owner, 17 Dec, 2b6 and 2b8: "…", "…"radio station"…").</summary>
public class DjStationTests
{
    [Theory]
    [InlineData("create a live radio station with my favourite songs", true, StationKind.Live, "my favourite songs", null)]
    [InlineData("can you make me a live station of my liked songs", true, StationKind.Live, "my liked songs", null)]
    [InlineData("start a live radio station called Sunday Best with 80s soul", true, StationKind.Live, "80s soul", "Sunday Best")]
    [InlineData("make a live station from my Rally playlist called Rally FM", true, StationKind.Live, "my rally playlist", "Rally FM")]
    [InlineData("make me a radio station of The Prodigy", true, StationKind.Mix, "the prodigy", null)]
    [InlineData("create a gym radio station", true, StationKind.Mix, "gym", null)]
    [InlineData("make a live radio station", true, StationKind.Live, "", null)]
    [InlineData("play the GTA 6 radio station", false, StationKind.Mix, "gta 6", null)]
    [InlineData("play GTA 6 radio", false, null, "gta 6", null)]
    [InlineData("play Kiss on DAB", false, StationKind.Dab, "kiss", null)]
    [InlineData("put on kiss dance dab radio", false, StationKind.Dab, "kiss dance", null)]
    [InlineData("play DAB station Capital", false, StationKind.Dab, "capital", null)]
    [InlineData("join the Nineties Kid live station", false, StationKind.Live, "nineties kid", null)]
    [InlineData("play the live radio station nineties kid", false, StationKind.Live, "nineties kid", null)]
    [InlineData("tune in to radio 1", false, null, "radio 1", null)]
    public void Which_kind(string said, bool make, StationKind? kind, string what, string? name)
    {
        var w = StationAsks.Read(said);
        Assert.NotNull(w);
        Assert.Equal((make, kind, what, name), (w!.Make, w.Kind, w.What, w.Name));
    }

    [Theory]
    [InlineData("play my favourite songs")] [InlineData("play the radio edit of one more time")] [InlineData("make a playlist of 80s songs")]
    [InlineData("play video killed the radio star")] [InlineData("play radio ga ga")] [InlineData("play radiohead")] [InlineData("play station to station")] [InlineData("next")]
    public void Not_a_station(string said) => Assert.Null(StationAsks.Read(said));

    [Fact] public void Delete() { var w = StationAsks.Read("delete my live station Sunday Best"); Assert.True(w!.Remove); Assert.Equal("sunday best", w.What); }

    sealed class User : IDjAskUser
    {
        public string Account => "ash"; public bool Ready => true; public string Name => "Ash";
        public List<Track> Library = Enumerable.Range(1, 40).Select(i => new Track($"/m/{i}.flac", $"Song {i}", $"Artist {i % 9}", "Album", $"Artist {i % 9}", i, 1, 200_000, 1985, null, 0, default, JellyfinId: "j" + i, Genre: i % 2 == 0 ? "Soul" : "Rock")).ToList();
        public IReadOnlyList<Track> Songs => Library; public IReadOnlyList<Playlist> Playlists => [];
        public Track? Find(string path) => Library.FirstOrDefault(t => t.Path == path);
        public Track? FindSong(string artist, string title) => null;
        public List<Track> Favs = [];
        public IReadOnlyList<Track> Favourites => Favs;
        public IReadOnlyList<Track> MostPlayed(int take) => [];
        public bool Heard(Track t) => false;
        public IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> session, int n) => Library.TakeLast(n).ToList();
        public Vibe? VibeOf(Track t) => null;
        public Task RateAsync(Track t, int stars) => Task.CompletedTask;
        public Task<AlexaRequested?> RequestDownloadAsync(string words, CancellationToken ct) => Task.FromResult<AlexaRequested?>(null);
        public (string Name, int Songs)? Made; public List<string> Gone = [];
        public string? MakeStation(string name, IReadOnlyList<Track> songs) { Made = (name, songs.Count); return "made-1"; }
        public bool RemoveStation(string name) { Gone.Add(name); return name == "sunday best"; }
        public (string Id, string Name)? LiveStation(string name) => name == "nineties kid" ? ("nineties-kid", "Nineties Kid") : null;
        public Task<(string Id, string Name)?> DabStationAsync(string name, bool only, CancellationToken ct) => Task.FromResult<(string, string)?>(name is "kiss" or "radio 1" ? ("d-" + name, name.ToUpperInvariant()) : null);
    }
    static Task<DjAskAnswer> Ask(User u, string said) => new DjAskEngine(null).AnswerAsync(u, said, null, []);

    [Fact]
    public async Task Liked_songs_become_a_live_station_and_it_is_joined()
    {
        var u = new User(); u.Favs = u.Library.Take(20).ToList();
        var a = await Ask(u, "create a live radio station with my favourite songs");
        Assert.Equal(("Ash’s liked songs", 20), u.Made);
        Assert.Equal((DjAskDo.Station, "live", "made-1"), (a.AllSteps[0].Do, a.AllSteps[0].Title, a.AllSteps[0].Playlist));
        Assert.Contains("everyone", a.Say);
    }
    // 1 Jan: with free speech on, as the server has it, the liked songs were played and no station was made
    [Theory]
    [InlineData("create a live radio station called Sunday Best with my favourite songs")]
    [InlineData("can you make me a live station called Sunday Best with my liked songs")]
    public async Task With_free_speech_on_a_live_station_is_made_not_played(string said)
    {
        var u = new User(); u.Favs = u.Library.Take(20).ToList();
        var a = await new DjAskEngine(null) { Mode = DjToolsMode.Rules }.AnswerAsync(u, said, null, []);
        Assert.Equal(("Sunday Best", 20), u.Made);
        Assert.Equal(DjAskDo.Station, a.AllSteps[0].Do);
    }
    // said through the phone's voice search ("Hey Google, ... on FLACie"), the request arrives with "play" in front (found 19 Dec on the emulator: it was
    // taken as a song called "create a live radio station ..." and the DJ said it couldn't find it)
    [Fact]
    public async Task Through_voice_search_with_play_in_front_it_still_makes_the_station()
    {
        var u = new User(); u.Favs = u.Library.Take(20).ToList();
        var a = await Ask(u, "play create a live radio station with my favourite songs");
        Assert.Equal(("Ash’s liked songs", 20), u.Made);
        Assert.Equal(DjAskDo.Station, a.AllSteps[0].Do);
    }
    [Fact]
    public async Task Too_few_songs_says_so()
    {
        var u = new User(); u.Favs = u.Library.Take(2).ToList();
        var a = await Ask(u, "create a live radio station with my liked songs");
        Assert.Null(u.Made); Assert.Contains("2 songs", a.Say); Assert.Empty(a.AllSteps);
    }
    [Theory]
    [InlineData("play kiss on dab", "dab", "d-kiss")]
    [InlineData("tune in to radio 1", "dab", "d-radio 1")]
    [InlineData("join the nineties kid live station", "live", "nineties-kid")]
    [InlineData("play nineties kid radio", "live", "nineties-kid")]
    [InlineData("play gta 6 radio", "mix", "gta 6")]
    [InlineData("play the gta 6 radio station", "mix", "gta 6")]
    public async Task The_right_one_plays(string said, string kind, string id)
    {
        var a = await Ask(new User(), said);
        Assert.Equal((DjAskDo.Station, kind, id), (a.AllSteps[0].Do, a.AllSteps[0].Title, a.AllSteps[0].Playlist));
    }
    [Fact]
    public async Task A_dab_station_that_is_not_there_says_so() { var a = await Ask(new User(), "play nonsense on dab"); Assert.Empty(a.AllSteps); Assert.Contains("DAB", a.Say); }
    [Fact]
    public async Task Make_one_with_no_songs_named_asks_which() { var a = await Ask(new User(), "make a live radio station"); Assert.Equal("Clarify", a.Intent); }

    [Fact]
    public void A_made_station_is_shared_is_kept_and_can_go()
    {
        var f = Path.Combine(Path.GetTempPath(), "made-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            var lib = new Library(new User().Library); var all = new LiveStations { Made = new MadeStations(f) };
            var id = all.Made.Make("srv", "u1", "Ash", "Sunday Best", lib.Songs.Take(6).ToList());
            Assert.Equal(id, all.Made.Make("srv", "u1", "Ash", "Sunday best", lib.Songs.Take(8).ToList()));   // made again: the same station with its new songs
            var again = new LiveStations { Made = new MadeStations(f) };
            Assert.Contains(again.All("srv", lib), d => d.Id == id && d.Name == "Sunday best");
            var songs = again.Get("srv", lib, id, 1_000_000)!.Look("", 1_000_000);
            Assert.Contains(songs.Song.JellyfinId, lib.Songs.Take(8).Select(t => t.JellyfinId));
            Assert.False(again.Made.Remove("srv", "someone else", "sunday best"));
            Assert.True(again.Made.Remove("srv", "u1", "sunday best"));
            Assert.Null(again.Get("srv", lib, id, 1_000_000));
        }
        finally { File.Delete(f); }
    }
}
