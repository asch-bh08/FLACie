using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// The cold tap, matched ahead (owner, 9 Dec: "improve the cold speed"): once a night, while nobody is playing, the songs Home recommends that the
/// library lacks are matched to a YouTube video by the helper, which keeps the match on disk. Tapping one of them later skips YouTube's search
/// (1.7 s cold, 0.4 s matched, measured 9 Dec). Nothing is downloaded. Spaced out, and only so many a night, so YouTube never sees a burst.
/// </summary>
public sealed class PreMatchService(SessionStore sessions, ListenLogStore listens, VibeIndex vibes, RelatedCache related, IHttpClientFactory hf,
    ILogger<PreMatchService> log) : BackgroundService
{
    /// <summary>The most matched a night per account: YouTube's safety, not a limit on what plays (a song never matched is still found on its tap).</summary>
    public const int PerNight = 40;
    public static readonly TimeSpan Gap = TimeSpan.FromSeconds(6);

    readonly Dictionary<string, string> lastRun = [];

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (ChartsService.InDesktopShell) return;
        using var prio = JellyfinGate.Use(GatePriority.Background);
        try { await Task.Delay(TimeSpan.FromMinutes(5), stop); } catch (OperationCanceledException) { return; }
        while (!stop.IsCancellationRequested)
        {
            if (Night(DateTime.Now.Hour) && PlaybackActivity.Current?.Busy != true)
                foreach (var s in sessions.Active.ToList())
                {
                    try { await RunAsync(s, stop); }
                    catch (OperationCanceledException) { }
                    catch (Exception e) { log.LogWarning(e, "Matching recommended songs ahead failed"); }
                }
            try { await Task.Delay(TimeSpan.FromMinutes(20), stop); } catch (OperationCanceledException) { }
        }
    }

    /// <summary>The hours it runs: the small hours, when nobody is waiting on YouTube.</summary>
    public static bool Night(int hour) => hour is >= 2 and < 6;

    async Task<int> RunAsync(UserSession s, CancellationToken ct)
    {
        var today = DateTime.Now.ToString("yyyy-MM-dd");
        if (lastRun.GetValueOrDefault(s.Id) == today || s.Loading || s.LoadedAt == default || s.Services.FileMoverUrl.Length == 0) return 0;
        lastRun[s.Id] = today;
        var i = RecommendApi.InputsOf(s, listens, vibes, related)!;
        var shelves = HomeBuilder.Build(i.Lib, i.History, i.Favourites, i.Playlists, DateTime.UtcNow, i.Jellyfin, null, i.Events, i.Vibe, t => i.Related.Peek(t.Artist, t.Title));
        var todo = Pick(shelves.SelectMany(x => x.New), c => s.Library.Find(c.Title, c.Artist) is not null, PerNight);
        var n = 0;
        foreach (var c in todo)
        {
            if (PlaybackActivity.Current?.Busy == true) break;   // someone started playing: they come first
            try { if (await StreamLinks.ViaFileMover(hf.CreateClient("downloads"), s.Services.FileMoverUrl, s.Services.FileMoverKey, c.Artist, c.Title, "", (int)(c.DurationMs / 1000), ct) is not null) n++; }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
            catch (HttpRequestException) { break; }   // the helper is down: another night
            await Task.Delay(Gap, ct);
        }
        if (todo.Count > 0) log.LogInformation("Matched ahead {Matched} of {Count} recommended songs for {User}", n, todo.Count, s.DisplayName);
        return n;
    }

    /// <summary>The recommended songs the library lacks, each once, in Home's order, at most [max].</summary>
    public static List<CatalogSong> Pick(IEnumerable<CatalogSong> recommended, Func<CatalogSong, bool> inLibrary, int max) =>
        recommended.Where(c => c.Title.Length > 0 && !inLibrary(c)).DistinctBy(c => Matching.MatchKey(c.Title, c.Artist)).Take(max).ToList();
}
