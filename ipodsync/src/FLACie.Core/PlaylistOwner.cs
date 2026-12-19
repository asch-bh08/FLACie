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

    /// <summary>Someone else's playlist as one the pages can show and play: its songs by their Jellyfin ids. Never saved to the account.</summary>
    public static Playlist AsShared(string server, string jfId, string name, IEnumerable<string> itemIds) =>
        new("jf:" + jfId, name, 0, jfId, itemIds.Select(i => new PlaylistEntry($"{server.TrimEnd('/')}/Audio/{i}/stream?static=true", "", "")).ToList(), Public: false);
}
