using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>The listening log: skips and finishes, no double counting, time order, and folding old plays.</summary>
public class ListenLogTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "flacie-listen-" + Guid.NewGuid().ToString("N"));
    readonly UserSession me = new("local", null, null) { Id = "ann" };
    public void Dispose() { try { Directory.Delete(dir, true); } catch (Exception) { } }

    static long Ms(DateTime utc) => new DateTimeOffset(utc, TimeSpan.Zero).ToUnixTimeMilliseconds();
    static ListenEvent Play(string id, long at, double heard = 100, double length = 200, string path = "/m/a.flac") => new(id, ListenKind.Play, at, path, "A", "X", heard, length);

    [Fact] public void Skip_is_under_30_seconds()
    {
        Assert.True(ListenClass.IsSkip(Play("1", 0, 29)));
        Assert.False(ListenClass.IsSkip(Play("2", 0, 31)));
    }

    [Fact] public void Finish_is_90_percent()
    {
        Assert.True(ListenClass.IsFinish(Play("1", 0, 180)));
        Assert.False(ListenClass.IsFinish(Play("2", 0, 170)));
    }

    // owner, 17 Dec (2c4): "start playing it in a private session": what plays is kept out of the history; a heart is still kept, as it was asked for
    [Fact] public void A_private_session_keeps_plays_out_and_ends_by_itself()
    {
        var store = new ListenLogStore(new DataPaths(dir));
        // the store asks the real clock, so the session starts now (a fixed date stopped being private six hours later, 18 Dec 08:00)
        var clock = DateTime.UtcNow;
        me.GoPrivate(true, clock);
        Assert.True(me.IsPrivate(clock));
        Assert.Equal(0, store.Append(me, [Play("p1", 10)]));
        Assert.Equal(1, store.Append(me, [new ListenEvent("h1", ListenKind.Heart, 11, "/m/a.flac", "A", "X")]));
        Assert.False(me.IsPrivate(clock.AddHours(6).AddMinutes(1)));            // six hours at most
        me.GoPrivate(false, clock);
        Assert.Equal(1, store.Append(me, [Play("p2", 12)]));
        Assert.Equal(["h1", "p2"], store.Read(me).Select(e => e.Id));
    }

    [Fact] public void Append_ignores_an_id_already_kept()
    {
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("1", 10)]);
        store.Append(me, [Play("1", 10), Play("1", 10)]);
        Assert.Single(store.Read(me));
        Assert.Single(new ListenLogStore(new DataPaths(dir)).Read(me));
    }

    [Fact] public void Read_returns_events_in_time_order()
    {
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("b", 30), Play("a", 10), Play("c", 20)]);
        Assert.Equal(["a", "c", "b"], store.Read(me).Select(e => e.Id));
    }

    [Fact] public void Thin_folds_events_older_than_a_year_into_daily_totals()
    {
        var now = new DateTime(2026, 10, 25, 12, 0, 0, DateTimeKind.Utc);
        var day = now.AddDays(-400).Date;
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("o1", Ms(day.AddHours(9)), 100), Play("o2", Ms(day.AddHours(15)), 50), Play("new", Ms(now.AddDays(-2)), 70)]);
        store.Thin(me, now);
        var got = store.Read(me);
        Assert.Equal(2, got.Count);
        Assert.Equal(150, got[0].Heard);
        Assert.Equal(ListenKind.Play, got[0].Kind);
        Assert.Equal("new", got[1].Id);
        Assert.Equal(70, got[1].Heard);
    }

    string LogFile() => Path.Combine(dir, "listen", "ann.jsonl");

    [Fact] public void Thin_keeps_a_damaged_line_as_it_was()
    {
        var now = new DateTime(2026, 10, 25, 12, 0, 0, DateTimeKind.Utc);
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("o1", Ms(now.AddDays(-400)), 100), Play("new", Ms(now.AddDays(-2)), 70)]);
        File.AppendAllText(LogFile(), "{not json\n");
        store.Thin(me, now);
        Assert.Contains("{not json", File.ReadAllLines(LogFile()));
        Assert.Equal(2, store.Read(me).Count);
    }

    // queue 0y (owner, 12 Dec): every account's listening data is protected. Before Thin rewrites the log, the log as it was is kept as a
    // dated copy (the newest few are kept), so nothing a clean-up does can lose it.
    [Fact] public void Thin_keeps_a_dated_copy_of_the_log_as_it_was_first()
    {
        var now = new DateTime(2026, 10, 25, 12, 0, 0, DateTimeKind.Utc);
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("o1", Ms(now.AddDays(-400)), 100), Play("new", Ms(now.AddDays(-2)), 70)]);
        var before = File.ReadAllText(LogFile());
        store.Thin(me, now);
        var copy = Path.Combine(dir, "listen", "backup", "ann.2026-10-25.jsonl");
        Assert.True(File.Exists(copy));
        Assert.Equal(before, File.ReadAllText(copy));
        for (var d = 1; d <= 12; d++) { store.Append(me, [Play("x" + d, Ms(now.AddDays(d - 400)), 10)]); store.Thin(me, now.AddDays(d)); }
        Assert.Equal(ListenLogStore.BackupsKept, Directory.GetFiles(Path.Combine(dir, "listen", "backup"), "ann.*.jsonl").Length);
    }

    [Fact] public void Append_after_a_torn_last_line_starts_on_a_new_line()
    {
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("1", 10)]);
        File.AppendAllText(LogFile(), "{\"id\":\"tor");
        store.Append(me, [Play("2", 20)]);
        Assert.Contains("2", store.Read(me).Select(e => e.Id));
    }

    [Fact] public void Read_is_kept_in_memory_after_the_first_load()
    {
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("1", 10), Play("2", 5)]);
        Assert.Equal(["2", "1"], store.Read(me).Select(e => e.Id));
        File.WriteAllText(LogFile(), "");   // the file is not read again: what Read hands back is the copy in memory
        Assert.Equal(["2", "1"], store.Read(me).Select(e => e.Id));
        store.Append(me, [Play("3", 7)]);
        Assert.Equal(["2", "3", "1"], store.Read(me).Select(e => e.Id));
    }

    [Fact] public void Read_hands_back_a_snapshot_that_later_appends_do_not_change()
    {
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("1", 10)]);
        var before = store.Read(me);
        store.Append(me, [Play("2", 20)]);
        Assert.Single(before);
        Assert.Equal(2, store.Read(me).Count);
    }

    [Fact] public void Read_after_Thin_shows_the_folded_log_without_reading_the_file()
    {
        var now = new DateTime(2026, 10, 25, 0, 0, 0, DateTimeKind.Utc);
        var store = new ListenLogStore(new DataPaths(dir));
        store.Append(me, [Play("a", Ms(now.AddDays(-400))), Play("b", Ms(now.AddDays(-400).AddHours(1))), Play("c", Ms(now.AddDays(-1)))]);
        store.Read(me);
        store.Thin(me, now);
        File.Delete(LogFile());
        var ids = store.Read(me).Select(e => e.Id).ToList();
        Assert.Equal(2, ids.Count);
        Assert.StartsWith("day:", ids[0]); Assert.Equal("c", ids[1]);
    }
}
