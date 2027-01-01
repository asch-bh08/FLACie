namespace FLACie.Core;

/// <summary>
/// What is on the player at the moment something is said to the DJ (4q8): the songs coming up in play order, the page open on the screen (its path), whether
/// the music is paused, and [Hands]: this player can move and take out single songs of its queue, and undo what the DJ did (<see cref="DjQueueWords"/>). Sent with each
/// request and not kept. A player that sends none (an older phone) is asked for nothing it does not know.
/// </summary>
public sealed record DjScene(IReadOnlyList<string>? UpNext = null, string? Page = null, bool Hands = false, bool Paused = false)
{
    /// <summary>The most songs of the queue that are sent: enough to find the one meant.</summary>
    public const int Most = 100;
    public static readonly DjScene Empty = new();

    /// <summary>The page as sent by a player: its path alone (never the query or another site), or null when it is not one.</summary>
    public static string? PageOf(string? sent)
    {
        if (string.IsNullOrWhiteSpace(sent) || sent.Length > 400) return null;
        var p = sent.Trim();
        if (Uri.TryCreate(p, UriKind.Absolute, out var u) && u.Scheme is "http" or "https") p = u!.AbsolutePath;
        p = p.Split('?', '#')[0];
        return p.StartsWith('/') && !p.StartsWith("//", StringComparison.Ordinal) && !p.Any(char.IsControl) ? p : null;
    }
}

/// <summary>The three controls (<see cref="DjAskDo.Control"/>) only a player with <see cref="DjScene.Hands"/> is given.</summary>
public static partial class DjQueueWords
{
    /// <summary>The song at this path comes out of what is coming up.</summary>
    public const string Remove = "queueremove";
    /// <summary>"top", "up", "down" or "last", a space, then the path of a song coming up.</summary>
    public const string Move = "queuemove";
    /// <summary>The last thing the DJ did is put back.</summary>
    public const string Undo = "undo";

    /// <summary>"Undo that", "take that back", "put it back how it was".</summary>
    public static bool IsUndo(string? text) => UndoRx().IsMatch((text ?? "").Replace(",", "").Replace(".", ""));
    [System.Text.RegularExpressions.GeneratedRegex(@"^\W*(?:(?:hey |ok |okay |no |oops |sorry |wait )*(?:dj )?(?:please |can you |could you )*)(?:undo(?: that| it| this| the last (?:one|thing)| what you (?:just )?did)?|take (?:that|it) back|put (?:it|that|everything|things) back(?: (?:how|the way|as) (?:it was|they were|things were))?)(?: please)?\W*$", System.Text.RegularExpressions.RegexOptions.IgnoreCase)]
    private static partial System.Text.RegularExpressions.Regex UndoRx();

    public static readonly string[] Places = ["top", "up", "down", "last"];
    public static (string Place, string Path)? ReadMove(string arg) =>
        arg.IndexOf(' ') is > 0 and var i && Places.Contains(arg[..i]) && arg.Length > i + 1 ? (arg[..i], arg[(i + 1)..]) : null;
}
