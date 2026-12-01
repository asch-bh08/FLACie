using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

public class VolumeMaxTests
{
    [Fact]
    public void Below_max_it_goes_to_max_and_remembers_where_it_was() => Assert.Equal((1.0, (double?)0.35), VolumeMax.Toggle(0.35, null));

    [Fact]
    public void At_max_it_goes_back_to_where_it_was() => Assert.Equal((0.35, (double?)null), VolumeMax.Toggle(1.0, 0.35));

    // after a reload nothing is remembered: a comfortable level, not silence and not max again
    [Fact]
    public void At_max_with_nothing_remembered_it_drops_to_sixty() => Assert.Equal((0.6, (double?)null), VolumeMax.Toggle(1.0, null));

    // muted counts as "below max": one move from silence to full
    [Fact]
    public void From_mute_it_goes_to_max() => Assert.Equal(1.0, VolumeMax.Toggle(0, null).Volume);
}
