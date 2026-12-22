using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3w4 (owner, 21 Dec: as many songs lossless as is reasonable, "…"): a number of songs a day, at night.</summary>
public class UpgradeBudgetTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "flacie-budget-" + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    DateTime now = new(2026, 12, 22, 2, 0, 0);
    UpgradeBudget Budget() => new(new DataPaths(dir), () => now);

    [Fact]
    public void Sixty_a_night_unless_told_otherwise()
    {
        var b = Budget();
        Assert.Equal((60, true), (b.PerDay, b.NightOnly));
        Assert.Equal(60, Enumerable.Range(0, 200).Count(i => b.TryTake("u1", "s" + i)));
        Assert.Equal("Done for today", b.Waiting());
    }

    [Theory, InlineData(0, true), InlineData(6, true), InlineData(7, false), InlineData(13, false), InlineData(23, false)]
    public void By_day_it_waits_for_midnight_unless_the_day_is_allowed(int hour, bool works)
    {
        now = new DateTime(2026, 12, 22, hour, 30, 0);
        var b = Budget();
        Assert.Equal(works, b.TryTake("u1", "a"));
        Assert.Equal(works ? null : "Waiting for midnight", b.Waiting());
        b.Set(60, nightOnly: false);
        Assert.Null(b.Waiting());
    }

    [Fact]
    public void A_restart_keeps_the_days_count_and_a_new_day_starts_again()
    {
        var b = Budget(); b.Set(30, true);
        for (var i = 0; i < 30; i++) b.TryTake("u1", "s" + i);
        b.Swapped(30_000_000); b.Swapped(20_000_000);
        b = Budget();
        Assert.False(b.TryTake("u1", "more"));
        Assert.Equal((30, 2), (b.Today.Looked, b.Today.Swapped));
        now = now.AddDays(1);
        Assert.True(b.TryTake("u1", "more"));
        Assert.Equal((2, 50_000_000L), b.Week());
        now = now.AddDays(7);
        Assert.Equal((0, 0L), b.Week());
    }

    [Fact]
    public void One_song_counts_once_a_day_and_off_is_off()
    {
        var b = Budget();
        Assert.True(b.TryTake("u1", "a")); Assert.True(b.TryTake("u1", "a"));
        Assert.Equal(1, b.Today.Looked);
        b.Set(0, false);
        Assert.False(b.TryTake("u1", "b")); Assert.Equal("Off", b.Waiting());
    }

    [Fact]
    public void A_damaged_file_starts_afresh()
    {
        Directory.CreateDirectory(dir); File.WriteAllText(Path.Combine(dir, UpgradeBudget.FileName), "{ half");
        Assert.Equal(60, Budget().PerDay);
    }

    [Fact]
    public void The_share_counts_only_songs_whose_file_type_is_known()
    {
        static Track T(string title, string? file) => new($"http://jf.test/{title}", title, "A", "B", "A", 1, 1, 1000, 0, null, 0, TrackSource.Jellyfin, file);
        Assert.Equal((2, 3), LibraryUpgrades.Share([T("a", "/m/a.flac"), T("b", "/m/b.wav"), T("c", "/m/c.mp3"), T("d", null)]));
    }

    // ---- the worker keeps to it ----

    sealed class Mover : IFileMover
    {
        public Task<ProbeFacts?> ProbeAsync(string file, CancellationToken ct = default) => Task.FromResult<ProbeFacts?>(new("mp3", 44_100, 0, 8_000_000, 200_000));
        public Task<bool> CanRetireAsync(CancellationToken ct = default) => Task.FromResult(true);
        public Task<bool> CanCarryTagsAsync(CancellationToken ct = default) => Task.FromResult(true);
        public Task<bool> RetireAsync(string file, CancellationToken ct = default) => Task.FromResult(true);
        public Task<bool> CarryTagsAsync(string from, string to, CancellationToken ct = default) => Task.FromResult(true);
    }

    (UpgradeWorker Worker, List<string> Looked) Worker(UpgradeBudget b, IEnumerable<UpgradeEntry> entries, bool room = true)
    {
        var store = new UpgradeStore(new DataPaths(Path.Combine(dir, "w")));
        foreach (var e in entries) store.Add(e);
        var people = new[] { "u1", "u2" }.ToDictionary(id => id, id =>
        {
            var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", id, id, "tok"), null) { Id = id };
            new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
            return s;
        });
        var looked = new List<string>();
        return (new UpgradeWorker(store, new DownloadLog(new DataPaths(dir)), () => true, people.GetValueOrDefault, _ => true, _ => new Mover(),
            (s, e, _, _) => { looked.Add(s.Id + " " + e.Title); return Task.FromResult<UpgradeCopy?>(null); }, (_, _) => Task.CompletedTask,
            fetchAlbum: (s, g, _) => { looked.AddRange(g.Select(e => s.Id + " " + e.Title)); return Task.FromResult<IReadOnlyList<UpgradeCopy?>>(g.Select(_ => (UpgradeCopy?)null).ToList()); },
            budget: b, roomToSpare: _ => room), looked);
    }

    static UpgradeEntry E(string title, string user = "u1", string album = "", bool library = true) => new()
    { UserId = user, Artist = "Artist " + title, Title = title, Album = album, DurationMs = 200_000, File = user + title + ".mp3", Format = "mp3", OwnRip = true, FromLibrary = library };

    static async Task<string> Drain(UpgradeWorker w) { for (var i = 0; i < 100; i++) if (await w.RunOnceAsync(default) is var n && n.StartsWith("idle")) return n; return "never idle"; }

    [Fact]
    public async Task It_stops_at_the_days_number_shared_fairly_between_people()
    {
        var b = Budget(); b.Set(30, true);
        var (w, looked) = Worker(b, Enumerable.Range(0, 50).SelectMany(i => new[] { E("a" + i), E("b" + i, "u2") }));
        Assert.Contains("wait", await Drain(w));
        Assert.Equal(30, looked.Distinct().Count());
        Assert.Equal(15, looked.Distinct().Count(x => x.StartsWith("u2")));
    }

    [Fact]
    public async Task An_album_search_takes_no_more_songs_than_are_left_today()
    {
        var b = Budget(); b.Set(5, true);
        var album = Enumerable.Range(0, 12).Select(i => { var e = E("t" + i, album: "Album"); e.Artist = "Band"; return e; });
        var (w, looked) = Worker(b, album);
        await Drain(w);
        Assert.Equal(5, looked.Distinct().Count());
        Assert.Equal(5, b.Today.Looked);
    }

    [Fact]
    public async Task A_nearly_full_disk_or_the_day_holds_the_library_back_but_not_a_song_somebody_downloaded()
    {
        var (w, looked) = Worker(Budget(), [E("lib"), E("mine", library: false)], room: false);
        await Drain(w);
        Assert.Equal(["u1 mine"], looked);
        now = now.AddHours(12);
        (w, looked) = Worker(Budget(), [E("lib2"), E("mine2", library: false)]);
        await Drain(w);
        Assert.Equal(["u1 mine2"], looked);
    }
}
