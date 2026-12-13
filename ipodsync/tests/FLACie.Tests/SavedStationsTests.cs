using FLACie.Core;
using Xunit;

// owner, 13 Dec: live radio "like a radio": saved stations, kept per account, newest first, across restarts
public class SavedStationsTests
{
    static LiveRadio.Station St(string id) => new(id, "Station " + id, "https://x/" + id, "", ["dance"], "United Kingdom", "GB", "english", "AAC", 128, 1);

    [Fact]
    public void Saved_stations_are_kept_per_account_newest_first_and_can_be_taken_off()
    {
        var dir = Path.Combine(Path.GetTempPath(), "flacie-saved-" + Guid.NewGuid().ToString("N"));
        try
        {
            var s = new SavedStations(dir);
            s.Set("acc1", St("a"), true);
            s.Set("acc1", St("b"), true);
            s.Set("acc2", St("c"), true);
            var again = new SavedStations(dir);
            Assert.Equal(["b", "a"], again.For("acc1").Select(x => x.Id));
            Assert.Equal("https://x/a", again.For("acc1")[1].Url);
            again.Set("acc1", St("b"), false);
            Assert.Equal(["a"], again.For("acc1").Select(x => x.Id));
            Assert.True(again.Has("acc2", "c"));
            Assert.Empty(again.For("nobody"));
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }
}
