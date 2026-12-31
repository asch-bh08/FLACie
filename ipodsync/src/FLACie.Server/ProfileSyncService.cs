using FLACie.Core;

namespace FLACie.Server;

/// <summary>Every 20 seconds, looks at each signed-in account's profile again and folds in what the phone (or another device) changed: see
/// <see cref="UserSession.RefreshProfileAsync"/>. An account with no page open is looked at every five minutes (the phone says itself when it saved).</summary>
public sealed class ProfileSyncService(SessionStore sessions, ClientRegistry pages, JellyfinClient jf, ILogger<ProfileSyncService> log) : BackgroundService
{
    /// <summary>Whether an account is looked at in round [n] (one every 20 seconds).</summary>
    public static bool Due(bool pageOpen, int n) => pageOpen || n % 15 == 0;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var prio = JellyfinGate.Use(GatePriority.Background);
        for (var n = 1; !ct.IsCancellationRequested; n++)
        {
            try { await Task.Delay(TimeSpan.FromSeconds(20), ct); } catch (OperationCanceledException) { break; }
            var open = pages.Open.Select(c => c.Session).ToHashSet();
            foreach (var s in sessions.Active.Where(s => Due(open.Contains(s), n)).ToList())
                try { if (await s.RefreshProfileAsync(jf, ct)) { s.NotifyAccountChanged(); log.LogInformation("profile of {user} updated from another device", s.DisplayName); } }
                catch (OperationCanceledException) { throw; }
                catch (Exception e) { log.LogDebug(e, "profile refresh failed"); }
            // the likes and Jellyfin's hearts: what was not carried across when it changed (4u8)
            foreach (var s in sessions.Active.Where(s => s.HeartsDue).ToList())
                try { await s.SyncHeartsAsync(jf, ct); }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; } catch (Exception e) { log.LogDebug(e, "likes and hearts not held together"); }
            // playlists that could not be carried to Jellyfin when they were changed (2d1)
            foreach (var s in sessions.Active.Where(s => s.CarryDue).ToList())
                try { await s.CarryAgainAsync(jf, ct); } catch (OperationCanceledException) { throw; } catch (Exception e) { log.LogDebug(e, "carrying playlists failed"); }
        }
    }
}
