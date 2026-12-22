using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Queue item 9: the by-ear lyric timings (Whisper) were worked out only when a song played, so the ~500 lost to the cache janitor on 11 Dec never came
/// back on their own. Once a day, starting 15 minutes after the server starts, every song whose lyrics are saved here is offered to the timing service,
/// which takes them one at a time and checks only those whose sources disagree and that have no answer yet, as a play would.
/// </summary>
public sealed class LyricsRetimeService(SessionStore sessions, LyricsService lyrics, LyricsSyncService sync, ILogger<LyricsRetimeService> log) : BackgroundService
{
    const int PerDay = 300;
    static readonly TimeSpan Between = TimeSpan.FromMinutes(2);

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
                    if (sessions.Active.FirstOrDefault(s => s.Library.Songs.Count > 0) is { } s)
                    {
                        var songs = s.Library.Songs.Where(lyrics.HasSaved).ToList();
                        foreach (var t in songs)
                        {
                            stop.ThrowIfCancellationRequested();
                            try { if (await lyrics.GetAsync(t, s.Jellyfin, stop) is { } l) sync.OffsetFor(s, t, l); } catch (Exception e) when (e is not OperationCanceledException) { }
                        }
                        log.LogInformation("Lyrics retime: {Songs} songs with saved lyrics offered to the timing service", songs.Count);
                        // answers from an older rule are worked out again, one song every few minutes so the server stays free (3z5)
                        var again = 0;
                        foreach (var t in songs.Where(sync.Stale).Take(PerDay))
                        {
                            try { if (await lyrics.GetAsync(t, s.Jellyfin, stop) is { Synced: true } l) { await sync.HearAgain(s, t, l); again++; } } catch (Exception e) when (e is not OperationCanceledException) { }
                            await Task.Delay(Between, stop);
                        }
                        if (again > 0) log.LogInformation("Lyrics retime: {Songs} songs heard again", again);
                    }
                }
                catch (Exception e) when (e is not OperationCanceledException) { log.LogWarning(e, "Lyrics retime failed"); }
                await Task.Delay(TimeSpan.FromDays(1), stop);
            }
        }
        catch (OperationCanceledException) { }
    }
}
