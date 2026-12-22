using System.Reflection;
using FLACie.Core;
using FLACie.Server;
using Microsoft.JSInterop;
using Xunit;

namespace FLACie.Tests;

/// <summary>3v2 (22 Dec): a sleep timer that ran out while the music was already paused stopped the next song as soon as it was played, the morning after.</summary>
public class SleepWhilePausedTests
{
    sealed class Js : IJSRuntime
    {
        public readonly List<string> Calls = [];
        public ValueTask<T> InvokeAsync<T>(string id, object?[]? args) { lock (Calls) Calls.Add(id); return ValueTask.FromResult(default(T)!); }
        public ValueTask<T> InvokeAsync<T>(string id, CancellationToken ct, object?[]? args) => InvokeAsync<T>(id, args);
    }

    static async Task<(PlayerState P, Js Js)> Asleep(TimeSpan endedAgo)
    {
        var js = new Js(); var p = new PlayerState(js);
        await p.SetSleepAsync(SleepMode.Minutes, 15);
        p.OnState(true); p.OnTime(10, 200); p.OnState(false);
        typeof(PlayerState).GetField("sleepEndsUtc", BindingFlags.NonPublic | BindingFlags.Instance)!.SetValue(p, DateTime.UtcNow - endedAgo);
        lock (js.Calls) js.Calls.Clear();
        return (p, js);
    }

    [Fact] public async Task Played_again_long_after_it_ran_out_the_music_goes_on()
    {
        var (p, js) = await Asleep(TimeSpan.FromHours(8));
        p.OnState(true);
        Assert.Equal(SleepMode.Off, p.SleepMode);
        p.OnTime(10.5, 200);
        lock (js.Calls) Assert.DoesNotContain(js.Calls, c => c.EndsWith(".pause", StringComparison.Ordinal));
    }

    [Fact] public async Task Running_out_as_the_next_song_loads_still_stops_the_music()
    {
        var (p, js) = await Asleep(TimeSpan.FromSeconds(3));
        p.OnState(true); p.OnTime(0.5, 200);
        Assert.Equal(SleepMode.Off, p.SleepMode);
        lock (js.Calls) Assert.Contains(js.Calls, c => c.EndsWith(".pause", StringComparison.Ordinal));
    }
}
