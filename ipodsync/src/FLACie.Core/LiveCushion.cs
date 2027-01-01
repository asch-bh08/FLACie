using System.Globalization;

namespace FLACie.Core;

/// <summary>
/// How many seconds of sound one listener's station is kept behind its live moment as a cushion (1w7). A line nobody knows yet starts with [Most], so a hold-up of 8 s is
/// not heard; each stretch of calm listening takes half a second off, for the next time a station is joined, down to [Least]; one hold-up of [LongSecs] puts all of it back, and
/// what it lasted is remembered: for many hours of listening the cushion stays big enough for another like it. Never in the middle of listening: nothing is skipped or sped up.
/// The phone has the same rule (LiveCushion.kt).
/// </summary>
public sealed class LiveCushion
{
    /// <summary>[Least]: a station that freezes is taken up again within 5 s (LiveFeed: Silence and Patient), and that must not be heard.</summary>
    public const double Most = LiveEdge.KeepSecs, Least = 5.5, Step = 0.5;
    /// <summary>Nothing for this long is a hold-up: a good line brings a piece every 0.4 to 1.6 s.</summary>
    public const double LongSecs = 3;
    /// <summary>Longer than this is a computer that slept or a page put away: it says nothing about the line.</summary>
    public const double AwaySecs = 60;
    /// <summary>The calm seconds each [Step] costs, and each [Step] below what the longest hold-up asked for.</summary>
    public const double Calm = 150, Forget = 7200;
    /// <summary>A cushion for a hold-up is this much longer than it.</summary>
    public const double Spare = 2;
    /// <summary>Browsers play whole blocks of this many bytes only: the last one is in hand but can't be heard yet.</summary>
    public const int Block = 32 * 1024;

    public double Keep { get; private set; } = Most;
    double calm, floor = Least; double? last;

    /// <summary>A sign of life from the line at second [now] of any clock. True when something worth remembering changed.</summary>
    public bool Came(double now)
    {
        var since = last is { } l ? now - l : 0; last = now;
        if (since is < 0 or > AwaySecs) return false;
        if (since >= LongSecs) return HeldUp(since);
        calm += since;
        if (Keep > floor) { if (calm < Calm) return false; calm = 0; Keep = Math.Max(floor, Keep - Step); return true; }
        if (floor <= Least || calm < Forget) return false;
        calm = 0; floor = Math.Max(Least, floor - Step); return true;
    }
    /// <summary>The line held the sound up for [secs]; without them, the sound ran out.</summary>
    public bool HeldUp(double secs = Most)
    {
        var (k, f) = (Keep, floor); calm = 0; Keep = Most; floor = Math.Max(floor, Math.Min(Most, secs + Spare));
        return k != Keep || f != floor;
    }
    /// <summary>Paused, or another station: the time until the next sign says nothing.</summary>
    public void Rest() => last = null;

    public string Encode() => string.Create(CultureInfo.InvariantCulture, $"{Keep:0.0} {floor:0.0}");
    public static LiveCushion Decode(string? s)
    {
        var c = new LiveCushion(); var p = (s ?? "").Split(' ');
        if (p.Length == 2 && double.TryParse(p[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var k) && double.TryParse(p[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var f)
            && k is >= Least and <= Most && f is >= Least and <= Most) (c.Keep, c.floor) = (k, f);
        return c;
    }

    /// <summary>The seconds to keep for one join. [phone]: what an app asks for itself; [browser]: what is known of a browser's line, to which the block it can't play yet is added;
    /// neither known, or a station that [pauses] itself: all of it.</summary>
    public static double For(double? phone, double? browser, double perSec, bool pauses) =>
        pauses || (phone ?? browser + Block / perSec) is not { } k || !double.IsFinite(k) ? Most : Math.Clamp(k, Least, Most);
}
