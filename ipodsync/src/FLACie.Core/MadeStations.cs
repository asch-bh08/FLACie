using System.Text.Json;

namespace FLACie.Core;

/// <summary>Live stations people made by asking the DJ (owner, 17 Dec, 2b6: "…"): kept in one file, so they are
/// on air after a restart too. Everyone on the same music server can join one; only who made it can take it down or change its songs (by making it again).</summary>
public sealed class MadeStations(string? file = null)
{
    public const string Shelf = "Made by you";
    public const int Least = 5;
    sealed record One(string Server, string Id, string ById, string By, string Name, List<string> Songs);
    readonly object gate = new();
    List<One>? list;
    readonly Dictionary<string, StationDef> defs = [];

    List<One> All()
    {
        if (list is not null) return list;
        // can't be read just now: thrown and read again next time, never taken for "nobody made any" and written back like that
        return list = file is null ? [] : SafeFile.ReadToChange<List<One>>(file) ?? [];
    }

    void Save()
    {
        if (file is null) return;
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file))!);
        SafeFile.WriteKept(file, JsonSerializer.Serialize(list));
    }

    static string Key(string name) => StationSongs.IdOf(name);

    /// <summary>Puts it on air and gives its id: the same one when this person made one of that name before.</summary>
    public string Make(string server, string byId, string by, string name, IReadOnlyList<Track> songs)
    {
        lock (gate)
        {
            var id = "made-" + (StationSongs.Seed(server + "|" + byId + "|" + Key(name)) % 0xFFFFFFFF).ToString("x");
            All().RemoveAll(o => o.Server == server && o.Id == id); defs.Remove(server + "|" + id);
            list!.Add(new(server, id, byId, by, name.Trim(), songs.Select(t => t.JellyfinId).OfType<string>().Distinct().ToList()));
            Save(); return id;
        }
    }

    /// <summary>Takes down the one of that name this person made; false when they have none.</summary>
    public bool Remove(string server, string byId, string name)
    {
        lock (gate)
        {
            var gone = All().Where(o => o.Server == server && o.ById == byId && Key(o.Name) == Key(name)).ToList();
            foreach (var o in gone) { list!.Remove(o); defs.Remove(server + "|" + o.Id); }
            if (gone.Count > 0) Save();
            return gone.Count > 0;
        }
    }

    public List<StationDef> For(string server)
    {
        lock (gate)
        {
            List<One> all; try { all = All(); } catch (IOException) { return []; }   // only for now: looked at again the next time
            return all.Where(o => o.Server == server).Select(o =>
            {
                if (defs.TryGetValue(server + "|" + o.Id, out var d)) return d;
                var ids = o.Songs.ToHashSet(StringComparer.Ordinal);
                return defs[server + "|" + o.Id] = new(o.Id, o.Name, Shelf, (int)(StationSongs.Seed(o.Id) % 50), t => t.JellyfinId is { } j && ids.Contains(j));
            }).ToList();
        }
    }
}
