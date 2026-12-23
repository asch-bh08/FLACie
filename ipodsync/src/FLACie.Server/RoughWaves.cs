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

    public static async Task MakeAsync(string file, Func<Task<byte[]?>> read, CancellationToken ct)
    {
        try { await turn.WaitAsync(ct); } catch (OperationCanceledException) { return; }   // gone on to another song
        try
        {
            if (File.Exists(file)) return;
            if (await read() is not { } bytes || WaveShape.FromFlac(bytes) is not { } bars) return;
            // beside it first: a full disk or a restart leaves no half shape, and the same song from the other turn is no clash
            var tmp = $"{file}.{Guid.NewGuid():N}.tmp";
            try { await File.WriteAllBytesAsync(tmp, bars.Select(b => (byte)b).ToArray(), CancellationToken.None); File.Move(tmp, file, true); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { try { File.Delete(tmp); } catch (Exception) { } }
        }
        catch (OperationCanceledException) { }
        finally { turn.Release(); }
    }
}
