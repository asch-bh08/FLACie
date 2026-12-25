using FLACie.Server.Components.Shared;
using Xunit;

namespace FLACie.Tests;

/// <summary>24 Dec: Home's spin lands on another cover, never on an empty playlist while another has songs (as the phone's InfinityLayoutTest).</summary>
public class SpinTests
{
    [Fact]
    public void A_spin_lands_on_something_that_plays()
    {
        int[] songs = [5, 0, 3, 0, 0];
        Assert.Equal([2], Enumerable.Range(0, 300).Select(_ => OrbitDial.Surprise(songs.Length, 0, i => songs[i] > 0)).Distinct());
        Assert.Equal([0, 2], Enumerable.Range(0, 300).Select(_ => OrbitDial.Surprise(songs.Length, 1, i => songs[i] > 0)).Distinct().Order());
        Assert.Equal(1, OrbitDial.Surprise(2, 0, _ => false));
    }
}
