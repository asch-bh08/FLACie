namespace FLACie.Core;

/// <summary>What a person did that tells us about their taste: played a song, or marked one liked or not wanted.</summary>
public enum ListenKind { Play, Heart, Unheart, ThumbDown, LessLikeThis, PlaylistAdd, PlaylistRemove }

/// <summary>
/// One thing a person did, as the device saw it. Id is made by the device so a resend is not counted twice.
/// Heard and Length are seconds and only mean something for a Play. Context is the playlist id, or "autoplay", "search" or "home".
/// Surface is where it was played (car, phone, web, windows, alexa) and Hour the listener's local hour; both are missing on older events.
/// </summary>
public sealed record ListenEvent(string Id, ListenKind Kind, long At, string Path, string Title, string Artist, double Heard = 0, double Length = 0, string? Context = null,
    string? Surface = null, int? Hour = null)
{
    /// <summary>An event for this song happening now, with a fresh id and this machine's local hour.</summary>
    public static ListenEvent Of(ListenKind kind, Track t, double heard = 0, double length = 0, string? context = null, string? surface = null) =>
        new(Guid.NewGuid().ToString("N"), kind, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), t.Path, t.Title, t.Artist, heard, length, context, surface, DateTime.Now.Hour);
}

/// <summary>Was a play a skip, or did the person listen to the end?</summary>
public static class ListenClass
{
    // Old plays folded into a "day:" event are daily totals, not single plays, so skip/finish do not mean much for them.
    /// <summary>Under 30 seconds heard: they moved on.</summary>
    public static bool IsSkip(ListenEvent e) => e.Kind == ListenKind.Play && e.Heard < 30;

    /// <summary>At least 90 % of the song heard.</summary>
    public static bool IsFinish(ListenEvent e) => e.Kind == ListenKind.Play && e.Length > 0 && e.Heard >= e.Length * 0.9;
}

/// <summary>The songs a person said never to pick ("Never pick this song"), by their match keys. Whatever chooses songs for them (every shelf, mood and
/// mix, Autoplay and what it fetches) leaves these out; a list of what was really played does not. Hearting the song later takes it back (3v1).</summary>
public static class NeverPick
{
    static readonly HashSet<string> None = [];
    // a log's list is never changed in place (a new event makes a new one), so what was worked out for it stays right
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<IReadOnlyList<ListenEvent>, HashSet<string>> known = new();

    public static IReadOnlySet<string> Of(IReadOnlyList<ListenEvent>? events) => events is null || events.Count == 0 ? None : known.GetValue(events, Work);

    static HashSet<string> Work(IReadOnlyList<ListenEvent> events)
    {
        var res = new HashSet<string>();
        foreach (var e in events.Where(e => e.Kind is ListenKind.ThumbDown or ListenKind.Heart).OrderBy(e => e.At))
            if (e.Kind == ListenKind.ThumbDown) res.Add(Matching.MatchKey(e.Title, e.Artist)); else res.Remove(Matching.MatchKey(e.Title, e.Artist));
        return res;
    }
}
