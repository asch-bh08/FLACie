using Microsoft.AspNetCore.DataProtection;
using System.Collections.Concurrent;
using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>Where this server keeps its files (the folder mounted as the Docker volume).</summary>

public sealed class ImportItem
{
    public string Artist { get; set; } = "";
    public string Title { get; set; } = "";
    public string Album { get; set; } = "";
    /// <summary>pending, owned (already in the library), done (downloaded), requested (Lidarr has it, it arrives with the next scan), failed.</summary>
    public string State { get; set; } = "pending";
    public string? Message { get; set; }
}

public sealed class ImportList
{
    public string Name { get; set; } = "";
    public string? PlaylistId { get; set; }
    public List<ImportItem> Items { get; set; } = [];
}

public sealed class ImportJob
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string File { get; set; } = "";
    /// <summary>Where it came from: spotify, deezer, apple, youtube, soundcloud, or null for a file (F25.2: its icon on the Import page).</summary>
    public string? Source { get; set; }
    /// <summary>Playlists that already exist (same name, ignoring a quality tag such as "(FLAC)") are renamed to the file's name and made to hold exactly the file's songs.</summary>
    public bool Replace { get; set; }
    /// <summary>Replace mode has already merged the same-named playlists for this job.</summary>
    public bool Consolidated { get; set; }
    /// <summary>Its playlist was checked once for songs that dropped out (ImportManager.HealAsync): a song taken out by hand afterwards stays out.</summary>
    public bool Healed { get; set; }
    /// <summary>Its playlist was made exactly like the source once (ImportManager.Heal: its order and its repeats; owner, 7 Nov), when the import first
    /// finished or, for an older import, at the next sign-in. Once only: a song taken out or moved by hand afterwards stays as the person left it.</summary>
    public bool Mirrored { get; set; }
    public DateTime Created { get; set; } = DateTime.UtcNow;
    /// <summary>running, waiting (for disk space), done, cancelled</summary>
    public string State { get; set; } = "running";
    public string? Note { get; set; }
    public List<ImportList> Lists { get; set; } = [];
    public int Total => Lists.Sum(l => l.Items.Count);
    /// <summary>F25.2: finished (or stopped) more than a week ago: the Import page folds it under Older.</summary>
    public bool IsOld(DateTime nowUtc) => State is "done" or "cancelled" && nowUtc - Created > TimeSpan.FromDays(7);
    /// <summary>The songs added so far: in the library already, or downloaded.</summary>
    public int Added => Lists.Sum(l => l.Items.Count(i => i.State is "owned" or "done"));
    public int Finished => Lists.Sum(l => l.Items.Count(i => i.State is not "pending"));
    public int Failed => Lists.Sum(l => l.Items.Count(i => i.State == "failed"));
}

public sealed class ChartSettings
{
    /// <summary>Stored as "turned off" because an account file from before 1.0 that leaves it out had the daily download on, and keeps it on.
    /// A new account starts with it off (<see cref="UserState.NewAccount"/>): the charts page is a list of what's popular, and downloading the
    /// songs on it every day is a switch the person turns on in the Dashboard.</summary>
    public bool Off { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public bool Enabled { get => !Off; set => Off = !value; }
    /// <summary>Deezer chart ids: 0 overall, 132 Pop, 116 Rap/Hip Hop, 152 Rock, 113 Dance, 165 R&amp;B.</summary>
    public List<int> Lists { get; set; } = [0];
    public int PerList { get; set; } = 10;
    public string LastRun { get; set; } = "";
    public string LastNote { get; set; } = "";
}

/// <summary>Fetching recommended songs on their own: on unless turned off (owner, 1 Dec), [PerDay] at most each day.</summary>
public sealed class ForYouSettings
{
    public bool Off { get; set; }
    [System.Text.Json.Serialization.JsonIgnore] public bool Enabled { get => !Off; set => Off = !value; }
    public int PerDay { get; set; } = 10;
    public string LastRun { get; set; } = "";
    public string LastNote { get; set; } = "";
}

/// <summary>What this server remembers about one account besides the shared profile: background downloads and their limits.</summary>
public sealed class UserState
{
    /// <summary>1: the automatic downloads (daily charts, Autoplay's fetching ahead) are written out as they are, and a new account starts with them off.
    /// A file without it (0) was saved before that, when leaving them out meant on: it is read as on and written straight back with a version, so it never flips.</summary>
    public const int CurrentVersion = 1;
    public int Version { get; set; }

    /// <summary>Fetch the songs Autoplay is about to need, so they are there when the queue gets to them. True here only for an older file that leaves it
    /// out (it was on then); a new account starts with it off.</summary>
    public bool Prefetch { get; set; } = true;

    /// <summary>A person seen for the first time: nothing downloads by itself until they (or the server's administrator) switch it on.</summary>
    public static UserState NewAccount() => new() { Version = CurrentVersion, Prefetch = false, Charts = new ChartSettings { Off = true } };
    /// <summary>Background downloads (autoplay, imports, charts) stop when the music storage has less than this much free.</summary>
    public int MinFreeGb { get; set; } = 10;
    public ChartSettings Charts { get; set; } = new();
    /// <summary>Fetching the songs Home recommends on their own (owner, 1 Dec: yes), a few a day, while there is room.</summary>
    public ForYouSettings ForYou { get; set; } = new();
    /// <summary>The recommended songs already tried (fetched or not): each is tried once.</summary>
    public HashSet<string> ForYouSeen { get; set; } = [];
    public List<ImportJob> Imports { get; set; } = [];
    public HashSet<string> ChartSeen { get; set; } = [];
    /// <summary>The Jellyfin sign-in, encrypted with the server's keys, so daily jobs can run after a restart before anyone opens the page.</summary>
    public string? Account { get; set; }
    /// <summary>This person's AI DJ switches (see FLACie.Server/Dj/DjService), the same on every device.</summary>
    public FLACie.Core.DjSettings Dj { get; set; } = new();
}

public sealed class UserStateStore(DataPaths paths, Microsoft.AspNetCore.DataProtection.IDataProtectionProvider dp)
{
    readonly ConcurrentDictionary<string, UserState> cache = new();
    static readonly JsonSerializerOptions Json = new() { WriteIndented = true };
    string FileOf(UserSession s) => Path.Combine(Directory.CreateDirectory(Path.Combine(paths.Root, "users")).FullName, s.Id + ".json");

    public UserState For(UserSession s) => cache.GetOrAdd(s.Id, _ =>
    {
        var existed = false;
        try
        {
            var f = FileOf(s);
            if (existed = File.Exists(f))
            {
                var st = JsonSerializer.Deserialize<UserState>(File.ReadAllText(f)) ?? new();
                // an account from before 1.0: its switches stay what they were (on, if it never turned them off), now written out so they stay that way
                if (st.Version < UserState.CurrentVersion)
                {
                    st.Version = UserState.CurrentVersion;
                    Write(f, st);
                }
                return st;
            }
        }
        catch (Exception)
        {
            // kept aside, so what was in it can still be got back: the next save writes the file afresh
            if (existed) try { File.Copy(FileOf(s), FileOf(s) + $".damaged-{DateTime.UtcNow:yyyyMMddHHmmss}", true); } catch (Exception) { }
        }
        // a file that is there but can't be read is an existing account: it keeps working as it did
        return existed ? new UserState() : UserState.NewAccount();
    });


    /// <summary>Keeps this account's Jellyfin sign-in (encrypted) so the daily chart download can run after a restart.</summary>
    public void Remember(UserSession s)
    {
        if (s.Jellyfin is not { } j) return;
        var st = For(s);
        var protectedJson = dp.CreateProtector("FLACie.Account").Protect(JsonSerializer.Serialize(new[] { j.Server, j.UserId, j.UserName, j.Token }));
        if (st.Account == protectedJson) return;
        st.Account = protectedJson; Save(s);
    }

    /// <summary>The Jellyfin accounts remembered by earlier runs.</summary>
    public List<JellyfinAccount> Remembered()
    {
        var res = new List<JellyfinAccount>();
        var dir = Path.Combine(paths.Root, "users");
        if (!Directory.Exists(dir)) return res;
        foreach (var f in Directory.EnumerateFiles(dir, "*.json"))
        {
            try
            {
                var st = JsonSerializer.Deserialize<UserState>(File.ReadAllText(f));
                if (st?.Account is null) continue;
                var a = JsonSerializer.Deserialize<string[]>(dp.CreateProtector("FLACie.Account").Unprotect(st.Account));
                if (a is { Length: 4 }) res.Add(new JellyfinAccount(a[0], a[1], a[2], a[3]));
            }
            catch (Exception) { }
        }
        return res;
    }
    readonly object gate = new();
    public void Save(UserSession s)
    {
        var st = For(s);
        Write(FileOf(s), st);
    }

    void Write(string file, UserState st)
    {
        lock (gate)
            for (var attempt = 1; ; attempt++)
                try { string json; lock (st) json = JsonSerializer.Serialize(st, Json); SafeFile.Write(file, json); return; }
                // a list that changed while it was being written out (an import's songs arrive meanwhile): once more
                catch (InvalidOperationException) when (attempt < 5) { Thread.Sleep(5 * attempt); }
                catch (Exception e) { Console.WriteLine($"Saving {Path.GetFileName(file)} failed: {e.Message}"); return; }
    }
}

/// <summary>Is there room for more downloads? Asks the music storage (the NAS share, over SMB) and remembers the answer for a couple of minutes.</summary>
public sealed class StorageGuard(UserStateStore states)
{
    readonly ConcurrentDictionary<string, (DateTime At, (long Free, long Total)? Space)> cache = new();

    public (long Free, long Total)? Space(UserSession s)
    {
        if (s.Nas is not { } nas) return null;
        var key = s.Id;
        if (cache.TryGetValue(key, out var c) && DateTime.UtcNow - c.At < TimeSpan.FromMinutes(2)) return c.Space;
        var sp = NasClient.ShareSpace(nas);
        cache[key] = (DateTime.UtcNow, sp);
        return sp;
    }

    /// <summary>True when downloads may go on. If the free space can't be read it is assumed to be fine: the file mover has its own limits.</summary>
    public bool Ok(UserSession s) => Space(s) is not { } sp || sp.Free > states.For(s).MinFreeGb * 1024L * 1024 * 1024;

    /// <summary>Room for the background lossless upgrades too: a good deal more than a download somebody asked for needs (<see cref="UpgradeBudget.SpareGb"/>).</summary>
    public bool RoomToSpare(UserSession s) => Space(s) is not { } sp || sp.Free > UpgradeBudget.SpareGb * 1024 * 1024 * 1024;
}
