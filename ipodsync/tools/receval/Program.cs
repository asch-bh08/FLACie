// Offline evaluation of recommendations on a COPY of the server's data folder (never the live one): replays each account's listening and prints
// the hit rate at 10 of the old ranker and the new engine. It only reads its argument folder.
//
//   dotnet run --project ipodsync/tools/receval -- <copy of data> [max cases per account]
//
// Listening comes from listen/<account>.jsonl when an account has a log; otherwise from jellyfin/plays.tsv (user, time, Jellyfin item id: the
// playback lines of Jellyfin's activity log, exported read-only). vibe.json is used when there is one; without it the engine goes on genre and artist.
//
// RECEVAL_MIXES=1: every For You mix of every account as it is today, with its songs, to be read by a person (4j9): how many artists, the most songs by one,
// songs there twice in another version. The rules before 4j9: the same on a checkout from before it, built with -p:DefineConstants=OLD_MIXES.
// RECEVAL_ROWS=1: Home's rows measured (4j9): of the songs each row offered on each of the last 30 days, how many were played that day, beside picks made blindly; and
// where plays came from and how they ended, before and since 23 December. Only names of rows and numbers: these may be written down elsewhere.
// RECEVAL_COUNTS=1: every mix and every row of Home by its numbers only (4j9): songs, artists, the most by one, versions of one song, songs that stood in an earlier list.
// Listeners are numbered and genres left out, so this may be written down elsewhere too.
// What the mixes print is somebody's listening: it stays on the PC it was made on.
using System.Globalization;
using System.Text.Json;
using FLACie.Core;

if (args.Length < 1 || !Directory.Exists(args[0])) { Console.Error.WriteLine("usage: receval <copy of data folder> [max cases per account]"); return 2; }
var dir = args[0];
var max = 400;
if (args.Length > 1 && (!int.TryParse(args[1], out max) || max < 1)) { Console.Error.WriteLine($"max cases must be a positive number, not \"{args[1]}\""); return 2; }
var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);

// anything missing or damaged is said and skipped, so the tool prints what it can
var libs = new Dictionary<string, Library>();
var libDir = Path.Combine(dir, "library");
if (!Directory.Exists(libDir)) Console.WriteLine("missing: library/ (no libraries, nothing to evaluate)");
else
    foreach (var f in Directory.EnumerateFiles(libDir, "*.v3.json"))
        try { if (JsonSerializer.Deserialize<List<Track>>(File.ReadAllText(f)) is { } songs) libs[Path.GetFileName(f)[..^".v3.json".Length]] = new Library(songs); }
        catch (Exception e) when (e is JsonException or IOException or NotSupportedException) { Console.WriteLine($"skipped damaged library {Path.GetFileName(f)}: {e.Message}"); }
var vibeFile = Path.Combine(dir, "vibe.json");
var vibes = new Dictionary<string, Vibe>();
if (!File.Exists(vibeFile)) Console.WriteLine("missing: vibe.json");
else
    try { vibes = JsonSerializer.Deserialize<Dictionary<string, Vibe>>(File.ReadAllText(vibeFile)) ?? []; }
    catch (Exception e) when (e is JsonException or IOException or NotSupportedException) { Console.WriteLine($"skipped damaged vibe.json: {e.Message}"); }
Console.WriteLine($"libraries {libs.Count}, vibes {vibes.Count}{(vibes.Count == 0 ? " (vibe-less: genre and artist only)" : "")}");
if (libs.Count == 0) { Console.WriteLine("no usable library: nothing to evaluate"); return 1; }

// each account: its library and what it played, as events
var accounts = new List<(string Name, Library Lib, List<ListenEvent> Events)>();
var listenDir = Path.Combine(dir, "listen");
if (!Directory.Exists(listenDir)) Console.WriteLine("missing: listen/");
else
    foreach (var f in Directory.EnumerateFiles(listenDir, "*.jsonl"))
    {
        var id = Path.GetFileNameWithoutExtension(f);
        if (!libs.TryGetValue(id, out var lib)) { Console.WriteLine($"skipped listen log {id}: no library for it"); continue; }
        var evs = File.ReadLines(f).Select(l => { try { return JsonSerializer.Deserialize<ListenEvent>(l, web); } catch (JsonException) { return null; } }).OfType<ListenEvent>().ToList();
        if (evs.Count > 0) accounts.Add((id.Length > 8 ? id[..8] : id, lib, evs));
    }
var tsv = Path.Combine(dir, "jellyfin", "plays.tsv");
if (accounts.Count == 0 && !File.Exists(tsv)) Console.WriteLine("missing: jellyfin/plays.tsv (and no listen logs): no listening to replay");
if (accounts.Count == 0 && File.Exists(tsv))
{
    var bad = 0;
    foreach (var g in File.ReadLines(tsv).Select(l => l.Split('\t')).Where(p => p.Length == 3 || bad++ < 0).GroupBy(p => p[0]))
    {
        var rows = g.ToList();
        // the library that knows most of this person's songs
        var lib = libs.Values.MaxBy(l => rows.Count(r => l.ByJellyfinId(r[2]) is not null))!;
        var evs = new List<ListenEvent>();
        foreach (var r in rows)
        {
            if (lib.ByJellyfinId(r[2]) is not { } t) continue;
            if (!DateTime.TryParse(r[1], CultureInfo.InvariantCulture, DateTimeStyles.None, out var when)) { bad++; continue; }
            var at = new DateTimeOffset(DateTime.SpecifyKind(when, DateTimeKind.Utc)).ToUnixTimeMilliseconds();
            var len = t.DurationMs / 1000.0;
            evs.Add(new ListenEvent($"jf:{r[1]}:{r[2]}", ListenKind.Play, at, t.Path, t.Title, t.Artist, len, len, "history"));
        }
        accounts.Add((g.Key, lib, evs));
    }
    if (bad > 0) Console.WriteLine($"skipped {bad} unreadable rows in plays.tsv");
}

var listener = 0;
foreach (var (name, lib, events) in accounts)
{
    var ordered = events.OrderBy(e => e.At).ToList(); listener++;
    if (Environment.GetEnvironmentVariable("RECEVAL_COUNTS") is not null) { Counts(listener, lib, ordered); continue; }
    if (Environment.GetEnvironmentVariable("RECEVAL_MIXES") is not null) { Mixes(name, lib, ordered); continue; }
    if (Environment.GetEnvironmentVariable("RECEVAL_ROWS") is not null) { Rows(name, lib, ordered); continue; }
    // RECEVAL_FEATURES=<file prefix>: every play with how it ended and what was known of the song just before it, as a table (what tells a skip from a finish?)
    if (Environment.GetEnvironmentVariable("RECEVAL_FEATURES") is { Length: > 0 } prefix)
    {
        var rows = new List<string> { "at,context,surface,heard,length,known,love,likes,artistFit,genreFit,tasteFit,heat,artistHeat,penalty,within24,together,artistsTogether,sameArtist,scene,vibe,inLib" };
        Track? before = null; var started = 0L; var recent = new List<Track>();
        for (var i = 0; i < ordered.Count; i++)
        {
            var e = ordered[i];
            if (e.Kind != ListenKind.Play || e.Id.StartsWith("day:") || e.Id.StartsWith("seed:")) continue;
            if (lib.Resolve(e.Path, e.Title, e.Artist) is not { } t) { rows.Add(string.Create(CultureInfo.InvariantCulture, $"{e.At},{e.Context},{e.Surface},{e.Heard},{e.Length},0,0,0,0,0,0,0,0,0,0,0,0,0,0,,0")); continue; }
            var now = DateTimeOffset.FromUnixTimeMilliseconds(e.At).UtcDateTime;
            var tp = new TasteProfile(lib, [], [], [], now, events: ordered.Take(i).ToList());
            if (e.At - started > 30 * 60_000L) { recent.Clear(); before = null; }
            var vs = recent.TakeLast(3).Select(x => vibes.GetValueOrDefault(x.Path)).OfType<Vibe>().ToList(); var v = vibes.GetValueOrDefault(t.Path);
            var fit = vs.Count > 0 && v is not null ? vs.Average(x => 1 - VibeMath.Distance(x, v)).ToString("0.000", CultureInfo.InvariantCulture) : "";
            var a = Matching.PrimaryArtist(t.Artist); var b = before is null ? "" : Matching.PrimaryArtist(before.Artist);
            rows.Add(string.Create(CultureInfo.InvariantCulture, $"{e.At},{e.Context},{e.Surface},{e.Heard},{e.Length},{tp.Known(t):0.000},{tp.Love(t):0.000},{(tp.Likes(t) ? 1 : 0)},{tp.ArtistFit(t):0.000},{tp.GenreFit(t):0.000},{tp.Fit(t):0.000},{tp.Heat(t):0.000},{tp.ArtistHeat(a):0.000},{tp.Penalty(t):0.000},{(tp.PlayedWithin(t, now, 24) ? 1 : 0)},{(before is null ? 0 : tp.PlayedTogether(before, t)):0.000},{(before is null ? 0 : tp.ArtistsTogether(b, a)):0.000},{(a == b ? 1 : 0)},{(before is null ? 0 : GenreFamily.Near(before.Genre, t.Genre)):0.000},{fit},1"));
            // what the person chose to hear sets the mood, not what they skipped
            if (PlayCounts.IsReal(e.Heard, e.Length)) { before = t; recent.Add(t); }
            started = e.At;
        }
        File.WriteAllLines(prefix + name + ".csv", rows); Console.WriteLine($"{name}: {rows.Count - 1} plays written"); continue;
    }
    var plays = ordered.Where(e => e.Kind == ListenKind.Play).Select(e => (lib.Resolve(e.Path, e.Title, e.Artist), e.At)).Where(p => p.Item1 is not null).Select(p => (p.Item1!, p.At));
    // the latest cases, so each has the most history before it; at least a day of history before the first
    var first = ordered.Count > 0 ? ordered[0].At : 0;
    var cases = RecEval.Cases(plays).Where(c => c.At - first > 86_400_000).TakeLast(max).ToList();
    if (cases.Count == 0) { Console.WriteLine($"{name}: no cases"); continue; }
    // taste from what happened strictly before each case, never after
    var at = new Dictionary<IReadOnlyList<Track>, (TasteProfile Taste, DateTime Now)>(ReferenceEqualityComparer.Instance);
    foreach (var c in cases)
    {
        var now = DateTimeOffset.FromUnixTimeMilliseconds(c.At).UtcDateTime;
        at[c.Session] = (new TasteProfile(lib, [], [], [], now, events: ordered.TakeWhile(e => e.At < c.At).ToList()), now);
    }
    var pairs = cases.Select(c => (c.Session, c.Next)).ToList();
    if (Environment.GetEnvironmentVariable("RECEVAL_WHY") is not null)
    {
        int heard = 0, recent4 = 0, sameArtist = 0, sameAlbum = 0, genreless = 0, sameGenre = 0;
        foreach (var c in cases)
        {
            var (tp, now) = at[c.Session]; var k = Matching.MatchKey(c.Next);
            if (tp.Known(c.Next) > 0) heard++;
            if (tp.PlayedWithin(c.Next, now, 4)) recent4++;
            if (Matching.PrimaryArtist(c.Next.Artist) == Matching.PrimaryArtist(c.Session[^1].Artist)) sameArtist++;
            if (c.Next.AlbumKey == c.Session[^1].AlbumKey) sameAlbum++;
            if (c.Next.Genre.Length == 0) genreless++;
            else if (c.Next.Genre == c.Session[^1].Genre) sameGenre++;
        }
        Console.WriteLine($"  why: heard {heard}, within4h {recent4}, sameArtist {sameArtist}, sameAlbum {sameAlbum}, genreless {genreless}, sameGenre {sameGenre}, songs {lib.Songs.Count}");
    }
    var old = RecEval.HitRateAt10(s => Recommender.Recommend(lib, at[s].Taste, at[s].Now, 10, 0, 2, s.Select(Matching.MatchKey)), pairs);
    var neu = RecEval.HitRateAt10(s => Engine.Next(lib, at[s].Taste, t => vibes.GetValueOrDefault(t.Path), s, [], at[s].Now, new EngineOptions())
        .Select(p => p.Track).OfType<Track>().ToList(), pairs);
    int Hits(double r) => (int)Math.Round(r * cases.Count);
    // RECEVAL_GRID=1: the score's weights tried around the defaults (new share 0), best first
    if (Environment.GetEnvironmentVariable("RECEVAL_GRID") is not null)
    {
        var tried = new List<(double R, EngineWeights W)>();
        foreach (var f in new[] { 0.15, 0.35 }) foreach (var l in new[] { 0.3, 0.6, 0.9 }) foreach (var tg in new[] { 0.25, 0.5, 0.9 }) foreach (var sc in new[] { 0.0, 0.1 })
        {
            var wt = new EngineWeights(f, l, tg, sc, 0.1);
            tried.Add((RecEval.HitRateAt10(s => Engine.Next(lib, at[s].Taste, t => vibes.GetValueOrDefault(t.Path), s, [], at[s].Now, new EngineOptions(NewShare: 0, Weights: wt))
                .Select(p => p.Track).OfType<Track>().ToList(), pairs), wt));
        }
        foreach (var (r, wt) in tried.OrderByDescending(x => x.R).Take(6)) Console.WriteLine($"  grid {r:0.000} ({Hits(r)}/{cases.Count}) {wt}");
    }
    // RECEVAL_SHARES=0,0.2: the engine with other parts of new songs, to see what the share costs on real listening
    foreach (var sh in (Environment.GetEnvironmentVariable("RECEVAL_SHARES") ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries))
    {
        var share = double.Parse(sh.Split(':')[0], CultureInfo.InvariantCulture);
        var hours = sh.Contains(':') ? double.Parse(sh.Split(':')[1], CultureInfo.InvariantCulture) : 4;
        var r = RecEval.HitRateAt10(s => Engine.Next(lib, at[s].Taste, t => vibes.GetValueOrDefault(t.Path), s, [], at[s].Now, new EngineOptions(NewShare: share, RecentHours: hours))
            .Select(p => p.Track).OfType<Track>().ToList(), pairs);
        Console.WriteLine($"  new share {share}, recent rail {hours} h: {r:0.000} ({Hits(r)}/{cases.Count})");
    }
    Console.WriteLine($"{name}: {cases.Count} cases from {ordered.Count} events, old {old:0.000} ({Hits(old)}/{cases.Count}), new {neu:0.000} ({Hits(neu)}/{cases.Count}), ratio {(old > 0 ? (neu / old).ToString("0.00") : "n/a (old has no hits)")}");
}
return 0;

(List<ForYouMix> Mixes, Dictionary<string, int> Counts, int Played) MixesOf(Library lib, List<ListenEvent> ordered)
{
    var counts = new Dictionary<string, int>(StringComparer.Ordinal); var recents = new List<string>();
    foreach (var e in Enumerable.Reverse(ordered))
    {
        if (e.Kind != ListenKind.Play || ListenClass.IsSkip(e) || lib.Resolve(e.Path, e.Title, e.Artist) is not { } t) continue;
        counts[t.Path] = counts.GetValueOrDefault(t.Path) + 1; if (counts[t.Path] == 1) recents.Add(t.Path);
    }
    var now = Last(ordered);
#if OLD_MIXES
    return (ForYouMixes.Build(lib.Songs, counts, [], recents, ForYouMixes.Day(now)), counts, recents.Count);
#else
    var tp = new TasteProfile(lib, [], [], [], now, events: ordered);
    return (ForYouMixes.Build(lib.Songs, counts, [], recents, ForYouMixes.Day(now), new(tp.ArtistsTogether, null, t => vibes.GetValueOrDefault(t.Path), NewShare.Of(ordered))), counts, recents.Count);
#endif
}
static DateTime Last(List<ListenEvent> ordered) => ordered.Count > 0 ? DateTimeOffset.FromUnixTimeMilliseconds(ordered[^1].At).UtcDateTime : DateTime.UtcNow;

void Mixes(string name, Library lib, List<ListenEvent> ordered)
{
    var (mixes, counts, played) = MixesOf(lib, ordered);
    Console.WriteLine($"== {name}: {lib.Songs.Count} songs, {played} different ones played, {mixes.Count} mixes");
    foreach (var m in mixes)
    {
        var by = m.Tracks.GroupBy(t => Matching.PrimaryArtist(t.Artist)).ToList();
        Console.WriteLine($"-- {m.Title} ({m.Subtitle}): {m.Tracks.Count} songs, {by.Count} artists, at most {by.Select(g => g.Count()).DefaultIfEmpty(0).Max()} by one, {m.Tracks.Count - m.Tracks.DistinctBy(Matching.SongKey).Count()} again in another version, {m.Tracks.Count(t => counts.ContainsKey(t.Path))} played before");
        foreach (var t in m.Tracks) Console.WriteLine($"   {t.Artist} - {t.Title} [{t.Genre}, {t.Year}]");
    }
}

void Counts(int number, Library lib, List<ListenEvent> ordered)
{
    var (mixes, counts, _) = MixesOf(lib, ordered);
    Console.WriteLine($"== listener {number}: {mixes.Count} mixes");
    Print(mixes.Select((m, i) => (m.Id.Contains(':') ? m.Id[..m.Id.IndexOf(':')] + " " + i : m.Id, m.Tracks)));
    Console.WriteLine($"== listener {number}: Home");
    // (Listen again is every song played, so it is counted last: the rows that choose are looked at against each other)
    Print(HomeAt(lib, ordered, Last(ordered).AddHours(2)).Where(s => s.Tracks.Count > 0).OrderBy(s => s.Id == "listen-again").Select(s => (s.Id, s.Tracks)));
    void Print(IEnumerable<(string Id, IReadOnlyList<Track> Tracks)> lists)
    {
        var all = lists.ToList(); var again = RecEval.Again(all.Select(l => l.Tracks));
        for (var i = 0; i < all.Count; i++)
        {
            var k = RecEval.Look(all[i].Tracks);
            Console.WriteLine($"   {all[i].Id,-18} {k.Songs,4} songs {k.Artists,4} artists, most by one {k.MostByOne,3}, twice running {k.Running,3}, other versions {k.Versions,3}, in an earlier list {again[i],3}, played before {all[i].Tracks.Count(t => counts.ContainsKey(t.Path)),4}");
        }
    }
}

List<Shelf> HomeAt(Library lib, IReadOnlyList<ListenEvent> before, DateTime now)
{
    var history = Enumerable.Reverse(before).Where(e => e.Kind == ListenKind.Play).DistinctBy(e => Matching.MatchKey(e.Title, e.Artist)).Take(200).Select(e => new PlayedEntry(e.Path, e.Title, e.Artist, e.At)).ToList();
    return HomeBuilder.Build(lib, history, [], [], now, [], null, before, t => vibes.GetValueOrDefault(t.Path));
}

void Rows(string name, Library lib, List<ListenEvent> ordered)
{
    var (rows, chance) = RecEval.HomeRows(ordered, (before, now) => HomeAt(lib, before, now).Select(s => (s.Id, s.Tracks.Concat(s.Albums.SelectMany(a => a.Tracks)))), 30, lib.Songs.Count);
    Console.WriteLine($"== {name}: {lib.Songs.Count} songs; of a hundred songs offered, how many were played that day (blind picks: {chance:0.00})");
    foreach (var r in rows) Console.WriteLine($"   {r.Id,-28} {r.PerHundred,6:0.0}   {r.Played} of {r.Songs} in {r.Days} days");
    var cut = new DateTimeOffset(2026, 12, 23, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds();
    foreach (var (when, part) in new[] { ("before 23 Dec", ordered.Where(e => e.At < cut)), ("since 23 Dec", ordered.Where(e => e.At >= cut)) })
        foreach (var p in RecEval.ByPlace(part)) Console.WriteLine($"   {when,-14} {p.From,-22} {p.Plays,5} plays, {100.0 * p.Finished / p.Plays,3:0} % finished, {100.0 * p.Skipped / p.Plays,3:0} % skipped");
}
