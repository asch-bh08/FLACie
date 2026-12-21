using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// Owner, 21 Dec (3m9): "…". Even out volume was off unless switched on; now on unless switched off.
public class LevelDefaultTests
{
    [Fact] public void Nothing_saved_is_on() => Assert.True(PlayerState.LevelOn(null));
    [Fact] public void Switched_on_is_on() => Assert.True(PlayerState.LevelOn("1"));
    [Fact] public void Switched_off_stays_off() => Assert.False(PlayerState.LevelOn("0"));
}
