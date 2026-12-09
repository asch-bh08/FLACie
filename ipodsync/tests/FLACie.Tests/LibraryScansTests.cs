using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

public class LibraryScansTests
{
    static readonly JellyfinAccount A = new("http://jf", "u", "hms", "t");
    static readonly TimeSpan Quick = TimeSpan.FromMilliseconds(5);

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
}
