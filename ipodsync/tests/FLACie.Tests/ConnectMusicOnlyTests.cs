using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// Owner, 21 Dec (3m5, "and wtf"): the "…" strip showed a film (Avengers: Infinity War, 134:48) playing in Jellyfin's own web
/// player as if it were music. Only music counts as playing on another device; a film or an episode leaves that device idle.
public class ConnectMusicOnlyTests
{
    [Fact] public void A_film_is_not_music() => Assert.False(Connect.IsMusic(JsonNode.Parse("""{"Type":"Movie","MediaType":"Video"}""")));
    [Fact] public void An_episode_is_not_music() => Assert.False(Connect.IsMusic(JsonNode.Parse("""{"Type":"Episode","MediaType":"Video"}""")));
    [Fact] public void A_song_is_music() => Assert.True(Connect.IsMusic(JsonNode.Parse("""{"Type":"Audio","MediaType":"Audio"}""")));
    [Fact] public void Nothing_is_not_music() => Assert.False(Connect.IsMusic(null));
}
