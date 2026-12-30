namespace FLACie.Core;

/// <summary>
/// F21: the songs really listened to, for Home's "Frequently played" row (the phone has the same rules: library/PlayCounts.kt). A real play is heard to
/// 60 % of the song or 4 minutes; a skip (under 30 s heard, not a real play) counts against the song; a play in between counts for nothing. Newer plays
/// weigh more (half-life 30 days). A song needs <see cref="MinReal"/> real plays to show. One entry per song (its match key), best first.
/// </summary>
/// Plays brought in from another service start someone off and give way to what they really play here (<see cref="ImportWeight"/>).
public static class PlayCounts
{
    public const int MinReal = 3;
    const double HalfLifeMs = 30.0 * 86_400_000.0;

    public static bool IsReal(double heard, double length) => heard >= 240 || (length > 0 && heard >= length * 0.6);
    public static bool IsSkip(double heard, double length) => !IsReal(heard, length) && heard < 30;
    /// <summary>Heard so little that something here would take it for a skip (the mixes, the DJ's list of loved songs). Only Next is one: a song left any other way,
    /// for one pressed in a list, a new queue, Previous or a closed page, is not told to the log at all then (30 Dec, 5a0). The phone's looksSkipped.</summary>
    public static bool LooksSkipped(double heard, double length) => !IsReal(heard, length) && (heard < 30 || (length > 0 && heard < length * 0.2));

    /// <summary>A play brought in from Spotify, YouTube Music, Last.fm or Apple Music (<see cref="TasteImport"/>), not one heard in FLACie.</summary>
    public static bool Imported(ListenEvent e) => e.Surface == "import" || e.Context?.StartsWith("import:", StringComparison.Ordinal) == true;

    /// <summary>What a brought-in play is worth beside a real one (1r1): all of it on the first day, half after 50 real plays in FLACie, a fifth after 200.
    /// It never goes to nothing, and a play's age counts on top of it.</summary>
    public static double ImportWeight(IEnumerable<ListenEvent> events)
    {
        int own = 0; var any = false;
        foreach (var e in events)
            if (e.Kind != ListenKind.Play) continue;
            else if (Imported(e)) any = true;
            else if (IsReal(e.Heard, e.Length) && !e.Id.StartsWith("seed:", StringComparison.Ordinal)) own++;
        return any ? 50.0 / (50 + own) : 1;
    }

    /// <summary>One song's listening: the weighted score (real plays up, skips down), its real plays and its skips.</summary>
    public sealed record Stat(double Score, int Real, int Skips);

    /// <summary>Every song's <see cref="Stat"/> by match key.</summary>
    public static Dictionary<string, Stat> Scores(IEnumerable<ListenEvent> events, long nowMs)
    {
        var d = new Dictionary<string, Stat>(); events = events as IReadOnlyCollection<ListenEvent> ?? events.ToList(); var brought = ImportWeight(events);
        foreach (var e in events)
        {
            if (e.Kind != ListenKind.Play) continue;
            var key = Matching.MatchKey(e.Title, e.Artist);
            var w = Math.Pow(0.5, Math.Max(0, nowMs - e.At) / HalfLifeMs) * (Imported(e) ? brought : 1);
            var s = d.GetValueOrDefault(key) ?? new(0, 0, 0);
            if (IsReal(e.Heard, e.Length)) d[key] = s with { Score = s.Score + w, Real = s.Real + 1 };
            else if (IsSkip(e.Heard, e.Length)) d[key] = s with { Score = s.Score - w, Skips = s.Skips + 1 };
        }
        return d;
    }

    /// <summary>The plays of the listening log, ranked: each song's newest play (for its path, title and artist), most listened first.</summary>
    public static List<ListenEvent> Rank(IEnumerable<ListenEvent> events, long nowMs)
    {
        Dictionary<string, double> score = []; Dictionary<string, int> real = []; Dictionary<string, ListenEvent> last = [];
        events = events as IReadOnlyCollection<ListenEvent> ?? events.ToList(); var brought = ImportWeight(events);
        foreach (var e in events)
        {
            if (e.Kind != ListenKind.Play) continue;
            var key = Matching.MatchKey(e.Title, e.Artist);
            var w = Math.Pow(0.5, Math.Max(0, nowMs - e.At) / HalfLifeMs) * (Imported(e) ? brought : 1);
            if (IsReal(e.Heard, e.Length))
            {
                score[key] = score.GetValueOrDefault(key) + w; real[key] = real.GetValueOrDefault(key) + 1;
                if (!last.TryGetValue(key, out var l) || e.At > l.At) last[key] = e;
            }
            else if (IsSkip(e.Heard, e.Length)) score[key] = score.GetValueOrDefault(key) - w;
        }
        return real.Where(r => r.Value >= MinReal && score.GetValueOrDefault(r.Key) > 0).Select(r => r.Key)
            .OrderByDescending(k => score[k]).ThenByDescending(k => last[k].At).ThenBy(k => k, StringComparer.Ordinal)
            .Select(k => last[k]).ToList();
    }
}
