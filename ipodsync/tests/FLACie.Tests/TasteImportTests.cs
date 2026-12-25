using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// 1y7 (owner, 17 Dec: "…"): bring your taste from Spotify, YouTube Music, Last.fm or Apple Music,
/// deep in Settings. The owner uses none of them, so these are made-up exports in each service's own shape.
/// </summary>
public class TasteImportTests
{
    const string Spotify = """
        [{"endTime":"2024-03-01 18:22","artistName":"Akon","trackName":"Smack That","msPlayed":212000},
         {"endTime":"2024-03-01 18:25","artistName":"Radiohead","trackName":"Creep","msPlayed":4000}]
        """;
    const string SpotifyExtended = """
        [{"ts":"2023-05-02T07:10:00Z","master_metadata_track_name":"Lonely","master_metadata_album_artist_name":"Akon","ms_played":180000},
         {"ts":"2023-05-02T07:15:00Z","master_metadata_track_name":null,"master_metadata_album_artist_name":null,"ms_played":900000,"episode_name":"A podcast"}]
        """;
    const string YouTubeMusic = """
        [{"header":"YouTube Music","title":"Watched Smack That","subtitles":[{"name":"Akon - Topic"}],"time":"2024-06-01T10:00:00.000Z"},
         {"header":"YouTube","title":"Watched a cat video","subtitles":[{"name":"Cats"}],"time":"2024-06-01T10:05:00.000Z"}]
        """;
    const string LastFm = "uts,utc_time,artist,artist_mbid,album,album_mbid,track,track_mbid\n1700000000,\"14 Nov 2023, 22:13\",Radiohead,,Pablo Honey,,Creep,\n";
    const string LastFmPlain = "Akon,Konvicted,Smack That,31 Jan 2024 20:00\n";
    const string Apple = "Country,Track Identifier,Media type,Date Played,Hours,Play Duration Milliseconds,Source Type,Play Count,Skip Count,Ignore For Recommendations,Track Reference,Track Description\nGB,1,AUDIO,20240210,8,200000,IPHONE,3,0,,1,Akon - Lonely\n";

    [Fact] public void Each_services_export_is_read_and_named()
    {
        var sp = TasteImport.Read("StreamingHistory_music_0.json", Spotify);
        Assert.Equal("Spotify", sp.Service);
        Assert.Equal([("Akon", "Smack That"), ("Radiohead", "Creep")], sp.Plays.Select(p => (p.Artist, p.Title)));
        Assert.True(sp.Plays[1].Skipped, "4 seconds is a skip");

        var ext = TasteImport.Read("Streaming_History_Audio_2023.json", SpotifyExtended);
        Assert.Equal("Spotify", ext.Service);
        Assert.Equal([("Akon", "Lonely")], ext.Plays.Select(p => (p.Artist, p.Title)));   // the podcast is left out

        var yt = TasteImport.Read("watch-history.json", YouTubeMusic);
        Assert.Equal("YouTube Music", yt.Service);
        Assert.Equal([("Akon", "Smack That")], yt.Plays.Select(p => (p.Artist, p.Title)));   // plain YouTube is left out, " - Topic" goes

        var lf = TasteImport.Read("scrobbles.csv", LastFm);
        Assert.Equal("Last.fm", lf.Service);
        Assert.Equal([("Radiohead", "Creep")], lf.Plays.Select(p => (p.Artist, p.Title)));
        Assert.Equal(1700000000000, lf.Plays[0].At);
        Assert.Equal([("Akon", "Smack That")], TasteImport.Read("lastfm.csv", LastFmPlain).Plays.Select(p => (p.Artist, p.Title)));

        var ap = TasteImport.Read("Apple Music - Play History Daily Tracks.csv", Apple);
        Assert.Equal("Apple Music", ap.Service);
        Assert.Equal(3, ap.Plays.Count);   // played three times that day
        Assert.All(ap.Plays, p => Assert.Equal(("Akon", "Lonely"), (p.Artist, p.Title)));
    }

    [Fact] public void A_song_playing_while_the_list_was_made_has_no_date_and_is_left_out()
    {
        var r = TasteImport.Read("scrobbles.csv", "uts,utc_time,artist,track\n,,Akon,Lonely\n1709317320,\"01 Mar 2024, 18:22\",Akon,Smack That\n");
        Assert.Equal("Smack That", Assert.Single(r.Plays).Title);
        Assert.Null(TasteImport.Read("numbers.csv", "a,b,c,d\ne,f,g,h\n").Service);   // any table of four columns was "Last.fm", played in 1970
    }

    [Fact] public void Something_else_is_said_plainly()
    {
        var r = TasteImport.Read("notes.txt", "hello there");
        Assert.Null(r.Service);
        Assert.Empty(r.Plays);
    }

    static Track T(string title, string artist) =>
        new($"/p/{artist}/{title}", title, artist, "A", artist, 1, 1, 200000, 2006, null, 1, TrackSource.Jellyfin, JellyfinId: Guid.NewGuid().ToString("N"));

    [Fact] public void Plays_of_songs_in_the_library_become_history_once()
    {
        var lib = new[] { T("Smack That", "Akon"), T("Creep", "Radiohead") };
        var read = TasteImport.Read("StreamingHistory_music_0.json", Spotify);
        var (events, matched, missing) = TasteImport.ToHistory(read, (title, artist) => lib.FirstOrDefault(t => Matching.MatchKey(t) == Matching.MatchKey(title, artist)));
        Assert.Equal(2, matched); Assert.Equal(0, missing);
        Assert.All(events, e => Assert.Equal(ListenKind.Play, e.Kind));
        Assert.Equal([200.0, 4.0], events.Select(e => e.Heard));   // never more than the song; a skip is a play with little heard, as the app logs it
        Assert.All(events, e => Assert.Equal(200.0, e.Length));
        Assert.All(events, e => Assert.Equal("import:spotify", e.Context));
        // the same file again makes the same ids, so the log keeps one copy
        var again = TasteImport.ToHistory(read, (title, artist) => lib.FirstOrDefault(t => Matching.MatchKey(t) == Matching.MatchKey(title, artist))).Events;
        Assert.Equal(events.Select(e => e.Id), again.Select(e => e.Id));

        var none = TasteImport.ToHistory(TasteImport.Read("watch-history.json", YouTubeMusic), (_, _) => null);
        Assert.Equal(0, none.Matched); Assert.Equal(1, none.Missing);
    }

    // 1r1, 25 Dec: what was brought in fades as real listening comes. Two hundred old plays of one song against five of another this week
    [Fact] public void New_real_plays_outweigh_a_long_brought_in_history()
    {
        var now = new DateTime(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc); long At(double days) => new DateTimeOffset(now.AddDays(-days)).ToUnixTimeMilliseconds();
        var old = T("Old One", "Yesterday Band"); var fresh = T("New One", "Today Band"); var rest = Enumerable.Range(0, 30).Select(n => T($"Other {n}", $"Band {n}")).ToList();
        var (events, _, _) = TasteImport.ToHistory(new("Spotify", Enumerable.Range(0, 200).Select(n => new TasteImport.Play("Yesterday Band", "Old One", At(400 + n), 200)).ToList()), (_, _) => old);
        var brought = events.ToList(); var lib = new Library([old, fresh, .. rest]);
        List<string> Row(IReadOnlyList<ListenEvent> l) => HomeBuilder.Build(lib, [], [], [], now, events: l).First(s => s.Id == "frequently-played").Tracks.Select(t => t.Title).ToList();
        Assert.Equal(["Old One"], Row(brought));   // nothing newer yet: what was brought in is the start
        var both = brought.Concat(Enumerable.Range(0, 5).Select(n => new ListenEvent($"r{n}", ListenKind.Play, At(n + 1), fresh.Path, fresh.Title, fresh.Artist, 200, 200, "search"))).ToList();
        Assert.Equal(["New One", "Old One"], Row(both));
        var taste = HomeBuilder.Taste(lib, [], [], [], now, [], null, both);
        Assert.True(taste.Heat(fresh) > 0.5 && taste.Heat(old) < 0.01, $"{taste.Heat(fresh)} {taste.Heat(old)}");
        var next = Engine.Next(lib, taste, _ => null, [], [], now, new EngineOptions(Take: 32, Seed: 1, RecentHours: 1)).Where(p => p.Track is not null).ToList();
        int At1(Track t) => next.FindIndex(p => p.Track!.Path == t.Path) is >= 0 and var i ? i : 99;
        Assert.True(At1(fresh) < At1(old), string.Join(", ", next.Select(p => $"{p.Track!.Title} {p.Score:0.00}")));
    }
}

/// <summary>1r1: what comes from another service starts someone off, and gives way as they really listen here.</summary>
public class TasteImportFadesTests
{
    static readonly DateTime Now = new(2026, 12, 20, 12, 0, 0, DateTimeKind.Utc);
    static long Ms(double daysAgo) => new DateTimeOffset(Now.AddDays(-daysAgo)).ToUnixTimeMilliseconds();
    static Track T(string title, string artist) => new($"/m/{title}", title, artist, title + " LP", artist, 1, 1, 200_000, 2006, null, 1, TrackSource.Jellyfin, Genre: "Pop");
    static ListenEvent Play(Track t, double daysAgo, bool brought = false) => new(Guid.NewGuid().ToString("N"), ListenKind.Play, Ms(daysAgo), t.Path, t.Title, t.Artist, 200, 200,
        brought ? "import:spotify" : null, brought ? "import" : "phone");
    static readonly Track A = T("Old Love", "Then"), B = T("New Love", "Now"), A2 = T("Old Other", "Then"), B2 = T("New Other", "Now");
    static readonly List<Track> Rest = Enumerable.Range(0, 19).Select(i => T($"Song {i}", $"Artist {i}")).ToList();
    static readonly Library Lib = new([A, B, A2, B2, .. Rest]);

    static void Leads(List<ListenEvent> events, Track first, Track second)
    {
        Assert.Equal(first.Title, PlayCounts.Rank(events, Ms(0))[0].Title);
        Assert.Equal(first.Title, HomeBuilder.Build(Lib, [], [], [], Now, null, null, events).Single(s => s.Id == "frequently-played").Tracks[0].Title);
        var taste = new TasteProfile(Lib, [], [], [], Now, events: events);
        Assert.True(taste.Known(first) > taste.Known(second), $"{taste.Known(first)} {taste.Known(second)}");
        Assert.True(taste.Heat(first) >= taste.Heat(second)); Assert.True(taste.Artist(first) > taste.Artist(second));
    }

    [Fact] public void A_few_real_plays_of_now_outweigh_many_brought_in_from_long_ago() =>
        Leads([.. Enumerable.Range(0, 200).Select(i => Play(A, 300 + i, true)), .. Enumerable.Range(0, 4).Select(i => Play(B, i))], B, A);

    [Fact] public void On_the_first_day_what_was_brought_in_counts_in_full()
    {
        var events = Enumerable.Range(0, 30).Select(i => Play(A, i, true)).ToList();
        Assert.Equal(1, PlayCounts.ImportWeight(events)); Leads([.. events, .. Enumerable.Range(0, 3).Select(i => Play(B, i))], A, B);
    }

    [Fact] public void The_more_is_really_played_here_the_less_a_fresh_import_counts()
    {
        // a month of one song from elsewhere, and after it 200 plays here, ten of them of B
        var events = Enumerable.Range(0, 30).Select(i => Play(A, i, true)).Concat(Enumerable.Range(0, 10).Select(i => Play(B, i)))
            .Concat(Rest.SelectMany(t => Enumerable.Range(0, 10).Select(i => Play(t, i + .5)))).ToList();
        Assert.Equal(0.2, PlayCounts.ImportWeight(events), 3); Leads(events, B, A);
        Assert.True(new TasteProfile(Lib, [], [], [], Now, events: events).Known(A) > 0);   // less, never nothing
    }

    [Fact] public void Skips_and_a_first_seed_are_no_real_listening_and_without_an_import_nothing_changes()
    {
        var own = new List<ListenEvent> { Play(B, 1) with { Heard = 5 }, Play(B, 2) with { Id = "seed:1" } };
        Assert.Equal(1, PlayCounts.ImportWeight([.. own, Play(A, 1, true)])); Assert.Equal(1, PlayCounts.ImportWeight([Play(B, 1), Play(B, 2)]));
    }
}

public class TasteImportHostTests : IDisposable
{
    readonly string dir = Directory.CreateTempSubdirectory("taste-").FullName;
    public void Dispose() { try { Directory.Delete(dir, true); } catch { } }

    const string Spotify = """[{"endTime":"2024-03-01 18:22","artistName":"Akon","trackName":"Smack That","msPlayed":150000}]""";

    UserSession Me()
    {
        var me = new UserSession("local", null, null) { Id = "me" };
        me.AddDownloaded([new Track("/p/Akon/Smack That", "Smack That", "Akon", "A", "Akon", 1, 1, 200000, 2006, null, 1, TrackSource.Jellyfin, JellyfinId: "j1")]);
        return me;
    }

    [Fact] public void A_file_or_its_zip_goes_in_once_even_after_old_plays_are_folded()
    {
        var log = new ListenLogStore(new DataPaths(dir)); var me = Me();
        var first = TasteImportHost.Run(log, me, "StreamingHistory_music_0.json", System.Text.Encoding.UTF8.GetBytes(Spotify));
        Assert.Equal(("Spotify", 1, 1, 0), (first.Service, first.Read, first.Added, first.Missing));
        Assert.Equal("Spotify: 1 plays read. Songs you have: 1, now in your history. Songs you don't have: 0.", first.Says);

        log.Thin(me, new DateTime(2026, 12, 18, 0, 0, 0, DateTimeKind.Utc));   // the 2024 play becomes that day's total
        var zip = new MemoryStream();
        using (var z = new System.IO.Compression.ZipArchive(zip, System.IO.Compression.ZipArchiveMode.Create, true))
        using (var w = new StreamWriter(z.CreateEntry("Spotify Account Data/StreamingHistory_music_0.json").Open())) w.Write(Spotify);
        var again = TasteImportHost.Run(log, me, "my_spotify_data.zip", zip.ToArray());
        Assert.Equal(0, again.Added);
        Assert.Contains("already in your history", again.Says);
        Assert.Single(log.Read(me));
    }

    [Fact] public void Anything_else_is_said_plainly() =>
        Assert.Equal(TasteImportHost.NotKnown, TasteImportHost.Run(new ListenLogStore(new DataPaths(dir)), Me(), "notes.txt", "hi"u8.ToArray()).Says);
}
