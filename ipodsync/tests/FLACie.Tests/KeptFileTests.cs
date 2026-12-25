using System.Text.Json;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

// 4k3, 24 Dec: the sound index was lost at an outage. Its file could not be read for a moment, the server started with nothing and saved that over it, and
// then read the whole library again. A saved file that can't be read, or is cut off, is never written over by an empty one.
[CollectionDefinition("SafeFile.Report", DisableParallelization = true)] public class SafeFileReport;

[Collection("SafeFile.Report")]
public class KeptFileTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("flacie-kept").FullName;
    readonly List<string> said = [];
    readonly Action<string> was = SafeFile.Report;
    public KeptFileTests() => SafeFile.Report = m => { lock (said) said.Add(m); };
    public void Dispose() { SafeFile.Report = was; try { Directory.Delete(dir, true); } catch (Exception) { } }

    string F => Path.Combine(dir, "vibe.json");
    string Copy => F + SafeFile.CopyEnd;
    static Track Song(int i) => new($"jf:{i}", $"Song {i}", "A", "Al", "A", 1, 1, 1000, 2000, null, 0, TrackSource.Nas);
    static readonly Vibe V = new(0.5, 0.6, 120, 0.7);
    VibeIndex Index() => new(new DataPaths(dir));
    VibeIndex Filled(int n) { var x = Index(); for (var i = 0; i < n; i++) x.Set(Song(i), V); Assert.True(x.Save()); return x; }
    int Saved(string f) => JsonSerializer.Deserialize<Dictionary<string, Vibe>>(File.ReadAllText(f))!.Count;
    /// <summary>A folder in the file's place: it can't be read or replaced, whoever runs the test (an administrator reads past a file's rights).</summary>
    void Block(string f) { File.Move(f, f + ".away"); Directory.CreateDirectory(f); }
    void Free(string f) { Directory.Delete(f); File.Move(f + ".away", f); }

    [Fact]
    public void An_index_that_cannot_be_read_comes_from_its_good_copy()
    {
        Filled(100); Block(F);
        Assert.Equal(100, Index().Count);
        Assert.Contains(said, m => m.Contains("vibe.json"));
    }

    [Fact]
    public void Neither_file_can_be_read_nothing_is_written_and_no_pass_starts_until_it_can()
    {
        Filled(100); Block(F); Block(Copy);
        var x = Index(); Assert.False(x.Ready()); Assert.Equal(0, x.Count);
        x.Set(Song(500), V); Assert.False(x.Save());
        Free(F); Free(Copy);
        Assert.Equal(100, Saved(F)); Assert.Equal(100, Saved(Copy));
        Assert.True(x.Ready()); Assert.Equal(101, x.Count);   // what was there, and the song done meanwhile
        Assert.True(x.Save()); Assert.Equal(101, Saved(F));
    }

    static FLACie.Server.Alexa.AlexaStore Alexa(string dir) => new(new DataPaths(dir), new Microsoft.AspNetCore.DataProtection.EphemeralDataProtectionProvider(), new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build());

    /// <summary>25 Dec, found by a second look: links taken back while the file could not be read came back with it.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Alexa_links_all_taken_back_stay_away(bool readableAgainFirst)
    {
        var f = Path.Combine(dir, "alexa.json"); File.WriteAllText(f, """{"Config":{"Enabled":true},"Links":[{"Id":"l1","Name":"Kitchen"},{"Id":"l2","Name":"Hall"}]}""");
        Assert.Equal(2, Alexa(dir).Links.Count);
        Block(f); if (File.Exists(f + SafeFile.CopyEnd)) File.Delete(f + SafeFile.CopyEnd);
        var x = Alexa(dir); Assert.Empty(x.Links);
        if (readableAgainFirst) Free(f);
        x.RevokeAll(); if (!readableAgainFirst) Free(f);
        x.Update(c => c.Downloads = true);
        Assert.Empty(x.Links); Assert.Empty(Alexa(dir).Links); Assert.True(Alexa(dir).Config.Enabled);
    }

    /// <summary>A copy never has wider rights than the file it is a copy of, also when it was there before the file was closed off.</summary>
    [Fact]
    public void The_copy_gets_the_rights_of_its_file()
    {
        if (OperatingSystem.IsWindows()) return;
        var f = Path.Combine(dir, "secret.json"); SafeFile.WriteKept(f, "{}");
        File.SetUnixFileMode(f, UnixFileMode.UserRead | UnixFileMode.UserWrite); SafeFile.WriteKept(f, "{}");
        Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite, File.GetUnixFileMode(f + SafeFile.CopyEnd));
    }

    [Fact]
    public void A_file_cut_off_half_way_is_kept_aside_and_the_copy_is_used()
    {
        Filled(100); var whole = File.ReadAllText(F); File.WriteAllText(F, whole[..(whole.Length / 2)]);
        var x = Index(); Assert.Equal(100, x.Count); Assert.True(x.Ready());
        Assert.True(x.Save()); Assert.Equal(100, Saved(F));
        Assert.Equal(whole[..(whole.Length / 2)], File.ReadAllText(Assert.Single(Directory.GetFiles(dir, "vibe.json.damaged*"))));
    }

    [Fact]
    public void Both_cut_off_starts_again_and_loses_neither()
    {
        Filled(100); File.WriteAllText(F, "{\"jf:1\":"); File.WriteAllText(Copy, "{");
        var x = Index(); Assert.Equal(0, x.Count); Assert.True(x.Ready());
        Assert.False(x.Save());   // nothing is not written over something
        x.Set(Song(1), V); Assert.True(x.Save()); Assert.Equal(1, Saved(F));
        Assert.Equal("{\"jf:1\":", File.ReadAllText(Assert.Single(Directory.GetFiles(dir, "vibe.json.damaged*"))));
    }

    [Fact]
    public void An_index_that_shrank_is_reported_and_filled_up_from_its_copy()
    {
        Filled(100); File.WriteAllText(F, JsonSerializer.Serialize(new Dictionary<string, Vibe> { ["jf:3"] = V, ["jf:900"] = V }));
        var x = Index(); Assert.True(x.Shrunk); Assert.Equal(101, x.Count);
        Assert.Contains(said, m => m.Contains("shrunk from 100 to 2"));
    }

    [Fact]
    public void A_first_start_and_a_file_without_a_copy_yet_work_as_before()
    {
        var x = Index(); Assert.True(x.Ready()); x.Set(Song(1), V); Assert.True(x.Save());
        File.Delete(Copy); Assert.Equal(1, Index().Count); Assert.True(File.Exists(Copy));   // the copy is there from the first start on
        Assert.Empty(Directory.GetFiles(dir, "*.damaged*")); Assert.Empty(said);
    }

    // ---- the pass: slow, and never while a film plays ----

    static JsonNode? Sessions(string s) => JsonNode.Parse(s);
    [Fact]
    public void A_film_is_told_from_music()
    {
        Assert.True(FilmWatch.Watching(Sessions("""[{"Id":"a"},{"NowPlayingItem":{"Type":"Movie","MediaType":"Video"}}]""")));
        Assert.True(FilmWatch.Watching(Sessions("""[{"NowPlayingItem":{"Type":"Episode"}}]""")));
        Assert.False(FilmWatch.Watching(Sessions("""[{"NowPlayingItem":{"Type":"Audio","MediaType":"Audio"}},{"Id":"b"}]""")));
        Assert.False(FilmWatch.Watching(Sessions("[]")));
        Assert.Null(FilmWatch.Watching(Sessions("""{"error":"x"}"""))); Assert.Null(FilmWatch.Watching(null));
    }

    /// <summary>Runs a pass over [n] songs in no time: what it did, in order ("song", or a wait in seconds), with [film] asked before each song.</summary>
    async Task<List<string>> Pass(int n, Func<int, bool?> film)
    {
        var log = new List<string>(); var asked = 0;
        var pass = new VibePass(Index(), new UnreadSongs(), new PlaybackActivity(), _ => Task.FromResult(film(asked++)), (t, _) => { log.Add($"{t.TotalSeconds:0}"); return Task.CompletedTask; });
        await pass.RunAsync(Enumerable.Range(0, n).Select(Song).ToList(), (_, _) => { log.Add("song"); return Task.FromResult<Vibe?>(V); }, default);
        return log;
    }

    [Fact]
    public async Task The_pass_rests_after_each_song() => Assert.Equal(["song", "10", "song", "10"], await Pass(2, _ => false));

    [Fact]
    public async Task The_pass_waits_while_a_film_plays_or_nobody_can_say_and_goes_on_after() =>
        Assert.Equal(["song", "10", "60", "60", "song", "10"], await Pass(2, i => i switch { 1 => true, 2 => null, _ => false }));

    [Fact]
    public void A_slow_song_gives_a_longer_rest() { Assert.Equal(TimeSpan.FromSeconds(80), VibePass.Rest(TimeSpan.FromSeconds(20))); Assert.Equal(VibePass.LeastRest, VibePass.Rest(TimeSpan.FromSeconds(1))); }
}
