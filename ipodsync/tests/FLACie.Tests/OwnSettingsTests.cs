using System.Text.Json.Nodes;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>Which server settings the phone may change for a person who is not an admin (the same as the web's Settings page shows them).</summary>
public class OwnSettingsTests
{
    static bool May(string json, bool downloads = true) => ApiEndpoints.OwnSettings(JsonNode.Parse(json) as JsonObject, downloads);

    [Fact] public void The_songs_fetched_for_you_are_yours_to_switch() => Assert.True(May("{\"forYou\":false}") && May("{\"prefetch\":true}"));
    [Fact] public void Anything_else_needs_an_admin() => Assert.False(May("{\"minFreeGb\":1}") || May("{\"forYou\":true,\"chartsEnabled\":true}") || May("{}") || May("[]"));
    [Fact] public void Nothing_where_the_server_does_not_download() => Assert.False(May("{\"forYou\":true}", downloads: false));
}
