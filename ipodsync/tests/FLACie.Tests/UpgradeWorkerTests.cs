using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// The upgrade list (spec section 2): a song that arrived below Hi-Res is looked for again in the background, one song at a time, and its file is only
// swapped once the new copy is verified. The old file is moved aside by the file mover (/retire), never deleted, and never before the new one passes.
// These run against a fake file mover and a fake Soulseek fetch.
public class UpgradeWorkerTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-upgrades").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    const string Old = "Artist/Artist - Song.m4a";
    const string New = "Artist/Artist - Song [Hi-Res].flac";

    sealed class FakeMover : IFileMover
    {
        public bool HasRetire = true;
        public readonly List<string> Calls = [];
        public readonly Dictionary<string, ProbeFacts> Files = [];
        public bool HasCarry = true, CarryWorks = true;
        public string? LastError { get; set; }
        public readonly Dictionary<string, int> NotYet = [];   // a file the mover can't read yet: null for this many more probes
        public Task<bool> CanRetireAsync(CancellationToken ct = default) => Task.FromResult(HasRetire);
        public Task<bool> CanCarryTagsAsync(CancellationToken ct = default) => Task.FromResult(HasCarry);
        public Task<bool> CarryTagsAsync(string from, string to, CancellationToken ct = default) { lock (Calls) Calls.Add($"carry {from} -> {to}"); return Task.FromResult(CarryWorks); }
        public bool Unanswered { get; private set; }
        public string? Slow;            // moving this file takes longer than the request waits: no answer, and [SlowDone] says whether it was moved all the same
        public bool SlowDone = true;
        public TimeSpan Takes;          // how long a move takes
        public async Task<bool> RetireAsync(string path, CancellationToken ct = default)
        {
            lock (Calls) Calls.Add("retire " + path);
            await Task.Delay(Takes, ct);
            Unanswered = path == Slow;
            if (Unanswered) { if (SlowDone) Files.Remove(path); return false; }
            return Files.Remove(path);
        }
        public Task<ProbeFacts?> ProbeAsync(string path, CancellationToken ct = default)
        {
            lock (Calls) Calls.Add("probe " + path);
            if (NotYet.TryGetValue(path, out var n) && n > 0) { NotYet[path] = n - 1; return Task.FromResult<ProbeFacts?>(null); }
            return Task.FromResult<ProbeFacts?>(Files.TryGetValue(path, out var f) ? f : new ProbeFacts("", 0, 0, 0, 0, Gone: true));
        }
    }

    sealed class Rig
    {
        public required string Dir; public required UpgradeStore Store; public required DownloadLog Log; public required FakeMover Mover; public required UpgradeWorker Worker; public required UserSession Session;
        public readonly List<bool> Fetches = [];   // each fetch asked for: false = Hi-Res, true = the lossless step
        public Func<bool, UpgradeCopy?> Answer = _ => null;
        public bool Hang, TimesOut;   // the fetch never comes back by itself (a search or transfer lost in a slskd restart)
        public bool Allowed = true;
        public int Rescans;
    }

    static Track Cloud(string file) => new($"http://fm/file?path={Uri.EscapeDataString(file)}", "Song", "Artist", "Album", "Artist", 0, 0, 200_000, 0, null, 0, TrackSource.Cloud);

    Rig Make(bool inLog = true, string oldFile = Old, string source = "ytdl", Func<bool>? quiet = null)
    {
        var d = Directory.CreateDirectory(Path.Combine(dir, Guid.NewGuid().ToString("N"))).FullName;
        var log = new DownloadLog(new DataPaths(d));
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "Dad", "tok"), null) { Id = "u1" };
        new DownloadServices("http://slskd.test", "k", "downloads", "http://fm.test", "k", "", "", "").WriteTo(s.Profile);
        if (inLog) log.Add(new DownloadRecord { Id = "r1", UserId = "u1", Title = "Song", Artist = "Artist", Outcome = "done", Source = source, File = oldFile, FinishedAt = DateTime.UtcNow });
        var mover = new FakeMover();
        mover.Files[oldFile] = new ProbeFacts("aac", 44_100, 0, 6_000_000, 200_400);
        var store = new UpgradeStore(new DataPaths(d));
        Rig? rig = null;
        var worker = new UpgradeWorker(store, log, () => rig!.Allowed, id => id == "u1" ? s : null, _ => true, _ => mover,
            async (_, _, lossless, ct) => { rig!.Fetches.Add(lossless); if (rig.Hang) await Task.Delay(Timeout.Infinite, ct); if (rig.TimesOut) throw new TaskCanceledException("HttpClient.Timeout"); return rig.Answer(lossless); },
            (_, _) => { rig!.Rescans++; return Task.CompletedTask; }, quiet: quiet) { ReadBackWait = TimeSpan.Zero, SongCap = TimeSpan.FromMilliseconds(300) };
        rig = new Rig { Dir = d, Store = store, Log = log, Mover = mover, Worker = worker, Session = s };
        store.Add(new UpgradeEntry { UserId = "u1", Artist = "Artist", Title = "Song", Album = "Album", DurationMs = 200_000, File = oldFile, Format = Path.GetExtension(oldFile).TrimStart('.'), Source = source });
        return rig;
    }

    /// <summary>A Hi-Res copy the fake Soulseek "filed": [facts] is what /probe will say of it.</summary>
    static UpgradeCopy Filed(FakeMover m, ProbeFacts facts, string file = New, long expected = 90_000_000)
    {
        m.Files[file] = facts;
        return new UpgradeCopy(Cloud(file), file, expected);
    }

    static readonly ProbeFacts GoodHiRes = new("flac", 96_000, 24, 90_000_000, 201_000);

    [Fact]
    public async Task The_old_file_is_retired_only_after_the_new_one_verifies()
    {
        var r = Make();
        r.Answer = _ => Filed(r.Mover, GoodHiRes);
        var news = new List<UserSession.News>(); r.Session.NewsCame += news.Add;
        await r.Worker.RunOnceAsync(default);
        // the open pages are told, for this song only (3s5)
        var told = Assert.Single(news); Assert.StartsWith("A lossless copy", told.Text); Assert.Equal(Matching.MatchKey("Song", "Artist"), told.SongKey); Assert.True(told.Text.Length <= 80);
        // the new copy is read before anything is moved, and the old file is the one retired
        var probeNew = r.Mover.Calls.IndexOf("probe " + New);
        var retireOld = r.Mover.Calls.IndexOf("retire " + Old);
        Assert.True(probeNew >= 0 && retireOld > probeNew, string.Join(" | ", r.Mover.Calls));
        Assert.DoesNotContain("retire " + New, r.Mover.Calls);
        Assert.Empty(r.Store.All());                                   // done: off the list
        Assert.Equal(1, r.Rescans);                                    // Jellyfin is asked to look again
        // the new file is in the download log, so it counts as FLACie's own download from now on
        Assert.Contains(r.Log.For("u1"), x => x.Done && x.File == New && x.Kind == "Upgrade");
    }

    [Fact]
    public async Task A_failed_verify_keeps_the_old_file_and_moves_the_new_one_aside()
    {
        var r = Make();
        // a "lossless" copy that is really an mp3 (the lossless step's file read back)
        r.Answer = _ => Filed(r.Mover, new ProbeFacts("mp3", 44_100, 0, 90_000_000, 201_000));
        var news = new List<UserSession.News>(); r.Session.NewsCame += news.Add;
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(news);                                            // nothing came in: nothing is said
        Assert.DoesNotContain("retire " + Old, r.Mover.Calls);
        Assert.Contains("retire " + New, r.Mover.Calls);
        Assert.True(r.Mover.Files.ContainsKey(Old));
        var e = Assert.Single(r.Store.All());
        Assert.Equal(1, e.Attempts);
        Assert.Equal(Old, e.File);
        Assert.InRange(e.NextTry, DateTime.UtcNow.AddMinutes(55), DateTime.UtcNow.AddMinutes(65));
    }

    [Fact]
    public async Task A_copy_of_another_length_or_cut_short_is_not_swapped_in()
    {
        var r = Make();
        r.Answer = _ => Filed(r.Mover, GoodHiRes with { DurationMs = 230_000 });
        await r.Worker.RunOnceAsync(default);
        Assert.DoesNotContain("retire " + Old, r.Mover.Calls);

        var r2 = Make(oldFile: "Artist/Artist - Song.mp3");
        r2.Answer = _ => Filed(r2.Mover, GoodHiRes with { Size = 50_000_000 }, expected: 90_000_000);
        await r2.Worker.RunOnceAsync(default);
        Assert.DoesNotContain("retire Artist/Artist - Song.mp3", r2.Mover.Calls);
    }

    [Fact]
    public async Task Without_retire_on_the_file_mover_nothing_is_downloaded_and_the_list_is_kept()
    {
        var r = Make();
        r.Mover.HasRetire = false;
        r.Answer = _ => Filed(r.Mover, GoodHiRes);
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        Assert.Single(r.Store.All());
        Assert.Equal(0, r.Store.All()[0].Attempts);
    }

    [Fact]
    public async Task Nothing_happens_while_downloads_are_off()
    {
        var r = Make();
        r.Allowed = false;
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        Assert.Single(r.Store.All());
    }

    [Fact]
    public async Task A_file_FLACie_did_not_download_is_never_upgraded()
    {
        var r = Make(inLog: false);
        r.Answer = _ => Filed(r.Mover, GoodHiRes);
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        Assert.DoesNotContain(r.Mover.Calls, c => c.StartsWith("retire"));
        Assert.Empty(r.Store.All());   // it should not have been on the list: taken off
    }

    [Fact]
    public async Task An_old_rip_the_owner_asked_to_upgrade_is_swapped_for_lossless_and_moved_aside()
    {
        // owner, 12 Nov: Music for the Jilted Generation is WMA from an old rip ("…"); not a FLACie download, but put on the list on purpose
        const string wma = "music/The Prodigy/Music for the Jilted Generation/02 Break & Enter.wma";
        var r = Make(inLog: false, oldFile: wma, source: "");
        var e = Assert.Single(r.Store.All()); e.OwnRip = true; e.Format = "wma"; r.Store.Save();
        r.Mover.Files[e.File] = new ProbeFacts("wmav2", 44_100, 0, 6_000_000, 200_400);
        // no Hi-Res anywhere: the lossless step takes a CD-quality FLAC
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 201_000), expected: 30_000_000) : null;
        await r.Worker.RunOnceAsync(default);
        // lossless only, never Hi-Res, for an old rip (owner, 13 Nov: "…")
        Assert.Equal([true], r.Fetches);
        Assert.Contains("retire " + wma, r.Mover.Calls);           // moved aside, not deleted
        Assert.Empty(r.Store.All());                               // done: off the list, no Hi-Res look later
    }

    [Fact]
    public async Task A_song_whose_file_is_gone_leaves_the_list()
    {
        var r = Make();
        r.Mover.Files.Clear();
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        Assert.Empty(r.Store.All());
    }

    [Fact]
    public async Task Nothing_found_waits_an_hour_then_six_hours()
    {
        var r = Make();   // a YouTube copy: lossy, so it is looked for
        await r.Worker.RunOnceAsync(default);
        var e = Assert.Single(r.Store.All());
        Assert.Equal(1, e.Attempts);
        Assert.InRange(e.NextTry, DateTime.UtcNow.AddMinutes(55), DateTime.UtcNow.AddMinutes(65));
        e.NextTry = DateTime.UtcNow.AddSeconds(-1);
        await r.Worker.RunOnceAsync(default);
        Assert.Equal(2, r.Store.All()[0].Attempts);
        Assert.InRange(r.Store.All()[0].NextTry, DateTime.UtcNow.AddHours(5.9), DateTime.UtcNow.AddHours(6.1));
    }

    // owner, 3 Dec: Gold Dust, a CD-quality FLAC already, was swapped for a 24-bit copy on its own; "…"
    [Fact]
    public async Task A_FLAC_already_on_the_list_is_left_alone_and_taken_off()
    {
        var r = Make(oldFile: "Artist/Artist - Song.flac", source: "soulseek");
        r.Mover.Files["Artist/Artist - Song.flac"] = new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_000);
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Store.All());
        Assert.Empty(r.Fetches);
    }

    [Fact]
    public void Only_a_copy_that_is_not_FLAC_goes_on_the_list()
    {
        Assert.True(UpgradeWorker.WantsUpgrade("mp3", "soulseek"));
        Assert.True(UpgradeWorker.WantsUpgrade("m4a", "soulseek"));
        Assert.True(UpgradeWorker.WantsUpgrade("flac", OpenSourceSettings.YtdlId));
        Assert.False(UpgradeWorker.WantsUpgrade("flac", "soulseek"));
        Assert.False(UpgradeWorker.WantsUpgrade("FLAC", "qobuz"));
    }

    [Fact]
    public async Task A_YouTube_copy_with_no_HiRes_anywhere_is_swapped_for_lossless_and_then_done()
    {
        var r = Make();
        const string Lossless = "Artist/Artist - Song.flac";
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), Lossless, 30_000_000) : null;
        await r.Worker.RunOnceAsync(default);
        // one search, for any lossless copy (a Hi-Res one preferred by the search itself): lossless first, Hi-Res a bonus (owner, 10 Dec)
        Assert.Equal([true], r.Fetches);
        Assert.Contains("retire " + Old, r.Mover.Calls);
        // lossless now: off the list, no Hi-Res on its own (owner, 3 Dec)
        Assert.Empty(r.Store.All());
    }

    [Fact]
    public async Task The_list_is_kept_across_a_restart_and_never_has_a_song_twice()
    {
        var r = Make();
        Assert.False(r.Store.Add(new UpgradeEntry { UserId = "u1", Artist = "Artist", Title = "Song", File = "Artist/Artist - Song.mp3" }));
        Assert.True(r.Store.Add(new UpgradeEntry { UserId = "u2", Artist = "Artist", Title = "Song", File = Old }));   // someone else's download is their own
        var again = new UpgradeStore(new DataPaths(r.Dir));
        Assert.Equal(2, again.All().Count);
        Assert.True(File.Exists(Path.Combine(r.Dir, UpgradeStore.FileName)));
    }

    // the library pass (owner, 9 Dec: "…"): a lossy song of the library's own
    // is looked for on all three lanes while nobody is playing and on one lane while someone is, and a song with no lossless copy anywhere is left alone for two weeks

    static UpgradeEntry FromLibrary(Rig r)
    {
        var e = Assert.Single(r.Store.All()); e.OwnRip = true; e.FromLibrary = true; e.Format = "m4a"; r.Store.Save();
        return e;
    }

    [Fact]
    public async Task A_library_song_waits_until_nobody_is_playing()
    {
        // 21 Dec (3w4): gentle again. On 11 Dec one lane took them while someone played; now a day's number is small enough to fit in the quiet hours
        var playing = true;
        var r = Make(inLog: false, source: "", quiet: () => !playing);
        FromLibrary(r);
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        playing = false;
        await r.Worker.RunOnceAsync(default);
        Assert.Equal([true], r.Fetches);   // the lossless race, as for any old rip
    }

    [Fact]
    public async Task A_song_FLACie_downloaded_is_not_swapped_while_someone_listens()
    {
        // 28 Dec (4w9): opened albums were swapped beside the music, Jellyfin read folders again each time, and play took 10 s
        var playing = true;
        var r = Make(quiet: () => !playing);
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        playing = false;
        await r.Worker.RunOnceAsync(default);
        Assert.NotEmpty(r.Fetches);
    }

    [Fact]
    public async Task A_library_song_with_no_lossless_copy_is_not_tried_again_for_two_weeks()
    {
        var r = Make(inLog: false, source: "", quiet: () => true);
        FromLibrary(r);
        await r.Worker.RunOnceAsync(default);
        var e = Assert.Single(r.Store.All());   // kept on the list, so the pass remembers it was tried
        Assert.Equal(1, e.Attempts);
        Assert.InRange(e.NextTry, DateTime.UtcNow.AddDays(13.9), DateTime.UtcNow.AddDays(14.1));
        Assert.Contains("lossless", e.LastNote);
    }

    [Fact]
    public async Task A_library_song_is_swapped_for_lossless_and_leaves_the_list()
    {
        var r = Make(inLog: false, source: "", quiet: () => true);
        FromLibrary(r);
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), "Artist/Artist - Song.flac", 30_000_000) : null;
        await r.Worker.RunOnceAsync(default);
        Assert.Contains("retire " + Old, r.Mover.Calls);
        Assert.Empty(r.Store.All());
    }

    // ---- no lossless copy anywhere: the best quality found (owner, 9 Dec: "…") ----

    [Fact]
    public async Task With_no_lossless_copy_a_YouTube_copy_is_swapped_for_a_320_kbps_one_and_stays_on_the_list()
    {
        var r = Make();
        const string Mp3 = "Artist/Artist - Song.mp3";
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("mp3", 44_100, 0, 8_000_000, 200_500), Mp3, 8_000_000) with { BetterLossy = true } : null;
        await r.Worker.RunOnceAsync(default);
        Assert.Contains("retire " + Old, r.Mover.Calls);
        // still looked for: lossless may turn up later, and the entry now points at the better copy
        var e = Assert.Single(r.Store.All());
        Assert.Equal(Mp3, e.File);
        Assert.Equal("soulseek", e.Source);
        Assert.Contains(r.Log.For("u1"), x => x.Done && x.File == Mp3 && x.Kind == "Upgrade");
    }

    [Fact]
    public async Task The_old_files_tags_go_onto_the_new_copy_before_the_old_file_is_moved_aside()
    {
        // the library fixer corrects tags and covers on the old lossy files: an upgrade must keep them (10 Dec)
        var r = Make();
        const string Lossless = "Artist/Artist - Song.flac";
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), Lossless, 30_000_000) : null;
        await r.Worker.RunOnceAsync(default);
        var carry = r.Mover.Calls.IndexOf($"carry {Old} -> {Lossless}");
        Assert.True(carry >= 0);
        Assert.True(carry < r.Mover.Calls.IndexOf("retire " + Old));
    }

    [Fact]
    public async Task When_the_tags_cannot_be_carried_the_old_file_stays_and_the_new_copy_goes()
    {
        var r = Make();
        const string Lossless = "Artist/Artist - Song.flac";
        r.Mover.CarryWorks = false;
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), Lossless, 30_000_000) : null;
        await r.Worker.RunOnceAsync(default);
        Assert.DoesNotContain("retire " + Old, r.Mover.Calls);
        Assert.Contains("retire " + Lossless, r.Mover.Calls);
        Assert.Equal(Old, Assert.Single(r.Store.All()).File);
    }

    // 15 Dec: 45 upgrades stuck on "tags could not be copied" / "could not be moved aside", and the mover's reason was only in a log a restart
    // had cleared: the entry keeps it, so the next look says why
    [Fact]
    public async Task A_failed_tag_copy_keeps_the_mover_s_reason_with_the_song()
    {
        var r = Make();
        r.Mover.CarryWorks = false; r.Mover.LastError = "carry-tags: 500 bad header";
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), "Artist/Artist - Song.flac", 30_000_000) : null;
        await r.Worker.RunOnceAsync(default);
        Assert.Equal("carry-tags: 500 bad header", Assert.Single(r.Store.All()).LastError);
    }

    // 3s4: the file mover's request waits 30 s and a drive waking up takes longer. The old file was moved, the answer never came, and the new copy was then
    // moved aside as well: the song was gone from the library
    [Fact]
    public async Task An_old_file_moved_without_an_answer_counts_as_moved()
    {
        var r = Make(); r.Mover.Slow = Old;
        r.Answer = _ => Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), "Artist/Artist - Song.flac", 30_000_000);
        Assert.StartsWith("swapped", await r.Worker.RunOnceAsync(default));
        Assert.Equal(["Artist/Artist - Song.flac"], r.Mover.Files.Keys);
    }

    [Fact]
    public async Task With_no_answer_and_the_old_file_still_there_the_new_copy_stays_too()
    {
        var r = Make(); r.Mover.Slow = Old; r.Mover.SlowDone = false;
        r.Answer = _ => Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), "Artist/Artist - Song.flac", 30_000_000);
        await r.Worker.RunOnceAsync(default);
        Assert.Contains(Old, r.Mover.Files.Keys); Assert.Contains("Artist/Artist - Song.flac", r.Mover.Files.Keys);
        Assert.Contains("could not be moved aside", Assert.Single(r.Store.All()).LastNote);
    }

    [Fact]
    public async Task A_song_s_time_limit_never_cuts_a_swap_in_half()
    {
        var r = Make(); r.Mover.Takes = TimeSpan.FromMilliseconds(600);   // longer than this rig's limit of 300 ms for a song
        r.Answer = _ => Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), "Artist/Artist - Song.flac", 30_000_000);
        Assert.StartsWith("swapped", await r.Worker.RunOnceAsync(default));
        Assert.Equal(["Artist/Artist - Song.flac"], r.Mover.Files.Keys);
    }

    // 10 Dec: five upgrades ended "the new copy could not be read back" just after the copy arrived; the mover reads it a moment later
    [Fact]
    public async Task A_new_copy_the_mover_cannot_read_at_once_is_read_again_before_giving_up()
    {
        var r = Make();
        const string Lossless = "Artist/Artist - Song.flac";
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), Lossless, 30_000_000) : null;
        r.Mover.NotYet[Lossless] = 2;
        await r.Worker.RunOnceAsync(default);
        Assert.Contains("retire " + Old, r.Mover.Calls);
        Assert.DoesNotContain("retire " + Lossless, r.Mover.Calls);
    }

    [Fact]
    public async Task A_new_copy_that_never_reads_back_is_retired_and_the_old_file_stays()
    {
        var r = Make();
        const string Lossless = "Artist/Artist - Song.flac";
        r.Answer = lossless => lossless ? Filed(r.Mover, new ProbeFacts("flac", 44_100, 16, 30_000_000, 200_500), Lossless, 30_000_000) : null;
        r.Mover.NotYet[Lossless] = 99;
        await r.Worker.RunOnceAsync(default);
        Assert.DoesNotContain("retire " + Old, r.Mover.Calls);
        Assert.Contains("retire " + Lossless, r.Mover.Calls);
    }

    [Fact]
    public async Task A_file_mover_that_cannot_carry_tags_runs_no_upgrades()
    {
        var r = Make();
        r.Mover.HasCarry = false;
        await r.Worker.RunOnceAsync(default);
        Assert.Empty(r.Fetches);
        Assert.Single(r.Store.All());
    }

    [Fact]
    public async Task A_lossless_copy_is_still_looked_for_after_the_first_miss()
    {
        var r = Make();
        await r.Worker.RunOnceAsync(default);
        Assert.Equal([true], r.Fetches);
        var e = r.Store.All()[0]; e.NextTry = DateTime.UtcNow.AddMinutes(-1);
        r.Fetches.Clear();
        await r.Worker.RunOnceAsync(default);
        Assert.Equal([true], r.Fetches);
    }

    [Fact]
    public void Only_a_streamed_copy_may_be_swapped_for_a_better_lossy_one()
    {
        Assert.True(UpgradeWorker.MayTakeBetterLossy(new UpgradeEntry { Source = OpenSourceSettings.YtdlId, Format = "opus" }));
        Assert.True(UpgradeWorker.MayTakeBetterLossy(new UpgradeEntry { Source = "soundcloud", Format = "mp3" }));
        // Soulseek's own lossy copy was already the best its race had; an old rip of the library's own is lossless or nothing (13 Nov)
        Assert.False(UpgradeWorker.MayTakeBetterLossy(new UpgradeEntry { Source = "soulseek", Format = "mp3" }));
        Assert.False(UpgradeWorker.MayTakeBetterLossy(new UpgradeEntry { Source = OpenSourceSettings.YtdlId, Format = "opus", OwnRip = true }));
    }

    [Fact]
    public void A_better_lossy_copy_verifies_without_being_lossless()
    {
        Assert.Null(SmartDownloads.Verify(8_000_000, 8_000_000, 200_000, 200_500, "mp3", 0, 44_100, wantHiRes: false, lossyOk: true));
        Assert.NotNull(SmartDownloads.Verify(8_000_000, 8_000_000, 200_000, 200_500, "mp3", 0, 44_100, wantHiRes: false));
    }

    [Fact]
    public void The_better_lossy_pick_takes_320_kbps_first_and_never_less_than_256()
    {
        SlskdFile F(string leaf, int? kbps, long size = 8_000_000, int len = 200) => new("peer", "Music\\" + leaf, size, true, kbps, LengthSec: len);
        var picked = DownloadCoordinator.BetterLossy([F("a.mp3", 192), F("b.mp3", 256), F("c.mp3", 320), F("d.flac", null), F("e.ogg", null, 8_000_000, 200)]);
        // e: 8 MB over 200 s is 320 kbps worked out from its size
        Assert.Equal(["c.mp3", "e.ogg", "b.mp3"], picked.Select(f => f.Leaf));
    }

    // 12 Dec: the lanes sat 9 hours on songs whose search or transfer was lost when slskd restarted; a song now gets a time cap, then waits an hour
    [Fact]
    public async Task A_song_that_never_finishes_is_given_up_after_the_cap_and_waits_an_hour()
    {
        var r = Make();
        r.Hang = true;
        var run = r.Worker.RunOnceAsync(default);
        Assert.Same(run, await Task.WhenAny(run, Task.Delay(10_000)));
        Assert.Contains("took too long", await run);
        var e = Assert.Single(r.Store.All());
        Assert.InRange(e.NextTry, DateTime.UtcNow.AddMinutes(55), DateTime.UtcNow.AddMinutes(65));
        Assert.Contains("took too long", e.LastNote);
    }

    // 12 Dec: an HTTP timeout is a TaskCanceledException; it reached the lane as if the server were stopping, and the lane quit for good
    [Fact]
    public async Task A_request_that_times_out_is_not_taken_for_the_server_stopping()
    {
        var r = Make();
        r.TimesOut = true;
        Assert.Contains("took too long", await r.Worker.RunOnceAsync(default));
        Assert.InRange(Assert.Single(r.Store.All()).NextTry, DateTime.UtcNow.AddMinutes(55), DateTime.UtcNow.AddMinutes(65));
    }
}
