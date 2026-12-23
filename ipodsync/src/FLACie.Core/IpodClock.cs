using System.Globalization;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>Where the hands of the iPod's clock stand (Extras &gt; Clock, the 2007 system on), read from the time as the browser writes it ("17:05", "5:05 PM", "5.05"); the face is
/// dark from six in the evening to six in the morning, as it was on the iPod. Null when the time is written in a way it cannot read: then there is no face, never a wrong one.</summary>
public static partial class IpodClock
{
    public readonly record struct Hands(double Hour, int Minute, bool Night);
    public static Hands? Read(string? time)
    {
        if (Time().Match(time ?? "") is not { Success: true } m) return null;
        int h = int.Parse(m.Groups[1].ValueSpan, CultureInfo.InvariantCulture), min = int.Parse(m.Groups[2].ValueSpan, CultureInfo.InvariantCulture); if (h > 23 || min > 59) return null;
        var half = m.Groups[3].Value.ToLowerInvariant(); if (half == "p" && h < 12) h += 12; else if (half == "a" && h == 12) h = 0;
        return new(h % 12 * 30 + min / 2.0, min * 6, h is < 6 or >= 18);
    }
    [GeneratedRegex(@"^\s*([0-9]{1,2})[:.]([0-9]{2})\s*(?:([aApP])\.?\s?[mM]\.?)?\s*$")] private static partial Regex Time();
}
