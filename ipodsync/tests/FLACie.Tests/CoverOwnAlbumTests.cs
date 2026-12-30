using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// Queue item 7 (owner, 10 Dec: "…" showed the "…" compilation art, "…"): a song's own embedded picture
/// is kept unless the same picture (same blur hash, which Jellyfin works out from the pixels) belongs to another album, or the rest of its album shares one picture.
/// </summary>
public class CoverOwnAlbumTests
{
    static Track T(string id, string title, string album, string hash, string artist = "Black Eyed Peas") =>
        new($"/a/{id}", title, artist, album, artist, 1, 1, 200_000, 2003, $"jf{id}~tag{id}", 0, TrackSource.Jellyfin, $"/m/{album}/{id}.flac", id, PictureHash: hash);

    /// <summary>4y6: the library is judged again at every change; in a folder of many albums the borrowed cover became a title lookup's.</summary>
    [Fact]
    public void Judged_again_the_covers_stay_the_same()
    {
        Track P(string id, string title, string album, string hash, string folder) => T(id, title, album, hash, "M.I.A.") with { FilePath = $"/m/{folder}/{id}.flac" };
        var once = CoverVetting.Vet([P("a1", "Paper Planes", "Kala", "OLD", "Mixed"), P("a2", "Come Around", "Kala", "NEW", "M.I.A"), P("a3", "Paper Planes", "Kala", "NEW", "Singles"),
            P("a4", "Boyz", "Kala", "NEW", "M.I.A"), P("a5", "Bad Girls", "Matangi", "MAT", "Mixed")]);
        Assert.Equal("jfa2~taga2", once[0].ArtKey);
        Assert.Equal(once.Select(t => t.ArtKey), CoverVetting.Vet(once).Select(t => t.ArtKey));
        // a kept list with the wrong cover on it is right again
        var wrong = once.ToList(); wrong[0] = wrong[0] with { ArtKey = Art.LookupKey("M.I.A.", "", "Paper Planes") };
        Assert.Equal(once.Select(t => t.ArtKey), CoverVetting.Vet(wrong).Select(t => t.ArtKey));
    }

    [Fact]
    public void A_picture_that_belongs_to_another_album_is_not_kept()
    {
        var tracks = new[]
        {
            T("a1", "Where Is the Love", "Where Is the Love CDS", "LOVESONGS"),
            T("c1", "Song 1", "Love Songs 2020", "LOVESONGS", "X"), T("c2", "Song 2", "Love Songs 2020", "LOVESONGS", "Y"),
        };
        var v = CoverVetting.Vet(tracks);
        // looked up for the song's own album, its own picture still the last resort
        Assert.Equal(Art.LookupKey("Black Eyed Peas", "Where Is the Love CDS", "Where Is the Love", "jfa1~taga1"), v[0].ArtKey);
        Assert.Equal("jfc1~tagc1", v[1].ArtKey);                    // the compilation's own songs keep it
    }

    [Fact]
    public void The_odd_one_out_on_an_album_takes_the_albums_picture()
    {
        var tracks = new[]
        {
            T("e1", "Hey Mama", "Elephunk", "ELEPHUNK"), T("e2", "Shut Up", "Elephunk", "ELEPHUNK"), T("e3", "Let's Get It Started", "Elephunk", "ELEPHUNK"),
            T("e4", "Where Is the Love", "Elephunk", "FLOWERS"),
        };
        var v = CoverVetting.Vet(tracks);
        Assert.Equal("jfe1~tage1", v[3].ArtKey);
    }

    /// <summary>5a3: a compilation is not the song's album. Its own release is looked up, its file's picture the last resort; judged again nothing changes.</summary>
    [Fact]
    public void A_song_on_a_compilation_shows_its_own_release_and_the_compilations_card_its_own_picture()
    {
        var comp = T("c1", "Rhythm of the Night", "Now 28", "NOW", "Corona") with { AlbumArtist = "Various Artists" };
        var remix = T("r1", "Gold Dust (Shy FX Remix)", "Summer Anthems", "SUMMER", "DJ Fresh") with { AlbumArtist = "Ministry" };
        var v = CoverVetting.Vet([comp, remix]);
        Assert.Equal(Art.LookupKey("Corona", "", "Rhythm of the Night", "jfc1~tagc1"), v[0].ArtKey);
        Assert.Equal(Art.LookupKey("DJ Fresh", "", "Gold Dust (Shy FX Remix)", "jfr1~tagr1"), v[1].ArtKey);
        Assert.Equal(v.Select(t => t.ArtKey), CoverVetting.Vet(v).Select(t => t.ArtKey));
        Assert.Equal("jfc1~tagc1", CoverVetting.AlbumArt([v[0]]));
    }

    /// <summary>5a3: a playlist saved as an album (one name and picture over songs of many artists) is no song's album.</summary>
    [Fact]
    public void A_playlist_saved_as_an_album_is_not_the_songs_album()
    {
        var v = CoverVetting.Vet([T("p1", "A", "My Drive", "P", "X"), T("p2", "B", "My Drive", "P", "Y"), T("p3", "C", "My Drive", "P", "Z")]);
        Assert.Equal(Art.LookupKey("X", "", "A", "jfp1~tagp1"), v[0].ArtKey);
        Assert.All(v, t => Assert.StartsWith("it", t.ArtKey));
    }

    /// <summary>5a3: every song of one album has the same cover, also where no picture is most songs'; it does not hang on the order the library comes in.</summary>
    [Fact]
    public void The_songs_of_one_album_have_one_cover()
    {
        Track[] two = [T("g1", "Gold Dust", "Kryptonite", "A", "DJ Fresh"), T("g2", "Louder", "Kryptonite", "B", "DJ Fresh")];
        var key = Art.LookupKey("DJ Fresh", "Kryptonite", "", "jfg1~tagg1");
        var v = CoverVetting.Vet(two);
        Assert.All(v, t => Assert.Equal(key, t.ArtKey));
        Assert.All(CoverVetting.Vet(v), t => Assert.Equal(key, t.ArtKey));
        Assert.All(CoverVetting.Vet([two[1], two[0]]), t => Assert.Equal(key, t.ArtKey));
    }

    /// <summary>5a3: a single and a remix release show their own cover, also when they are named after the album.</summary>
    [Fact]
    public void A_single_and_a_remix_release_keep_their_own_cover()
    {
        Track[] tracks = [T("k1", "Bird Flu", "Kala", "KALA", "M.I.A."), T("k2", "Boyz", "Kala", "KALA", "M.I.A."), T("k3", "Paper Planes", "Kala", "KALA", "M.I.A."),
            T("k4", "Paper Planes", "Paper Planes - Single", "SINGLE", "M.I.A."), T("k5", "Paper Planes (DFA Remix)", "Kala (Remixes)", "REMIX", "M.I.A.")];
        Assert.Equal(tracks.Select(t => t.ArtKey), CoverVetting.Vet(tracks).Select(t => t.ArtKey));
    }

    [Fact]
    public void An_album_whose_songs_each_carry_their_own_picture_is_left_alone()
    {
        var tracks = new[] { T("j1", "A", "Jungle Mania 2", "H1", "P"), T("j2", "B", "Jungle Mania 2", "H2", "Q"), T("j3", "C", "Jungle Mania 2", "H3", "R") };
        Assert.Equal(tracks.Select(t => t.ArtKey), CoverVetting.Vet(tracks).Select(t => t.ArtKey));
    }

    [Fact]
    public void The_blur_hash_is_read_from_the_item()
    {
        var o = JsonNode.Parse("""{"Id":"a1","Name":"Where Is the Love","Album":"X","Artists":["B"],"ImageTags":{"Primary":"t1"},"ImageBlurHashes":{"Primary":{"t1":"LEHV6nWB"}}}""")!.AsObject();
        Assert.Equal("LEHV6nWB", JellyfinClient.PictureHashOf(o));
        Assert.Null(JellyfinClient.PictureHashOf(JsonNode.Parse("""{"Id":"a1","ImageTags":{"Primary":"t1"}}""")!.AsObject()));
    }
}
