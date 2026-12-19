using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// "Shared with you" on the web (owner, 18 Dec, 2g2: "Yeah just do shared with you"): a Jellyfin playlist someone else made and shared with you (or made
/// public) is listed apart, after your own. Whose it is follows the phone's rule (PlaylistMerge.ownedByMe): Jellyfin 10.9+ names no owner, but the
/// owner's own permission says CanEdit, and a person it is shared with is in its Shares.
/// </summary>
public class SharedWithYouTests
{
    static JsonNode J(string s) => JsonNode.Parse(s)!;

    [Fact]
    public void Shared_with_me_by_name_is_theirs()
        => Assert.False(PlaylistOwner.OwnedByMe(200, J("""{"Shares":[{"UserId":"aa-bb","CanEdit":false}]}"""), 200, J("""{"CanEdit":false}"""), "AABB"));

    [Fact]
    public void My_own_says_can_edit()
        => Assert.True(PlaylistOwner.OwnedByMe(200, J("""{"Shares":[]}"""), 200, J("""{"UserId":"u1","CanEdit":true}"""), "u1"));

    [Fact]
    public void Public_and_not_mine_is_theirs()
        => Assert.False(PlaylistOwner.OwnedByMe(200, J("""{"OpenAccess":true,"Shares":[]}"""), 404, null, "u1"));

    [Fact]
    public void An_older_jellyfin_that_cannot_say_counts_it_as_mine()
        => Assert.True(PlaylistOwner.OwnedByMe(404, null, 404, null, "u1"));

    [Fact]
    public void A_shared_playlist_plays_as_library_songs()
    {
        var p = PlaylistOwner.AsShared("http://jf.test", "pl9", "Dad's mix", ["0123456789abcdef0123456789abcdef", "fedcba9876543210fedcba9876543210"]);
        Assert.Equal("jf:pl9", p.Id);
        Assert.Equal("pl9", p.JellyfinId);
        Assert.Equal(["http://jf.test/Audio/0123456789abcdef0123456789abcdef/stream?static=true", "http://jf.test/Audio/fedcba9876543210fedcba9876543210/stream?static=true"], p.Entries.Select(e => e.Path));
        Assert.Equal("0123456789abcdef0123456789abcdef", Matching.JellyfinIdIn(p.Entries[0].Path));
    }
}
