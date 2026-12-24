using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// A song's rough shape for the seek bar, worked out from the whole file. The file is in memory meanwhile (up to 300 MB for a Hi-Res song), so only two are at a
/// time and the others wait their turn: twenty songs skipped on a phone read twenty files at once (3s4, 23 Dec). A song whose shape another turn made meanwhile is not read again.
/// </summary>
public static class RoughWaves
{
    public const int AtOnce = 2;
    static readonly SemaphoreSlim turn = new(AtOnce, AtOnce);

    /// <summary>Keeps the exact shape a browser sent; the first whole one sent is kept.</summary>
    public static async Task KeepAsync(string file, int[] bars)
    {
        if (await KeptAsync(file) is null) await SaveAsync(file, bars);
    }

    /// <summary>Written beside it first: a full disk or a restart leaves no half shape, and the same song from two sides at once is no clash.</summary>
    static async Task SaveAsync(string file, int[] bars)
    {
        var tmp = $"{file}.{Guid.NewGuid():N}.tmp";
        try { await File.WriteAllBytesAsync(tmp, bars.Select(b => (byte)b).ToArray(), CancellationToken.None); File.Move(tmp, file, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { try { File.Delete(tmp); } catch (Exception) { } }
    }

    /// <summary>The exact shape kept for a song, or null when there is none (or only part of one, cut off before shapes were written whole).</summary>
    public static async Task<byte[]?> KeptAsync(string file) => File.Exists(file) && await File.ReadAllBytesAsync(file) is { Length: WaveShape.Bars } whole ? whole : null;

    public static async Task MakeAsync(string file, Func<Task<byte[]?>> read, CancellationToken ct)
    {
        try { await turn.WaitAsync(ct); } catch (OperationCanceledException) { return; }   // gone on to another song
        try
        {
            if (File.Exists(file)) return;
            if (await read() is not { } bytes || WaveShape.FromFlac(bytes) is not { } bars) return;
            await SaveAsync(file, bars);
        }
        catch (OperationCanceledException) { }
        finally { turn.Release(); }
    }
}
