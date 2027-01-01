using FLACie.Core;

namespace FLACie.Server;

// What the shared FLACie pages (library, search, playlists, the player bar and full-screen player) ask of whatever hosts them.
// FLACie.Server answers with its own services; the Android app (FLACie.Hybrid) answers on the phone, with no server.

/// <summary>Where the app keeps its files (the server's data folder, or the phone's app data).</summary>
public sealed record DataPaths(string Root);

/// <summary>Tap-to-ear (FLACie Web /api/stream): a playable stream for a song the library lacks, or null within about 2 s (then only the download runs, as before).</summary>
public interface ITapToEar
{
    /// <summary>url: the exact upload (a SoundCloud remix), else the song is looked up by name. ct: an ask ahead whose row scrolled away (the
    /// look-up stops when nobody else waits on it).</summary>
    Task<string?> StreamUrl(UserSession s, string artist, string title, long durationMs, string url = "", CancellationToken ct = default);
    /// <summary>What this server is really sending of the stream [t] (5c7): answers once that is known and is not [shown] any more, so asking again with the last answer follows it.</summary>
    Task<StreamFacts> Sending(UserSession s, Track t, StreamFacts? shown, CancellationToken ct);
    /// <summary>Mid-song swap: ms to add to the stream's position for the same moment in [file], and the loudness match; null for no swap (another version).</summary>
    Task<(long OffsetMs, double Gain)?> Align(UserSession s, string artist, string title, long durationMs, Track file, double streamAtSec, string url = "");
}

/// <summary>A music link pasted into search (owner, 11 Dec): the song a song link names, or the songs of a playlist or album link. Null when it can't be read.</summary>
public interface ILinkReader
{
    Task<LinkSongs.Found?> SongAsync(LinkSongs.Ask ask, CancellationToken ct = default);
    Task<ImportedPlaylist?> ListAsync(UserSession s, string url, CancellationToken ct = default);
    /// <summary>An artist page or profile: its name and (a profile) its public playlists. A short link: where it leads (a music service's own link), else null.</summary>
    Task<(string? Name, IReadOnlyList<LinkSongs.ProfileList> Lists, string? LeadsTo)> OtherAsync(LinkSongs.Other o, CancellationToken ct = default);
}

/// <summary>Fetching songs and albums the library lacks, and how far each fetch has got (DownloadManager on the server).</summary>
public interface IDownloads
{
    IReadOnlyList<DownloadJob> JobsOf(UserSession s);
    void Subscribe(UserSession s, Action a);
    void Unsubscribe(UserSession s, Action a);
    void DismissFinished(UserSession s);
    DownloadJob? JobFor(UserSession s, string artist, string title);
    DownloadTagStatus StatusOfKey(UserSession s, string key, long cloudAddedMs = 0, long? nowMs = null);
    /// <summary>[kind] "Playlist": asked for as interest shows (F23), not by the person: kept out of Search's Downloads panel and the done digest.</summary>
    void Song(UserSession s, CatalogSong song, bool hiRes = false, bool fallbackToNormal = true, string kind = "Search");
    void Album(UserSession s, CatalogAlbum album);
    /// <summary>The song at a SoundCloud or YouTube link (<see cref="PlaylistLinks.SongLink"/>), fetched as it is.</summary>
    /// <summary>[title]/[artist]/[art]: what the row showed, so the job is named as the song (9 Dec: no source line or address for anyone).</summary>
    void Link(UserSession s, string url, string? title = null, string? artist = null, string? art = null);
    Task FetchSongAsync(UserSession s, string kind, string artist, string title, string album, string? artUrl, long durationMs, CancellationToken ct = default);
    /// <summary>This server downloads music at all (the Dashboard's "Allow downloads", see <see cref="DownloadPolicy"/>). When false the pages show no
    /// download buttons and no "set up downloads" hints: to the person using it, FLACie is simply a player of the music they have.</summary>
    bool Allowed { get; }
    /// <summary>Downloads are allowed and this person has download services set up, so a download button does something.</summary>
    bool Ready(UserSession s);
    /// <summary>This person may use "Download all" and import playlist files (administrators, or everyone when the Dashboard says so).</summary>
    bool MayBulk(UserSession s);
}

/// <summary>One page's connection, kept up to date by the server (owner, 9 Nov: Server admin showed three of him: two were closed tabs still held
/// for 30 minutes in case they came back).</summary>
public sealed class CircuitPresence { public volatile bool Up = true; }

/// <summary>The player windows open on this account (the server lists them on the dashboard).</summary>
public interface IPlayerClients
{
    /// <summary>[presence]: whether the page is connected now (a closed or reloaded tab is kept a while in case it comes back).</summary>
    void Add(string id, UserSession s, PlayerState player, string ip, string ua, string browser, string os, string screen, string language, CircuitPresence? presence = null);
    void Remove(string id);
}

/// <summary>Small hooks into the host and what it offers.</summary>
/// <summary>F23: playlists from outside (Spotify, Deezer, SoundCloud) and FLACie's own, for Search, and their songs downloaded as interest shows.</summary>
/// <summary>Radio (owner, 12 Dec, queue 0s): themed stations made from the playlists found for anything, and real live stations from radio-browser.info.</summary>
/// <summary>What is heard on a live station. Title ""…"song", "ad", "jingle", "talk", "live"…"" (nothing named, not known why).
/// SongAt: the second of the player's stream the song began at (null: not known); QuietFrom: the second the naming stopped at; AdNext: an advert is on or
/// about to be; NextAt: the second what is heard changes next, when the station has said it already.</summary>
public sealed record LiveHeard(string Artist, string Title, string? Art, string On, double? SongAt, double? QuietFrom, bool AdNext, double? NextAt = null)
{
    public (string Artist, string Title)? Song => Title.Length > 0 ? (Artist, Title) : null;
    /// <summary>What to say in place of a song's name; null while a song is on, or when there is nothing sure to say.</summary>
    public string? Says => Title.Length > 0 ? null : On switch { "ad" => "Ad break", "jingle" => "Jingle", "talk" => "Presenter talking", _ => null };
}

public interface IRadio
{
    /// <summary>The live stations local to a region of a country (most listened first); empty when the region isn't known.</summary>
    Task<IReadOnlyList<FLACie.Core.LiveRadio.Station>> Local(string? country, string? region, CancellationToken ct);
    /// <summary>Live stations: the device's [country] first, filtered by genre [tag] and [name]; [] when the directory can't be reached.</summary>
    Task<IReadOnlyList<LiveRadio.Station>> Live(string? country, string? tag, string? name, CancellationToken ct);
    /// <summary>A live station listed before (its address is never taken from the caller).</summary>
    LiveRadio.Station? Known(string id);
    /// <summary>The song on air on a live station that is playing through this server (artist may be ""); null when it hasn't said lately.</summary>
    (string Artist, string Title)? NowOn(string id);
    /// <summary>The cover of the song on air (an art key); null until the catalog has found it.</summary>
    string? NowArt(string id);
    /// <summary>The country and its popular stations this account had on Radio last: on the page at once the next time, before the browser has said where it is (4i4, 25 Dec).</summary>
    (string Country, IReadOnlyList<LiveRadio.Station> Popular)? LastLook(UserSession s) => null;
    void Looked(UserSession s, string country, IReadOnlyList<LiveRadio.Station> popular) { }
    /// <summary>This account's saved live stations, newest first.</summary>
    IReadOnlyList<LiveRadio.Station> SavedFor(UserSession s);
    /// <summary>Saves a live station for this account, or ([on] false) takes it off.</summary>
    void SetSaved(UserSession s, LiveRadio.Station st, bool on);
    /// <summary>This account's most played live stations (owner, 14 Dec: "…").</summary>
    IReadOnlyList<LiveRadio.Station> FrequentFor(UserSession s, int n) => [];
    /// <summary>What [player] hears on the station now, [pos] seconds into its own stream: the song with its cover, or the break; null when not known.</summary>
    LiveHeard? Heard(UserSession s, string id, string player, double pos, bool words = false) => null;
    /// <summary>[player] leaves the station at [pos] seconds for a song over the adverts: it is recorded meanwhile, and come back to at its next song.</summary>
    bool Leave(UserSession s, string id, string player, double pos) => false;
    /// <summary>How the break [player] left is going; null when it isn't recorded.</summary>
    LiveBreak? BreakNow(UserSession s, string id, string player) => null;
    double UsualBreak(string id) => 210;
    /// <summary>What a station plays now, when that can be told without opening it; else null (4l9).</summary>
    StationSong? PlayingNow(string id) => null;
    /// <summary>What [player]'s station had on before what it hears now, the latest first.</summary>
    IReadOnlyList<StationSong> WasOn(UserSession s, string id, string player, double pos) => [];
    /// <summary>On a station that does not mark its adverts: the seconds with no song named before it is taken for an ad break.</summary>
    double AdWait(string id) => FLACie.Core.QuietHabit.Careful;
    /// <summary>The song everyone on the station has over its adverts: [mine] when nobody has named one. [after]: the one this listener just had.</summary>
    (string Title, string Artist) BreakSongFor(UserSession s, string id, Track mine, (string Title, string Artist)? after) => (mine.Title, mine.Artist);
    /// <summary>It starts here now: how many seconds into it the others are.</summary>
    double BreakSongAt(UserSession s, string id, string title, string artist) => 0;
    /// <summary>The stations for a search: the search's own first, then its themes; from the library alone where no outside lists are found.</summary>
    Task<IReadOnlyList<RadioStations.Station>> Themed(UserSession s, Library lib, string query, CancellationToken ct);
    /// <summary>A station already made (instant); null when it isn't yet.</summary>
    IReadOnlyList<RadioStations.Station>? Peek(string query);
    /// <summary>Makes these searches' stations ahead, in the background.</summary>
    void Warm(UserSession s, Library lib, IEnumerable<string> queries);
}

public interface IWebPlaylists
{
    /// <summary>The All view's lists for a search (fetched as needed, politely), best first.</summary>
    /// <summary>[quick]: only the lists saved already, at once (no source is asked).</summary>
    Task<IReadOnlyList<WebPlaylist>> ForSearchAsync(UserSession s, string query, CancellationToken ct, bool quick = false);
    /// <summary>The Playlists filter: every list that matches, best first; [genre] narrows them.</summary>
    Task<IReadOnlyList<WebPlaylist>> ForFilterAsync(UserSession s, string query, string? genre, CancellationToken ct, string? decade = null);
    /// <summary>A list shown before (kept for 30 days since it was last used), or null.</summary>
    WebPlaylist? Find(string source, string id);
    /// <summary>Someone showed interest (opened it, played from it at [from], searched its artist, or it was shown as a popular list): its missing songs
    /// are queued for download by <see cref="PlaylistFetchPolicy"/>.</summary>
    void Interest(UserSession s, WebPlaylist list, FetchTrigger trigger, int from = 0);
    /// <summary>The list with its songs: a list found by name only (a SoundCloud set) has them read now, once (F25.3).</summary>
    Task<WebPlaylist> FillAsync(UserSession s, WebPlaylist list, CancellationToken ct);
    /// <summary>F26.2: lists already read that hold [artist]'s songs (not lists about them), each with the songs it holds. Reads nothing new.</summary>
    IReadOnlyList<(WebPlaylist List, IReadOnlyList<string> Songs)> ListsWithArtist(string artist);
}

/// <summary>F26.6: one song of an import, as the import knows it (State: pending, owned, done, requested, failed; Message: why it failed).</summary>
public sealed record ImportSong(string Artist, string Title, string Album, string State, string? Message)
{
    /// <summary>Whether it couldn't be found: its download failed, or the import gave up and nothing is looking for it now.</summary>
    public bool Failed(DownloadJob? j) => j is { Stage: DownloadStage.Failed } || (j is null or { Finished: true } && State == "failed" && j is not { Stage: DownloadStage.Done });
    /// <summary>The list it stands in, on the import's page here and on the phone: coming, failed or have.</summary>
    public string Group(DownloadJob? j) => Failed(j) ? "failed" : State is "owned" or "done" ? "have" : "coming";
    /// <summary>How far it got, in words.</summary>
    public string Says(DownloadJob? j) => State switch
    {
        "owned" => "In the library",
        "done" => "Downloaded",
        _ when j is { Finished: false } => j.Message,
        "requested" => "Requested from Lidarr",
        "failed" => "Couldn't find it",
        _ => j?.Message ?? "Waiting",
    } + (j is { Stage: DownloadStage.Done } ? j.HiRes ? " · Hi-Res" : " · FLAC" : "");
}

/// <summary>F26.6: the import behind a playlist (the server's import jobs), so its page lists every song with its live download state.</summary>
public interface IImports
{
    /// <summary>The import that made playlist [playlistId] (its job id, its list's name and songs in order), or null.</summary>
    (string JobId, string Name, IReadOnlyList<ImportSong> Songs)? ForPlaylist(UserSession s, string playlistId);
    /// <summary>An import job's songs and the playlist it made, for its downloads view.</summary>
    (string Name, string? PlaylistId, IReadOnlyList<ImportSong> Songs)? ForJob(UserSession s, string jobId);
}

public static class AppHost
{
    /// <summary>F26.6: the server's imports (null on the phone app and in tests).</summary>
    public static IImports? Imports { get; set; }
    /// <summary>F23: outside playlists (the server sets it; null on the phone app and in tests, where only FLACie's own lists show).</summary>
    public static IWebPlaylists? WebPlaylists { get; set; }
    public static IRadio? Radio { get; set; }
    /// <summary>The DJ's voice for a line of its own (a radio ad break's "here's a song while they're away"): the clip's address, or null (the device's own voice then).</summary>
    public static Func<string, string?>? DjLine { get; set; }
    /// <summary>True on the server: downloads, import, Connect, Jams, the dashboard and the charts are offered. The phone app shows only what it can do itself.</summary>
    public static bool Server { get; set; } = true;
    /// <summary>The Connect device picker in the player bar (the server's, which knows Alexa); none when null.</summary>
    public static Type? DevicePicker { get; set; }
    /// <summary>The album a song on a compilation really belongs to, looked up online; null when unknown.</summary>
    public static Func<string, string, CancellationToken, Task<string?>>? OnlineAlbum { get; set; }
    /// <summary>What the catalog knows of a song that isn't in the library (the song on live radio), for Song info; null when it doesn't.</summary>
    public static Func<string, string, Task<(Track Song, SongTags Tags)?>>? SongFacts { get; set; }
    /// <summary>How many songs are still waiting to have their real format read.</summary>
    public static Func<int> ProbePending { get; set; } = () => 0;
    /// <summary>The account's listening log, or null while it has none (Home's picks then learn from the history and favourites).</summary>
    public static Func<UserSession, IReadOnlyList<ListenEvent>?> ListenLog { get; set; } = _ => null;
    /// <summary>How a song feels, where it has been analysed.</summary>
    public static Func<Track, Vibe?> Vibe { get; set; } = _ => null;
    /// <summary>The songs a song's listeners also play, as far as already looked up: answers at once, and looks the rest up for next time (4j9).</summary>
    public static Func<Track, IReadOnlyList<CatalogSong>> Related { get; set; } = _ => [];
}

/// <summary>The short format badge on a song row ("FLAC", "MP3", "HI-RES").</summary>
public static class QuickFormats
{
    public static string Of(Track t)
    {
        var src = t.FilePath ?? (t.Source == TrackSource.Jellyfin ? "" : t.Path);
        if (t.Source == TrackSource.Cloud && src.IndexOf("path=", StringComparison.Ordinal) is var at and >= 0) src = Uri.UnescapeDataString(src[(at + 5)..]);
        // only the real facts (ffprobe / Jellyfin / TagLib) say Hi-Res: never the file name, bit rate or extension. Until they are known the plain extension shows.
        if (FormatIndex.Current?.Get(t) is { HiRes: true }) return "HI-RES";
        var e = MediaInfo.FromExtension(src).ToUpperInvariant();
        return e switch { "" => "", "MPEG" => "MP3", "M4A" => "M4A", _ => e };
    }
}
