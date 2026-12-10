using FLACie.Core;

namespace FLACie.Server;

/// <summary>Lyrics for a song that has just downloaded, before its first play (owner, 10 Dec: "most of the time it will be remixes which I download").
/// Once Jellyfin has the new file, a song no lyrics source has is handed to <see cref="LyricsSyncService.Made"/>, which makes them by ear in the
/// background, one song at a time; Whisper starts for it on demand and stops again when idle (frank's whisper-gate). By the time the song is first
/// played its lyrics are usually there, where before they only started on that first play and came near its end.</summary>
public sealed class LyricsAhead(LyricsService lyrics, LyricsSyncService sync, ILogger<LyricsAhead> log)
{
    /// <summary>How long to keep looking for the new file in the library (Jellyfin's scan) and how often.</summary>
    public static readonly TimeSpan LookFor = TimeSpan.FromMinutes(15), Every = TimeSpan.FromMinutes(1);

    public void Soon(UserSession s, string artist, string title, string? file) => _ = Task.Run(async () =>
    {
        try
        {
            for (var waited = TimeSpan.Zero; waited <= LookFor; waited += Every)
            {
                await Task.Delay(Every);
                if (Match(s.Library.Songs, artist, title, file) is not { } t) continue;
                if (await lyrics.GetAsync(t, s.Jellyfin) is { Synced: true }) return;
                sync.Made(s, t);
                return;
            }
        }
        catch (Exception e) { log.LogInformation("Lyrics ahead for {Title}: {Kind}", title, e.GetType().Name); }
    });

    /// <summary>The downloaded song in the library: the same file name when the download knows it, else the same title and artist.</summary>
    public static Track? Match(IReadOnlyList<Track> songs, string artist, string title, string? file)
    {
        if (file is { Length: > 0 } && Path.GetFileName(file.Replace('\\', '/')) is { Length: > 0 } name)
            foreach (var t in songs)
                if (t.Path is { Length: > 0 } p && string.Equals(Path.GetFileName(p.Replace('\\', '/')), name, StringComparison.OrdinalIgnoreCase)) return t;
        if (title.Length == 0) return null;
        var (wa, wt) = (Norm(artist), Norm(title));
        foreach (var t in songs)
            if (Norm(t.Title) == wt && (wa.Length == 0 || Norm(t.Artist) == wa)) return t;
        return null;
    }

    static string Norm(string? s) => new((s ?? "").ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
}
