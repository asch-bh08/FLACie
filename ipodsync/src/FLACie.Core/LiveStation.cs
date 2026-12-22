namespace FLACie.Core;

/// <summary>One of FLACie's own stations: its name, the shelf it stands on and which songs of the library belong on it.</summary>
public sealed record StationDef(string Id, string Name, string Shelf, int Look, Func<Track, bool> Fits);

/// <summary>Someone asked the others on a station for something: the next song, or a change to what plays. <paramref name="Waiting"/>: the people still to answer.</summary>
public sealed record StationAsk(long Id, string Kind, string What, string ById, string ByName, int Yes, int Needed, IReadOnlyList<string> Waiting, bool CanOverride, int OverrideInS);

/// <summary>What a station is doing at one moment, as one listener sees it.</summary>
public sealed record StationNow(string Id, string Name, int Look, bool Private, Track Song, long PositionMs, int Turn, IReadOnlyList<Track> Next, IReadOnlyList<string> People, StationAsk? Ask);

/// <summary>
/// One always-on station (owner, 16 Dec, queue 1v1 and 1w2). Its songs go round for ever and the clock says where it is, so a station nobody listens to
/// costs nothing; a skip moves that place for everyone, so whoever joins next hears exactly what the others hear. Alone, a skip or a change happens at
/// once. Together it is a vote: more than half of the people who can be reached, or the one who asked may go ahead once the request has been on every
/// other device for 20 seconds. Nobody seeks; pausing is each person's own. A private copy is the same thing with nobody else let in.
/// </summary>
public sealed class LiveStation
{
    /// <summary>The asker may go ahead this long after the request reached the others' devices (owner: "…").</summary>
    public const long OverrideMs = 20_000;
    /// <summary>A device not heard from for this long has lost its signal: it does not count ("if they have no signal they wouldn't be able to listen, like DAB").</summary>
    public const long LostMs = 15_000;

    sealed class Person { public string Name = ""; public long Seen; }
    sealed class Request { public long Id; public string Kind = "", What = "", By = ""; public Action? Do; public int Turn; public HashSet<string> Yes = []; public Dictionary<string, long> Reached = []; }

    readonly object gate = new();
    readonly Dictionary<string, Person> people = [];
    List<Track> songs;
    int index, turn;
    long startedMs;
    Request? ask;
    long askIds;

    public StationDef Def { get; }
    public bool Private { get; }

    public LiveStation(StationDef def, IReadOnlyList<Track> list, long nowMs, bool isPrivate = false)
    {
        if (list.Count == 0) throw new ArgumentException("a station needs songs");
        Def = def; songs = [.. list]; Private = isPrivate;
        // from the clock: any time the server starts, the station has been on all along
        var total = songs.Sum(Length); var at = (nowMs + StationSongs.Seed(def.Id) % total) % total;
        while (at >= Length(songs[index])) at -= Length(songs[index++]);
        startedMs = nowMs - at;
    }

    /// <summary>A private copy starts where the station is now, and goes its own way from there.</summary>
    public LiveStation PrivateCopy(long nowMs)
    {
        lock (gate) { Roll(nowMs); return new LiveStation(Def, songs, nowMs, true) { index = index, startedMs = startedMs, followed = followed }; }
    }

    static long Length(Track t) => Math.Max(30_000, t.DurationMs);

    void Roll(long now)
    {
        while (now - startedMs >= Length(songs[index])) { startedMs += Length(songs[index]); Step(); }
    }

    // a skip is about the song that just ended; a change is about what comes, so it may still be answered during the next song
    void Step() { index = (index + 1) % songs.Count; turn++; if (ask is { } a && (a.Kind == "skip" || turn - a.Turn > 1)) ask = null; }

    WeakReference<Library>? followed;
    /// <summary>The library changed while the station was on: a song that got a better copy plays from that one, and one that is gone leaves the station
    /// (either was silence for its whole length). Does nothing for the library it already has.</summary>
    public void Follow(Library lib, long now)
    {
        // (an empty one is an account still being read)
        if (lib.Songs.Count == 0) return;
        Locked(() =>
        {
            if (followed is not null && followed.TryGetTarget(out var had) && ReferenceEquals(had, lib)) return 0;
            followed = new(lib);
            if (songs.All(t => lib.ByJellyfinId(t.JellyfinId ?? "") is not null)) return 0;
            Roll(now);
            Track? Mine(Track t) => lib.ByJellyfinId(t.JellyfinId ?? "") is not null ? t : lib.Find(t.Title, t.Artist) is { } other && StationSongs.Playable(other) ? other : null;
            var was = songs[index]; var next = Enumerable.Range(1, songs.Count - 1).Select(i => Mine(songs[(index + i) % songs.Count])).OfType<Track>().ToList();
            var on = Mine(was);
            // hardly anything left: not this station's library, or one read only in part
            if (next.Count < songs.Count / 2 || next.Count == 0) return 0;
            songs = on is null ? next : [on, .. next]; index = 0;
            if (ReferenceEquals(on, was)) return 0;
            turn++;
            if (on is null) { startedMs = now; if (ask?.Kind == "skip") ask = null; }
            return 0;
        });
    }

    /// <summary>The people who count now. Someone who lost their signal is left out, and comes back by being heard from again.</summary>
    List<KeyValuePair<string, Person>> Here(long now) => [.. people.Where(p => now - p.Value.Seen < LostMs)];

    public int Listening(long now) { lock (gate) return Here(now).Count; }
    public Track SongAt(long now) { lock (gate) { Roll(now); return songs[index]; } }

    /// <summary>The song changed early or a request came, went or was answered: everyone listening should look again now rather than at their next beat.</summary>
    public event Action? Moved;
    void Tell(int wasTurn, long wasAsk, int wasYes) { bool moved; lock (gate) moved = wasTurn != turn || wasAsk != (ask?.Id ?? 0) || wasYes != (ask?.Yes.Count ?? 0); if (moved) Moved?.Invoke(); }
    (int, long, int) Mark() => (turn, ask?.Id ?? 0, ask?.Yes.Count ?? 0);
    T Locked<T>(Func<T> f) { (int T, long A, int Y) was; T res; lock (gate) { was = Mark(); res = f(); } Tell(was.T, was.A, was.Y); return res; }

    /// <summary>What plays, without joining (a tile, or someone who paused).</summary>
    public StationNow Look(string id, long now) { lock (gate) { Roll(now); return View(id, now); } }

    /// <summary>Joins, or says "still here", and returns what plays. <paramref name="shownAsk"/>: the request this device has on its screen, so the asker's
    /// 20 seconds start when it got there and not when it was sent.</summary>
    public StationNow Beat(string id, string name, long now, long shownAsk = 0)
    {
        return Locked(() =>
        {
            Roll(now);
            foreach (var gone in people.Where(p => now - p.Value.Seen > 10 * 60_000).Select(p => p.Key).ToList()) people.Remove(gone);
            people[id] = new Person { Name = name, Seen = now };
            if (ask is { } a && id != a.By && a.Id == shownAsk) a.Reached.TryAdd(id, now);
            Settle(now);
            return View(id, now);
        });
    }

    public void Leave(string id, long now) => Locked(() => { people.Remove(id); if (ask?.By == id) ask = null; Roll(now); Settle(now); return 0; });

    /// <summary>The next song: at once when alone, else a vote.</summary>
    public StationNow Skip(string id, string name, long now) => Request_(id, name, "skip", "Skip this song?", null, now);

    /// <summary>A change to what plays (a song added or taken off, a new flow): at once when alone, else a vote.</summary>
    public StationNow Change(string id, string name, string what, Action<StationEditor> change, long now) => Request_(id, name, "change", what, () => change(new StationEditor(this)), now);

    StationNow Request_(string id, string name, string kind, string what, Action? act, long now)
    {
        return Locked(() =>
        {
            Roll(now);
            people[id] = new Person { Name = name, Seen = now };
            if (ask is { } old && old.Kind == kind && old.What == what) old.Yes.Add(id);   // two people asking for the same thing agree
            else if (ask is null) ask = new Request { Id = ++askIds, Kind = kind, What = what, By = id, Do = act, Turn = turn, Yes = [id] };
            Settle(now);
            return View(id, now);
        });
    }

    public StationNow Answer(string id, long askId, bool yes, long now)
    {
        return Locked(() =>
        {
            Roll(now);
            if (people.TryGetValue(id, out var p)) p.Seen = now;
            if (ask is { } a && a.Id == askId && id != a.By)
            {
                a.Reached.TryAdd(id, now);
                if (yes) a.Yes.Add(id);
                else { a.Yes.Remove(id); a.Reached[id] = long.MinValue; }   // said no
                Settle(now);
            }
            return View(id, now);
        });
    }

    /// <summary>The one who asked goes ahead without an answer, once 20 seconds have passed on every device still to answer. A no is an answer.</summary>
    public StationNow Override(string id, long askId, long now)
    {
        return Locked(() =>
        {
            Roll(now);
            if (ask is { } a && a.Id == askId && a.By == id && OverrideIn(a, now) == 0) Go(now);
            return View(id, now);
        });
    }

    static bool SaidNo(Request a, string id) => a.Reached.TryGetValue(id, out var r) && r == long.MinValue;
    List<string> Waiting(Request a, long now) => [.. Here(now).Where(p => !a.Yes.Contains(p.Key) && !SaidNo(a, p.Key)).Select(p => p.Key)];

    /// <summary>Milliseconds until the asker may go ahead; null when it never can (someone said no, or a device has not had the request yet).</summary>
    long? OverrideIn(Request a, long now)
    {
        if (Here(now).Any(p => SaidNo(a, p.Key))) return null;
        long left = 0;
        foreach (var w in Waiting(a, now)) { if (!a.Reached.TryGetValue(w, out var r)) return null; left = Math.Max(left, r + OverrideMs - now); }
        return left;
    }

    static int Needed(int here) => here / 2 + 1;

    void Settle(long now)
    {
        if (ask is not { } a) return;
        var here = Here(now);
        // the one who asked has been gone for a minute: nobody waits for an answer, and it must not stand in the way of the next request
        if (!people.TryGetValue(a.By, out var asker) || now - asker.Seen > 60_000) { ask = null; return; }
        var need = Needed(here.Count);
        if (here.Count(p => a.Yes.Contains(p.Key)) >= need) Go(now);
        // enough have said no that it cannot pass
        else if (here.Count(p => SaidNo(a, p.Key)) > here.Count - need) ask = null;
    }

    void Go(long now)
    {
        var a = ask!; ask = null;
        if (a.Kind == "skip") { startedMs = now; Step(); } else a.Do?.Invoke();
    }

    StationNow View(string id, long now)
    {
        var here = Here(now); StationAsk? shown = null;
        if (ask is { } a)
        {
            var left = a.By == id ? OverrideIn(a, now) : null;
            shown = new(a.Id, a.Kind, a.What, a.By, people.TryGetValue(a.By, out var by) ? by.Name : "Someone", here.Count(p => a.Yes.Contains(p.Key)), Needed(here.Count),
                [.. Waiting(a, now).Select(w => people[w].Name)], left == 0, left is { } l ? (int)((l + 999) / 1000) : -1);
        }
        return new(Def.Id, Def.Name, Def.Look, Private, songs[index], Math.Max(0, now - startedMs), turn, [.. Enumerable.Range(1, Math.Min(8, songs.Count - 1)).Select(i => songs[(index + i) % songs.Count])],
            [.. here.OrderBy(p => p.Key != id).ThenBy(p => p.Value.Name).Select(p => p.Key == id ? "You" : p.Value.Name)], shown);
    }

    /// <summary>What a passed change may do. The song playing is never cut off by one.</summary>
    public sealed class StationEditor(LiveStation s)
    {
        public void AddNext(IReadOnlyList<Track> t) => s.songs.InsertRange(s.index + 1, t);
        public void Remove(Func<Track, bool> which)
        {
            var now = s.songs[s.index]; var left = s.songs.Where(t => ReferenceEquals(t, now) || !which(t)).ToList();
            if (left.Count < 2) return;
            s.songs = left; s.index = left.IndexOf(now);
        }
        /// <summary>More of something: one of these before each song still to come.</summary>
        public void Mix(IReadOnlyList<Track> t)
        {
            var now = s.songs[s.index]; var set = t.Select(x => x.Path).ToHashSet();
            var rest = s.songs.Skip(s.index + 1).Concat(s.songs.Take(s.index)).Where(x => !set.Contains(x.Path)).ToList(); var add = t.Where(x => x.Path != now.Path).ToList();
            var res = new List<Track> { now };
            for (var i = 0; i < Math.Max(rest.Count, add.Count); i++) { if (i < add.Count) res.Add(add[i]); if (i < rest.Count) res.Add(rest[i]); }
            s.songs = res; s.index = 0;
        }
        /// <summary>A new flow: these from the next song on.</summary>
        public void Follow(IReadOnlyList<Track> t) { if (t.Count == 0) return; var now = s.songs[s.index]; s.songs = [now, .. t.Where(x => x.Path != now.Path)]; s.index = 0; }
    }
}

/// <summary>Which stations a library can fill, and each one's songs: the same for everyone, in the same order, whatever device asks.</summary>
public static class StationSongs
{
    public const int Least = 12, Most = 300, Show = 50;
    public static readonly string[] Shelves = ["Turn it up", "On the road", "Back then", "Slow down", "Only here"];

    public static long Seed(string s) { unchecked { ulong h = 14695981039346656037; foreach (var c in s) h = (h ^ c) * 1099511628211; return (long)(h & 0x7FFFFFFFFFFF); } }

    static Func<Track, bool> G(params string[] words) => t => t.Genre.Length > 0 && words.Any(w => t.Genre.Contains(w, StringComparison.OrdinalIgnoreCase));
    static Func<Track, bool> Y(int from, int to) => t => t.Year >= from && t.Year <= to;
    static Func<Track, bool> And(Func<Track, bool> a, Func<Track, bool> b) => t => a(t) && b(t);

    static readonly (string Name, int Shelf, Func<Track, bool> Fits)[] Ideas =
    [
        ("Pop Non Stop", 0, G("pop")), ("Floor Fillers", 0, G("dance", "disco", "house")), ("Big Room", 0, G("house", "edm", "electro", "techno", "trance")),
        ("Gym Floor", 0, G("hip hop", "hip-hop", "rap", "edm", "drum", "grime")), ("Guilty Pleasures", 0, And(G("pop", "dance"), Y(1975, 2009))),
        ("Hands Up", 0, And(G("dance", "trance", "electro", "house"), Y(1990, 2012))), ("Two Step", 0, G("garage", "r&b", "drum", "bass", "grime")),
        ("Sing It Back", 0, And(G("pop", "rock"), Y(1980, 2015))), ("Friday 5pm", 0, And(G("pop", "dance", "hip hop", "r&b"), Y(2005, 2100))), ("Encore", 0, t => t.Title.Contains("live", StringComparison.OrdinalIgnoreCase) && t.Title.Contains('(')),
        ("Backroads", 1, G("country", "folk", "americana", "bluegrass")), ("Motorway Miles", 1, G("rock")), ("Windows Down", 1, And(G("pop", "rock", "indie"), Y(2000, 2100))),
        ("Night Drive", 1, G("synth", "electro", "wave", "ambient")), ("Coast Road", 1, G("reggae", "indie", "soul", "surf")), ("Sunday Driver", 1, And(G("rock", "pop", "soul"), Y(1960, 1989))),
        ("Tunnel Vision", 1, G("techno", "drum", "trance", "metal")), ("Long Way Home", 1, t => t.DurationMs is > 270_000 and < 420_000), ("Indie Lane", 1, G("indie", "alternative")), ("Last Exit", 1, G("alternative", "grunge", "punk", "emo")),
        ("Sixties Sound", 2, Y(1960, 1969)), ("Seventies Gold", 2, Y(1970, 1979)), ("Eighties Forever", 2, Y(1980, 1989)), ("Nineties Kid", 2, Y(1990, 1999)), ("Y2K", 2, Y(1999, 2004)), ("Noughties", 2, Y(2000, 2009)),
        ("School Disco", 2, And(G("pop", "dance"), Y(1995, 2009))), ("Dad Rock", 2, And(G("rock"), Y(1965, 1999))), ("Old Soul", 2, G("soul", "motown", "funk", "blues")), ("Twenty Tens", 2, Y(2010, 2019)),
        ("Rainy Window", 3, G("acoustic", "singer", "folk", "indie")), ("Sunday Morning", 3, G("soul", "jazz", "acoustic", "folk")), ("Low Light", 3, G("r&b", "soul", "trip")), ("Soft Focus", 3, G("ambient", "chill", "lo-fi", "lofi", "downtempo")),
        ("After Hours", 3, G("jazz", "blues", "lounge", "trip")), ("Deep Breath", 3, G("classical", "ambient", "piano", "new age")), ("Lamp On", 3, G("classical", "score", "instrumental")), ("Slow Dance", 3, G("ballad", "r&b", "soul")),
        ("Film Night", 4, G("soundtrack", "film", "score", "musical")), ("Long Songs Club", 4, t => t.DurationMs is > 360_000 and < 1_200_000), ("Short and Sweet", 4, t => t.DurationMs is > 60_000 and < 150_000),
        ("Covers and Versions", 4, t => Remixes.IsRemix(t.Title)), ("Deep Cuts", 4, t => t.TrackNo >= 9), ("Side One, Track One", 4, t => t.TrackNo == 1 && t.DiscNo <= 1), ("Fresh In", 4, t => t.AddedMs > 0),
        ("The Whole Library", 4, _ => true), ("Rap Sheet", 4, G("hip hop", "hip-hop", "rap")), ("Heavy", 4, G("metal", "hard rock", "hardcore")), ("This Decade", 4, Y(2020, 2100)),
    ];

    /// <summary>One of FLACie's own station ideas said loosely ("backroad songs", "night drive music"): its name and which songs fit; null when none is meant.</summary>
    public static (string Name, Func<Track, bool> Fits)? Idea(string words)
    {
        static string K(string x) => System.Text.RegularExpressions.Regex.Replace(string.Concat(x.ToLowerInvariant().Where(char.IsLetterOrDigit)), "s$", "");
        var w = K(System.Text.RegularExpressions.Regex.Replace(words, @"\b(?:songs?|music|tunes?|tracks?|stuff|radio|station|the|some)\b", " ", System.Text.RegularExpressions.RegexOptions.IgnoreCase));
        return w.Length < 4 ? null : Ideas.Where(i => K(i.Name) == w).Select(i => ((string, Func<Track, bool>)?)(i.Name, i.Fits)).FirstOrDefault();
    }

    public static string IdOf(string name) => string.Concat(name.ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) ? c : '-')).Trim('-');

    internal static bool Playable(Track t) => t.JellyfinId is { Length: > 0 } && t.DurationMs is >= 45_000 and <= 1_200_000;

    /// <summary>The stations this library has enough songs for (<see cref="Least"/>), topped up to <see cref="Show"/> with one for each of its biggest artists.</summary>
    public static List<StationDef> For(IReadOnlyList<Track> library)
    {
        var lib = library.Where(Playable).ToList(); var res = new List<StationDef>();
        foreach (var (name, shelf, fits) in Ideas)
            if (lib.Where(fits).Take(Least).Count() == Least) res.Add(new(IdOf(name), name, Shelves[shelf], res.Count, fits));
        foreach (var a in lib.GroupBy(t => Matching.PrimaryArtist(t.Artist), StringComparer.OrdinalIgnoreCase).Where(g => g.Key.Length > 0 && g.Count() >= Least && !g.Key.Contains("various", StringComparison.OrdinalIgnoreCase))
                     .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Take(Math.Max(0, Show - res.Count)).ToList())
        {
            var (who, name) = (a.Key, StationTalk.Artist(a.OrderBy(t => t.Artist.Length).ThenBy(t => t.Artist, StringComparer.Ordinal).First())); res.Add(new(IdOf("nonstop " + who), "Nonstop " + name, Shelves[4], res.Count, t => Matching.PrimaryArtist(t.Artist).Equals(who, StringComparison.OrdinalIgnoreCase)));
        }
        return res;
    }

    /// <summary>A station's songs in its own shuffled order, each once, the same artist kept three songs apart where the library allows it.</summary>
    public static List<Track> Songs(StationDef def, IReadOnlyList<Track> library, long day = 0)
    {
        var fits = library.Where(t => Playable(t) && def.Fits(t));
        if (def.Name == "Fresh In") fits = library.Where(Playable).OrderByDescending(t => t.AddedMs).Take(120);
        // versions stay on the station for them
        if (def.Name != "Covers and Versions" && def.Shelf != MadeStations.Shelf) { var plain = fits.Where(t => !Remixes.IsRemix(t.Title)).ToList(); if (plain.Count >= Least) fits = plain; }
        var pool = fits.OrderBy(t => Seed(def.Id + day + t.JellyfinId)).ThenBy(t => t.JellyfinId, StringComparer.Ordinal).Take(Most * 3).DistinctBy(Matching.MatchKey).Take(Most).ToList();
        var res = new List<Track>(pool.Count); var left = new LinkedList<Track>(pool);
        while (left.Count > 0)
        {
            var near = res.TakeLast(3).Select(t => t.Artist).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var n = left.First!; while (n.Next is not null && near.Contains(n.Value.Artist)) n = n.Next;
            if (near.Contains(n.Value.Artist)) n = left.First!;
            res.Add(n.Value); left.Remove(n);
        }
        return res;
    }
}

/// <summary>The stations of each music server, kept while the server runs. Nothing here costs anything while nobody listens: a station is a list and a clock.</summary>
public sealed class LiveStations
{
    sealed class Shelf { public readonly List<(int Songs, List<StationDef> Defs)> Defs = []; public readonly Dictionary<string, On> On = []; }
    /// <summary>[Who]: the account whose library this station's songs came from, last here at [Seen].</summary>
    sealed class On(LiveStation s, long day, string who, long seen) { public readonly LiveStation S = s; public readonly long Day = day; public string Who = who; public long Seen = seen; }
    readonly Dictionary<string, Shelf> shelves = [];
    static long Day(long now) => now / 86_400_000;

    Shelf ShelfOf(string server) { if (!shelves.TryGetValue(server, out var s)) shelves[server] = s = new(); return s; }
    // worked out once for each size of library: two accounts with different ones listening together had it done again at every beat
    List<StationDef> DefsOf(string server, Library lib)
    {
        var defs = ShelfOf(server).Defs;
        if (defs.Find(d => d.Songs == lib.Songs.Count).Defs is { } had) return had;
        if (defs.Count >= 6) defs.RemoveAt(0);
        var made = StationSongs.For(lib.Songs); defs.Add((lib.Songs.Count, made)); return made;
    }

    /// <summary>The ones people made through the DJ, first in the list (2b6).</summary>
    public MadeStations Made { get; set; } = new();

    public IReadOnlyList<StationDef> All(string server, Library lib) { var made = Made.For(server); lock (shelves) return [.. made.Where(d => lib.Songs.Any(d.Fits)), .. DefsOf(server, lib)]; }

    /// <summary>The station everyone on this server shares; null when the library has no such station. Its songs are shuffled afresh each day it is empty.
    /// [who]: the account asking, whose library the station keeps up with when it is the one it was made from.</summary>
    public LiveStation? Get(string server, Library lib, string id, long now, string who = "")
    {
        var made = Made.For(server).FirstOrDefault(d => d.Id == id);
        lock (shelves)
        {
            var shelf = ShelfOf(server); var on = shelf.On.GetValueOrDefault(id);
            // one of the made ones that was taken down or given new songs: it goes on for who is on it, and is gone or new for the next
            if (id.StartsWith("made-", StringComparison.Ordinal) && (on is null || !ReferenceEquals(on.S.Def, made)) && !(on is not null && on.S.Listening(now) > 0)) { shelf.On.Remove(id); on = null; if (made is null) return null; }
            if (on is not null && (on.Day == Day(now) || on.S.Listening(now) > 0)) { KeepUp(on, lib, who, now); return on.S; }
            if ((made ?? DefsOf(server, lib).FirstOrDefault(d => d.Id == id)) is not { } def) return on?.S;
            var songs = StationSongs.Songs(def, lib.Songs, Day(now));
            if (songs.Count == 0) return on?.S;
            var s = new LiveStation(def, songs, now); s.Follow(lib, now); shelf.On[id] = new(s, Day(now), who, now); return s;
        }
    }

    // another account may not see every folder, so its library says nothing about what is gone, unless the first has not been here for an hour
    static void KeepUp(On on, Library lib, string who, long now)
    {
        if (on.Who != who) { if (now - on.Seen < 3_600_000 || on.S.Listening(now) > 0) return; on.Who = who; }
        on.Seen = now; on.S.Follow(lib, now);
    }
}
