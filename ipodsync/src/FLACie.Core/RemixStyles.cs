namespace FLACie.Core;

/// <summary>One of the remix studio's styles (docs/PLAN-2026-12-10-remix-studio.md): its id for the helper on frank (tools/remix), the name the sheet
/// shows, and a line saying what it does.</summary>
public sealed record RemixStyle(string Id, string Name, string About);

/// <summary>How a version being made (or its preview) is getting on, from the remix helper: state is queued, running, done or failed.</summary>
public sealed record RemixState(string State, string Stage, int Percent, string? Path = null, string? Title = null, string? Error = null, double? Lufs = null, double? TruePeak = null)
{
    public bool Done => State == "done";
    public bool Failed => State == "failed";
    /// <summary>What the person reads while it is made ("Splitting the song 40%").</summary>
    public string Words => State switch
    {
        "queued" => Stage == "waiting for memory" ? "Waiting for the server" : "Waiting its turn",
        "done" => "Ready",
        "failed" => "Couldn't make this version",
        _ => (Stage switch { "stems" => "Splitting the song", "styling" => "Making it", "writing" => "Saving it", "reading" => "Reading the song", _ => "Starting" }) + $" {Percent}%",
    };
}

/// <summary>A started job: its id, or why it was refused.</summary>
public sealed record RemixStart(string? Id, string? Error = null, int Code = 200);

public static class RemixStyles
{
    /// <summary>The styles the sheet offers. Best bits is made by the helper too, but stays out of the sheet until it has been checked by ear (plan step 3).</summary>
    public static readonly IReadOnlyList<RemixStyle> All =
    [
        new("bass", "Bass boosted", "A clean sub under every bass note and the kick lifted, as loud as the original"),
        new("slowed", "Slowed + reverb", "0.85x with the voice as it was, a plate on the vocals"),
        new("deeper", "Slowed (deeper)", "0.85x and lower in pitch, the classic slowed sound"),
        new("sped", "Sped up", "1.25x in the same key, the drums sharpened"),
    ];

    public static RemixStyle? Find(string? id) => All.FirstOrDefault(s => s.Id == id);

    /// <summary>A version FLACie made already ("Song (FLACie Sped Up)"): not offered for another.</summary>
    public static bool IsMade(Track t) => t.Title.Contains("(FLACie ", StringComparison.Ordinal) || (t.FilePath ?? t.Path).Contains("(FLACie ", StringComparison.Ordinal);

    /// <summary>Why a library path (relative to the music disk's root, as the file mover's) is refused, or null when it is a plain relative path:
    /// no way out of the root ("..", a leading slash, a drive, a backslash), no control characters, an audio file.</summary>
    public static string? PathRefusal(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return "Say which song.";
        if (path.Length > 1000) return "That path is too long.";
        if (path.Any(char.IsControl) || path.Contains('\\') || path.StartsWith('/') || path.StartsWith('~') || (path.Length > 1 && path[1] == ':')) return "That isn't a song in the library.";
        var parts = path.Split('/');
        if (parts.Any(p => p is "" or "." or "..")) return "That isn't a song in the library.";
        var ext = System.IO.Path.GetExtension(path).ToLowerInvariant();
        if (ext is not (".flac" or ".mp3" or ".m4a" or ".aac" or ".ogg" or ".opus" or ".wav" or ".aiff" or ".aif" or ".wma" or ".alac" or ".ape" or ".wv")) return "That isn't a song in the library.";
        return null;
    }
}
