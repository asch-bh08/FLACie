using FLACie.Core;

namespace FLACie.Server;

/// <summary>The remix studio, for the song menu's "Make a version" (RemixService on the server; a host without one registers nothing and the menu
/// has no such item).</summary>
public interface IRemix
{
    /// <summary>This person can make versions here (downloads allowed, the helper reachable with a key).</summary>
    bool Ready(UserSession s);
    /// <summary>This song can have a version made: a file of the library's that is not a made version itself.</summary>
    bool CanMake(UserSession s, Track song);
    /// <summary>Starts a version (it shows in Downloads) or a 10 s preview (followed with <see cref="Status"/>, heard at /api/remix/{id}/preview).</summary>
    Task<RemixStart> StartAsync(UserSession s, Track song, string style, bool preview, CancellationToken ct = default);
    Task<RemixState?> StatusAsync(UserSession s, string id, CancellationToken ct = default);
}

/// <summary>The "Make a version" sheet of one browser tab: which song it is open for (MakeVersionSheet draws it, a song's menu opens it).</summary>
public sealed class MakeVersion
{
    public Track? Song { get; private set; }
    public event Action? Changed;
    public void Open(Track song) { Song = song; Changed?.Invoke(); }
    public void Close() { Song = null; Changed?.Invoke(); }
}
