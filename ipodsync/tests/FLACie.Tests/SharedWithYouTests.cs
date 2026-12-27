using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// "Shared with you" on the web (owner, 18 Dec, 2g2: "…"): a Jellyfin playlist someone else made and shared with you (or made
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
    // owner, 19-20 Dec (3d2): "…": a public playlist (open to everyone) joins your own; only one shared with you by name stays apart, clearly marked.
    [Fact]
    public void A_public_playlist_is_not_shared_with_me_by_name()
        => Assert.False(PlaylistOwner.SharedToMe(200, J("""{"OpenAccess":true,"Shares":[]}"""), "u1"));

    [Fact]
    public void Named_in_its_shares_and_not_public_is_shared_with_me()
        => Assert.True(PlaylistOwner.SharedToMe(200, J("""{"OpenAccess":false,"Shares":[{"UserId":"aa-bb"}]}"""), "AABB"));

    [Fact]
    public void Public_wins_even_when_i_am_named_too()
        => Assert.False(PlaylistOwner.SharedToMe(200, J("""{"OpenAccess":true,"Shares":[{"UserId":"u1"}]}"""), "u1"));

    [Fact]
    public void Public_ones_count_with_yours_and_named_ones_stay_apart()
    {
        var mine = new Playlist("p1", "Mine", 1, null, []);
        var pub = PlaylistOwner.AsShared("http://jf.test", "pub", "Paper Planes", [], isPublic: true);
        var named = PlaylistOwner.AsShared("http://jf.test", "nm", "Dad's mix", [], isPublic: false);
        var (yours, toYou) = PlaylistOwner.Groups([mine], [pub, named]);
        Assert.Equal(["p1", "jf:pub"], yours.Select(p => p.Id));
        Assert.Equal(["jf:nm"], toYou.Select(p => p.Id));
    }

    // 4m2 (26 Dec): Home's half circle held only the account's own, so all but one were missing where the rest belong to another account on the same server
    [Fact]
    public void Home_has_every_playlist_yours_newest_first_then_the_public_then_the_shared()
    {
        var old = new Playlist("p1", "Old", 1, null, []); var fresh = new Playlist("p2", "New", 9, null, []);
        var pub = PlaylistOwner.AsShared("http://jf.test", "pub", "Paper Planes", [], isPublic: true);
        var named = PlaylistOwner.AsShared("http://jf.test", "nm", "Dad's mix", [], isPublic: false);
        Assert.Equal(["p2", "p1", "jf:pub", "jf:nm"], PlaylistOwner.OnHome([old, fresh], [named, pub]).Select(p => p.Id));
    }
}
