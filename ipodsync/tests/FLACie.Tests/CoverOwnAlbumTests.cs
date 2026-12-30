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
