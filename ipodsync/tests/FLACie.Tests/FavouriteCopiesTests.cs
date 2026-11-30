using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Item 40 (owner, 30 Nov): the owner's copied hearts come out of his dad's favourites; his dad's own stay.</summary>
public sealed class FavouriteCopiesTests
{
    static JsonObject Fav(string t, string a, long w) => new() { ["p"] = "/m/" + t, ["t"] = t, ["a"] = a, ["w"] = w };
    static JsonObject Profile(params JsonObject[] favs) => new() { ["v"] = 2, ["favorites"] = new JsonArray(favs), ["favgone"] = new JsonArray() };

    [Fact]
    public void Copies_go_and_the_accounts_own_hearts_stay()
    {
        var owner = Profile(Fav("Just Dance", "Lady Gaga", 100), Fav("Outro", "M83", 200));
        // Dad: the two copies (the owner's times), one of his own, and Outro hearted by himself later (another time)
        var dad = Profile(Fav("Just Dance", "Lady Gaga", 100), Fav("Outro", "M83", 200), Fav("Get A Way", "Maxx", 500), Fav("Outro", "M83", 900));
        var (cleaned, removed) = FavouriteCopies.RemoveCopied(owner, dad, 1000);
        Assert.Equal(2, removed);
        var left = cleaned["favorites"]!.AsArray().Select(f => (string)f!["t"]! + "@" + (long)f!["w"]!).ToList();
        Assert.Equal(["Get A Way@500", "Outro@900"], left);
    }

    [Fact]
    public void Each_one_removed_is_marked_gone_now_so_the_phone_does_not_merge_it_back()
    {
        var owner = Profile(Fav("Just Dance", "Lady Gaga", 100));
        var dad = Profile(Fav("Just Dance", "Lady Gaga", 100));
        var (cleaned, _) = FavouriteCopies.RemoveCopied(owner, dad, 1000);
        var gone = cleaned["favgone"]!.AsArray().Single()!;
        Assert.Equal("Just Dance", (string)gone["t"]!);
        Assert.Equal(1000, (long)gone["w"]!);
        Assert.Equal(1000, (long)cleaned["updated"]!);
    }

    [Fact]
    public void Nothing_copied_leaves_the_profile_as_it_was()
    {
        var (cleaned, removed) = FavouriteCopies.RemoveCopied(Profile(Fav("A", "B", 1)), Profile(Fav("C", "D", 2)), 1000);
        Assert.Equal(0, removed);
        Assert.Null(cleaned["updated"]);
    }

    [Fact]
    public void Hearting_the_song_again_later_brings_it_back()
    {
        // owner, 30 Nov: "what if he wants to fav them later, likes the same song I do?": the removal is marked at the clean-up's time, and a heart
        // given after it is newer, so it wins when his phone syncs (FavoriteSync: the latest of a favourite and a removal wins)
        var owner = Profile(Fav("Just Dance", "Lady Gaga", 100));
        var (cleaned, _) = FavouriteCopies.RemoveCopied(owner, Profile(Fav("Just Dance", "Lady Gaga", 100)), 1000);
        var later = new JsonArray(Fav("Just Dance", "Lady Gaga", 5000));
        var (favs, _) = FavoriteSync.Merge(later, new JsonArray(), cleaned["favorites"]!.AsArray(), cleaned["favgone"]!.AsArray());
        Assert.Contains(favs, f => (string)f!["t"]! == "Just Dance");
    }
}
