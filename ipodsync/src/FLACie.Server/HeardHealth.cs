using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Is what people hear and keep here still right? (4m7, 27 Dec) Pages can answer and the disk can be fine while a station drops again and again, or playlists are gone from an account.
/// Asked by the watcher on another machine, as <see cref="DiskHealth"/> is: one word, no names. Playlists are remembered by a hash of the account and of each list, across a restart.
/// </summary>
public sealed class HeardHealth
{
    /// <summary>This many silences in <see cref="Window"/> are no accident; this many playlists gone at once without having been deleted neither.</summary>
    public const int Silences = 3, Lists = 2;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(30), TellFor = TimeSpan.FromHours(12);

    readonly string? file; readonly Func<DateTime> now; readonly object gate = new();
    readonly Queue<DateTime> silent = new(); readonly Dictionary<string, HashSet<string>> known = []; DateTime lost = DateTime.MinValue;

    sealed record Kept(DateTime Lost, Dictionary<string, HashSet<string>> Known);

    public HeardHealth(string? file, Func<DateTime>? now = null)
    {
        this.file = file; this.now = now ?? (() => DateTime.UtcNow);
        try { if (file is not null && File.Exists(file) && JsonSerializer.Deserialize<Kept>(File.ReadAllText(file)) is { Known: { } k } was) { known = k; lost = was.Lost; } } catch (Exception) { }
    }

    /// <summary>"radio", "playlists" or "ok".</summary>
    public string State
    {
        get
        {
            lock (gate)
            {
                while (silent.TryPeek(out var t) && now() - t > Window) silent.Dequeue();
                return silent.Count >= Silences ? "radio" : now() - lost < TellFor ? "playlists" : "ok";
            }
        }
    }

    /// <summary>A station was silent for somebody. A phone on the way loses its line, and a restart is known: neither is a fault here.</summary>
    public void Silent(string cause, bool phone)
    {
        if (cause == LiveGap.Restarted || (phone && cause == LiveGap.Their)) return;
        lock (gate) { silent.Enqueue(now()); while (silent.Count > 100) silent.Dequeue(); }
    }

    /// <summary>What an account holds now: [ids] its playlists, [deleted] those the person deleted.</summary>
    public void Held(string user, IEnumerable<string> ids, IEnumerable<string> deleted)
    {
        var who = Hash(user); var has = ids.Select(Hash).ToHashSet(); var gone = deleted.Select(Hash).ToHashSet();
        lock (gate)
        {
            var before = known.GetValueOrDefault(who);
            if (before is not null && before.SetEquals(has)) return;
            if (before is not null && before.Count(x => !has.Contains(x) && !gone.Contains(x)) >= Lists) lost = now();
            known[who] = has;
            if (file is null) return;
            try { File.WriteAllText(file + ".new", JsonSerializer.Serialize(new Kept(lost, known))); File.Move(file + ".new", file, true); } catch (Exception) { }   // (a full disk is told by its own check)
        }
    }

    static string Hash(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)))[..16];
}
