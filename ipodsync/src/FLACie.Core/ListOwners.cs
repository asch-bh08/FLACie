using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// Who made a shared playlist (4k5, 25 Dec). Jellyfin never names a playlist's owner, but it does tell each person which playlists are their own: that is kept here as people use
/// FLACie, and the others see the name. Made by someone who never used FLACie: not known, and nothing is said.
/// </summary>
public sealed class ListOwners(string? file = null)
{
    /// <summary>The server's one, kept in a file so a restart knows the names before their owners come back.</summary>
    public static ListOwners Shared { get; set; } = new();

    public sealed record Owner(string Server, string UserId, string Name);
    readonly Dictionary<string, Owner> owners = Read(file);
    static Dictionary<string, Owner> Read(string? file)
    {
        try { return file is null ? [] : SafeFile.ReadToChange<Dictionary<string, Owner>>(file) ?? []; } catch (Exception) { return []; }   // (learned again as people come by)
    }
    static string Key(string server, string list) => server.TrimEnd('/').ToLowerInvariant() + "|" + list.Replace("-", "").ToLowerInvariant();

    /// <summary>All of this person's own playlists, as Jellyfin has just said: any other that was down as theirs is gone.</summary>
    public void Set(JellyfinAccount who, IEnumerable<string> lists)
    {
        var now = lists.Select(l => Key(who.Server, l)).ToHashSet(); var me = new Owner(who.Server, who.UserId, who.UserName);
        lock (owners)
        {
            var gone = owners.Where(o => o.Value.UserId == who.UserId && o.Value.Server == who.Server && !now.Contains(o.Key)).Select(o => o.Key).ToList();
            var fresh = now.Where(k => owners.GetValueOrDefault(k) != me).ToList();
            if (gone.Count == 0 && fresh.Count == 0) return;
            foreach (var k in gone) owners.Remove(k); foreach (var k in fresh) owners[k] = me;
            Save();
        }
    }
    /// <summary>One more of this person's own: just made.</summary>
    public void Add(JellyfinAccount who, string list)
    {
        var me = new Owner(who.Server, who.UserId, who.UserName);
        lock (owners) { if (owners.GetValueOrDefault(Key(who.Server, list)) == me) return; owners[Key(who.Server, list)] = me; Save(); }
    }
    /// <summary>The name of who made it; null when that is not known, or it is [me].</summary>
    public string? NameOf(JellyfinAccount? me, string? list)
    {
        if (me is null || list is null) return null;
        lock (owners) return owners.GetValueOrDefault(Key(me.Server, list)) is { Name.Length: > 0 } o && o.UserId != me.UserId ? o.Name : null;
    }
    void Save() { if (file is not null) try { SafeFile.Write(file, JsonSerializer.Serialize(owners)); } catch (Exception) { /* learned again */ } }
}
