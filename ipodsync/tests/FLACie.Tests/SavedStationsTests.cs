using FLACie.Core;
using Xunit;

// owner, 13 Dec: live radio "…": saved stations, kept per account, newest first, across restarts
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

    [Fact]
    public void A_file_that_cannot_be_read_just_now_is_never_taken_for_an_empty_one()
    {
        var dir = Path.Combine(Path.GetTempPath(), "flacie-saved-" + Guid.NewGuid().ToString("N"));
        try
        {
            var s = new SavedStations(Path.Combine(dir, "s")); s.Set("acc1", St("a"), true);
            var plays = new StationPlays(Path.Combine(dir, "p")); plays.Played("acc1", St("a"), DateTime.UtcNow);
            var made = new MadeStations(Path.Combine(dir, "made.json")); made.Make("srv", "u1", "Dad", "Mine", []);
            var again = new MadeStations(Path.Combine(dir, "made.json"));
            FileStream Hold(string f) => new(Path.Combine(dir, f), FileMode.Open, FileAccess.ReadWrite, FileShare.None);
            // (neither the file nor its good copy: with the copy readable the list goes on from that, 4k3)
            using (Hold("s/acc1.json")) using (Hold("p/acc1.json")) using (Hold("made.json")) using (Hold("s/acc1.json.bak")) using (Hold("p/acc1.json.bak")) using (Hold("made.json.bak"))
            {
                Assert.ThrowsAny<IOException>(() => s.Set("acc1", St("b"), true));
                Assert.ThrowsAny<IOException>(() => plays.Played("acc1", St("b"), DateTime.UtcNow));
                Assert.ThrowsAny<IOException>(() => again.Make("srv", "u2", "Mum", "Hers", []));
            }
            s.Set("acc1", St("b"), true); plays.Played("acc1", St("b"), DateTime.UtcNow); again.Make("srv", "u2", "Mum", "Hers", []);
            Assert.Equal(2, s.For("acc1").Count); Assert.Equal(2, plays.Top("acc1", 9).Count); Assert.Equal(2, again.For("srv").Count);
            // damaged: on from the good copy, the damaged file kept beside it; both damaged: started afresh
            File.WriteAllText(Path.Combine(dir, "s", "acc1.json"), "[{\"Id\":"); s.Set("acc1", St("c"), true);
            Assert.Equal(3, s.For("acc1").Count); Assert.Single(Directory.GetFiles(Path.Combine(dir, "s"), "acc1.json" + SafeFile.AsideEnd + "*"));
            foreach (var f in new[] { "acc1.json", "acc1.json.bak" }) File.WriteAllText(Path.Combine(dir, "s", f), "[{\"Id\":\"x");
            s.Set("acc1", St("d"), true); Assert.Single(s.For("acc1"));
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }
}
