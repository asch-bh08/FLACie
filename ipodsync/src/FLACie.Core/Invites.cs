using System.Collections.Concurrent;

namespace FLACie.Core;

/// <summary>Someone on this server who can be invited: their account id and the name they sign in with.</summary>
/// <param name="JfId">Their Jellyfin user id, for sharing a playlist with them (2d1).</param>
public sealed record Person(string Id, string Name, string? JfId = null);

/// <summary>An invite to a jam ([Kind] "jam", [What] its group) or a live station ([Kind] "station", [What] its id), from one person to another.</summary>
public sealed record Invite(string Id, string FromId, string FromName, string ToId, string Kind, string What, string Name, long At);

/// <summary>Invites waiting to be seen (owner, 17 Dec, 2c6: "…"). Kept in memory: an invite
/// is about something playing now, so it lasts 12 hours at most, until it is joined or dismissed. [Sent] names who has a new one, so their
/// phone and open pages hear of it at once.</summary>
public sealed class InviteBook
{
    public const long LifeMs = 12 * 3_600_000L;
    /// <summary>The one book on this server (web pages, the phone's line and the DJ all use it).</summary>
    public static readonly InviteBook Shared = new();
    readonly ConcurrentDictionary<string, List<Invite>> byTo = new();
    public event Action<string>? Sent;
    /// <summary>An invite was joined, put away or "not now" somewhere: the account's other open pages drop their notice.</summary>
    public event Action<string>? Handled;

    public Invite Send(string fromId, string fromName, string toId, string kind, string what, string name, long at)
    {
        if (fromId == toId) throw new ArgumentException("nobody invites themselves", nameof(toId));
        var list = byTo.GetOrAdd(toId, _ => []);
        Invite inv;
        lock (list)
        {
            // the same invite sent again replaces the old one: one notice, the newest time
            Forget(list, x => (x.FromId == fromId && x.Kind == kind && x.What == what) || at - x.At > LifeMs);
            inv = new(Guid.NewGuid().ToString("N")[..12], fromId, fromName, toId, kind, what, name, at);
            list.Add(inv);
        }
        Sent?.Invoke(toId);
        return inv;
    }

    public IReadOnlyList<Invite> For(string toId, long now)
    {
        if (!byTo.TryGetValue(toId, out var list)) return [];
        lock (list) { Forget(list, x => now - x.At > LifeMs); return list.OrderByDescending(x => x.At).ToList(); }
    }

    /// <summary>[toId]'s invites: at once when the newest is not [newest] (the one they know), else as soon as one arrives, or after [most].</summary>
    public async Task<IReadOnlyList<Invite>> WaitAsync(string toId, string newest, Func<long> now, TimeSpan most, CancellationToken ct = default)
    {
        var got = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        void On(string to) { if (to == toId) got.TrySetResult(); }
        Sent += On;   // before looking: one that arrives in between is not missed until the next round
        try
        {
            if ((For(toId, now()).FirstOrDefault()?.Id ?? "") == newest) await got.Task.WaitAsync(most, ct);
        }
        catch (Exception e) when (e is TimeoutException or OperationCanceledException) { }
        finally { Sent -= On; }
        return For(toId, now());
    }

    readonly ConcurrentDictionary<string, byte> seen = new();
    /// <summary>Takes invites off the list, and what was noted about them.</summary>
    void Forget(List<Invite> list, Predicate<Invite> gone) => list.RemoveAll(x => { if (!gone(x)) return false; seen.TryRemove(x.Id, out _); return true; });

    /// <summary>"Not now" on the drop-in notice (owner, 18 Dec, 2h0): the invite stays waiting on Together, it only stops dropping in.</summary>
    public bool Seen(string toId, string id)
    {
        if (!byTo.TryGetValue(toId, out var list)) return false;
        bool fresh; lock (list) { if (!list.Any(x => x.Id == id)) return false; fresh = seen.TryAdd(id, 0); }
        if (fresh) Handled?.Invoke(toId);
        return true;
    }

    public bool IsSeen(string id) => seen.ContainsKey(id);

    /// <summary>The invite to drop in now: the newest one not yet seen, or null.</summary>
    public Invite? Notice(string toId, long now) => For(toId, now).FirstOrDefault(x => !seen.ContainsKey(x.Id));

    /// <summary>How many invites wait on Together (the red dot).</summary>
    public int Waiting(string toId, long now) => For(toId, now).Count;

    public bool Dismiss(string toId, string id)
    {
        if (!byTo.TryGetValue(toId, out var list)) return false;
        bool gone; lock (list) { var had = list.Count; Forget(list, x => x.Id == id); gone = list.Count < had; }
        if (gone) Handled?.Invoke(toId);
        return gone;
    }

    /// <summary>Who [fromId] has invited and not yet been answered, newest first ("who did I invite?").</summary>
    public IReadOnlyList<Invite> From(string fromId, long now) =>
        byTo.Values.SelectMany(l => { lock (l) return l.Where(x => x.FromId == fromId && now - x.At <= LifeMs).ToList(); }).OrderByDescending(x => x.At).ToList();
}

/// <summary>The jam or live station each account is in right now, so the DJ knows what "invite Dad" is to (owner, 17 Dec, 2c6). Set when one is joined
/// (on the web, and by the phone's station beat), cleared when it is left; forgotten after 12 hours.</summary>
public static class OnNow
{
    public sealed record Spot(string Kind, string What, string Name, long At);
    static readonly ConcurrentDictionary<string, Spot> spots = new();
    public static void Set(string account, string kind, string what, string name, long now) => spots[account] = new(kind, what, name, now);
    /// <summary>[what]: only when it is that one (left on the phone while the web is on another).</summary>
    public static void Clear(string account, string? kind = null, string? what = null)
    { if (spots.TryGetValue(account, out var s) && (kind is null || s.Kind == kind) && (what is null || s.What == what)) spots.TryRemove(new(account, s)); }
    public static Spot? Of(string account, long now) => spots.TryGetValue(account, out var s) && now - s.At < InviteBook.LifeMs ? s : null;
}

/// <summary>Finding a person by a name said or typed.</summary>
public static class People
{
    /// <summary>Who [s] can invite: the other people on the same server who have used FLACie, set by the server at start (none in the phone app).</summary>
    public static Func<UserSession, IReadOnlyList<Person>> Of { get; set; } = _ => [];

    /// <summary>Who a playlist can be shared with (2d1): the same people, and for an administrator every user Jellyfin has. Set by the server.</summary>
    public static Func<UserSession, Task<IReadOnlyList<Person>>> ToShare { get; set; } = s => Task.FromResult(Of(s));

    /// <summary>The person a name means: [Sure] when it is their name or the only one with that first or last name; not sure when it is one or two
    /// letters off ("dan" for Dad, "mom" for Mum), so the DJ asks "did you mean Dad?" first. Null when nobody is close.</summary>
    public static (Person Person, bool Sure)? Find(string said, IEnumerable<Person> people)
    {
        var s = Norm(said); if (s.Length == 0) return null;
        var all = people.ToList();
        if (all.FirstOrDefault(p => Norm(p.Name) == s) is { } exact) return (exact, true);
        var parts = all.Where(p => Norm(p.Name).Split(' ').Contains(s)).ToList();
        if (parts.Count == 1) return (parts[0], true);
        var near = all.Select(p => (p, d: Norm(p.Name).Split(' ').Append(Norm(p.Name)).Min(w => SearchRank.Distance(w, s, 3))))
            .Where(x => x.d <= (s.Length <= 4 ? 1 : 2)).OrderBy(x => x.d).ToList();
        return near.Count > 0 ? (near[0].p, false) : null;
    }

    static string Norm(string x) => string.Join(' ', new string(x.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : ' ').ToArray()).Split(' ', StringSplitOptions.RemoveEmptyEntries));
}
