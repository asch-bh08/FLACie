using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Item 16 (owner, 30 Nov): Search listed "Europop;Pop;Eurodance;..." as one genre.</summary>
public sealed class GenrePartsTests
{
    [Fact]
    public void A_joined_tag_is_each_of_its_genres() =>
        Assert.Equal(["Europop", "Pop", "Eurodance", "Bubblegum Dance"], GenreParts.Of("Europop;Pop; Eurodance ;Bubblegum Dance;pop"));

    [Theory]
    [InlineData("Eurodance, Bubblegum Dance, Electro", "electro", true)]
    [InlineData("R&B/Soul", "Soul", true)]
    [InlineData("Drum & Bass", "Drum & Bass", true)]
    [InlineData("Europop;Pop", "Europop;Pop", true)]   // an old link to the joined tag still finds it
    [InlineData("Europop;Pop", "Euro", false)]
    public void A_song_belongs_to_each_genre_in_its_tag(string tag, string genre, bool has) => Assert.Equal(has, GenreParts.Has(tag, genre));
}
