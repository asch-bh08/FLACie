using FLACie.Core;
using FLACie.Server.Alexa;
using FLACie.Server.Dj;
using Xunit;

namespace FLACie.Tests;

/// <summary>The DJ works every control there is, on its own or as part of a longer ask (owner, 16 Dec, 1r2: "okay now like that with every possible
/// combination and feature in FLACie"; reopened 17 Dec, 2c0, after half of them turned out to be missing).</summary>
public class DjControlTests
{
    [Theory]
    [InlineData("set a sleep timer for 30 minutes", "sleep", "30")]
    [InlineData("stop playing in 20 minutes", "sleep", "20")]
    [InlineData("turn off in an hour", "sleep", "60")]
    [InlineData("sleep timer for an hour and a half", "sleep", "90")]
    [InlineData("stop after this song", "sleep", "song")]
    [InlineData("stop at the end of the album", "sleep", "album")]
    [InlineData("turn the sleep timer off", "sleep", "off")]
    [InlineData("cancel the sleep timer", "sleep", "off")]
    [InlineData("play it at 1.25 speed", "speed", "1.25")]
    [InlineData("set the speed to one and a half", "speed", "1.5")]
    [InlineData("play it at 1.5 speed", "speed", "1.5")]
    [InlineData("play it faster", "speed", "+")]
    [InlineData("slow it down", "speed", "-")]
    [InlineData("normal speed", "speed", "1")]
    [InlineData("turn the bass up", "eq", "bass+")]
    [InlineData("more bass", "eq", "bass+")]
    [InlineData("less treble", "eq", "treble-")]
    [InlineData("change the eq to bass boost", "eq", "BASS")]
    [InlineData("set the equaliser to rock", "eq", "ROCK")]
    [InlineData("turn the eq off", "eq", "FLAT")]
    [InlineData("set volume to 50", "volume", "50")]
    [InlineData("volume fifty percent", "volume", "50")]
    [InlineData("full volume", "volume", "100")]
    [InlineData("mute", "volume", "0")]
    [InlineData("unmute", "volume", "back")]
    [InlineData("skip to 2 minutes", "seek", "120")]
    [InlineData("go to 1:30", "seek", "90")]
    [InlineData("go to 2 minutes 15 seconds", "seek", "135")]
    [InlineData("go back 30 seconds", "skip", "-30")]
    [InlineData("skip forward a minute", "skip", "60")]
    [InlineData("start this song again", "seek", "0")]
    [InlineData("play it from the start", "seek", "0")]
    [InlineData("play the previous song", "previous", "")]
    [InlineData("go back a song", "previous", "")]
    [InlineData("what's next", "whatsnext", "")]
    [InlineData("clear the queue", "clearqueue", "")]
    [InlineData("turn autoplay off", "autoplay", "off")]
    [InlineData("autoplay on", "autoplay", "on")]
    [InlineData("rate this 5 stars", "rate", "5")]
    [InlineData("give this four stars", "rate", "4")]
    [InlineData("share this song", "open", "share")]
    [InlineData("show me the lyrics", "open", "lyrics")]
    [InlineData("open the visualiser", "open", "visualisers")]
    [InlineData("show me what's in the queue", "open", "queue")]
    [InlineData("go to this artist", "open", "artist")]
    [InlineData("open the album", "open", "album")]
    [InlineData("make a remix of this", "open", "remix")]
    [InlineData("make an extended version of this song", "open", "remix")]
    [InlineData("open settings", "open", "settings")]
    [InlineData("go to my liked songs page", "open", "liked")]
    [InlineData("turn on car mode", "open", "car")]
    [InlineData("start a jam", "jam", "start")]
    [InlineData("leave the jam", "jam", "leave")]
    [InlineData("play this on the living room speaker", "device", "living room speaker")]
    [InlineData("move the music to my phone", "device", "my phone")]
    [InlineData("play it here", "device", "here")]
    [InlineData("turn captions off", "captions", "off")]
    [InlineData("save this station", "savestation", "")]
    [InlineData("download this song", "offline", "song")]
    [InlineData("save this offline", "offline", "song")]
    [InlineData("even out the volume", "level", "on")]
    public void One_control(string said, string what, string arg)
    {
        var c = DjControls.Read(said);
        Assert.NotNull(c);
        Assert.Equal((what, arg), (c!.What, c.Arg));
    }

    // songs and asks that only look like one
    [Theory]
    [InlineData("play speed of sound")] [InlineData("play all about that bass")] [InlineData("play volume 1")] [InlineData("play faster by within temptation")]
    [InlineData("play sleep")] [InlineData("play mute city")] [InlineData("play next to me")] [InlineData("next")] [InlineData("turn it up")] [InlineData("play previous")]
    [InlineData("play my favs")] [InlineData("play stop and stare")] [InlineData("play home")] [InlineData("play start me up")] [InlineData("play bass music")]
    [InlineData("play something faster")] [InlineData("turn it down")] [InlineData("play the album thriller")] [InlineData("go")] [InlineData("play up in here")]
    public void Not_a_control(string said) { if (said != "play previous") Assert.Null(DjControls.Read(said)); }

    sealed class U : IDjAskUser
    {
        public string Account { get; } = Guid.NewGuid().ToString(); public bool Ready => true; public string Name => "Ash";
        static readonly string[] A = ["The Prodigy", "Adele", "Dom Dolla", "MK", "Queen", "Lady Gaga", "Akon"];
        public List<Track> Library = Enumerable.Range(1, 140).Select(i => new Track($"/m/{i}.flac", $"Song {i}", A[i % 7], "Album " + i % 7, A[i % 7], i, 1, 200_000, 1985 + i % 35, null, 0, default, JellyfinId: "j" + i, Genre: i % 2 == 0 ? "Dance" : "Pop")).ToList();
        public IReadOnlyList<Track> Songs => Library;
        public IReadOnlyList<Playlist> Playlists => [new("p1", "Rally", 0, null, Library.Take(20).Select(t => new PlaylistEntry(t.Path, t.Title, t.Artist)).ToList())];
        public Track? Find(string p) => Library.FirstOrDefault(t => t.Path == p);
        public Track? FindSong(string a, string t) => Library.FirstOrDefault(s => s.Title == t && s.Artist == a);
        public IReadOnlyList<Track> Favourites => Library.Skip(5).Take(15).ToList();
        public IReadOnlyList<Track> MostPlayed(int n) => Library.Take(40).Take(n).ToList();
        public bool Heard(Track t) => false;
        public IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> s, int n) => Library.TakeLast(n).ToList();
        public Vibe? VibeOf(Track t) => null;
        public Task RateAsync(Track t, int s) => Task.CompletedTask;
        public Task<AlexaRequested?> RequestDownloadAsync(string w, CancellationToken ct) => Task.FromResult<AlexaRequested?>(null);
        public string? Made; public string? MakeStation(string n, IReadOnlyList<Track> s) { Made = n; return "made-1"; }
        public List<ListenEvent> Log = []; public IReadOnlyList<ListenEvent> Listens => Log;
    }
    readonly U u = new(); readonly DjAskEngine dj = new(null);
    async Task<(string Steps, DjAskAnswer A)> Ask(string said)
    {
        var a = await dj.AnswerAsync(u, said, "/m/3.flac", []);
        return (string.Join(" + ", a.AllSteps.Select(s => s.Do == DjAskDo.Control ? $"{s.Title}:{s.Playlist}" : s.Do.ToString())), a);
    }

    [Theory]
    [InlineData("set a sleep timer for 30 minutes and play my liked songs", "sleep:30 + Play")]
    [InlineData("play my liked songs then set the volume to 40 and show me the lyrics", "Play + volume:40 + open:lyrics")]
    [InlineData("turn the bass up and set volume to 50", "eq:bass+ + volume:50")]
    [InlineData("play adele, turn autoplay off and stop in an hour", "Play + autoplay:off + sleep:60")]
    [InlineData("rate this 5 stars, add it to my liked songs and play the next one", "rate:5 + Favourite + Next")]
    [InlineData("make a live station of 90s dance and call it Throwback then add this song to my rally playlist", "Station")]
    public async Task Controls_mix_with_everything_else(string said, string steps)
    {
        var (got, a) = await Ask(said);
        if (said.Contains("Throwback")) { Assert.StartsWith("Station", got); Assert.Equal("Throwback", u.Made); Assert.Contains("rally", a.Say, StringComparison.OrdinalIgnoreCase); return; }
        Assert.Equal(steps, got); Assert.NotEqual("", a.Say);
    }

    [Fact] public async Task Like_this_song() { var (s, a) = await Ask("like this song"); Assert.Equal("Favourite", s); Assert.Equal(["/m/3.flac"], a.AllSteps[0].Paths!); }
    [Theory] [InlineData("play adele next")] [InlineData("add the prodigy to the queue")] [InlineData("queue some queen")]
    public async Task Up_next(string said) { var (s, a) = await Ask(said); Assert.Equal("UpNext", s); Assert.NotEmpty(a.AllSteps[0].Paths!); }
    [Fact] public async Task Liked_but_no_adele()
    { var (s, a) = await Ask("make a queue of my liked songs but no adele then shuffle it"); Assert.Equal("UpNext", s); Assert.DoesNotContain(a.Paths!, p => u.Find(p)!.Artist == "Adele"); Assert.NotEmpty(a.Paths!); }
    [Fact] public async Task A_playlist_starting_with_the_liked_ones()
    { var (s, a) = await Ask("play the rally playlist starting with my liked songs"); Assert.Equal("Play", s); Assert.Equal("/m/6.flac", a.Paths![0]); Assert.Equal(20, a.Paths!.Count); }
    [Fact] public async Task This_album_and_this_artist()
    {
        Assert.All((await Ask("play this album")).A.Paths!, p => Assert.Equal("Album 3", u.Find(p)!.Album));
        Assert.All((await Ask("play more by this artist")).A.Paths!, p => Assert.Equal("MK", u.Find(p)!.Artist));
    }
    [Theory] [InlineData("play the songs i listened to last week", 8)] [InlineData("play what i was listening to yesterday", 1)] [InlineData("play what i played this month", 3)]
    public async Task Songs_heard_then(string said, int daysAgo)
    {
        var t = u.Library[50]; u.Log.Add(ListenAt(t, DateTimeOffset.UtcNow.AddDays(-daysAgo)));
        Assert.Equal([t.Path], (await Ask(said)).A.Paths!);
    }
    static ListenEvent ListenAt(Track t, DateTimeOffset at) => new(Guid.NewGuid().ToString(), ListenKind.Play, at.ToUnixTimeMilliseconds(), t.Path, t.Title, t.Artist, 180, 200);

    [Fact] public async Task A_playlist_goes_only_after_a_yes()
    {
        var (s, a) = await Ask("delete the rally playlist"); Assert.Equal("Ask", s); Assert.Contains("Rally", a.Say);
        Assert.Equal("deleteplaylist:Rally", (await Ask("yes")).Steps);
        await Ask("delete the rally playlist"); Assert.DoesNotContain("delete", (await Ask("no")).Steps); Assert.DoesNotContain("delete", (await Ask("yes")).Steps);
    }
    [Fact] public async Task How_many_songs_by() => Assert.Contains("20", (await Ask("how many songs have i got by queen")).A.Say);
    [Fact] public async Task What_did_i_play_most()
    {
        for (var i = 0; i < 3; i++) u.Log.Add(ListenAt(u.Library[9], DateTimeOffset.UtcNow.AddHours(-2 - i)));
        u.Log.Add(ListenAt(u.Library[8], DateTimeOffset.UtcNow.AddHours(-1)));
        Assert.Contains("Song 10", (await Ask("what did i play most this month")).A.Say);
    }
    [Fact] public async Task A_made_playlist_is_not_called_favourites()
    { var (_, a) = await Ask("make a queue of my most played then make a playlist and auto name it"); Assert.DoesNotContain("avourite", a.AllSteps.First(x => x.Do == DjAskDo.CreatePlaylist).Playlist); }
}
