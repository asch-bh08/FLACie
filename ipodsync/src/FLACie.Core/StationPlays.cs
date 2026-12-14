using System.Text.Json;

namespace FLACie.Core;

/// <summary>An account's live station plays (owner, 14 Dec: "have a frequently played radios and favs and include that into the recommendations"):
/// how often and when each was last played, in data/radio-plays/[account].json. One sitting counts once: a play within half an hour of the last
/// (a reconnect, a skip back) only moves its time.</summary>
public sealed class StationPlays(string dir)
{
    public sealed record Entry(LiveRadio.Station Station, int Count, DateTime LastUtc);
    readonly object gate = new();
    string File(string account) => Path.Combine(dir, string.Concat(account.Where(char.IsLetterOrDigit)) + ".json");

    List<Entry> Read(string account)
    {
        try { return System.IO.File.Exists(File(account)) ? JsonSerializer.Deserialize<List<Entry>>(System.IO.File.ReadAllText(File(account))) ?? [] : []; }
        catch (Exception e) when (e is JsonException or IOException) { return []; }
    }

    public void Played(string account, LiveRadio.Station st, DateTime utcNow)
    {
        lock (gate)
        {
            var list = Read(account);
            var i = list.FindIndex(e => e.Station.Id == st.Id);
            if (i < 0) list.Add(new Entry(st, 1, utcNow));
            else list[i] = list[i] with { Station = st, Count = utcNow - list[i].LastUtc < TimeSpan.FromMinutes(30) ? list[i].Count : list[i].Count + 1, LastUtc = utcNow };
            Directory.CreateDirectory(dir);
            var tmp = File(account) + ".tmp";
            System.IO.File.WriteAllText(tmp, JsonSerializer.Serialize(list.OrderByDescending(e => e.LastUtc).Take(200).ToList()));
            System.IO.File.Move(tmp, File(account), true);
        }
    }

    /// <summary>The most played stations, then the most recent.</summary>
    public IReadOnlyList<LiveRadio.Station> Top(string account, int n)
    {
        lock (gate) return Read(account).OrderByDescending(e => e.Count).ThenByDescending(e => e.LastUtc).Take(n).Select(e => e.Station).ToList();
    }
}
