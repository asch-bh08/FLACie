namespace FLACie.Core;

/// <summary>
/// A download's status as a person reads it (9 Dec, owner: "for non-admins remove the source lines and any labels like that, and make it whole
/// without them"): an administrator sees FLACie's own words (which source, which peer); everyone else sees the song's state only, in whole
/// words. Nobody sees a trailing "…".
/// </summary>
public static class DownloadWords
{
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
            DownloadStage.Failed => "Couldn't get this song",
            _ => message,
        };
    }
}
