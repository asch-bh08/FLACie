namespace FLACie.Core;

/// <summary>A song a station has on or had on. [Ago]: the minutes since it ended (0 for one that is on).</summary>
public sealed record StationSong(string Artist, string Title, string? Art, int Ago = 0);

/// <summary>What each station named, in order, for "Was on" (4l9). Only what was really received while someone had the station on, or what its network's own
/// list said: a time nobody listened has nothing, and nothing is made up for it.</summary>
public sealed class StationHistory
{
    /// <summary>One name the station sent. [Until]: when it was last known to be on. [Url]: its network's record of it, when it has one.</summary>
    public sealed record Entry(string Raw, string Url, DateTime From, DateTime Until, bool Open);
    /// <summary>Not heard of for this long, a name is taken as over since it was last heard of, not since the next one came.</summary>
    static readonly TimeSpan Fresh = TimeSpan.FromSeconds(90);
    /// <summary>Two people's connections to one station are some seconds apart: the song just over is named once more by the later one.</summary>
    static readonly TimeSpan Echo = TimeSpan.FromSeconds(60);
    static readonly TimeSpan Kept = TimeSpan.FromHours(3);
    const int Most = 60;
    readonly Dictionary<string, List<Entry>> all = [];

    /// <summary>The station names [raw] now. [live]: it is being received, so the name before was on until this moment.</summary>
    public void Named(string id, string raw, string url, DateTime now, bool live = true)
    {
        if (raw.Length == 0) return;
        lock (all)
        {
            if (!all.TryGetValue(id, out var l)) all[id] = l = [];
            var last = l.Count > 0 ? l[^1] : null;
            if (last is not null && last.Raw == raw && (last.Open || now - last.Until < Echo)) { l[^1] = last with { Until = now, Open = true, Url = url.Length > 0 ? url : last.Url }; return; }
            if (l.Count > 1 && l[^2].Raw == raw && now - l[^2].Until < Echo) return;
            if (last is { Open: true }) l[^1] = last with { Until = live || now - last.Until < Fresh ? now : last.Until, Open = false };
            l.Add(new(raw, url, now, now, true));
            l.RemoveAll(x => !x.Open && now - x.Until > Kept);
            if (l.Count > Most) l.RemoveAt(0);
        }
    }
    /// <summary>The station names nothing now (adverts, talk), or it is no longer received: the song before is over.</summary>
    public void Quiet(string id, DateTime now)
    {
        lock (all) if (all.TryGetValue(id, out var l) && l.Count > 0 && l[^1].Open) l[^1] = l[^1] with { Until = now, Open = false };
    }
    /// <summary>The name that is on, null when the last one is over.</summary>
    public Entry? On(string id) { lock (all) return all.TryGetValue(id, out var l) && l.Count > 0 && l[^1].Open ? l[^1] : null; }
    /// <summary>What was over by [heard], the moment of the station this listener is at (never a song still to come for them), the latest first.</summary>
    public List<Entry> Was(string id, DateTime heard, DateTime now)
    {
        lock (all) return !all.TryGetValue(id, out var l) ? [] : [.. l.Where(x => !x.Open && x.Until <= heard && now - x.Until < Kept).Reverse()];
    }
    /// <summary>"4 minutes ago", as Up next says it.</summary>
    public static string AgoWords(int minutes) => minutes <= 0 ? "just now" : minutes == 1 ? "1 minute ago" : minutes < 60 ? $"{minutes} minutes ago" : minutes < 120 ? "1 hour ago" : $"{minutes / 60} hours ago";
}
