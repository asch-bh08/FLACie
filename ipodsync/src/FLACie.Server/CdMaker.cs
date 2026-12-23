using FLACie.Core;

namespace FLACie.Server;

/// <summary>Which songs go on a CD (4e6, 23 Dec): somebody's favourites of some years on one disc or two, or one of their playlists in its own order. The web page and
/// the phone (GET /api/cd/plan) ask the same thing, so both show the same discs.</summary>
public sealed class CdMaker(SaveLinks links, ListenLogStore listens, JellyfinClient jf, MusicBrainzClient? mb = null)
{
    public const int MostDiscs = 6;

    /// <param name="Playlist">A playlist's id, "liked" for Liked songs, or null for the favourites of <paramref name="From"/> to <paramref name="To"/>.</param>
    /// <param name="Without">Paths of songs left out by hand; the next best takes their place.</param>
    public sealed record Ask(int From, int To, int Discs, string? Playlist = null, IReadOnlySet<string>? Without = null);

    /// <param name="Left">Songs that did not fit any more.</param>
    /// <param name="Year">When a song first came out, as far as known.</param>
    public sealed record Made(string Name, IReadOnlyList<CdPlan.Disc> Discs, int Left, Func<Track, int> Year);

    /// <summary>Null when there is no such playlist. Jellyfin's play counts are read first: only Home did that, so a phone that asked before anybody opened it had no
    /// favourites at all (23 Dec).</summary>
    public async Task<Made?> PlanAsync(UserSession s, Ask a, CancellationToken ct = default)
    {
        if (a.Playlist is not { Length: > 0 })
        {
            await s.RefreshPlayStatsAsync(jf, TimeSpan.FromHours(1), ct);
            for (var i = 0; i < 20 && s.PlayStats.Count == 0 && DateTime.UtcNow - s.PlayStatsAt < TimeSpan.FromSeconds(5); i++) await Task.Delay(100, ct);   // Home is reading them right now
        }
        return Plan(s, a, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
    }

    Made? Plan(UserSession s, Ask a, long nowMs)
    {
        bool Stays(Track t) => a.Without?.Contains(t.Path) != true;
        if (a.Playlist is { Length: > 0 } id)
        {
            var list = id == "liked" ? null : s.Playlists.FirstOrDefault(p => p.Id == id);
            if (id != "liked" && list is null) return null;
            var songs = s.Resolve(list?.Entries ?? s.Favorites).Where(Stays).ToList(); var all = CdPlan.Split(songs); var some = all.Take(MostDiscs).ToList();
            return new(list?.Name ?? "Liked songs", some, songs.Count - some.Sum(d => d.Songs.Count), Year);
        }
        // as the DJ knows favourites: hearted, or played twice or more by FLACie's own count or Jellyfin's, and not mostly skipped
        var stats = PlayCounts.Scores(listens.Exists(s) ? listens.Read(s) : [], nowMs);
        var plays = s.PlayStats.GroupBy(p => p.Id).ToDictionary(g => g.Key, g => g.Max(p => p.Plays));
        double Score(Track t)
        {
            var mine = stats.GetValueOrDefault(Matching.MatchKey(t)); var n = Math.Max(mine?.Real ?? 0, t.JellyfinId is { } j ? plays.GetValueOrDefault(j) : 0);
            return n < 2 || mine is { } m && m.Skips > m.Real ? 0 : n + Math.Max(0, mine?.Score ?? 0);
        }
        var best = CdPlan.Favourites(s.Library.Songs.Where(Stays), s.IsFavorite, Score, Year, a.From, a.To);
        var discs = CdPlan.Fill(best, Math.Clamp(a.Discs, 1, MostDiscs));
        return new(CdPlan.YearsName(a.From, a.To), discs, best.Count - discs.Sum(d => d.Songs.Count), Year);
    }

    /// <summary>A song on a later best-of has that album's year in its file; what MusicBrainz said about it (only what is kept already) gives the first one.</summary>
    int Year(Track t) => DjFactsOf.Brainz(t, mb?.Peek(t)) is { OriginalYear: > 0 } x ? x.OriginalYear : t.Year;

    /// <summary>The address of one disc's files: a zip, made while it is sent.</summary>
    public string Link(UserSession s, Made m, int disc) =>
        "/api/cd/" + links.Make(s.Id, m.Discs.Count > 1 ? $"{m.Name}, disc {disc + 1}" : m.Name, [.. m.Discs[disc].Songs.Select(t => t.Path)]);
}
