using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>SoundCloud remixes in search (owner, 6 Dec): under the song when searched normally, leading when the search names the version.</summary>
public class RemixesTests
{
    static JsonNode Answer() => JsonNode.Parse("""
    {"tracks":[
      {"title":"Iggy Azalea - FANCY (HOODTRAP/JERK/JUGG REMIX)","uploader":"Othem","url":"https://soundcloud.com/othem/fancy-remix","duration":145.2,"art":"https://i1.sndcdn.com/a-t500x500.jpg","plays":975,"genre":"Hoodtrap"},
      {"title":"Fancy","uploader":"Iggy Azalea","url":"https://soundcloud.com/iggy/fancy","duration":200,"art":"","plays":90000,"genre":"Hip-hop"},
      {"title":"fancy (sped up)","uploader":"someone","url":"https://soundcloud.com/x/fancy-sped","duration":150,"art":"","plays":4000,"genre":""},
      {"title":"Fancy preview","uploader":"p","url":"https://soundcloud.com/p/f","duration":30,"plays":1,"genre":""},
      {"title":"Elsewhere","uploader":"y","url":"https://example.com/fancy","duration":180,"plays":1,"genre":""}
    ]}
    """)!;

    [Fact]
    public void Previews_and_pages_off_SoundCloud_are_left_out()
    {
        var found = Remixes.Parse(Answer(), "fancy");
        Assert.Equal(3, found.Count);
        Assert.All(found, t => Assert.StartsWith("https://soundcloud.com/", t.Url));
        Assert.Equal(145_200, found.First(t => t.Artist == "Othem").DurationMs);
    }

    [Fact]
    public void A_normal_search_shows_only_the_versions_of_the_song()
    {
        var shown = Remixes.Shown(Remixes.Parse(Answer(), "fancy"), "fancy");
        Assert.DoesNotContain(shown, t => t.Title == "Fancy");
        Assert.Contains(shown, t => t.Artist == "Othem");
        Assert.Contains(shown, t => t.Title == "fancy (sped up)");
        Assert.False(Remixes.AskedFor("fancy"));
    }

    [Fact]
    public void A_search_naming_the_version_leads_with_it()
    {
        Assert.True(Remixes.AskedFor("fancy hoodtrap"));
        var shown = Remixes.Shown(Remixes.Parse(Answer(), "fancy hoodtrap"), "fancy hoodtrap");
        Assert.Equal("Othem", shown[0].Artist);
        Assert.DoesNotContain(shown, t => t.Title == "fancy (sped up)");
    }
}
