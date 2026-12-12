namespace FLACie.Server;

/// <summary>Tap-to-ear's timings in a file in the data folder, so they outlive a deploy (owner, 11 Dec ~23:15: "Hello" took ~10 s, and the container's
/// log that would have said why was wiped by the redeploy). Kept small: past the cap only the newest half stays.</summary>
public static class TapTimingLog
{
    /// <summary>The file, set at start-up (data/tap-timing.log); null writes nothing.</summary>
    public static string? File { get; set; }
    static readonly object gate = new();

    public static void Write(string line) { if (File is { } f) try { Append(f, line, DateTime.Now); } catch (IOException) { } catch (UnauthorizedAccessException) { } }

    public static void Append(string path, string line, DateTime at, long maxBytes = 2_000_000)
    {
        lock (gate)
        {
            System.IO.File.AppendAllText(path, at.ToString("yyyy-MM-dd HH:mm:ss") + "  " + line + "\n");
            var info = new FileInfo(path);
            if (info.Length <= maxBytes) return;
            var text = System.IO.File.ReadAllText(path);
            var keep = text[(text.Length / 2)..];
            var nl = keep.IndexOf('\n');
            System.IO.File.WriteAllText(path, nl >= 0 ? keep[(nl + 1)..] : keep);
        }
    }
}
