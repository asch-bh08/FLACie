using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// What a station's silences about the song have turned out to be, for one that doesn't mark its adverts: a presenter between two songs, or an ad break.
/// Where nearly every quiet that lasts eight seconds goes on as a break, your song starts over it after eight; where presenters talk longer, later,
/// and twenty-five seconds until enough is known (owner, 17 Dec: the song started late, yet the presenter must never be covered). Kept in [file].
/// </summary>
public sealed class QuietHabit
{
    /// <summary>The careful wait, and the one for a station not known yet.</summary>
    public const double Careful = 25;
    /// <summary>A quiet this long with no song in it was an ad break.</summary>
    const double Break = 60;
    const int Enough = 4, Kept = 20;
    static readonly double[] Waits = [8, 12, 16, 20];
    readonly string? file; readonly object gate = new();
    readonly Dictionary<string, List<double>> quiets = [];

    public QuietHabit(string? file = null)
    {
        this.file = file;
        try { if (file is not null && File.Exists(file)) quiets = JsonSerializer.Deserialize<Dictionary<string, List<double>>>(File.ReadAllText(file)) ?? []; }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { }
    }

    /// <summary>A quiet of [secs] ended; [song]: a song was heard in it that the station never named (kept as minus the length: it was no break).</summary>
    public void Ended(string id, double secs, bool song)
    {
        if (secs is < 2 or > 900) return;   // a blink between two names, or nobody was listening when it ended
        lock (gate)
        {
            if (!quiets.TryGetValue(id, out var l)) quiets[id] = l = [];
            l.Add(Math.Round(song ? -secs : secs, 1));
            if (l.Count > Kept) l.RemoveAt(0);
            try { if (file is not null) File.WriteAllText(file, JsonSerializer.Serialize(quiets)); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    /// <summary>The seconds to wait: the shortest after which at least nine in ten of this station's quiets were breaks.</summary>
    public double Wait(string id)
    {
        lock (gate)
        {
            if (!quiets.TryGetValue(id, out var l)) return Careful;
            foreach (var w in Waits)
            {
                var past = l.Where(q => Math.Abs(q) >= w).ToList();
                if (past.Count >= Enough && past.Count(q => q >= Break) >= past.Count * 0.9) return w;
            }
            return Careful;
        }
    }
}
