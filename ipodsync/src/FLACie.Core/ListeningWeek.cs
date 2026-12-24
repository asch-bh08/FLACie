namespace FLACie.Core;

/// <summary>The last seven days of listening in one line, for the top right of a wide Home (4h5): how long, and who most of it was. The phone has the same: library/ListeningWeek.kt.</summary>
public static class ListeningWeek
{
    const long Week = 7 * 86_400_000L;

    public static string Line(IEnumerable<ListenEvent>? events, long nowMs)
    {
        double all = 0; Dictionary<string, (double Heard, string Name)> by = new(StringComparer.OrdinalIgnoreCase);
        foreach (var e in events ?? [])
        {
            if (e.Kind != ListenKind.Play || e.Heard <= 0 || e.At <= nowMs - Week || e.At > nowMs + 60_000) continue;
            all += e.Heard;
            if (e.Artist.Length > 0) by[e.Artist] = (by.GetValueOrDefault(e.Artist).Heard + e.Heard, e.Artist);
        }
        var top = by.Values.OrderByDescending(x => x.Heard).ThenBy(x => x.Name, StringComparer.Ordinal).FirstOrDefault();
        return Words((int)(all / 60), top.Name, by.Count);
    }

    /// <summary>"3 h 20 min of music this week, Orbital the most". An artist is named only among others.</summary>
    public static string Words(int minutes, string? artist, int artists) => minutes < 1 ? "Nothing played this week yet"
        : $"{(minutes < 60 ? $"{minutes} min" : minutes % 60 == 0 ? $"{minutes / 60} h" : $"{minutes / 60} h {minutes % 60} min")} of music this week{(artists > 1 && artist is { Length: > 0 } ? $", {artist} the most" : "")}";
}
