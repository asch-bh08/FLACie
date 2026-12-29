using System.Collections.Concurrent;

namespace FLACie.Server;

/// <summary>
/// Now Playing's view, Simple or Full (4u9, 29 Dec): chosen on the player itself or in Settings, kept in the browser under <see cref="Key"/>.
/// What this sign-in last chose is known here too, so the player is drawn the right way from its first frame.
/// </summary>
public static class NpView
{
    public const string Key = "flacie.npview";
    static readonly ConcurrentDictionary<string, bool> by = new();
    public static bool Simple(string session) => by.GetValueOrDefault(session);
    public static void Set(string session, bool simple) => by[session] = simple;
}
