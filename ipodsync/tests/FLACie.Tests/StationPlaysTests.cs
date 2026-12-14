using FLACie.Core;
using Xunit;

// owner, 14 Dec: "have a frequently played radios and favs and include that into the recommendations": each account's station plays, counted
// once per sitting (a reconnect is the same listen), most played first, kept across restarts
public class StationPlaysTests
{
    static LiveRadio.Station St(string id) => new(id, "Station " + id, "https://x/" + id, "", ["dance"], "United Kingdom", "GB", "english", "AAC", 128, 1);

    [Fact]
    public void Most_played_first_a_reconnect_is_not_another_play_and_it_lasts()
    {
        var dir = Path.Combine(Path.GetTempPath(), "flacie-plays-" + Guid.NewGuid().ToString("N"));
        try
        {
            var t0 = new DateTime(2026, 12, 14, 12, 0, 0, DateTimeKind.Utc);
            var p = new StationPlays(dir);
            p.Played("acc1", St("a"), t0);
            p.Played("acc1", St("a"), t0.AddMinutes(5));    // the same listen, reconnected
            p.Played("acc1", St("b"), t0.AddMinutes(10));
            p.Played("acc1", St("b"), t0.AddHours(2));
            p.Played("acc2", St("c"), t0);
            var again = new StationPlays(dir);
            Assert.Equal(["b", "a"], again.Top("acc1", 10).Select(x => x.Id));
            Assert.Equal(["c"], again.Top("acc2", 10).Select(x => x.Id));
            Assert.Single(again.Top("acc1", 1));
        }
        finally { try { Directory.Delete(dir, true); } catch (IOException) { } }
    }
}
