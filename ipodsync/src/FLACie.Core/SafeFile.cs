using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace FLACie.Core;

/// <summary>How a saved file was found (<see cref="SafeFile.Load{T}(string, Func{string, T}, bool)"/>).</summary>
public enum KeptState
{
    /// <summary>No file yet: a first start.</summary>
    New,
    Good,
    /// <summary>The file was damaged or could not be read; what was loaded is the good copy beside it.</summary>
    FromCopy,
    /// <summary>The file is damaged and there is no good copy: it was kept aside, and the store starts again.</summary>
    Lost,
    /// <summary>The file is there but can't be read just now, and there is no good copy: nothing may be written over it.</summary>
    Unreadable,
}

/// <summary>Writes a small file whole or not at all: into a file beside it, then swapped in. The server is restarted at every deploy, and one that is
/// stopped half way through a plain write leaves half a file, which reads as "nothing saved" at the next start.
/// (4k3, 24 Dec) What is kept for good also has a good copy beside it (.bak), written after the file itself, so one of the two is always whole.</summary>
public static class SafeFile
{
    public const string CopyEnd = ".bak", AsideEnd = ".damaged-";
    /// <summary>Where a damaged, unreadable or shrunken file is reported (the server's log). File names only, never what is in them.</summary>
    public static Action<string> Report { get; set; } = Console.WriteLine;
    const int Tries = 4;

    public static void Write(string path, string text)
    {
        // its own name each time: two writers of one file never write into each other's
        var tmp = $"{path}.{Guid.NewGuid().ToString("N")[..8]}.tmp";
        try
        {
            var how = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
            // a file only its owner may read stays that way; the copy gets the rights of the file it is a copy of
            UnixFileMode? rights = null;
            if (!OperatingSystem.IsWindows())
            {
                var like = File.Exists(path) ? path : path.EndsWith(CopyEnd, StringComparison.Ordinal) && File.Exists(path[..^CopyEnd.Length]) ? path[..^CopyEnd.Length] : null;
                if (like is not null) how.UnixCreateMode = rights = File.GetUnixFileMode(like);
            }
            using (var f = new FileStream(tmp, how))
            {
                if (rights is { } r && !OperatingSystem.IsWindows()) File.SetUnixFileMode(tmp, r);
                f.Write(Encoding.UTF8.GetBytes(text));
                f.Flush(flushToDisk: true);
            }
            File.Move(tmp, path, overwrite: true);
        }
        catch { try { File.Delete(tmp); } catch (Exception) { } throw; }
    }

    /// <summary>Writes the file, then its good copy. A copy that can't be made does not undo the save.</summary>
    public static void WriteKept(string path, string text)
    {
        Write(path, text);
        try { Write(path + CopyEnd, text); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Report($"{Path.GetFileName(path)}: saved, but its good copy could not be written ({e.GetType().Name})"); }
    }

    /// <summary>Removes a file and its good copy (a clear somebody asked for).</summary>
    public static void Delete(string path) { File.Delete(path); File.Delete(path + CopyEnd); }

    /// <summary>Reads, and tries again a few times when the disk will not have it just now; then throws.</summary>
    public static T Again<T>(Func<T> read)
    {
        for (var go = 1; ; go++)
            try { return read(); }
            catch (Exception e) when (go < Tries && e is (IOException or UnauthorizedAccessException) and not (FileNotFoundException or DirectoryNotFoundException)) { Thread.Sleep(30 * go); }
    }

    enum Found { Missing, Ok, Damaged, Unreadable }

    static (T? Value, Found How) Read<T>(string path, Func<string, T?> parse) where T : class
    {
        for (var go = 1; ; go++)
        {
            string text;
            try { text = Again(() => File.ReadAllText(path)); }
            catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return (null, Found.Missing); }
            catch (Exception) { return (null, Found.Unreadable); }
            try { if (parse(text) is { } v) return (v, Found.Ok); }
            catch (Exception) { }
            if (go == 2) return (null, Found.Damaged);
            Thread.Sleep(20);   // caught in the middle of a write by an older version: once more
        }
    }

    /// <summary>
    /// Reads a saved file: tried again when it can't be read, then its good copy. [parse] throws or gives null for a text that is not whole. A damaged file
    /// is kept aside as .damaged-[...]. Nothing is thrown: the state says what happened, and only <see cref="KeptState.New"/> means there never was anything.
    /// </summary>
    public static (T? Value, KeptState State) Load<T>(string path, Func<string, T?> parse, bool copy = true) where T : class
    {
        var name = Path.GetFileName(path);
        var (v, how) = Read(path, parse);
        if (how == Found.Ok) return (v, KeptState.Good);
        if (how == Found.Damaged) KeepAside(path);
        var (c, chow) = copy ? Read(path + CopyEnd, parse) : (null, Found.Missing);
        if (chow == Found.Ok)
        {
            Report($"{name}: {(how == Found.Missing ? "missing" : how == Found.Damaged ? "damaged (kept aside)" : "can't be read")}, its good copy is used");
            return (c, KeptState.FromCopy);
        }
        if (how == Found.Missing && chow == Found.Missing) return (null, KeptState.New);
        if (how == Found.Unreadable || chow == Found.Unreadable) { Report($"{name}: can't be read just now; nothing is written over it until it can"); return (null, KeptState.Unreadable); }
        Report($"{name}: damaged and no good copy; kept aside, starting again");
        return (null, KeptState.Lost);
    }

    public static (T? Value, KeptState State) Load<T>(string path, JsonSerializerOptions? json = null, bool copy = true) where T : class =>
        Load(path, s => JsonSerializer.Deserialize<T>(s, json), copy);

    /// <summary>Keeps what is in the file under another name: a copy named after its contents (the same damage is kept once), or, when it can't be read, the
    /// file itself moved away. True when nothing of it can be lost by writing the file now.</summary>
    public static bool KeepAside(string path)
    {
        try
        {
            byte[] b;
            try { b = Again(() => File.ReadAllBytes(path)); }
            catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException) { return true; }
            catch (Exception) { File.Move(path, path + AsideEnd + DateTime.UtcNow.ToString("yyyyMMddHHmmssfff")); return true; }
            if (b.Length == 0) return true;
            var to = path + AsideEnd + Convert.ToHexString(SHA256.HashData(b))[..12].ToLowerInvariant();
            if (!File.Exists(to)) File.Copy(path, to);
            return true;
        }
        catch (Exception) { return false; }
    }

    /// <summary>Reads a list that is about to be changed and written back (<see cref="WriteKept"/>). Nothing there: null. Damaged: kept aside, and the good
    /// copy is given, or null without one. It can't be read just now and there is no good copy: thrown, because "nothing saved" written back would lose the whole list.</summary>
    public static T? ReadToChange<T>(string path, JsonSerializerOptions? json = null) where T : class
    {
        var (v, state) = Load<T>(path, json);
        if (state == KeptState.Unreadable || state == KeptState.FromCopy && !KeepAside(path)) throw new IOException($"{Path.GetFileName(path)} can't be read just now.");
        return v;
    }
}

/// <summary>
/// One saved store that lives in memory and is written whole (4k3, 24 Dec): loaded with <see cref="SafeFile.Load{T}(string, JsonSerializerOptions, bool)"/>,
/// written to the file and its good copy, and never written over a file that could not be read. With a [count], an index that comes back, or would be
/// written, with less than half its entries is reported: what the good copy still has is taken back in, and the shrunken one is not written unless it was cleared on purpose.
/// A [path] of null keeps the store in memory only.
/// </summary>
public sealed class KeptFile<T>(string? path, JsonSerializerOptions? json = null, Func<T, int>? count = null, bool copy = true) where T : class
{
    /// <summary>An index smaller than this may shrink as it likes.</summary>
    public const int Small = 20;
    readonly object gate = new();
    int known; bool told;
    public KeptState State { get; private set; } = KeptState.New;
    /// <summary>The last load or save met an index less than half as big as it was.</summary>
    public bool Shrunk { get; private set; }

    /// <summary>What was saved, or null. An index hands [adopt] to add entries it does not have yet: it may be called twice (the file, then the copy).</summary>
    public T? Load(Action<T>? adopt = null)
    {
        if (path is null) return null;
        lock (gate)
        {
            (var v, State) = SafeFile.Load<T>(path, json, copy);
            Shrunk = false;
            if (v is null) return null;
            adopt?.Invoke(v);
            if (count is not null)
            {
                known = count(v);
                if (State == KeptState.Good && copy && SafeFile.Load<T>(path + SafeFile.CopyEnd, json, copy: false).Value is { } was && Less(known, count(was)))
                {
                    Shrunk = true;
                    SafeFile.Report($"{Path.GetFileName(path)}: shrunk from {count(was)} to {known} entries; {(adopt is null ? "kept as it is" : "the rest is taken from its good copy")}");
                    if (adopt is not null) { adopt(was); known = count(was); }
                }
            }
            // a store that is seldom saved has its good copy from the first start on
            if (copy && State == KeptState.Good && !File.Exists(path + SafeFile.CopyEnd))
                try { SafeFile.Write(path + SafeFile.CopyEnd, JsonSerializer.Serialize(v, json)); } catch (Exception) { }
            return v;
        }
    }

    /// <summary>What a file that could not be read before holds, now that it can be; null otherwise. A store of settings asks this before it changes one, so the
    /// others are not written back as nobody set them.</summary>
    public T? Late() { lock (gate) return State == KeptState.Unreadable ? Load() : null; }

    static bool Less(int now, int was) => was >= Small && now < was / 2;

    /// <summary>
    /// Writes [now] whole. False when it was not written (said in the log); the store stays in memory and the next save tries again. A file that could not be
    /// read before is read first: [adopt] takes in what it holds, and without one it is kept aside. [sync] is held while [now] is written out as text.
    /// </summary>
    public bool Save(Func<T> now, object? sync = null, Action<T>? adopt = null, bool cleared = false)
    {
        if (path is null) return true;
        lock (gate)
        {
            var name = Path.GetFileName(path);
            if (State == KeptState.Unreadable)
            {
                (var late, var state) = SafeFile.Load<T>(path, json, copy);
                if (state == KeptState.Unreadable) return false;
                if (late is not null && adopt is not null) { adopt(late); if (count is not null) known = count(late); }
                else if (!SafeFile.KeepAside(path)) return false;
                State = state;
            }
            if (State is KeptState.FromCopy or KeptState.Lost && !SafeFile.KeepAside(path)) { SafeFile.Report($"{name}: not saved, the damaged file could not be kept aside"); return false; }
            for (var attempt = 1; ; attempt++)
                try
                {
                    string text; int n = 0;
                    lock (sync ?? gate)
                    {
                        var v = now();
                        if (count is not null) n = count(v);
                        if (count is not null && !cleared && (Less(n, known) || n == 0 && State == KeptState.Lost))
                        {
                            if (!told) SafeFile.Report($"{name}: not saved, it would shrink from {known} to {n} entries");
                            told = Shrunk = true;
                            return false;
                        }
                        text = JsonSerializer.Serialize(v, json);
                    }
                    if (Path.GetDirectoryName(path) is { Length: > 0 } dir) Directory.CreateDirectory(dir);
                    if (copy) SafeFile.WriteKept(path, text); else SafeFile.Write(path, text);
                    known = n; told = false; State = KeptState.Good;
                    return true;
                }
                // a list that changed while it was being written out: once more
                catch (InvalidOperationException) when (attempt < 5) { Thread.Sleep(5 * attempt); }
                catch (Exception e) { SafeFile.Report($"Saving {name} failed: {e.Message}"); return false; }
        }
    }

    /// <summary>Clears the store's file and its good copy.</summary>
    public void Delete() { if (path is null) return; lock (gate) { SafeFile.Delete(path); State = KeptState.New; known = 0; } }
}
