using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// Playlists per person (owner, 17 Dec, 1y5: "make playlsits now per user not shared ... for the playlsits on my libary now jsut make them public but anynew
/// ones created make private and an option to be public"; 2d1: "share --- make publci is an option , then share list of uyseres").
/// </summary>
public class PlaylistShareTests
{
    static UserSession Me() => new("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null) { Id = "u1" };

    [Fact]
    public void A_playlist_from_before_is_public_and_a_new_one_is_private()
    {
        var s = Me();
        s.Profile["playlists"] = new JsonArray(new JsonObject { ["id"] = "old", ["n"] = "Old one", ["m"] = 1L, ["tracks"] = new JsonArray() });
        var made = s.CreatePlaylist("New one");
        Assert.True(s.Playlists.Single(p => p.Id == "old").Public);
        Assert.False(s.Playlists.Single(p => p.Id == made.Id).Public);
        Assert.Empty(s.Playlists.Single(p => p.Id == made.Id).With);
    }

    [Fact]
    public void Make_public_and_sharing_with_people_one_by_one_are_kept_and_change_the_stamp()
    {
        var s = Me(); var p = s.CreatePlaylist("Road trip"); var rev = s.PlaylistsRevision;
        s.SetPlaylistPublic(p.Id, true);
        Assert.True(s.Playlists.Single().Public); Assert.NotEqual(rev, s.PlaylistsRevision); rev = s.PlaylistsRevision;
        s.SharePlaylist(p.Id, "dad-id", true); s.SharePlaylist(p.Id, "sam-id", true); s.SharePlaylist(p.Id, "dad-id", true);
        Assert.Equal(["dad-id", "sam-id"], s.Playlists.Single().With);
        Assert.NotEqual(rev, s.PlaylistsRevision);
        s.SharePlaylist(p.Id, "dad-id", false);
        Assert.Equal(["sam-id"], s.Playlists.Single().With);
        s.SetPlaylistPublic(p.Id, false);
        Assert.False(s.Playlists.Single().Public);
    }
}
