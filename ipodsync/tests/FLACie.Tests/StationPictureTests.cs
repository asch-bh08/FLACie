using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

public class StationPictureTests
{
    [Theory]
    [InlineData(180, 180, true)]
    [InlineData(96, 96, true)]
    [InlineData(100, 109, true)]
    [InlineData(64, 64, false)]     // too small
    [InlineData(400, 180, false)]   // a wide banner
    public void A_stations_own_picture_is_used_only_when_square_and_large_enough(int w, int h, bool fits) =>
        Assert.Equal(fits, StationPicture.OwnFits(w, h));

    [Fact]
    public void The_shape_follows_the_name_and_the_colours_are_steady()
    {
        Assert.Equal("sax", StationPicture.Shapes[StationPicture.Shape("Harbour Jazz")].Name);
        Assert.Equal("disco", StationPicture.Shapes[StationPicture.Shape("KISS Dance")].Name);
        Assert.Equal("talk", StationPicture.Shapes[StationPicture.Shape("Big Talk Radio")].Name);
        Assert.Equal(StationPicture.Svg("City One"), StationPicture.Svg("City One"));
        // the phone's test asks for the same numbers
        Assert.Equal(4533, StationPicture.Seed("City One"));
    }

    [Fact]
    public void A_long_name_takes_two_lines_and_is_never_cut()
    {
        Assert.Equal(["Sunday Soul", "Sessions"], StationPicture.Lines("Sunday Soul Sessions"));
        Assert.Contains("Sunday Soul", StationPicture.Svg("Sunday Soul Sessions"));
        Assert.DoesNotContain("…", StationPicture.Svg("An Extraordinarily Long Station Name Indeed"));
    }
}
