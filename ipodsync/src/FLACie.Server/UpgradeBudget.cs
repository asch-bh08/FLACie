using System.Globalization;
using System.Text.Json;

namespace FLACie.Server;

/// <summary>
/// How much the background lossless upgrades may do (owner, 21 Dec, 3w4: "…"): a number
/// of songs a day for the whole server, and by default only at night. It replaced twelve lanes working through the library for as long as frank was quiet.
/// A song somebody downloads themselves gets its first look at once, outside this; looking again later counts. Kept in <c>data/upgrade-budget.json</c>
/// with what was done on each of the last days, so a restart does not start the day's number again.
/// </summary>
public sealed class UpgradeBudget
{
    public const string FileName = "upgrade-budget.json";
    /// <summary>About 2 GB a night at the very most (a CD-quality song is some 30 MB, and most looks find nothing).</summary>
    public const int DefaultPerDay = 60;
    /// <summary>What Server admin offers; 0 = off.</summary>
    public static readonly int[] Choices = [0, 30, 60, 120, 250];
    /// <summary>With less free than this the background upgrades wait: the same point where the clean-up starts making room, so the two never work against each other.</summary>
    public const long SpareGb = 100;
    const int DaysKept = 14;

    public sealed class Day { public string Date { get; set; } = ""; public int Looked { get; set; } public int Swapped { get; set; } public long Bytes { get; set; } }
    sealed class Saved { public int PerDay { get; set; } = DefaultPerDay; public bool NightOnly { get; set; } = true; public List<Day> Days { get; set; } = []; }

    readonly string file; readonly Func<DateTime> clock; readonly object gate = new();
    readonly Saved saved;
    readonly HashSet<(string User, string Song)> taken = []; string takenOn = "";

    /// <param name="clock">The server's local time (night and "today" are the server's own).</param>
    public UpgradeBudget(DataPaths paths, Func<DateTime>? clock = null)
    {
        file = Path.Combine(paths.Root, FileName); this.clock = clock ?? (() => DateTime.Now);
        Saved? s = null;
        try { if (File.Exists(file)) s = JsonSerializer.Deserialize<Saved>(File.ReadAllText(file)); } catch (Exception) { }
        saved = s ?? new Saved(); saved.Days ??= [];
        saved.PerDay = Math.Clamp(saved.PerDay, 0, Choices[^1]);
    }

    public int PerDay { get { lock (gate) return saved.PerDay; } }
    public bool NightOnly { get { lock (gate) return saved.NightOnly; } }
    public void Set(int perDay, bool nightOnly) { lock (gate) { saved.PerDay = Math.Clamp(perDay, 0, Choices[^1]); saved.NightOnly = nightOnly; Save(); } }

    /// <summary>Night: midnight to seven.</summary>
    public static bool IsNight(DateTime local) => local.Hour < 7;

    /// <summary>Why no background song may be looked for now, in words for Server admin; null when one may.</summary>
    public string? Waiting()
    {
        lock (gate)
            return saved.PerDay == 0 ? "Off" : TodayLocked().Looked >= saved.PerDay ? "Done for today" : saved.NightOnly && !IsNight(clock()) ? "Waiting for midnight" : null;
    }

    /// <summary>Takes one song from today's number: false when none is left or it is not the time. Asked just before the search, so a song that could not be
    /// read costs nothing; and one song counts once a day, though its album is searched for first and then the song itself.</summary>
    public bool TryTake(string user, string song)
    {
        lock (gate)
        {
            if (Waiting() is not null) return false;
            if (takenOn != Key(clock())) { taken.Clear(); takenOn = Key(clock()); }
            if (!taken.Add((user, song))) return true;
            TodayLocked(add: true).Looked++;
            Save();
            return true;
        }
    }

    /// <summary>How many of today's songs were this person's, so the others get their share.</summary>
    public int TakenBy(string user) { lock (gate) return takenOn == Key(clock()) ? taken.Count(t => t.User == user) : 0; }

    public void Swapped(long bytes) { lock (gate) { var d = TodayLocked(add: true); d.Swapped++; d.Bytes += Math.Max(0, bytes); Save(); } }

    public Day Today { get { lock (gate) { var d = TodayLocked(); return new Day { Date = d.Date, Looked = d.Looked, Swapped = d.Swapped, Bytes = d.Bytes }; } } }

    /// <summary>Songs swapped, and their size, over the last seven days with today.</summary>
    public (int Swapped, long Bytes) Week()
    {
        lock (gate)
        {
            var from = Key(clock().AddDays(-6));
            var week = saved.Days.Where(d => string.CompareOrdinal(d.Date, from) >= 0).ToList();
            return (week.Sum(d => d.Swapped), week.Sum(d => d.Bytes));
        }
    }

    static string Key(DateTime local) => local.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    Day TodayLocked(bool add = false)
    {
        var key = Key(clock());
        if (saved.Days.FirstOrDefault(d => d.Date == key) is { } have) return have;
        var day = new Day { Date = key };
        if (add)
        {
            saved.Days.Add(day);
            saved.Days = saved.Days.OrderBy(d => d.Date, StringComparer.Ordinal).TakeLast(DaysKept).ToList();
        }
        return day;
    }

    void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file + ".tmp", JsonSerializer.Serialize(saved, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(file + ".tmp", file, true);
        }
        catch (Exception) { }
    }
}
