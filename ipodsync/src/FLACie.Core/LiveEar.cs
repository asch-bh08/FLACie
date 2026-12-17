namespace FLACie.Core;

/// <summary>
/// The songs a station plays without naming them, known by their sound (owner, 17 Dec, 2a9: "theres a song playing thoughhh": KISS DANCE sent no name for
/// minutes on end with songs on). While nothing is named, the last ten seconds are matched now and then; what they are is shown as if the station had said
/// it, with where in the song it is. It holds for a while after each match, so a song that has ended doesn't stay up.
/// </summary>
public sealed class LiveEar
{
    /// <summary>How long one match speaks for, from the end of its clip.</summary>
    public const double HoldSecs = 40;
    public const double AgainSecs = 20;
    public sealed record Song(string Artist, string Title, string? Art, double Start, double From, double Until);
    readonly object gate = new();
    readonly List<Song> list = [];
    DateTime last; double quiet = -1; int tries;

    /// <summary>Whether to listen now: nothing has been named since second [quietFrom], [edge] is the last second of sound here. The clip must hold nothing
    /// of the song before, hence the wait. A few quick tries, then one now and then (a presenter, news).</summary>
    public bool Due(double quietFrom, double edge, DateTime now)
    {
        lock (gate)
        {
            if (quiet != quietFrom) { quiet = quietFrom; tries = 0; last = default; }
            return edge - quietFrom >= LiveSound.ClipSecs && (now - last).TotalSeconds >= (tries < 4 && At(edge) is null ? 6 : AgainSecs);
        }
    }
    public void Trying(DateTime now) { lock (gate) last = now; }
    /// <summary>It was listened to, whatever came of it.</summary>
    public void Tried() { lock (gate) tries++; }

    /// <summary>A clip that began at second [from] of the stream is [at] seconds into this song.</summary>
    public void Placed(string artist, string title, string? art, double from, double at)
    {
        lock (gate)
        {
            var until = from + LiveSound.ClipSecs + HoldSecs; var start = from - at;
            if (list.Count > 0 && list[^1] is var l && l.Title == title && l.Artist == artist && Math.Abs(l.Start - start) < 15) { list[^1] = l with { Until = until }; return; }
            var begins = Math.Max(Math.Max(0, quiet), start);
            if (list.Count > 0 && list[^1].Until > begins) list[^1] = list[^1] with { Until = begins };
            list.Add(new(artist, title, art, start, begins, until));
            if (list.Count > 20) list.RemoveAt(0);
        }
    }
    /// <summary>The song heard at second [pos]; null when none is known.</summary>
    public Song? At(double pos) { lock (gate) return list.FindLast(x => x.From <= pos && pos <= x.Until); }
}
