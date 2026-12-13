namespace FLACie.Core;

/// <summary>How hard background work may search Soulseek (owner, 12 Dec ~23:59: "make sure no accoutn bans or crashes"). On 12 Dec twelve upgrade lanes
/// searching 2 s apart got the account cut off by the Soulseek server for good minutes. Background searches are spaced wider than a tap's, and the
/// first sign of Soulseek refusing (slskd not logged in, or not answering) rests every background search: 10 minutes, doubling on each refusal in a
/// row up to an hour. A tap is never held back by it.</summary>
public sealed class SearchPace
{
    public static int GapMs(bool patient) => patient ? SweepGapMs : TapGapMs;
    /// <summary>The gaps (settable for the tests): 2 s after anything for a tap, 6 s for background work.</summary>
    public static int TapGapMs = 2_000, SweepGapMs = 6_000;
    static readonly TimeSpan FirstRest = TimeSpan.FromMinutes(10), LongestRest = TimeSpan.FromHours(1);

    readonly object sync = new();
    DateTime? until;
    TimeSpan next = FirstRest;

    /// <summary>When background searches may start again; null when they may now.</summary>
    public DateTime? RestingUntil(DateTime now) { lock (sync) return until is { } u && u > now ? u : null; }

    public void Refused(DateTime now)
    {
        lock (sync)
        {
            until = now + next;
            next = next * 2 > LongestRest ? LongestRest : next * 2;
        }
    }

    public void Worked() { lock (sync) next = FirstRest; }

    /// <summary>Soulseek refusing or gone: slskd answering 409 (not logged in), 502/503 (down or unreachable), or saying it is disconnected. Not 429 (busy for a moment).</summary>
    public static bool IsRefusal(string message) =>
        message is "HTTP 409" or "HTTP 502" or "HTTP 503" || message.Contains("must be connected and logged in", StringComparison.Ordinal);
}
