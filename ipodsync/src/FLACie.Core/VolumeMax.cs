namespace FLACie.Core;

/// <summary>
/// Volume to max in one move, for "vibe moments" (owner, 30 Nov), and the same move again goes back to where it was. Shared by the web bar,
/// the mini player and the keyboard; the phone has its own copy (VolumeMax.kt) with the same rule and the same tests.
/// </summary>
public static class VolumeMax
{
    /// <summary>Where the volume goes, and what to remember: below max it goes to max and remembers the level it left; at max it goes back
    /// to that level (or 60% when there is none, say after a reload).</summary>
    public static (double Volume, double? Before) Toggle(double current, double? before) =>
        current < 0.995 ? (1.0, current) : (before is > 0 and < 0.995 ? before.Value : 0.6, null);

    public static bool AtMax(double v) => v >= 0.995;
}
