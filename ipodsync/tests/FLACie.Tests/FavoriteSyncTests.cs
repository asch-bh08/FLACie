using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// Favourites on several devices: whichever happened last wins, adding or removing. Before, devices just added each other's favourites together, so a
/// song unfavourited on one came back from any other that still had it.
/// </summary>
public class FavoriteSyncTests
{
    static JsonArray A(params (string t, long w)[] xs) => new(xs.Select(x => (JsonNode)new JsonObject { ["p"] = "/m/" + x.t, ["t"] = x.t, ["a"] = "Artist", ["w"] = x.w }).ToArray());
    static string[] Titles(JsonArray a) => a.OfType<JsonObject>().Select(o => o["t"]!.GetValue<string>()).OrderBy(x => x).ToArray();

    [Fact]
    public void Favourites_from_both_sides_are_kept()
    {
        var (favs, _) = FavoriteSync.Merge(A(("One", 10)), [], A(("Two", 20)), []);
        Assert.Equal(["One", "Two"], Titles(favs));
    }

    [Fact]
    public void A_removal_elsewhere_after_the_favourite_removes_it_here()
    {
        var (favs, gone) = FavoriteSync.Merge(A(("One", 10), ("Two", 10)), [], [], A(("One", 50)));
        Assert.Equal(["Two"], Titles(favs));
        Assert.Equal(["One"], Titles(gone));
    }

    [Fact]
    public void A_favourite_made_again_after_its_removal_stays()
    {
        var (favs, _) = FavoriteSync.Merge(A(("One", 90)), [], [], A(("One", 50)));
        Assert.Equal(["One"], Titles(favs));
    }

    [Fact]
    public void An_old_favourite_with_no_time_loses_to_any_removal()
    {
        var old = new JsonArray(new JsonObject { ["p"] = "/m/One", ["t"] = "One", ["a"] = "Artist" });
        var (favs, _) = FavoriteSync.Merge(old, [], [], A(("One", 1)));
        Assert.Empty(favs);
    }

    [Fact]
    public void The_same_song_under_another_path_is_one_favourite()
    {
        var other = new JsonArray(new JsonObject { ["p"] = "jf:abc", ["t"] = "One", ["a"] = "Artist", ["w"] = 5 });
        var (favs, _) = FavoriteSync.Merge(A(("One", 10)), [], other, []);
        Assert.Single(favs);
    }

    [Fact]
    public void A_like_after_a_removal_by_a_device_whose_clock_runs_ahead_stays()
    {
        var s = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null);
        var ahead = DateTimeOffset.UtcNow.AddHours(1).ToUnixTimeMilliseconds();
        s.Profile["favgone"] = A(("One", ahead));
        var t = FavoriteClearTests.T("One");
        JsonArray Of(string k) => (JsonArray)(s.Profile[k] ?? new JsonArray()).DeepClone();
        s.ToggleFavorite(t);
        Assert.Equal(["One"], Titles(FavoriteSync.Merge(Of("favorites"), Of("favgone"), [], A(("One", ahead))).Favorites));
        s.ToggleFavorite(t);
        Assert.Empty(FavoriteSync.Merge(Of("favorites"), Of("favgone"), A(("One", ahead + 1)), []).Favorites);
    }
}

/// <summary>The session's own favourites: removing records the removal; Clear takes them all away and Undo brings them back.</summary>
public class FavoriteClearTests
{
    internal static Track T(string title) => new("/m/" + title + ".flac", title, "Artist", "Album", "Artist", 1, 1, 1000, 2020, null, 0, TrackSource.Local, null, null, "", 0);

    [Fact]
    public void Clear_takes_them_all_away_and_Undo_brings_them_back()
    {
        var s = new UserSession("local", null, null);
        s.ToggleFavorite(T("One")); s.ToggleFavorite(T("Two"));
        var was = s.ClearFavorites();
        Assert.Empty(s.Favorites);
        Assert.Equal(2, (s.Profile["favgone"] as System.Text.Json.Nodes.JsonArray)!.Count);
        s.RestoreFavorites(was);
        Assert.Equal(["Two", "One"], s.Favorites.Select(f => f.Title));
    }

    /// <summary>4u4: two devices' lists put together stand in no order; the page shows the newest like first, one without a time last.</summary>
    [Fact]
    public void The_newest_like_comes_first_however_the_list_is_kept()
    {
        var s = new UserSession("local", null, null);
        static System.Text.Json.Nodes.JsonNode L(string t, long? w)
        {
            var o = new System.Text.Json.Nodes.JsonObject { ["p"] = "/m/" + t, ["t"] = t, ["a"] = "Artist" };
            if (w is { } at) o["w"] = at;
            return o;
        }
        s.Profile["favorites"] = new System.Text.Json.Nodes.JsonArray(L("None", null), L("Old", 1), L("New", 3), L("Mid", 2));
        Assert.Equal(["New", "Mid", "Old", "None"], s.Favorites.Select(f => f.Title));
    }

    [Fact]
    public void Likes_of_one_moment_stand_the_same_however_the_list_is_kept()
    {
        // (FavoriteSyncTest.kt has the same songs: the phone shows this very order)
        static System.Text.Json.Nodes.JsonNode L(string t, string a, long w) => new System.Text.Json.Nodes.JsonObject { ["p"] = "/m/" + t + a, ["t"] = t, ["a"] = a, ["w"] = w };
        System.Text.Json.Nodes.JsonNode[] all() => [L("None B", "x", 0), L("none a", "x", 0), L("Old", "x", 1), L("New", "x", 3), L("Mid", "b", 2), L("mid", "A", 2)];
        var s = new UserSession("local", null, null);
        foreach (var list in new[] { all(), all().Reverse().ToArray() })
        {
            s.Profile["favorites"] = new System.Text.Json.Nodes.JsonArray(list);
            Assert.Equal(["New", "mid", "Mid", "Old", "none a", "None B"], s.Favorites.Select(f => f.Title));
        }
    }

    [Fact]
    public void Undo_after_Clear_keeps_the_order_the_page_had()
    {
        static System.Text.Json.Nodes.JsonNode L(string t, long w) => new System.Text.Json.Nodes.JsonObject { ["p"] = "/m/" + t, ["t"] = t, ["a"] = "Artist", ["w"] = w };
        var s = new UserSession("local", null, null);
        s.Profile["favorites"] = new System.Text.Json.Nodes.JsonArray(L("None", 0), L("Old", 1), L("New", 3), L("Mid", 2));
        s.RestoreFavorites(s.ClearFavorites());
        Assert.Equal(["New", "Mid", "Old", "None"], s.Favorites.Select(f => f.Title));
        Assert.Equal(4, s.Profile["favorites"]!.AsArray().Select(f => f!["w"]!.GetValue<long>()).Distinct().Count());   // (a time each: another device shows the same order)
    }

    [Fact]
    public void A_shared_guest_login_takes_no_ones_Jellyfin_account()
    {
        // everyone with the guest login of a music drive has one session here: a Jellyfin account added to it would get the others' likes, and they that account's (4u4)
        var guest = new UserSession("nas", null, new NasAccount("nas", "music", "", "", ""));
        guest.ToggleFavorite(T("Guests"));
        Assert.Throws<InvalidDataException>(() => guest.AddJellyfin(new JellyfinAccount("http://jf.test", "u1", "anna", "tok")));
        Assert.Null(guest.Jellyfin); Assert.Single(guest.Favorites);
        // one person's own login still takes it
        var named = new UserSession("nas", null, new NasAccount("nas", "music", "", "anna", ""));
        named.AddJellyfin(new JellyfinAccount("http://jf.test", "u1", "anna", "tok")); Assert.NotNull(named.Jellyfin);
    }

    [Fact]
    public void Unfavouriting_is_recorded_for_the_other_devices()
    {
        var s = new UserSession("local", null, null);
        s.ToggleFavorite(T("One")); s.ToggleFavorite(T("One"));
        Assert.Empty(s.Favorites);
        Assert.Single((s.Profile["favgone"] as System.Text.Json.Nodes.JsonArray)!);
    }
}
