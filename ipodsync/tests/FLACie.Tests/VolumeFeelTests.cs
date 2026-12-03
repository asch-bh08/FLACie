using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

public class VolumeFeelTests
{
    [Fact] public void SlowDragFollowsThePointer() { Assert.Equal(1, VolumeFeel.Gain(0.1)); Assert.Equal(1, VolumeFeel.Gain(0.3)); }
    [Fact] public void FastDragGoesFurtherAndFasterTheFaster() { Assert.True(VolumeFeel.Gain(0.8) > 1.5); Assert.True(VolumeFeel.Gain(1.0) > VolumeFeel.Gain(0.8)); }
    [Fact] public void GainIsCapped() => Assert.Equal(4, VolumeFeel.Gain(50));
    [Fact] public void DirectionDoesNotMatter() => Assert.Equal(VolumeFeel.Gain(0.9), VolumeFeel.Gain(-0.9));
    [Fact] public void MoveStaysInRange() { Assert.Equal(1, VolumeFeel.Move(0.9, 0.3, 2)); Assert.Equal(0, VolumeFeel.Move(0.1, -0.3, 2)); Assert.Equal(0.6, VolumeFeel.Move(0.5, 0.1, 0.1), 6); }
    [Fact] public void DialSweepsFromSevenThirtyToFourThirty() { Assert.Equal(135, VolumeFeel.Angle(0)); Assert.Equal(405, VolumeFeel.Angle(1)); Assert.Equal(270, VolumeFeel.Angle(0.5)); }
    [Fact] public void TicksEveryFivePercent() { Assert.Equal(0, VolumeFeel.Tick(0.04)); Assert.Equal(1, VolumeFeel.Tick(0.05)); Assert.Equal(20, VolumeFeel.Tick(1)); }
    [Fact] public void Decibels() { Assert.Equal("Silent", VolumeFeel.Db(0)); Assert.Equal("0 dB", VolumeFeel.Db(1)); Assert.Equal("-6.0 dB", VolumeFeel.Db(0.5)); }
    [Fact] public void SongGain() { Assert.Equal("Untouched", VolumeFeel.GainDb(1)); Assert.Equal("+6.0 dB", VolumeFeel.GainDb(2)); Assert.Equal("-6.0 dB", VolumeFeel.GainDb(0.5)); }
}
