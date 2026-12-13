using System.Text.Json;

namespace FLACie.Core;

/// <summary>An account's saved live stations (owner, 13 Dec: "like a radio ... change station, have saved ones"): kept whole (name, address,
/// quality), newest first, in data/radio-saved/[account].json, so they play after a restart without the directory being asked again.</summary>
public sealed class SavedStations(string dir)
{
    readonly object gate = new();
    string File(string account) => Path.Combine(dir, string.Concat(account.Where(char.IsLetterOrDigit)) + ".json");

    public IReadOnlyList<LiveRadio.Station> For(string account)
    {
        lock (gate)
        {
            try { return System.IO.File.Exists(File(account)) ? JsonSerializer.Deserialize<List<LiveRadio.Station>>(System.IO.File.ReadAllText(File(account))) ?? [] : []; }
            catch (Exception e) when (e is JsonException or IOException) { return []; }
        }
    }

    public bool Has(string account, string id) => For(account).Any(s => s.Id == id);

    /// <summary>Saves [st] (to the front) or, with [on] false, takes it off.</summary>
    public void Set(string account, LiveRadio.Station st, bool on)
    {
        lock (gate)
        {
            var list = For(account).Where(s => s.Id != st.Id).ToList();
            if (on) list.Insert(0, st);
            Directory.CreateDirectory(dir);
            var tmp = File(account) + ".tmp";
            System.IO.File.WriteAllText(tmp, JsonSerializer.Serialize(list));
            System.IO.File.Move(tmp, File(account), true);
        }
    }
}
