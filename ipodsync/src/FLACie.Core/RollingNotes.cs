namespace FLACie.Core;

/// <summary>
/// A small file of dated lines that outlives a deploy (the container's own log starts empty each time), keeping only the newest. First used for the
/// radio (owner, 18 Dec, 2c9: it still drops for them, and nothing of those listens was left to read).
/// </summary>
public sealed class RollingNotes(string path, int keep = 2000)
{
    readonly object gate = new();

    public void Add(string line)
    {
        try
        {
            lock (gate)
            {
                File.AppendAllText(path, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {line.Replace('\n', ' ')}\n");
                // trimmed once it is twice the size kept, so it is not rewritten on every line
                var all = File.ReadAllLines(path);
                if (all.Length > keep * 2) File.WriteAllLines(path, all[^keep..]);
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
