namespace FLACie.Core;

/// <summary>Which other player the "Listening on" strip shows.</summary>
public static class RemoteBar
{
    /// <summary>
    /// The player it was showing while that plays, else one that is playing; when none is, the one the strip was last showing ([sticky], a session id) if it is still on a song: paused from the strip, it stays
    /// with its Play button until that player stops or another takes over (owner, 5 Nov: pausing made the strip vanish, so it could not be resumed).
    /// Paused from here, it also stays before the players that played <paramref name="beside"/> it then: the strip went to the second one, and the press meant to
    /// resume paused that one (3k1, 24 Dec; the phone's RemoteBarRule).
    /// </summary>
    public static ConnectSession? Pick(IEnumerable<ConnectSession> sessions, string? sticky, IReadOnlySet<string>? beside = null)
    {
        var others = sessions.Where(s => !s.IsSelf && s.Controllable && s.ItemId is not null).ToList();
        var last = sticky is null ? null : others.FirstOrDefault(s => s.Id == sticky);
        if (last is { Paused: false }) return last;
        return others.FirstOrDefault(s => !s.Paused && (last is null || beside?.Contains(s.Id) != true)) ?? last;
    }
}
