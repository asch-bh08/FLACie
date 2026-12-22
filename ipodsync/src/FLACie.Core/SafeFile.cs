using System.Text;
using System.Text.Json;

namespace FLACie.Core;

/// <summary>Writes a small file whole or not at all: into a file beside it, then swapped in. The server is restarted at every deploy, and one that is
/// stopped half way through a plain write leaves half a file, which reads as "nothing saved" at the next start.</summary>
public static class SafeFile
{
    public static void Write(string path, string text)
    {
        // its own name each time: two writers of one file never write into each other's
        var tmp = $"{path}.{Guid.NewGuid().ToString("N")[..8]}.tmp";
        try
        {
            using (var f = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write))
            {
                f.Write(Encoding.UTF8.GetBytes(text));
                f.Flush(flushToDisk: true);
            }
            File.Move(tmp, path, overwrite: true);
        }
        catch { try { File.Delete(tmp); } catch (Exception) { } throw; }
    }

    /// <summary>Reads a list that is about to be changed and written back. Nothing there: null. Damaged: kept aside as .damaged, null. It can't be read just
    /// now: tried again, then thrown, because "nothing saved" written back would lose the whole list.</summary>
    public static T? ReadToChange<T>(string path) where T : class
    {
        for (var go = 1; ; go++)
        {
            try { return File.Exists(path) ? JsonSerializer.Deserialize<T>(File.ReadAllText(path)) : null; }
            catch (JsonException) { try { File.Copy(path, path + ".damaged", true); } catch (IOException) { } return null; }
            catch (IOException) when (go < 5) { Thread.Sleep(30 * go); }
        }
    }
}
