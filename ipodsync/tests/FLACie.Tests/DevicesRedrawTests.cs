using FLACie.Core;
using FLACie.Server.Components.Shared;
using Xunit;

namespace FLACie.Tests;

/// <summary>Jellyfin sends the device list every few seconds: a page that shows no clock is only drawn again when something about the devices changed.</summary>
public class DevicesRedrawTests
{
    static ConnectSession Phone(string? item = "s1", long pos = 0, bool paused = false, string id = "a", int seen = 0, params string[] queue) =>
        new(id, "Phone", "FLACie", "me", false, true, item, "Song", "Artist", pos, 200_000, paused, queue.ToList(), null, "d" + id, DateTime.UnixEpoch.AddSeconds(seen));

    [Fact] public void A_position_or_a_last_seen_moving_on_is_the_same_devices() =>
        Assert.True(UserComponent.SameDevices([Phone(pos: 1000, seen: 1, queue: ["s1", "s2"])], [Phone(pos: 5000, seen: 5, queue: ["s1", "s2"])]));

    [Fact] public void Another_song_a_pause_a_queue_or_a_device_is_not()
    {
        IReadOnlyList<ConnectSession> was = [Phone(queue: ["s1", "s2"])];
        Assert.False(UserComponent.SameDevices(was, [Phone("s2", queue: ["s1", "s2"])]));
        Assert.False(UserComponent.SameDevices(was, [Phone(paused: true, queue: ["s1", "s2"])]));
        Assert.False(UserComponent.SameDevices(was, [Phone(queue: ["s1", "s3"])]));
        Assert.False(UserComponent.SameDevices(was, []));
        Assert.False(UserComponent.SameDevices(was, [Phone(queue: ["s1", "s2"]), Phone(id: "b")]));
    }
}
