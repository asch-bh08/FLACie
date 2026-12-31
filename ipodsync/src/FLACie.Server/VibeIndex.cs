using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>Every analysed song's <see cref="Vibe"/>, kept in data/vibe.json (shared by every account: a song feels the same to everyone).
/// Filled by <see cref="VibeFillService"/>; a song not analysed yet has none, and recommendations simply leave feel out for it.</summary>
public sealed class VibeIndex
{
    readonly ConcurrentDictionary<string, Vibe> vibes = new();
    readonly KeptFile<Dictionary<string, Vibe>> kept;
    public int Count => vibes.Count;

    public VibeIndex(DataPaths paths)
    {
        kept = new(Path.Combine(paths.Root, "vibe.json"), count: d => d.Count);
        kept.Load(Add);
    }

    void Add(Dictionary<string, Vibe> d) { foreach (var (k, v) in d) vibes.TryAdd(k, v); }

    /// <summary>The saved index was read, or there never was one. False while its file is there but can't be read (it is tried again here): working the
    /// whole library out again then is what a disk that is just coming back needs least (4k3, 24 Dec).</summary>
    public bool Ready() { if (kept.State == KeptState.Unreadable) kept.Load(Add); return kept.State != KeptState.Unreadable; }
    /// <summary>The saved index had lost more than half its songs when it was last read or written.</summary>
    public bool Shrunk => kept.Shrunk;

    static string Key(Track t) => t.Path;
    public Vibe? Of(Track t) => vibes.TryGetValue(Key(t), out var v) ? v : null;
    public bool Has(Track t) => vibes.ContainsKey(Key(t));
    /// <summary>Analysed, intro included (a song analysed before intros were worked out is analysed again, once).</summary>
    public bool Done(Track t) => vibes.TryGetValue(Key(t), out var v) && v.Intro is not null;
    public void Set(Track t, Vibe v) => vibes[Key(t)] = v;

    /// <summary>False when it was not written: tried again at the next save.</summary>
    public bool Save() => kept.Save(() => new Dictionary<string, Vibe>(vibes), adopt: Add);
}

/// <summary>
/// The songs that could not be read, so a broken file is not fetched every hour: each is left alone for a week. Many in a row is not broken files but a
/// Jellyfin that is away (every song tried meanwhile used to count as broken until the server restarted): those are asked again after some hours.
/// </summary>
public sealed class UnreadSongs
{
    public const int InARow = 20;
    public static readonly TimeSpan Broken = TimeSpan.FromDays(7), Away = TimeSpan.FromHours(3);
    readonly ConcurrentDictionary<string, DateTime> until = new();
    readonly List<string> row = [];

    public bool Resting(string path, DateTime now) => until.TryGetValue(path, out var u) && now < u;
    /// <summary>A song was read: the ones before it really are broken.</summary>
    public void Read() => row.Clear();
    /// <summary>[path] could not be read. True when it is time to stop for now.</summary>
    public bool Add(string path, DateTime now)
    {
        until[path] = now + Broken; row.Add(path);
        if (row.Count < InARow) return false;
        foreach (var p in row) until[p] = now + Away;
        row.Clear();
        return true;
    }
}

/// <summary>
/// Whether someone is watching a film, an episode or another video in Jellyfin (4k3, 24 Dec): its list of sessions, only read. An administrator's sign-in
/// sees everybody's; without one each signed-in account sees its own. Null when that can't be told just now.
/// </summary>
public sealed class FilmWatch(JellyfinClient jf)
{
    static readonly TimeSpan AskAdmins = TimeSpan.FromMinutes(10);
    DateTime adminsAt;

    /// <summary>A video is open on one of Jellyfin's [sessions], playing or paused; null when this is not a list of sessions.</summary>
    public static bool? Watching(JsonNode? sessions) => sessions is not JsonArray list ? null
        : list.Any(s => (s as JsonObject)?["NowPlayingItem"] is JsonObject o && ((string?)o["MediaType"] is { Length: > 0 } m ? m == "Video" : (string?)o["Type"] is not ("Audio" or "AudioBook")));

    /// <summary>Music is playing, not paused, on one of Jellyfin's [sessions]; null when this is not a list of sessions.</summary>
    public static bool? Listening(JsonNode? sessions) => sessions is not JsonArray list ? null
        : list.Any(s => (s as JsonObject)?["NowPlayingItem"] is JsonObject o && ((string?)o["MediaType"] ?? (string?)o["Type"]) is "Audio" or "AudioBook" && (bool?)s["PlayState"]?["IsPaused"] != true);

    /// <summary>[what] is looked for in each list of sessions: a film or video unless said otherwise.</summary>
    public async Task<bool?> PlayingAsync(IReadOnlyList<UserSession> people, CancellationToken ct, Func<JsonNode?, bool?>? what = null)
    {
        var due = DateTime.UtcNow - adminsAt > AskAdmins;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        bool? all = false;
        foreach (var server in people.Where(p => p.Jellyfin is not null).GroupBy(p => p.Jellyfin!.Server))
        {
            var ask = server.Where(p => p.IsAdmin).Take(1).ToList();
            if (ask.Count == 0)
            {
                // nobody known to be an administrator (a server just started has not asked yet)
                if (due) { adminsAt = DateTime.UtcNow; foreach (var p in server) await p.CheckAdminAsync(jf, ct); }
                ask = server.Where(p => p.IsAdmin).Take(1).ToList();
                if (ask.Count == 0) ask = server.DistinctBy(p => p.Jellyfin!.UserId).ToList();
            }
            var answered = false; var missed = false;
            foreach (var p in ask)
                try
                {
                    if ((what ?? Watching)(await jf.GetAsync(p.Jellyfin!, "/Sessions", ct)) is not { } w) { missed = true; continue; }
                    if (w) return true;
                    answered = true;
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (UnauthorizedAccessException) { }   // an old sign-in sees nothing: the others' answers count
                catch (Exception) { missed = true; }
            if (missed || !answered) all = null;
        }
        return all;
    }
}

/// <summary>
/// The phone and Jellyfin's own players play straight from Jellyfin, past this server, so swaps, downloads and lyrics timing did not wait for them (4w9).
/// Jellyfin's sessions are asked often enough that <see cref="PlaybackActivity.Busy"/> stays true while music plays on one.
/// </summary>
public sealed class ListenWatch(SessionStore sessions, JellyfinClient jf, PlaybackActivity activity) : BackgroundService
{
    public static readonly TimeSpan Every = TimeSpan.FromSeconds(20);   // (under PlaybackActivity.Recent)
    readonly FilmWatch ask = new(jf);

    public async Task LookAsync(IReadOnlyList<UserSession> people, CancellationToken ct)
    {
        if (await ask.PlayingAsync(people, ct, FilmWatch.Listening) == true) activity.Heartbeat();
    }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        try
        {
            while (!stop.IsCancellationRequested)
            {
                try { await LookAsync(sessions.Active.ToList(), stop); } catch (Exception e) when (e is not OperationCanceledException) { }
                await Task.Delay(Every, stop);
            }
        }
        catch (OperationCanceledException) { }
    }
}

/// <summary>
/// One round of the filling pass over [todo] (4k3, 24 Dec): slow, and never while music plays here or a film plays in Jellyfin. That is asked before each
/// song; no answer means wait, not go. After each song it rests, longer when the song took long, so the disk is mostly free.
/// </summary>
public sealed class VibePass(VibeIndex index, UnreadSongs failed, PlaybackActivity activity, Func<CancellationToken, Task<bool?>> film, Func<TimeSpan, CancellationToken, Task>? delay = null, Action<string>? say = null)
{
    public const int SaveEvery = 200, RestTimes = 4;
    public static readonly TimeSpan LeastRest = TimeSpan.FromSeconds(10), AskAgain = TimeSpan.FromMinutes(1);
    readonly Func<TimeSpan, CancellationToken, Task> wait = delay ?? Task.Delay;

    /// <summary>The rest after a song that took [took].</summary>
    public static TimeSpan Rest(TimeSpan took) => took * RestTimes > LeastRest ? took * RestTimes : LeastRest;

    async Task QuietAsync(CancellationToken ct)
    {
        for (var told = false; ;)
        {
            while (activity.Busy) await wait(TimeSpan.FromSeconds(3), ct);
            var f = await film(ct);
            if (f == false && !activity.Busy) { if (told) say?.Invoke("the vibes go on"); return; }
            if (f == false) continue;
            if (!told) { told = true; say?.Invoke(f is null ? "the vibes wait: Jellyfin does not say whether a film is playing" : "the vibes wait: a film or video is open in Jellyfin"); }
            await wait(AskAgain, ct);
        }
    }

    /// <summary>[work] gives a song's vibe, or null when it could not be read.</summary>
    public async Task RunAsync(IReadOnlyList<Track> todo, Func<Track, CancellationToken, Task<Vibe?>> work, CancellationToken ct)
    {
        var done = 0;
        foreach (var t in todo)
        {
            await QuietAsync(ct);
            var began = System.Diagnostics.Stopwatch.GetTimestamp();
            var v = await work(t, ct);
            if (v is not null) { index.Set(t, v); failed.Read(); }
            else if (ct.IsCancellationRequested) return;   // the server is stopping: the song is not broken, only unread
            else if (failed.Add(t.Path, DateTime.UtcNow)) { say?.Invoke($"the vibes wait: {UnreadSongs.InARow} songs in a row could not be read"); return; }
            if (++done % SaveEvery == 0) index.Save();
            await wait(Rest(System.Diagnostics.Stopwatch.GetElapsedTime(began)), ct);
        }
    }
}

/// <summary>
/// Works out songs' vibes in the background, one at a time, while nothing is playing (<see cref="VibePass"/>): the songs people played most recently first, so what they
/// actually listen to gets recommendations that fit soonest. Every common format: FLAC from its frame sizes, MP3, M4A, AAC, OGG, Opus and WMA decoded
/// by ffmpeg (<see cref="AudioLevels"/>; item 13: about 3,800 songs had no vibe and no DJ intro when only FLAC was read). Saved every
/// 200 songs and at the end of a pass; a pass every hour. Never part of a request, and not run inside the Windows app (it shares the owner's Jellyfin).
/// The same pass works out each song's intro for the DJ (<see cref="DjIntro"/>): from its synced lyrics when there are some (Jellyfin's, else LRCLIB's, kept in
/// data/lyrics like the lyrics screen's), else from the same level envelope.
/// </summary>
public sealed class VibeFillService(SessionStore sessions, VibeIndex index, ListenLogStore listens, JellyfinClient jf, IHttpClientFactory hf, PlaybackActivity activity, ILogger<VibeFillService> log, LyricsService? lyrics = null) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromHours(1);
    readonly UnreadSongs failed = new();
    readonly FilmWatch films = new(jf);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (ChartsService.InDesktopShell) return;
        try { await Task.Delay(TimeSpan.FromMinutes(2), ct); } catch (OperationCanceledException) { return; }
        while (!ct.IsCancellationRequested)
        {
            // saved however the pass ends, shutdown included, so the songs worked out since the last save are kept
            try { if (index.Ready()) foreach (var s in sessions.Active.ToList()) if (!s.Loading) await PassAsync(s, ct); }
            catch (OperationCanceledException) { break; }
            catch (Exception e) { log.LogWarning(e, "vibe pass failed"); }
            finally { index.Save(); }
            try { await Task.Delay(Interval, ct); } catch (OperationCanceledException) { break; }
        }
    }

    /// <summary>The account's songs still to analyse, the most recently played first, then the rest in library order.</summary>
    public IReadOnlyList<Track> Todo(UserSession s)
    {
        var lastPlayed = new Dictionary<string, long>();
        foreach (var e in listens.Read(s)) lastPlayed[e.Path] = Math.Max(lastPlayed.GetValueOrDefault(e.Path), e.At);
        return s.Library.Songs
            .Where(t => !index.Done(t) && !failed.Resting(t.Path, DateTime.UtcNow) && AudioLevels.Readable(t))
            .OrderByDescending(t => lastPlayed.GetValueOrDefault(t.Path, long.MinValue))
            .ToList();
    }

    /// <summary>A song's vibe and intro, from its level envelope and its lyrics (null when it has none).</summary>
    public static Vibe Analyse(float[] levels, double secondsPerLevel, Lyrics? words) =>
        VibeMath.FromLevels(levels, secondsPerLevel) with { Intro = DjIntro.Best(words, levels, secondsPerLevel) };

    async Task PassAsync(UserSession s, CancellationToken ct)
    {
        var todo = Todo(s);
        if (todo.Count == 0) return;
        log.LogInformation("working out the vibe of {n} songs", todo.Count);
        var pass = new VibePass(index, failed, activity, c => films.PlayingAsync(sessions.Active.ToList(), c), say: m => log.LogInformation("{What}", m));
        await pass.RunAsync(todo, async (t, c) =>
        {
            if (await MediaEndpoints.ReadWhole(s, t, jf, hf, c) is { } bytes && await AudioLevels.OfAsync(bytes, MediaInfo.FromExtension(t.FilePath ?? t.Path), c) is ({ } levels, var step))
            {
                Lyrics? words = null;
                try { if (lyrics is not null) words = await lyrics.GetAsync(t, s.Jellyfin, c); }
                catch (OperationCanceledException) { throw; }
                catch (Exception) { /* no lyrics: the levels alone */ }
                return Analyse(levels, step, words);
            }
            return null;
        }, ct);
    }
}
