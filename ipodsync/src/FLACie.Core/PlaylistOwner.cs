using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>
/// Whose a Jellyfin playlist is, for "Shared with you" (owner, 18 Dec, 2g2). The same rule as the phone's PlaylistMerge.ownedByMe: Jellyfin (10.9+) never
/// names a playlist's owner, but GET /Playlists/{id}/Users/{you} answers CanEdit for the owner, and a person it is shared with is in GET /Playlists/{id}'s
/// Shares. A Jellyfin that can't say (before 10.9: no /Playlists/{id}) is taken as before: yours.
/// </summary>
public static class PlaylistOwner
{
    static string Norm(string? id) => (id ?? "").Replace("-", "").ToLowerInvariant();

    public static bool OwnedByMe(int playlistCode, JsonNode? playlist, int userCode, JsonNode? user, string me)
    {
        if (playlistCode is < 200 or > 299) return true;
        if (playlist?["Shares"] is JsonArray shares && shares.Any(s => Norm(s?["UserId"]?.GetValue<string>()) == Norm(me))) return false;
        if (userCode is < 200 or > 299) return false;
        return user?["CanEdit"]?.GetValue<bool>() == true;
    }

    /// <summary>
    /// Someone else's playlist shared with you by name, not open to everyone (owner, 19-20 Dec, 3d2: "…"). A public one (Jellyfin's OpenAccess) is not: it sits with your own playlists.
    /// </summary>
    public static bool SharedToMe(int playlistCode, JsonNode? playlist, string me)
    {
        if (playlistCode is < 200 or > 299) return false;
        if (playlist?["OpenAccess"] is JsonValue oa && oa.TryGetValue<bool>(out var open) && open) return false;
        return playlist?["Shares"] is JsonArray shares && shares.Any(s => Norm(s?["UserId"]?.GetValue<string>()) == Norm(me));
    }

    /// <summary>
    /// Someone else's playlist as one the pages can show and play: its songs by their Jellyfin ids. Never saved to the account. [isPublic]: open to
    /// everyone, so it is listed with your own (3d2); false: shared with you by name, listed apart under "Shared with you".
    /// </summary>
    public static Playlist AsShared(string server, string jfId, string name, IEnumerable<string> itemIds, bool isPublic = false) =>
        new("jf:" + jfId, name, 0, jfId, itemIds.Select(i => new PlaylistEntry($"{server.TrimEnd('/')}/Audio/{i}/stream?static=true", "", "")).ToList(), Public: isPublic);

    /// <summary>The playlists of others in what Jellyfin shows this account: read only. The public ones are listed with your own, those shared with you by name stay apart (3d2).</summary>
    public static List<Playlist> Others(string server, IEnumerable<ServerPlaylist> all) =>
        all.Where(p => p is { Known: true, Mine: false }).Select(p => AsShared(server, p.Id, p.Name ?? "Playlist", p.ItemIds, isPublic: p.Open)).ToList();

    /// <summary>
    /// The Library and Playlists pages' two groups. Yours: your own, then the public ones (owner, 19-20 Dec, 3d2), all counted in "All N". Shared with
    /// you: only those someone shared with you by name (owner, 18 Dec, 2g2: "…"), each marked "Shared" on its cover.
    /// </summary>
    public static (List<Playlist> Yours, List<Playlist> SharedToYou) Groups(IEnumerable<Playlist> own, IEnumerable<Playlist> others)
    {
        var o = others.ToList();
        return (own.Concat(o.Where(p => p.Public)).ToList(), o.Where(p => !p.Public).ToList());
    }

    /// <summary>
    /// Home's half circle: every playlist the account has, as on the phone (4m2, 26 Dec). Your own newest first, then the public ones, then those shared with you.
    /// It read only your own: once FLACie learned that a playlist belongs to another account on the server, it went to the others and off Home, until one was left.
    /// </summary>
    public static List<Playlist> OnHome(IEnumerable<Playlist> own, IEnumerable<Playlist> others)
    {
        var (yours, sharedToYou) = Groups(own.OrderByDescending(p => p.Modified), others);
        return [.. yours, .. sharedToYou];
    }
}
