using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class LibraryScansTests
{
    static readonly JellyfinAccount A = new("http://jf", "u", "hms", "t");
    static readonly TimeSpan Quick = TimeSpan.FromMilliseconds(5);

    // owner, 15 Dec: "…": a batch of downloads asks Jellyfin to look
    // at just their artists' folders, never the whole server (a full scan also walks the films and series: 274 % CPU, songs lagging)
    [Fact]
    public async Task Downloads_scan_only_their_own_folders()
    {
        var full = 0; List<string>? folders = null;
        var scans = new LibraryScans(_ => Task.FromResult(false), _ => { full++; return Task.CompletedTask; }, Quick, Quick, TimeSpan.Zero,
            (_, f) => { folders = [.. f]; return Task.CompletedTask; });
        scans.Ask(A, "music/Jeremy Zucker/Jeremy Zucker - orchid.flac");
        var wait = scans.Last!;
        scans.Ask(A, "music/Erasure/Erasure - A Little Respect.flac");
        scans.Ask(A, "music/Jeremy Zucker/Jeremy Zucker - comethru.flac");
        await wait;
        Assert.Equal(0, full);
        Assert.Equal(["music/Erasure", "music/Jeremy Zucker"], folders!.Order());
    }

    [Fact]
    public async Task Songs_that_keep_arriving_are_looked_at_once_when_they_are_all_there()
    {
        var starts = 0;
        var scans = new LibraryScans(_ => Task.FromResult(false), _ => Task.CompletedTask, Quick, Quick, TimeSpan.Zero, (_, _) => { starts++; return Task.CompletedTask; }, quiet: TimeSpan.FromMilliseconds(400));
        for (var i = 0; i < 12; i++) { scans.Ask(A, $"music/Erasure/{i}.flac"); await Task.Delay(40); }
        await scans.Last!;
        Assert.Equal(1, starts);
    }

    [Fact]
    public async Task Nothing_is_looked_at_beside_a_song_someone_hears_but_never_put_off_for_good()
    {
        var listening = true; var starts = 0;
        LibraryScans Make(TimeSpan hold) => new(_ => Task.FromResult(false), _ => Task.CompletedTask, Quick, Quick, TimeSpan.Zero, (_, _) => { starts++; return Task.CompletedTask; }, () => listening, TimeSpan.Zero, hold);
        var scans = Make(TimeSpan.FromMinutes(1));
        scans.Ask(A, "music/Erasure/a.flac"); await Task.Delay(150);
        Assert.Equal(0, starts);
        listening = false; await scans.Last!;
        Assert.Equal(1, starts);
        listening = true;
        scans = Make(TimeSpan.FromMilliseconds(100)); scans.Ask(A, "music/Erasure/b.flac"); await scans.Last!;
        Assert.Equal(2, starts);
        // a better copy in a song's place: Jellyfin has to hear of it now
        scans = Make(TimeSpan.FromMinutes(1)); scans.Ask(A, "music/Erasure/c.flac"); await Task.Delay(50);
        scans.Ask(A, "music/Erasure/a.flac", soon: true); await scans.Last!.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(3, starts);
    }

    [Fact]
    public async Task An_ask_with_no_file_still_gets_a_whole_scan()
    {
        var full = 0; var parts = 0;
        var scans = new LibraryScans(_ => Task.FromResult(false), _ => { full++; return Task.CompletedTask; }, Quick, Quick, TimeSpan.Zero,
            (_, _) => { parts++; return Task.CompletedTask; });
        scans.Ask(A, "music/Erasure/a.flac");
        var wait = scans.Last!;
        scans.Ask(A);
        await wait;
        Assert.Equal(1, full);
        Assert.Equal(0, parts);
    }

    [Fact]
    public void Folders_become_jellyfin_s_own_paths_in_the_music_library_only()
    {
        var vf = JsonNode.Parse("""[{"Name":"Films","CollectionType":"movies","Locations":["/media/Movies/Films"]},{"Name":"Music","CollectionType":"music","Locations":["/media/Movies/music/"]}]""");
        Assert.Equal(["/media/Movies/music/Erasure"], LibraryScans.JellyfinPaths(vf, ["music/Erasure", "Films/Heat"]));
    }

    [Fact]
    public void The_folder_is_the_file_s_own()
    {
        Assert.Equal("music/Tinie Tempah", LibraryScans.FolderOf("music/Tinie Tempah/Tinie Tempah - Pass Out.flac"));
        Assert.Null(LibraryScans.FolderOf("song.flac"));
        Assert.Null(LibraryScans.FolderOf(null));
    }

    [Fact]
    public async Task Many_downloads_while_a_scan_runs_make_one_scan_after_it()
    {
        var busyFor = 3; var starts = 0;
        var scans = new LibraryScans(_ => Task.FromResult(busyFor-- > 0), _ => { Interlocked.Increment(ref starts); return Task.CompletedTask; }, Quick, Quick, TimeSpan.Zero);
        scans.Ask(A);
        var wait = scans.Last!;
        for (var i = 0; i < 10; i++) scans.Ask(A);
        await wait;
        Assert.Equal(1, starts);
        Assert.Same(wait, scans.Last);   // the later asks were folded into the first wait
    }

    [Fact]
    public async Task Never_starts_while_jellyfin_is_scanning()
    {
        var scanning = true; var startedWhileBusy = false;
        var scans = new LibraryScans(_ => Task.FromResult(scanning), _ => { startedWhileBusy = scanning; return Task.CompletedTask; }, Quick, Quick, TimeSpan.Zero);
        scans.Ask(A);
        await Task.Delay(50);
        scanning = false;
        await scans.Last!;
        Assert.False(startedWhileBusy);
    }

    [Fact]
    public async Task Cant_tell_means_ask_as_before()
    {
        var starts = 0;
        var scans = new LibraryScans(_ => throw new UnauthorizedAccessException(), _ => { starts++; return Task.CompletedTask; }, Quick, Quick, TimeSpan.Zero);
        scans.Ask(A);
        await scans.Last!;
        Assert.Equal(1, starts);
    }

    [Fact]
    public async Task A_file_after_the_scan_started_gets_the_next_scan()
    {
        var starts = 0;
        var scans = new LibraryScans(_ => Task.FromResult(false), _ => { starts++; return Task.CompletedTask; }, Quick, Quick, TimeSpan.Zero);
        scans.Ask(A); await scans.Last!;
        scans.Ask(A); await scans.Last!;
        Assert.Equal(2, starts);
    }

    [Fact]
    public async Task Never_more_than_once_a_minute_when_jellyfin_cant_be_read()
    {
        var at = new List<long>();
        var scans = new LibraryScans(_ => throw new UnauthorizedAccessException(), _ => { at.Add(Environment.TickCount64); return Task.CompletedTask; }, Quick, Quick, TimeSpan.FromMilliseconds(300));
        scans.Ask(A); await scans.Last!;
        scans.Ask(A); await scans.Last!;
        Assert.True(at[1] - at[0] >= 280);
    }

    [Fact]
    public void Reads_jellyfins_task_list()
    {
        Assert.True(LibraryScans.ScanRunning(JsonNode.Parse("""[{"Key":"RefreshLibrary","State":"Running"},{"Key":"Other","State":"Idle"}]""")));
        Assert.False(LibraryScans.ScanRunning(JsonNode.Parse("""[{"Key":"RefreshLibrary","State":"Idle"}]""")));
        Assert.False(LibraryScans.ScanRunning(null));
    }

    [Fact]
    public async Task A_scan_Jellyfin_did_not_answer_is_asked_for_again_with_the_same_folders()
    {
        var asked = new List<string>();
        var scans = new LibraryScans(_ => Task.FromResult(false), _ => Task.CompletedTask, Quick, Quick, TimeSpan.Zero,
            startFolders: (_, f) => { asked.Add(string.Join(",", f)); return asked.Count < 3 ? throw new HttpRequestException("restarting") : Task.CompletedTask; });
        scans.Ask(A, "music/Erasure/a.flac"); await scans.Last!;
        Assert.Equal(["music/Erasure", "music/Erasure", "music/Erasure"], asked);
    }

    [Fact]
    public async Task Someone_who_may_not_start_a_scan_has_theirs_started_by_the_account_that_could()
    {
        var other = A with { UserId = "someone" };
        var by = new List<string>();
        var scans = new LibraryScans(_ => Task.FromResult(false), a =>
        {
            by.Add(a.UserId);
            return a.UserId == "someone" ? throw new HttpRequestException("no", null, System.Net.HttpStatusCode.Forbidden) : Task.CompletedTask;
        }, Quick, Quick, TimeSpan.Zero);
        scans.Ask(other); await scans.Last!;
        Assert.Equal(["someone"], by);   // refused, nobody else known yet: not asked again and again
        scans.Ask(A); await scans.Last!;
        scans.Ask(other); await scans.Last!;
        Assert.Equal(["someone", A.UserId, "someone", A.UserId], by);
    }
}
