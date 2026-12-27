namespace FLACie.Core;

/// <summary>
/// Why a station was silent for a listener (1h4, 25 Dec): the radio's log said that a player ran dry, never whose fault it was. The server sees when the station
/// sent nothing; a line that is held back looks fine from here (what is sent waits in the sockets), so when the station kept sending it was the line.
/// </summary>
public static class LiveGap
{
    /// <summary>A silence is heard this long after its trouble began at most: the sound in hand (10 s) and a little.</summary>
    public const double HandSecs = 16;
    /// <summary>Stations send a piece every 0.4 to 1.6 s; from here on it is a pause of theirs.</summary>
    public const double PauseSecs = 2;
    public const string Restarted = "FLACie was started again", Their = "the line to the listener, the station kept sending";

    /// <summary>The silence of [secs] seconds that ended at [now]. [pauses]: when the station sent nothing; [up]: when this server started; [known]: the server has the station's recording.</summary>
    public static string Cause(double secs, DateTime now, DateTime up, IEnumerable<(DateTime From, DateTime To)> pauses, bool known)
    {
        var from = now.AddSeconds(-Math.Max(0, secs) - HandSecs);
        if (up > from) return Restarted;
        var worst = pauses.Where(p => p.To > from && p.From < now).Select(p => (p.To - p.From).TotalSeconds).DefaultIfEmpty(0).Max();
        // (a pause much shorter than what is in hand is not heard: something else held the sound back)
        if (worst >= LiveFeed.Beyond.TotalSeconds - PauseSecs || worst >= PauseSecs && worst >= secs) return $"the station sent nothing for {worst:0.0} s";
        return known ? Their : "not known, the station was not coming in here";
    }
    public static string Line(string station, string where, double secs, double at, string cause) =>
        FormattableString.Invariant($"{station} was silent for {secs:0.0} s {where}, {at:0} s in: ") + cause;
}
