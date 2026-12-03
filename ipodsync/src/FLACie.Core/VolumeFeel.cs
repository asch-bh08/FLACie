namespace FLACie.Core;

/// <summary>
/// How the volume moves under a finger or a mouse (owner, 3 Dec: "exponential, so if I swipe fast or drag with the mouse it goes faster"), and the
/// volume dial's numbers. A slow drag moves the level exactly with the pointer; a fast one moves it up to four times as far. The phone has the same
/// rules (VolumeFeel.kt) and the same tests; flacie.js has the same Gain.
/// </summary>
public static class VolumeFeel
{
    /// <summary>Below this speed (px or dp a millisecond) the level follows the pointer one for one.</summary>
    public const double Calm = 0.3;
    public const double MaxGain = 4;

    /// <summary>How many times further the level moves than the pointer did, at this pointer speed: 1 when slow, rising exponentially, at most 4.</summary>
    public static double Gain(double speed) => Math.Min(MaxGain, Math.Exp(Math.Max(0, Math.Abs(speed) - Calm) * 1.6));

    /// <summary>The level after a move of <paramref name="moved"/> (a fraction of the slider or the dial's turn) at that speed, kept within 0..1.</summary>
    public static double Move(double level, double moved, double speed) => Math.Clamp(level + moved * Gain(speed), 0, 1);

    /// <summary>The dial's sweep: 270 degrees, from 7:30 (silent) round to 4:30 (max).</summary>
    public const double Sweep = 270, Start = 135;

    /// <summary>Where the dial's pointer is for a level, in degrees clockwise from 3 o'clock.</summary>
    public static double Angle(double level) => Start + Sweep * Math.Clamp(level, 0, 1);

    /// <summary>The level a 5% tick is on (the dial clicks once each time this changes).</summary>
    public static int Tick(double level) => (int)Math.Floor(Math.Clamp(level, 0, 1) * 20 + 1e-9);

    /// <summary>The level as decibels below full ("-6 dB"); silent is "Silent", full is "0 dB".</summary>
    public static string Db(double level) => level <= 0.0005 ? "Silent" : level >= 0.9995 ? "0 dB" : $"{20 * Math.Log10(level):0.0} dB";

    /// <summary>A song's even-out gain (a multiplier) as "+2.4 dB" or "-3.1 dB"; 1 is "Untouched".</summary>
    public static string GainDb(double factor) => factor <= 0 ? "Silent" : Math.Abs(factor - 1) < 0.005 ? "Untouched" : $"{20 * Math.Log10(factor):+0.0;-0.0} dB";
}
