using FLACie.Core;
using FLACie.Server;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace FLACie.Tests;

/// <summary>Fingerprinting reads whole songs from Jellyfin: it stops when nothing can be read, and then really stops, though every song that starts asks for it.</summary>
public class FingerprintRestTests
{
    static (RecogniseService Rec, UserSession Me, List<string> Read) Make(int songs, bool readable)
    {
        var rec = new RecogniseService(new JellyfinClient(new HttpClient(), "dev"), null!, new DataPaths(Directory.CreateTempSubdirectory("flacie-rest").FullName), new PlaybackActivity(), NullLogger<RecogniseService>.Instance);
        var me = new UserSession("jellyfin", new JellyfinAccount("http://jf.test", "u1", "tester", "tok"), null) { Id = "u1" };
        me.AddDownloaded([.. Enumerable.Range(0, songs).Select(i => new Track($"/m/{i}.flac", $"Song {i:00}", "A", $"Album {i}", "A", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, $"/m/{i}.flac"))]);
        var read = new List<string>();
        rec.ReadHashes = (_, t) => { lock (read) read.Add(t.Path); return Task.FromResult<List<Fingerprint.Hash>?>(readable ? [] : null); };
        return (rec, me, read);
    }
    static int Count(List<string> l) { lock (l) return l.Count; }
    static async Task Until(Func<bool> ok) { for (var i = 0; i < 200 && !ok(); i++) await Task.Delay(50); Assert.True(ok()); }

    [Fact]
    public async Task Twenty_songs_that_cannot_be_read_stop_it_for_half_an_hour_not_until_the_next_song()
    {
        var (rec, me, read) = Make(30, readable: false);
        var now = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc); rec.Clock = () => now;
        rec.Prime(me);
        await Until(() => Count(read) == 20 && !rec.Progress.Running);
        for (var i = 0; i < 5; i++) { rec.Prime(me); await Task.Delay(60); }   // five more songs start
        Assert.Equal(20, Count(read));
        now += RecogniseService.RestAfterStop + TimeSpan.FromSeconds(1);
        await Until(() => { rec.Prime(me); return Count(read) > 20; });        // and it does try again
    }

    [Fact]
    public async Task Songs_with_nothing_to_hear_are_not_taken_for_a_server_that_is_down()
    {
        var (rec, me, read) = Make(25, readable: true);
        rec.Prime(me);
        await Until(() => Count(read) == 25);
    }

    [Fact]
    public async Task A_song_added_to_the_library_goes_into_the_index_that_is_there()
    {
        var (rec, me, read) = Make(3, readable: true);
        var dir = Directory.CreateTempSubdirectory("flacie-grow").FullName; rec = new RecogniseService(new JellyfinClient(new HttpClient(), "dev"), null!, new DataPaths(dir), new PlaybackActivity(), NullLogger<RecogniseService>.Instance);
        rec.ReadHashes = (_, t) => { lock (read) read.Add(t.Path); return Task.FromResult<List<Fingerprint.Hash>?>([.. Enumerable.Range(0, 50).Select(i => new Fingerprint.Hash((uint)(t.Path.GetHashCode() & 0xFFFF) + (uint)i, i))]); };
        var file = Path.Combine(dir, "fingerprints", "index3.fp");
        List<string> Ids() { using var ix = FingerprintStore.Load(file); return [.. (ix?.Ids ?? []).Order()]; }
        rec.Prime(me);
        await Until(() => !rec.Progress.Running && Count(read) == 3 && Ids().Count == 3);
        me.AddDownloaded([new Track("/m/new.flac", "New", "A", "Album N", "A", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, "/m/new.flac")]);
        await Until(() => { rec.Prime(me); return Ids().Count == 4; });
        Assert.Contains("/m/new.flac", Ids()); Assert.Equal(4, Count(read));   // the others were not read again
    }

    /// <summary>Every song that starts asks for it (4u0): only a changed library may cost the disk anything.</summary>
    [Fact]
    public async Task A_library_that_did_not_change_is_not_looked_through_again()
    {
        var (_, me, _) = Make(40, readable: true);
        var rec = new RecogniseService(new JellyfinClient(new HttpClient(), "dev"), null!, new DataPaths(Directory.CreateTempSubdirectory("flacie-look").FullName), new PlaybackActivity(), NullLogger<RecogniseService>.Instance);
        rec.ReadHashes = (_, t) => Task.FromResult<List<Fingerprint.Hash>?>([.. Enumerable.Range(0, 50).Select(i => new Fingerprint.Hash((uint)i, i))]);
        rec.Prime(me);
        await Until(() => rec.Progress is { Done: 40, Running: false });
        var before = rec.FilesLookedAt;
        for (var i = 0; i < 11; i++) { rec.Prime(me); await Task.Delay(30); }
        Assert.Equal(before, rec.FilesLookedAt);
        me.AddDownloaded([new Track("/m/new.flac", "New", "A", "Album N", "A", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin, "/m/new.flac")]);
        await Until(() => { rec.Prime(me); return rec.Progress is { Done: 41, Running: false }; });
        Assert.InRange(rec.FilesLookedAt - before, 1, 5);   // the new one, not the forty
    }

    /// <summary>28 Dec: the folder with what was learned is gone (lost, or a copy put back without it): it is learned again, though the library is the same.</summary>
    [Fact]
    public async Task What_was_learned_and_lost_is_learned_again()
    {
        var (_, me, _) = Make(6, readable: true); var data = Directory.CreateTempSubdirectory("flacie-lost").FullName; var read = 0;
        var rec = new RecogniseService(new JellyfinClient(new HttpClient(), "dev"), null!, new DataPaths(data), new PlaybackActivity(), NullLogger<RecogniseService>.Instance);
        rec.ReadHashes = (_, t) => { Interlocked.Increment(ref read); return Task.FromResult<List<Fingerprint.Hash>?>([.. Enumerable.Range(0, 50).Select(i => new Fingerprint.Hash((uint)i, i))]); };
        rec.Prime(me); await Until(() => rec.Progress is { Done: 6, Running: false });
        Directory.Delete(Path.Combine(data, "fingerprints"), true);
        await Until(() => { rec.Prime(me); return read == 12 && !rec.Progress.Running; });
    }
}
