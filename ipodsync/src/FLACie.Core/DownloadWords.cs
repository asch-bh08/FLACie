namespace FLACie.Core;

/// <summary>
/// A download's status as a person reads it (9 Dec, owner: "…"): an administrator sees FLACie's own words (which source, which peer); everyone else sees the song's state only, in whole
/// words. Nobody sees a trailing "…".
/// </summary>
public static class DownloadWords
{
    /// <summary>What a download says when the music disk has no room (24 Dec: it said the song was not found anywhere).</summary>
    public const string DiskFull = "The music disk is full: no new songs until there is room";
    /// <summary>The same for everybody else, who can't make room themselves.</summary>
    public const string ServerFull = "The server has no room for new songs right now";
    /// <summary>A helper's words for a full disk: the file mover's, the system's own, yt-dlp's.</summary>
    public static bool IsFull(string? said) => said is not null && new[] { "no space left", "disk full", "disk is full", "not enough space", "disk quota exceeded" }.Any(w => said.Contains(w, StringComparison.OrdinalIgnoreCase));

    public static string For(DownloadStage stage, string message, bool admin)
    {
        message = (message ?? "").Trim().TrimEnd('…').TrimEnd('.', ' ').Trim();
        if (admin) return message;
        // the remix studio's versions say what they are doing ("Making sped up: Splitting the song 40%"), not "Downloading"
        if (message.StartsWith("Making ", StringComparison.Ordinal) || message.StartsWith("Couldn't make this version", StringComparison.Ordinal)) return message;
        return stage switch
        {
            DownloadStage.Requested or DownloadStage.Searching => "Looking for it",
            DownloadStage.Downloading => System.Text.RegularExpressions.Regex.Match(message, @"\d{1,3}\s?%") is { Success: true } m ? "Downloading " + m.Value.Replace(" ", "") : "Downloading",
            DownloadStage.Importing or DownloadStage.Scanning => "Adding it to your library",
            DownloadStage.Done => message.Length > 0 ? message : "Ready to play",
            DownloadStage.Failed => message == DiskFull ? ServerFull : "Couldn't get this song",
            _ => message,
        };
    }
}
