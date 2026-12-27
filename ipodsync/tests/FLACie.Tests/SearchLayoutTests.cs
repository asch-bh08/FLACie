using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>owner, 25 Nov: "…".</summary>
public class SearchLayoutTests
{
    static readonly string[] Catalog = ["Heads Will Roll (A-Trak Remix)", "Heads Will Roll", "Heads Will Roll - Live", "Heads Will Roll Tonight", "Zero"];

    [Fact]
    public void The_song_asked_for_folds_its_catalog_copies_and_keeps_other_songs()
    {
        var asked = SearchLayout.AskedSong("heads will roll", "Heads Will Roll");
        Assert.Equal("Heads Will Roll", asked);
        var (shown, folded) = SearchLayout.FoldCopies(Catalog, s => s, asked);
        Assert.Equal(["Heads Will Roll Tonight", "Zero"], shown);
        Assert.Equal(["Heads Will Roll (A-Trak Remix)", "Heads Will Roll", "Heads Will Roll - Live"], folded);
    }

    [Fact]
    public void The_artist_may_be_typed_too()
    {
        Assert.Equal("Heads Will Roll", SearchLayout.AskedSong("heads will roll yeah yeah yeahs", "Heads Will Roll"));
        Assert.Equal("Heads Will Roll (Radio Edit)", SearchLayout.AskedSong("Heads Will Roll", "Heads Will Roll (Radio Edit)"));
    }

    [Fact]
    public void A_part_of_a_name_is_not_the_song_asked_for_and_nothing_is_folded()
    {
        Assert.Null(SearchLayout.AskedSong("heads", "Heads Will Roll"));
        Assert.Null(SearchLayout.AskedSong("heads will roll", null));
        var (shown, folded) = SearchLayout.FoldCopies(Catalog, s => s, null);
        Assert.Equal(Catalog, shown);
        Assert.Empty(folded);
    }

    [Fact]
    public void The_top_result_is_the_best_match_of_any_kind_and_a_playlist_can_be_it()
    {
        // owner, 26 Nov: "…"
        Assert.Equal(SearchLayout.TopKind.Playlist, SearchLayout.PickTop(artist: false, album: false, playlist: true, song: true, songExact: false));
        Assert.Equal(SearchLayout.TopKind.Song, SearchLayout.PickTop(false, false, true, true, songExact: true));
        Assert.Equal(SearchLayout.TopKind.Artist, SearchLayout.PickTop(true, true, true, true, false));
        Assert.Equal(SearchLayout.TopKind.Album, SearchLayout.PickTop(false, true, true, true, false));
        Assert.Equal(SearchLayout.TopKind.Song, SearchLayout.PickTop(false, false, false, true, false));
        Assert.Equal(SearchLayout.TopKind.None, SearchLayout.PickTop(false, false, false, false, false));
    }

    [Fact]
    public void Wide_screens_put_the_top_result_and_playlists_side_by_side_narrow_ones_stack()
    {
        Assert.True(SearchLayout.SideBySide(1440));
        Assert.True(SearchLayout.SideBySide(900));
        Assert.False(SearchLayout.SideBySide(899));
        Assert.False(SearchLayout.SideBySide(390));
    }

    // owner, 1 Dec: "luxury" showed HeadBand (album Underground Luxury) on top and hid the song Luxury under the downloads (the phone's tests too)
    [Fact] public void A_catalog_song_named_exactly_beats_a_partial_library_match() =>
        Assert.Equal(1, SearchLayout.CatalogTop("luxury", "HeadBand", ["Luxurious", "Luxury", "Luxury Life"]));

    // owner, 12 Dec ("…", Spotify's): the searches to finish what is typed
    [Fact] public void Completions_finish_the_words_past_searches_first() =>
        Assert.Equal(["heads up", "heads will roll yeah yeah yeahs", "yeah yeah yeahs", "heads will roll a-trak remix yeah yeah yeahs"],
            SearchLayout.Completions("heads", ["Heads up", "dance", "heads"], ["Heads Will Roll Yeah Yeah Yeahs"], ["Yeah Yeah Yeahs"], ["heads will roll yeah yeah yeahs", "Heads Will Roll A-Trak Remix Yeah Yeah Yeahs"]));
    [Fact] public void Completions_never_repeat_what_is_typed_and_stop_at_five()
    {
        Assert.Empty(SearchLayout.Completions("  ", ["a"], ["b"], ["c"], ["d"]));
        var c = SearchLayout.Completions("dance", ["Dance", "dance1", "dance2", "dance3", "dance4", "dance5", "dance6"], [], [], []);
        Assert.Equal(5, c.Count);
        Assert.DoesNotContain("dance", c);
    }
    // owner, 13 Dec ("…"): "…" put an uploader's remix, its artist glued into its title, above
    // DJ BoBo's own song in the library. The song by the artist the search names wins; a remix only when the search asks for one.
    [Fact] public void The_song_by_the_artist_typed_beats_a_remix_with_the_artist_in_its_title() =>
        Assert.Null(SearchLayout.CatalogTop("love is all around dj bobo", "Love is All Around", ["Love is all around-Dj bobo (Jk Donado Remix)"],
            catalogArtists: ["jkdonado"], libraryArtist: "DJ BoBo"));
    [Fact] public void A_remix_is_never_the_top_result_unless_asked_for() =>
        Assert.Equal(1, SearchLayout.CatalogTop("love is all around", null, ["Love Is All Around (Jk Donado Remix)", "Love Is All Around"], catalogArtists: ["jkdonado", "DJ BoBo"]));
    [Fact] public void A_remix_is_the_top_result_when_the_search_says_remix() =>
        Assert.Equal(0, SearchLayout.CatalogTop("love is all around remix", null, ["Love Is All Around (Jk Donado Remix)", "Love Is All Around"], catalogArtists: ["jkdonado", "DJ BoBo"]));
    // owner, 13 Dec (1d1b): DJ BoBo's song in the library is filed under "…": it shows with its own album, from the catalog
    static Track Lib(string album, string aa = "DJ BoBo") => new("/m/x.flac", "Love Is All Around", "DJ BoBo", album, aa, 1, 1, 230_000, 2018, null, 0, TrackSource.Nas);
    [Fact] public void A_song_on_a_greatest_hits_shows_its_own_album() =>
        Assert.Equal("There Is a Party", SearchLayout.OriginalAlbum(Lib("25 Years - Greatest Hits"),
            [new CatalogSong("DJ BoBo", "Love Is All Around", "25 Years - Greatest Hits", null, 0, 0, 0), new CatalogSong("DJ BoBo", "Love Is All Around", "There Is a Party", null, 0, 0, 0)]));
    [Fact] public void A_song_on_its_own_album_keeps_it() =>
        Assert.Null(SearchLayout.OriginalAlbum(Lib("There Is a Party"), [new CatalogSong("DJ BoBo", "Love Is All Around", "Other", null, 0, 0, 0)]));
    [Fact] public void Another_artists_copy_is_never_taken_for_the_original() =>
        Assert.Null(SearchLayout.OriginalAlbum(Lib("Greatest Hits"), [new CatalogSong("Wet Wet Wet", "Love Is All Around", "End of Part One", null, 0, 0, 0)]));
    [Fact] public void The_librarys_exact_song_stays_on_top() => Assert.Null(SearchLayout.CatalogTop("luxury", "Luxury", ["Luxury"]));
    // owner, 12 Dec ~23:15 ("…"): Rockin Moroccin's "…" in the library beat the version people mean
    [Fact] public void An_obscure_library_cover_does_not_beat_the_best_known_version() =>
        Assert.Equal(0, SearchLayout.CatalogTop("you got the love", "You Got the Love", ["You Got the Love", "You've Got the Love"], catalogArtists: ["The Source", "Florence + The Machine"], libraryArtist: "Rockin Moroccin"));
    [Fact] public void The_librarys_copy_of_the_best_known_version_stays_on_top() =>
        Assert.Null(SearchLayout.CatalogTop("you got the love", "You Got the Love", ["You Got the Love"], catalogArtists: ["The Source feat. Candi Staton"], libraryArtist: "The Source"));
    [Fact] public void Your_own_song_still_stays_on_top() =>
        Assert.Null(SearchLayout.CatalogTop("you got the love", "You Got the Love", ["You Got the Love"], libraryBestIsOwn: true, catalogArtists: ["The Source"], libraryArtist: "Rockin Moroccin"));

    // owner, 11 Dec 22:10 ("…"): with nothing in the library, the catalog's best song is the Top result
    [Fact] public void Nothing_in_the_library_makes_the_catalogs_best_the_top_result() =>
        Assert.Equal(0, SearchLayout.CatalogTop("you got the love florence", null, ["You've Got the Love", "Dog Days Are Over"]));
    [Fact] public void The_song_by_the_artist_named_in_the_search_is_the_top_result() =>
        Assert.Equal(1, SearchLayout.CatalogTop("you got the love florence", null, ["You've Got the Love", "You've Got the Love"], catalogArtists: ["Midnite String Quartet", "Florence + The Machine"]));
    [Fact] public void No_catalog_songs_no_top_result() => Assert.Null(SearchLayout.CatalogTop("you got the love florence", null, []));

    // owner, 4 Dec: "bubble gum" put Clairo's "Bubble Gum" (to download) above their own offline "Bubblegum Bitch"
    [Fact] public void Your_own_song_named_like_the_search_beats_a_download() => Assert.Null(SearchLayout.CatalogTop("bubble gum", "Bubblegum Bitch", ["Bubble Gum"], true));
    [Fact] public void A_library_song_never_touched_still_loses_to_the_exact_name() => Assert.Equal(0, SearchLayout.CatalogTop("bubble gum", "Bubblegum Bitch", ["Bubble Gum"], false));
    [Fact] public void Your_own_song_must_be_named_like_the_search() => Assert.Equal(1, SearchLayout.CatalogTop("luxury", "HeadBand", ["Luxurious", "Luxury"], true));
    [Fact] public void Named_like_ignores_spaces()
    {
        Assert.True(SearchLayout.NamedLike("golddust", "Gold Dust"));
        Assert.True(SearchLayout.NamedLike("bubble gum", "Bubblegum Bitch"));
        Assert.False(SearchLayout.NamedLike("gum", "Bubblegum Bitch"));
    }
    [Fact] public void No_exact_catalog_name_leaves_the_librarys_best() => Assert.Null(SearchLayout.CatalogTop("luxury", "HeadBand", ["Luxurious", "Luxury Life"]));

    [Fact] public void A_version_of_the_name_still_counts() => Assert.Equal(0, SearchLayout.CatalogTop("luxury", null, ["Luxury (Remastered)"]));

    // owner, 11 Dec 10:40: a hierarchy: the Top result, then the most relevant other kinds, then ONE songs list, adapted to what was searched
    [Fact] public void An_artist_search_shows_their_albums_first() =>
        Assert.Equal(["albums", "playlists", "artists", "versions"], SearchLayout.KindOrder(SearchLayout.TopKind.Artist, mood: false));

    [Fact] public void A_song_search_shows_its_versions_first() =>
        Assert.Equal(["versions", "albums", "artists", "playlists"], SearchLayout.KindOrder(SearchLayout.TopKind.Song, mood: false));

    [Fact] public void An_album_search_shows_more_albums_then_the_artist() =>
        Assert.Equal(["albums", "artists", "playlists", "versions"], SearchLayout.KindOrder(SearchLayout.TopKind.Album, mood: false));

    [Fact] public void A_mood_or_genre_search_shows_playlists_first() =>
        Assert.Equal(["playlists", "artists", "albums", "versions"], SearchLayout.KindOrder(SearchLayout.TopKind.None, mood: true));

    [Fact] public void A_playlist_search_shows_more_playlists_first() =>
        Assert.Equal(["playlists", "artists", "albums", "versions"], SearchLayout.KindOrder(SearchLayout.TopKind.Playlist, mood: false));

    // owner, 11 Dec ~23:10: the same recording from several places is one row; a different version (live, remix, edit) is its own row
    [Theory]
    [InlineData("Dog Days Are Over", "Dog Days Are Over (2011 Remaster)")]
    [InlineData("Dog Days Are Over", "Dog Days Are Over - Remastered 2011")]
    [InlineData("You've Got the Love", "You've Got the Love (feat. Someone)")]
    [InlineData("You've Got the Love", "You've Got the Love (Album Version)")]
    [InlineData("Heads Will Roll", "Heads Will Roll [Explicit]")]
    public void The_same_recording_is_one_song(string a, string b) =>
        Assert.Equal(SearchLayout.CopyKey(a, "Florence + The Machine"), SearchLayout.CopyKey(b, "Florence + the Machine, Dizzee Rascal"));

    [Theory]
    [InlineData("Dog Days Are Over", "Dog Days Are Over (Live at the Brits)")]
    [InlineData("You've Got the Love", "You've Got the Love (Little Noise Sessions)")]
    [InlineData("Heads Will Roll", "Heads Will Roll (A-Trak Remix)")]
    [InlineData("Heads Will Roll", "Heads Will Roll - Radio Edit")]
    public void A_different_version_is_its_own_song(string a, string b) =>
        Assert.NotEqual(SearchLayout.CopyKey(a, "Florence + The Machine"), SearchLayout.CopyKey(b, "Florence + The Machine"));

    // owner, 15 Dec: a past search "…" said "…" while that very song was being fetched
    [Fact]
    public void A_song_being_fetched_is_found_before_anything_else()
    {
        CatalogSong S(string artist, string title) => new(artist, title, "", null, 0, 0, 0);
        var luxury = S("Forest", "Luxury (My Honest Reaction) [Slowed & Reverb]"); var other = S("Azealia Banks", "Luxury");
        Assert.Equal([luxury], SearchLayout.OnTheirWay("luxury (my honest reaction) [slowed & reverb] forest", [other, luxury], []));
        Assert.Equal([luxury, other], SearchLayout.OnTheirWay("luxury hon", [luxury], [other]));
        Assert.Equal([other], SearchLayout.OnTheirWay("luxury", [other], [other]));                 // once, not twice
        Assert.Equal([other], SearchLayout.OnTheirWay("banks", [luxury], [other]));
        Assert.Empty(SearchLayout.OnTheirWay("", [luxury], []));
    }

    // owner, 16 Dec: playlists have a picture of their own in search: four of their covers as one, never the same one twice
    // and 27 Dec, 4n1: the one rule every page draws it by, one cover per album, two or three going round
    [Fact] public void A_playlists_picture_is_the_same_square_of_its_albums_everywhere()
    {
        Track T(string album, string? art) => new("/m/" + album + art, "t" + art, "x", album == "0" ? "" : album, "x", 1, 1, 200_000, 2018, art, 0, TrackSource.Nas);
        Assert.Equal(["a", "b", "c", "d"], SearchLayout.Picture([T("A", "a"), T("0", null), T("A", "a2"), T("B", "b"), T("C", "c"), T("D", "d"), T("E", "e")]));
        Assert.Equal(["a", "b", "b", "a"], SearchLayout.Picture([T("A", "a"), T("B", "b")]));
        Assert.Equal(["a", "b", "c", "a"], SearchLayout.Picture([T("A", "a"), T("B", "b"), T("C", "c")]));
        Assert.Equal(["a"], SearchLayout.Picture([T("A", "a"), T("A", "a2")]));
        Assert.Empty(SearchLayout.Picture([T("A", null)]));
    }
}
