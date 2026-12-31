using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Queue item 9: the by-ear lyric timings (Whisper) were worked out only when a song played, so the ~500 lost to the cache janitor on 11 Dec never came
/// back on their own. Once a day, starting 15 minutes after the server starts, the songs whose lyrics were left over (<see cref="Pass"/>) are offered to the timing service,
/// which takes them one at a time and checks only those whose sources disagree and that have no answer yet, as a play would.
/// </summary>
public sealed class LyricsRetimeService(SessionStore sessions, LyricsService lyrics, LyricsSyncService sync, DataPaths paths, ILogger<LyricsRetimeService> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(15), stop);
            while (!stop.IsCancellationRequested)
            {
                try
                {
                    // the library is the same for everyone signed in; one session's is enough (its Jellyfin sign-in reads the files)
                    if (sessions.Active.FirstOrDefault(s => s.Library.Songs.Count > 0) is { } s) await Pass(s, s.Library.Songs, stop);
                }
                catch (Exception e) when (e is not OperationCanceledException) { log.LogWarning(e, "Lyrics retime failed"); }
                await Task.Delay(TimeSpan.FromDays(1), stop);
            }
        }
        catch (OperationCanceledException) { }
    }

    /// <summary>One pass. Offered to the timing service are only the songs whose lyrics were saved before the first pass ever (the leftovers): a song
    /// that got its lyrics later is timed when it plays (4x0), however they got saved (the vibe pass reads every song's).</summary>
    public async Task Pass(UserSession s, IReadOnlyList<Track> library, CancellationToken stop)
    {
        var until = LeftoversUntil();
        var songs = library.Where(t => lyrics.SavedAt(t) <= until).ToList();
        foreach (var t in songs)
        {
            stop.ThrowIfCancellationRequested();
            try { if (await lyrics.GetAsync(t, s.Jellyfin, stop) is { } l) sync.OffsetFor(s, t, l, played: false, sweep: true); } catch (Exception e) when (e is not OperationCanceledException) { }
        }
        log.LogInformation("Lyrics retime: {Songs} songs with saved lyrics offered to the timing service", songs.Count);
        // answers from an older rule are worked out again, all of them one after another while nobody listens, then done (4x0)
        var again = 0;
        foreach (var t in library.Where(sync.Stale))
        {
            try { if (await lyrics.GetAsync(t, s.Jellyfin, stop) is { Synced: true } l) { await sync.HearAgain(s, t, l); again++; } } catch (Exception e) when (e is not OperationCanceledException) { }
        }
        if (again > 0) log.LogInformation("Lyrics retime: {Songs} songs heard again", again);
    }

    /// <summary>When the first pass ran (kept in the data folder; written now if this is it).</summary>
    DateTime LeftoversUntil()
    {
        var file = Path.Combine(paths.Root, "lyrics-leftovers-until");
        if (File.Exists(file) && DateTime.TryParse(File.ReadAllText(file), System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind, out var at)) return at;
        var now = DateTime.UtcNow;
        SafeFile.Write(file, now.ToString("O", System.Globalization.CultureInfo.InvariantCulture));
        return now;
    }
}
