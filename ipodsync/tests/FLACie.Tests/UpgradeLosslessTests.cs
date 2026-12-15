using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// The lossless goal (owner, 10 Dec: "aim for 80%+ FLAC; lossless first; search by album; spectral fake check"): songs of one album are looked for
// with one album search, the library pass takes more songs while frank is idle, and a "lossless" copy that is really an MP3 is turned away.
public class UpgradeLosslessTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-lossless").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    static UpgradeEntry E(string title, string album = "Album", string artist = "Artist", string user = "u1") =>
        new() { UserId = user, Artist = artist, Title = title, Album = album, DurationMs = 200_000, File = $"{artist}/{album}/{title}.mp3", Format = "mp3", OwnRip = true, FromLibrary = true };

    // ---- album grouping ----

    [Fact]
    public void Songs_of_one_album_are_looked_for_together()
    {
        var a = E("One"); var b = E("Two"); var c = E("Three", album: "Other album"); var d = E("Four", user: "u2"); var f = E("Five", artist: "Someone else");
        var g = UpgradeAlbums.Group(a, [a, b, c, d, f]);
        Assert.Equal(["One", "Two"], g.Select(x => x.Title));   // the song asked for first, then its album mates
    }

    [Fact]
    public void The_album_s_name_and_artist_match_loosely()
    {
        var a = E("One", album: "OK Computer"); var b = E("Two", album: "OK Computer (Remastered)", artist: "Artist feat. Guest");
        Assert.Equal(2, UpgradeAlbums.Group(a, [a, b]).Count);
    }

    [Fact]
    public void A_song_with_no_album_or_a_singles_bin_is_looked_for_alone()
    {
        var a = E("One", album: ""); var b = E("Two", album: "");
        Assert.Single(UpgradeAlbums.Group(a, [a, b]));
        var s = E("One", album: "Singles"); var t = E("Two", album: "Singles");
        Assert.Single(UpgradeAlbums.Group(s, [s, t]));
    }

    [Fact]
    public void A_big_album_is_taken_a_part_at_a_time()
    {
        var all = Enumerable.Range(1, 40).Select(i => E($"Song {i}")).ToList();
        Assert.Equal(UpgradeAlbums.MaxGroup, UpgradeAlbums.Group(all[0], all).Count);
    }

    // ---- the album folder's files, matched song by song ----

    static SlskdFile F(string user, string path, int sec, long size = 30_000_000) => new(user, path, size, true, null, 2_000_000, 0, sec);

    [Fact]
    public void One_lossless_folder_covers_the_songs_by_title_and_length()
    {
        var files = new[]
        {
            F("p1", @"Music\Artist\Album\01 - One.mp3", 200, 8_000_000), F("p1", @"Music\Artist\Album\02 - Two.mp3", 180, 8_000_000),
            F("p2", @"Music\Artist - Album [FLAC]\01. One.flac", 201), F("p2", @"Music\Artist - Album [FLAC]\02. Two.flac", 181), F("p2", @"Music\Artist - Album [FLAC]\03. Three.flac", 240),
        };
        var picks = SlskdClient.LosslessForSongs(files, "Artist", [("One", 200), ("Two", 180)]);
        Assert.Equal(["p2", "p2"], picks.Select(p => p?.Username));
        Assert.All(picks, p => Assert.True(p!.Lossless));
    }

    [Fact]
    public void A_file_of_another_length_is_not_taken_for_the_song()
    {
        var files = new[] { F("p2", @"Artist\Album\01 One.flac", 400), F("p2", @"Artist\Album\02 Two.flac", 181) };
        var picks = SlskdClient.LosslessForSongs(files, "Artist", [("One", 200), ("Two", 180)]);
        Assert.Null(picks[0]);
        Assert.Equal("p2", picks[1]?.Username);
    }

    [Fact]
    public void A_song_the_best_folder_lacks_comes_from_the_next_folder()
    {
        var files = new[] { F("p1", @"Artist\Album\01 One.flac", 200), F("p1", @"Artist\Album\02 Two.flac", 180), F("p3", @"Artist\Album\03 Three.flac", 240) };
        var picks = SlskdClient.LosslessForSongs(files, "Artist", [("One", 200), ("Two", 180), ("Three", 240)]);
        Assert.Equal(["p1", "p1", "p3"], picks.Select(p => p?.Username));
    }

    [Fact]
    public void A_file_known_to_be_a_fake_is_never_taken()
    {
        var files = new[] { F("liar", @"Artist\Album\01 One.flac", 200), F("honest", @"Artist\Album\01 One.flac", 200, 29_000_000) };
        var picks = SlskdClient.LosslessForSongs(files, "Artist", [("One", 200)], f => f.Username == "liar");
        Assert.Equal("honest", picks[0]?.Username);
    }

    // ---- how many songs a library pass takes ----

    [Fact]
    public void A_pass_takes_more_songs_while_frank_is_idle_and_some_even_while_someone_plays()
    {
        // someone is playing: a dozen an hour (it was none)
        Assert.Equal(12, LibraryUpgrades.PassSize(quiet: false, slskdBusy: false, waiting: 0));
        Assert.Equal(LibraryUpgrades.PerPass, LibraryUpgrades.PassSize(quiet: true, slskdBusy: true, waiting: 0));   // Soulseek busy
        Assert.Equal(12, LibraryUpgrades.PerPass);
        Assert.Equal(60, LibraryUpgrades.IdlePerPass);
        Assert.Equal(LibraryUpgrades.IdlePerPass, LibraryUpgrades.PassSize(quiet: true, slskdBusy: false, waiting: 0));
        // never piles up: songs still waiting their turn count against the pass
        Assert.Equal(LibraryUpgrades.IdlePerPass - 5, LibraryUpgrades.PassSize(quiet: true, slskdBusy: false, waiting: 5));
        Assert.Equal(0, LibraryUpgrades.PassSize(quiet: true, slskdBusy: false, waiting: 99));
        Assert.Equal(0, LibraryUpgrades.PassSize(quiet: false, slskdBusy: false, waiting: 99));
        Assert.Equal(TimeSpan.FromMinutes(5), LibraryUpgrades.NextPassIn(idle: true));
        Assert.Equal(TimeSpan.FromHours(1), LibraryUpgrades.NextPassIn(idle: false));
    }

    [Fact]
    public void An_idle_library_pass_puts_more_songs_on_the_list()
    {
        var store = new UpgradeStore(new DataPaths(Path.Combine(dir, "idle")));
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" };
        new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
        var songs = Enumerable.Range(1, 100).Select(i => new Track($"http://jf.test/{i}", $"Song {i}", "Artist", "Album", "Artist", i, 1, 200_000, 0, null, 0, TrackSource.Jellyfin, $"/music/Artist/Song {i}.mp3")).ToList();
        var pass = new LibraryUpgradePass(store, () => [s], _ => songs, t => t.FilePath![7..], () => true, () => true, slskdBusy: () => false, clock: () => new DateTime(2026, 12, 12, 14, 0, 0));
        Assert.Equal(LibraryUpgrades.IdlePerPass, pass.SeedOnce());
        // the next pass tops the list up only to the idle size
        Assert.Equal(0, pass.SeedOnce());
    }

    [Fact]
    public void A_library_pass_still_adds_a_few_while_someone_is_playing()
    {
        var store = new UpgradeStore(new DataPaths(Path.Combine(dir, "playing")));
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" };
        new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
        var songs = Enumerable.Range(1, 100).Select(i => new Track($"http://jf.test/{i}", $"Song {i}", "Artist", "Album", "Artist", i, 1, 200_000, 0, null, 0, TrackSource.Jellyfin, $"/music/Artist/Song {i}.mp3")).ToList();
        var pass = new LibraryUpgradePass(store, () => [s], _ => songs, t => t.FilePath![7..], () => true, () => false, slskdBusy: () => false);
        Assert.Equal(LibraryUpgrades.PerPass, pass.SeedOnce());
    }

    // ---- the fake list ----

    [Fact]
    public void A_fake_is_remembered_across_restarts_and_a_peer_with_two_is_avoided()
    {
        var paths = new DataPaths(Path.Combine(dir, "fakes"));
        var store = new UpgradeStore(paths);
        store.MarkFake("liar", @"a\One.flac");
        Assert.True(new UpgradeStore(paths).IsFake("liar", @"a\One.flac"));
        Assert.False(new UpgradeStore(paths).IsFake("liar", @"a\Two.flac"));
        store.MarkFake("liar", @"a\Three.flac");
        Assert.True(new UpgradeStore(paths).IsFake("liar", @"a\Two.flac"));   // two fakes: nothing more from that peer
        Assert.False(store.IsFake("honest", @"a\One.flac"));
    }

    // ---- the worker ----

    sealed class Mover : IFileMover
    {
        public readonly List<string> Calls = [];
        public readonly Dictionary<string, ProbeFacts> Files = [];
        public readonly Dictionary<string, SpectrumVerdict> Spectra = [];
        public readonly HashSet<string> Unreadable = [];
        public int Probes;
        public Task<bool> CanRetireAsync(CancellationToken ct = default) => Task.FromResult(true);
        public Task<bool> CanCarryTagsAsync(CancellationToken ct = default) => Task.FromResult(true);
        public Task<bool> CarryTagsAsync(string from, string to, CancellationToken ct = default) { Calls.Add($"carry {from} -> {to}"); return Task.FromResult(true); }
        public Task<bool> RetireAsync(string path, CancellationToken ct = default) { Calls.Add("retire " + path); return Task.FromResult(Files.Remove(path)); }
        public Task<ProbeFacts?> ProbeAsync(string path, CancellationToken ct = default)
        {
            Interlocked.Increment(ref Probes);
            if (Unreadable.Contains(path)) return Task.FromResult<ProbeFacts?>(null);
            return Task.FromResult<ProbeFacts?>(Files.TryGetValue(path, out var f) ? f : new ProbeFacts("", 0, 0, 0, 0, Gone: true));
        }
        public Task<SpectrumVerdict?> SpectrumAsync(string path, CancellationToken ct = default) { Calls.Add("spectrum " + path); return Task.FromResult(Spectra.TryGetValue(path, out var v) ? v : null); }
    }

    sealed class Rig
    {
        public required UpgradeStore Store; public required Mover Mover; public required UpgradeWorker Worker;
        public readonly List<string> Singles = [];
        public readonly List<List<string>> Albums = [];
        public Func<UpgradeEntry, UpgradeCopy?> Single = _ => null;
        public Func<UpgradeEntry, UpgradeCopy?> FromAlbum = _ => null;
        /// <summary>Held up inside a song's search, to see several songs being worked on at once.</summary>
        public Func<UpgradeEntry, Task>? Hold;
        public bool Quiet = true;
    }

    static readonly ProbeFacts Flac = new("flac", 44_100, 16, 30_000_000, 200_500);

    UpgradeCopy Filed(Mover m, UpgradeEntry e, string peer = "p2")
    {
        var file = e.File[..e.File.LastIndexOf('.')] + ".flac";
        m.Files[file] = Flac;
        return new UpgradeCopy(new Track($"http://fm/file?path={Uri.EscapeDataString(file)}", e.Title, e.Artist, e.Album, e.Artist, 0, 0, 200_000, 0, null, 0, TrackSource.Cloud), file, 30_000_000, Peer: peer, RemoteFile: @"share\" + e.Title + ".flac");
    }

    Rig Make(params UpgradeEntry[] entries)
    {
        var d = Directory.CreateDirectory(Path.Combine(dir, Guid.NewGuid().ToString("N"))).FullName;
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" };
        new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
        var mover = new Mover();
        var store = new UpgradeStore(new DataPaths(d));
        foreach (var e in entries) { store.Add(e); mover.Files[e.File] = new ProbeFacts("mp3", 44_100, 0, 8_000_000, 200_400); }
        Rig? rig = null;
        var worker = new UpgradeWorker(store, new DownloadLog(new DataPaths(d)), () => true, id => id == "u1" ? s : null, _ => true, _ => mover,
            async (_, e, _, _) => { lock (rig!.Singles) rig.Singles.Add(e.Title); if (rig.Hold is { } h) await h(e); return rig.Single(e); },
            (_, _) => Task.CompletedTask,
            quiet: () => rig!.Quiet,
            fetchAlbum: (_, group, _) => { rig!.Albums.Add(group.Select(g => g.Title).ToList()); return Task.FromResult<IReadOnlyList<UpgradeCopy?>>(group.Select(g => rig.FromAlbum(g)).ToList()); })
        { ReadBackWait = TimeSpan.Zero };
        rig = new Rig { Store = store, Mover = mover, Worker = worker };
        return rig;
    }

    [Fact]
    public async Task One_album_search_swaps_every_song_it_covers()
    {
        var a = E("One"); var b = E("Two"); var c = E("Three");
        var r = Make(a, b, c);
        r.FromAlbum = e => e.Title == "Three" ? null : Filed(r.Mover, e);
        var note = await r.Worker.RunOnceAsync(default);
        Assert.Equal(["One", "Two", "Three"], Assert.Single(r.Albums));
        Assert.Empty(r.Singles);
        Assert.Contains("retire Artist/Album/One.mp3", r.Mover.Calls);
        Assert.Contains("retire Artist/Album/Two.mp3", r.Mover.Calls);
        Assert.Equal(["Three"], r.Store.All().Select(e => e.Title));   // the one the folder lacked waits for its own search
        Assert.Contains("2 of 3", note);
        // and that search is a song search, not the same album search again
        await r.Worker.RunOnceAsync(default);
        Assert.Single(r.Albums);
        Assert.Equal(["Three"], r.Singles);
    }

    [Fact]
    public async Task An_album_search_that_finds_nothing_falls_back_to_the_song_s_own_search()
    {
        var a = E("One"); var b = E("Two");
        var r = Make(a, b);
        r.Single = e => Filed(r.Mover, e);
        await r.Worker.RunOnceAsync(default);
        Assert.Single(r.Albums);
        Assert.Equal(["One"], r.Singles);
        Assert.Contains("retire Artist/Album/One.mp3", r.Mover.Calls);
    }

    [Fact]
    public async Task A_song_alone_on_the_list_is_searched_for_on_its_own()
    {
        var r = Make(E("One"));
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Albums);
        Assert.Equal(["One"], r.Singles);
    }

    [Fact]
    public async Task A_fake_lossless_copy_is_turned_away_and_its_file_remembered()
    {
        var a = E("One");
        var r = Make(a);
        r.Single = e => { var c = Filed(r.Mover, e, peer: "liar"); r.Mover.Spectra[c.File] = new SpectrumVerdict(true, 16_000, 60); return c; };
        await r.Worker.RunOnceAsync(default);
        Assert.DoesNotContain("retire Artist/Album/One.mp3", r.Mover.Calls);     // the old file stays
        Assert.Contains("retire Artist/Album/One.flac", r.Mover.Calls);          // the fake is moved aside
        var e = Assert.Single(r.Store.All());
        Assert.Contains("fake", e.LastNote);
        Assert.Contains("16", e.LastNote);
        Assert.True(r.Store.IsFake("liar", @"share\One.flac"));
        // back in the queue soon: another peer may have the real thing
        Assert.True(e.NextTry < DateTime.UtcNow.AddHours(1));
    }

    [Fact]
    public async Task A_real_lossless_copy_passes_the_spectrum_check()
    {
        var r = Make(E("One"));
        r.Single = e => { var c = Filed(r.Mover, e); r.Mover.Spectra[c.File] = new SpectrumVerdict(false, 21_000, 3); return c; };
        await r.Worker.RunOnceAsync(default);
        Assert.Contains("spectrum Artist/Album/One.flac", r.Mover.Calls);
        Assert.Contains("retire Artist/Album/One.mp3", r.Mover.Calls);
        Assert.Empty(r.Store.All());
    }

    [Fact]
    public async Task A_better_lossy_copy_is_not_spectrum_checked()
    {
        var a = E("One"); a.OwnRip = false; a.FromLibrary = false; a.Source = "ytdl";
        var r = Make(a);
        r.Single = e => Filed(r.Mover, e) with { BetterLossy = true };
        r.Mover.Files[a.File[..^4] + ".flac"] = new ProbeFacts("mp3", 44_100, 0, 30_000_000, 200_500);
        await r.Worker.RunOnceAsync(default);
        Assert.DoesNotContain(r.Mover.Calls, c => c.StartsWith("spectrum"));
    }

    // ---- why 578 due old rips were never worked on (11 Dec): a file the mover could not read was skipped, silently, on every pass ----

    [Fact]
    public async Task A_song_that_cannot_be_read_is_put_back_with_a_note_and_the_next_song_is_worked_on()
    {
        var a = E("Unreadable", album: "A1"); a.FromLibrary = false; a.AddedAt = DateTime.UtcNow.AddDays(-9);
        var b = E("Fine", album: "B1"); b.FromLibrary = false;
        var r = Make(a, b);
        r.Mover.Unreadable.Add(a.File);
        var note = await r.Worker.RunOnceAsync(default);
        Assert.Equal(["Fine"], r.Singles);                                  // it carried on to the next song in the same pass
        Assert.DoesNotContain("idle", note);
        Assert.True(a.NextTry > DateTime.UtcNow.AddMinutes(30));            // not looked at again every pass
        Assert.Contains("read", a.LastNote);
        // and the next pass does not probe it again
        var probes = r.Mover.Probes;
        await r.Worker.RunOnceAsync(default);
        Assert.Equal(probes, r.Mover.Probes);
    }

    // ---- several songs at once ----

    [Fact]
    public void The_worker_runs_four_lanes_a_second_apart_and_looks_every_minute()
    {
        Assert.Equal(4, UpgradeWorker.Lanes);
        Assert.Equal(TimeSpan.FromSeconds(1), UpgradeWorker.BetweenSongs);
        Assert.Equal(TimeSpan.FromMinutes(1), UpgradeWorker.LookEvery);
    }

    static async Task Within(Task t) { if (await Task.WhenAny(t, Task.Delay(10_000)) != t) throw new TimeoutException("the lanes did not work at once"); await t; }

    [Fact]
    public async Task Three_lanes_work_on_three_different_songs_at_once()
    {
        var r = Make(E("One", album: "A1"), E("Two", album: "A2"), E("Three", album: "A3"), E("Four", album: "A4"));
        var started = 0; var all = new TaskCompletionSource();
        r.Hold = _ => { if (Interlocked.Increment(ref started) == 3) all.TrySetResult(); return all.Task; };   // nobody finishes until three are in
        var lanes = Enumerable.Range(0, 3).Select(_ => r.Worker.RunOnceAsync(default)).ToArray();
        await Within(Task.WhenAll(lanes));
        Assert.Equal(3, r.Singles.Distinct().Count());                      // never the same song twice
        Assert.Equal(3, r.Store.All().Count(e => e.Attempts == 1));
    }

    [Fact]
    public async Task While_someone_is_playing_only_one_lane_works_on_library_songs()
    {
        var r = Make(E("One", album: "A1"), E("Two", album: "A2"), E("Three", album: "A3"));
        r.Quiet = false;
        var release = new TaskCompletionSource();
        r.Hold = _ => release.Task;
        var first = r.Worker.RunOnceAsync(default);
        while (r.Singles.Count == 0) await Task.Delay(10);
        var second = await r.Worker.RunOnceAsync(default);                  // a second lane finds nothing it may take
        Assert.StartsWith("idle", second);
        Assert.Single(r.Singles);
        release.SetResult();
        await Within(first);
    }

    [Fact]
    public async Task A_song_someone_asked_for_is_worked_on_while_someone_plays_alongside_a_library_song()
    {
        var own = E("Mine", album: "A9"); own.FromLibrary = false;
        var r = Make(E("One", album: "A1"), own);
        r.Quiet = false;
        var release = new TaskCompletionSource();
        r.Hold = _ => release.Task;
        var first = r.Worker.RunOnceAsync(default);
        while (r.Singles.Count == 0) await Task.Delay(10);
        var second = r.Worker.RunOnceAsync(default);
        while (r.Singles.Count < 2) await Task.Delay(10);
        release.SetResult();
        await Within(Task.WhenAll(first, second));
        Assert.Equal(2, r.Singles.Distinct().Count());
    }

    // owner, 11 Dec ~23:20: "get the flac upgrades going quick when it's night also it doesn't matter about using franks resources"
    [Fact]
    public void At_night_a_quiet_frank_keeps_a_far_longer_list_and_more_lanes()
    {
        Assert.Equal(LibraryUpgrades.NightPerPass, LibraryUpgrades.PassSize(quiet: true, slskdBusy: false, waiting: 0, night: true));
        Assert.Equal(LibraryUpgrades.NightPerPass - 10, LibraryUpgrades.PassSize(quiet: true, slskdBusy: false, waiting: 10, night: true));
        Assert.True(LibraryUpgrades.NightPerPass > LibraryUpgrades.IdlePerPass);
        // someone playing at night: the daytime manners still hold
        Assert.Equal(12, LibraryUpgrades.PassSize(quiet: false, slskdBusy: false, waiting: 0, night: true));
        // owner, 12 Dec: "cant you go so much quikcer": 4 lanes while someone plays, 8 by day when nobody does, 12 at night when nobody does
        int Working(bool night, bool quiet) => Enumerable.Range(0, UpgradeWorker.NightLanes).Count(i => UpgradeWorker.LaneWorks(i, night, quiet));
        Assert.Equal(4, Working(night: false, quiet: false));
        Assert.Equal(4, Working(night: true, quiet: false));
        Assert.Equal(8, Working(night: false, quiet: true));
        Assert.Equal(12, Working(night: true, quiet: true));
    }

    [Theory]
    [InlineData(0, true)] [InlineData(3, true)] [InlineData(6, true)] [InlineData(7, false)] [InlineData(13, false)] [InlineData(23, false)]
    public void Night_is_midnight_to_seven(int hour, bool night) => Assert.Equal(night, LibraryUpgrades.IsNight(new DateTime(2026, 12, 12, hour, 30, 0)));
}
