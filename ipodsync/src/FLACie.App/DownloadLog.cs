using System.Collections.Concurrent;
using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>One step of a download's story: which source was tried and what it said ("Soulseek had nothing it could finish", "Downloading from YouTube...").</summary>
public sealed record TrailStep(DateTime At, string? Source, string Text, bool Miss);

/// <summary>A finished download as it is kept in the log (<c>data/downloads/&lt;user&gt;.jsonl</c>, one line each, newest 5000 per user).</summary>
public sealed class DownloadRecord
{
    public string Id { get; set; } = "";
    public string UserId { get; set; } = "";
    public string UserName { get; set; } = "";
    public string Label { get; set; } = "";
    public string Title { get; set; } = "";
    public string Artist { get; set; } = "";
    /// <summary>Search (asked for), Autoplay (fetched ahead), Playlist, Import, Chart.</summary>
    public string Kind { get; set; } = "Search";
    public DateTime StartedAt { get; set; }
    public DateTime FinishedAt { get; set; }
    /// <summary>"done" or "failed".</summary>
    public string Outcome { get; set; } = "failed";
    /// <summary>Where a finished download came from: soulseek, lidarr, ytdl, archive, audius, jamendo. Null when it failed.</summary>
    public string? Source { get; set; }
    public string Message { get; set; } = "";
    /// <summary>Where the file was put, relative to the file mover's root (null for Lidarr, which files it itself).</summary>
    public string? File { get; set; }
    public string? ArtKey { get; set; }
    /// <summary>What a retry needs to ask again: the album name, the length, the cover address, and whether it was a whole album.</summary>
    public string Album { get; set; } = "";
    public long DurationMs { get; set; }
    public string? ArtUrl { get; set; }
    public bool IsAlbum { get; set; }
    public List<TrailStep> Trail { get; set; } = [];

    public bool Done => Outcome == "done";
    public TimeSpan Took => FinishedAt - StartedAt;
}

/// <summary>The history of every download the server ran for each user, kept across restarts. Also answers "where did this file come from?".</summary>
public sealed class DownloadLog(DataPaths paths)
{
    const int Keep = 5000;
    readonly ConcurrentDictionary<string, List<DownloadRecord>> cache = new();
    static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };

    string Dir => Directory.CreateDirectory(Path.Combine(paths.Root, "downloads")).FullName;
    static string Safe(string id) => new(id.Select(c => char.IsLetterOrDigit(c) || c is '-' or '_' ? c : '_').ToArray());
    string FileOf(string userId) => Path.Combine(Dir, Safe(userId) + ".jsonl");

    List<DownloadRecord> Of(string userId) => cache.GetOrAdd(userId, id =>
    {
        var list = new List<DownloadRecord>();
        try
        {
            var f = FileOf(id);
            if (File.Exists(f))
            {
                var lines = SafeFile.Again(() => File.ReadAllLines(f));   // (only ever appended to, so a log that can't be read is never lost)
                foreach (var line in lines.Reverse().Take(Keep))
                    try { if (JsonSerializer.Deserialize<DownloadRecord>(line, Json) is { } r) list.Add(r); } catch (Exception) { }
                // the file only ever grows by appending: cut it back to the newest ones when it has got long
                if (lines.Length > Keep * 3 / 2) SafeFile.Write(f, string.Concat(list.AsEnumerable().Reverse().Select(r => JsonSerializer.Serialize(r) + "\n")));
            }
        }
        catch (Exception) { }
        return list;
    });

    public void Add(DownloadRecord r)
    {
        var l = Of(r.UserId);
        // under the list's lock: two downloads finishing together both append, and a second writer used to hit the first one's open file and lose its line
        lock (l)
        {
            l.Insert(0, r); if (l.Count > Keep) l.RemoveRange(Keep, l.Count - Keep);
            // on Windows a virus scanner or a backup can hold a file for a moment right after it was closed: try again briefly instead of losing the line
            var line = JsonSerializer.Serialize(r) + "\n";
            // a server stopped in the middle of a line leaves half of one: the next download would be glued to it and both lost at the next start (3s4)
            if (TornEnd(FileOf(r.UserId))) line = "\n" + line;
            for (var attempt = 0; attempt < 6; attempt++)
            {
                try { File.AppendAllText(FileOf(r.UserId), line); break; }
                catch (IOException) { Thread.Sleep(30 * (attempt + 1)); }
                catch (Exception) { break; }
            }
        }
    }

    static bool TornEnd(string file)
    {
        try
        {
            using var f = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (f.Length == 0) return false;
            f.Seek(-1, SeekOrigin.End);
            return f.ReadByte() != '\n';
        }
        catch (IOException) { return false; }
    }

    /// <summary>This user's finished downloads, newest first.</summary>
    public IReadOnlyList<DownloadRecord> For(string userId) { var l = Of(userId); lock (l) return l.ToList(); }

    /// <summary>Every user's, newest first (for admins).</summary>
    public IReadOnlyList<DownloadRecord> Everyone()
    {
        var ids = new HashSet<string>(cache.Keys);
        try { foreach (var f in Directory.EnumerateFiles(Dir, "*.jsonl")) ids.Add(Path.GetFileNameWithoutExtension(f)); } catch (Exception) { }
        return ids.SelectMany(For).OrderByDescending(r => r.FinishedAt).ToList();
    }

    static string Key(string path)
    {
        var p = path;
        var q = p.IndexOf("path=", StringComparison.Ordinal); if (q >= 0) p = Uri.UnescapeDataString(p[(q + 5)..]);
        var segs = p.Replace('\\', '/').Split('/', StringSplitOptions.RemoveEmptyEntries);
        return segs.Length < 2 ? "" : string.Join('/', segs.TakeLast(3)).ToLowerInvariant();
    }

    public static string TitleKey(string title, string artist) => "t:" + title.Trim().ToLowerInvariant() + "|" + artist.Trim().ToLowerInvariant();
    public static string FileKey(string? path) => string.IsNullOrEmpty(path) ? "" : Key(path);

    /// <summary>This user's finished downloads by file (newest wins), to tell in a list which songs were just fetched.</summary>
    public Dictionary<string, DownloadRecord> DoneIndex(string userId)
    {
        var d = new Dictionary<string, DownloadRecord>();
        foreach (var r in For(userId)) if (r.Done)
        {
            if (r.File is { Length: > 0 } f && Key(f) is { Length: > 0 } k) d.TryAdd(k, r);
            if (r.Title.Length > 0) d.TryAdd(TitleKey(r.Title, r.Artist), r);   // a song not in the library yet (an autoplay pick) is matched by name
        }
        return d;
    }

    /// <summary>The newest successful download that filed this file (matched on the last three path segments, so a Jellyfin path and the file mover's path agree), from anyone's log.</summary>
    public DownloadRecord? FindByFile(string path)
    {
        var key = Key(path);
        if (key.Length == 0) return null;
        return Everyone().FirstOrDefault(r => r.Done && r.File is { Length: > 0 } f && Key(f) == key);
    }
}
