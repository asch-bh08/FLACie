namespace FLACie.Core;

/// <summary>The Recently played page (as the phone's): each song once, the last played first, from the play history (kept newest first).</summary>
public static class RecentPlays
{
    public static IReadOnlyList<PlaylistEntry> Entries(IEnumerable<PlayedEntry> history) =>
        history.Where(h => h.Path.Length > 0).DistinctBy(h => h.Path).Select(h => new PlaylistEntry(h.Path, h.Title, h.Artist)).ToList();
}
