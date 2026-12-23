using FLACie.Core;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Authorization;

namespace FLACie.Server.Components.Shared;

/// <summary>Base for signed-in views: the user's session, the tab's player, and a redraw whenever either changes.</summary>
public abstract class UserComponent : ComponentBase, IDisposable
{
    [Inject] ISessionStore Store { get; set; } = default!;
    [Inject] protected PlayerState Player { get; set; } = default!;
    [Inject] protected NavigationManager Nav { get; set; } = default!;
    [Inject] protected JellyfinClient Jellyfin { get; set; } = default!;
    [Inject] IAutoplayPlanner Planner { get; set; } = default!;
    [Inject] PlayTracker Plays { get; set; } = default!;
    [Inject] IServiceProvider Services { get; set; } = default!;
    [CascadingParameter] Task<AuthenticationState> Auth { get; set; } = default!;
    protected UserSession Session { get; private set; } = default!;
    protected Library Lib => Session.Library;
    /// <summary>Connect and Jams; null when signed in with a NAS only.</summary>
    protected Live? Live { get; private set; }

    protected override async Task OnInitializedAsync()
    {
        Session = Store.For((await Auth).User);
        Session.Changed += Refresh;
        Player.Changed += PlayerChanged;
        Player.SetLibrary(() => Session.Library);
        Player.SetPlanner(Session, Planner);
        Player.ShuffleRulesOf = () => RetroHost.ShuffleRules?.Invoke(Session) ?? new();
        Player.SetPlays(Plays);
        // the AI DJ, when the host has one (the server does; the phone app has none, so every DJ control stays hidden there)
        if (Services.GetService(typeof(IDjService)) is IDjService dj) Player.SetDj(dj, RetroHost.DjSurface);
        Player.SetRelated(cur => Session.Playlists.Where(p => p.Entries.Any(e => e.Path == cur.Path || (e.Title == cur.Title && e.Artist == cur.Artist))).SelectMany(p => Session.Resolve(p.Entries)).DistinctBy(t => t.Path).ToList());
        if (Store.LiveFor(Session) is { } l)
        {
            Live = l;
            Player.Bind(l.Connect);
            devices = l.Connect.Sessions; connected = l.Connect.Connected;
            l.Connect.Changed += DevicesChanged; l.Jam.Changed += Refresh;
        }
    }

    void Refresh() => InvokeAsync(StateHasChanged);

    /// <summary>A device's Play key: plays or pauses; with nothing in it, goes on with what was played last, else your songs shuffled (3t9: the key did nothing).</summary>
    protected async Task PlayKey()
    {
        if (Player.Current is not null) { await Player.Toggle(); return; }
        if (Session is null) return;   // (a press before the session is known)
        if (Session.Resolve(RecentPlays.Entries(Session.History).Take(100)) is { Count: > 0 } last) await Player.Play(last, 0, "Recently played");
        else if (Lib.Songs.Count > 0) await Player.ShuffleAll(Lib.Songs, "All songs");
    }
    // the player's clock moves on twice a second while music plays: only views that show the time (or a countdown) are drawn again for that;
    // everything else (song lists, Home, Search) is drawn again when the song, the queue or the play/pause state changes
    void PlayerChanged() { if (!Player.Ticking || FollowsTime) Refresh(); }

    // Jellyfin sends the list of devices every few seconds, music or not, and mostly only a position or a "last seen" in it moved on: a song list was drawn
    // again for each one. The views that show the time follow it; the rest are drawn again when a device came, went, or plays something else
    IReadOnlyList<ConnectSession> devices = []; bool connected;
    void DevicesChanged()
    {
        if (Live is not { } l) return;
        var (was, wasOn) = (devices, connected);
        (devices, connected) = (l.Connect.Sessions, l.Connect.Connected);
        if (FollowsTime || wasOn != connected || !SameDevices(was, devices)) Refresh();
    }

    /// <summary>The same devices doing the same things: only how far their songs are, or when they were last seen, may differ.</summary>
    public static bool SameDevices(IReadOnlyList<ConnectSession> a, IReadOnlyList<ConnectSession> b)
    {
        static ConnectSession Still(ConnectSession s) => s with { PositionMs = 0, LastSeen = null, Queue = [] };
        return a.Count == b.Count && a.Zip(b).All(x => Still(x.First) == Still(x.Second) && x.First.Queue.SequenceEqual(x.Second.Queue));
    }

    /// <summary>True for a view that shows the song's time, a progress bar or a countdown, so it is drawn again on every clock tick of the player.</summary>
    protected virtual bool FollowsTime => false;

    /// <summary>Writes the profile to the user's accounts in the background (after a playlist or favourite edit).</summary>
    protected void SaveProfile() => _ = Task.Run(async () => { try { await Session.SaveAsync(Jellyfin); } catch { } });

    protected static string Spoken(double pos, double dur) => TimeSpeech.Position(pos, dur);
    protected static string Time(double s) => s <= 0 || double.IsNaN(s) ? "0:00" : $"{(int)s / 60}:{(int)s % 60:00}";
    protected static string AlbumLink(Group g) => "/album/" + Uri.EscapeDataString(g.Tracks[0].AlbumKey);

    public virtual void Dispose()
    {
        if (Session is not null) Session.Changed -= Refresh;
        Player.Changed -= PlayerChanged;
        if (Live is { } l) { l.Connect.Changed -= DevicesChanged; l.Jam.Changed -= Refresh; }
    }
}
