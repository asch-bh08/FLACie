using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>.NET keeps the last 15 patterns of Regex.Replace, IsMatch and Match ready and builds every other one anew. FLACie uses some 240, many of them for each
/// song, so they were built again all the time: 28 times the work, and megabytes to clear away (27 Dec, 4p8).</summary>
public static class Patterns
{
    public const int Kept = 512;
    public static void Keep() => Regex.CacheSize = Math.Max(Regex.CacheSize, Kept);
}
