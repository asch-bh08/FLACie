namespace FLACie.Core;

/// <summary>One For You mix: an id that stays the same for the day ("daily0", "repeat", "genre:rock", "decade:1990"), its name, what it is, its songs.</summary>
public sealed record ForYouMix(string Id, string Title, string Subtitle, IReadOnlyList<Track> Tracks)
{
    public string? ArtKey => Tracks.Select(t => t.ArtKey).FirstOrDefault(k => k is not null);
}

/// <summary>
/// What is known about how music goes together, for the mixes (4j9, 24 Dec). [Together]: 0..1, how much this person plays the second artist near the first
/// (lead artists as <see cref="Matching.PrimaryArtist"/> spells them). [Related]: the songs its listeners also play, as far as already looked up (it must
/// answer at once). [Vibe]: how a song feels. [NewShare]: how much of what this person plays is new to them. Each may know nothing: the rest then decides.
/// </summary>
public sealed record MixSense(Func<string, string, double>? Together = null, Func<Track, IReadOnlyList<CatalogSong>>? Related = null, Func<Track, Vibe?>? Vibe = null, double NewShare = 0.3);

/// <summary>
/// The For You mixes on Home, web and phone: Daily Mix 1-3, Suggested for You, On Repeat, Rediscover, Discover, and genre and decade mixes (3d3; the rules
/// made anew in 4j9, 24 Dec: a Daily Mix had been 14 songs by one artist, half of them versions of one song). For every mix:
///   one version of a song, the one this person plays, else the original;
///   a few songs an artist at most, and never the same artist twice running while another waits;
///   a full length where the library has it, filled by music that really goes together: what this person plays together, what its listeners also play, the
///   scene (every tag of an artist counts, and near ones: a missing or rare tag is no dead end), the sound, the years, and last what they play anyway.
/// A Daily Mix starts from an artist played a lot; the three start from artists that are not alike, and share no songs. Steady for a day: what looks random
/// is a hash of the song and the day, so the same library and listening give the same mixes whatever the order. The phone shows the server's; without a
/// server it makes its own by the same rules (android library/ForYouMixes.kt).
/// </summary>
public static class ForYouMixes
{
    public const int Length = 30, LongLength = 40, PerArtist = 2, PerLead = 3, MostPerArtist = 4, Ahead = 8;
    static readonly HashSet<string> NotAnArtist = new(StringComparer.Ordinal) { "", "various artists", "various", "unknown artist", "unknown", "va" };

    /// <summary>The day number (days since 1970, UTC).</summary>
    public static long Day(DateTime utc) => (long)Math.Floor((utc - DateTime.UnixEpoch).TotalMilliseconds / 86_400_000d);

    /// <summary>A song as the mixes see it: the version to play, how often any version of it was played, whether one is liked or was heard lately.</summary>
    sealed class Song(Track t, string key, string lead)
    {
        public readonly Track T = t; public readonly string Key = key, Lead = lead; public int Plays; public bool Fav, Recent;
        public double Known => Math.Log(1 + Plays) + (Fav ? 1.5 : 0);
        public bool IsNew => Plays == 0 && !Fav;
    }
    sealed class Artist(string lead)
    {
        public readonly string Lead = lead; public string Name = ""; public readonly List<Song> Songs = []; public double Score, Taste, Year; public Vibe? Vibe; public string[] Tags = [];
    }

    /// <summary>0..1, the same for the same song, day and mix, and unlike for any other (FNV-1a, so the phone's is the same number).</summary>
    public static double Noise(string key, long day, string mix)
    {
        var h = 2166136261u; foreach (var c in key + "|" + day + "|" + mix) h = unchecked((h ^ c) * 16777619u);
        h ^= h >> 15; h = unchecked(h * 2246822519u); h ^= h >> 13;
        return h / 4294967296d;
    }

    static string LeadOf(Track t) { var a = Matching.PrimaryArtist(t.Artist); return NotAnArtist.Contains(a) ? Matching.PrimaryArtist(t.AlbumArtist) : a; }

    /// <summary>
    /// [songs]: the library; [plays]: how many times each song (by path) was started; [favourites]: liked songs' paths; [recents]: played songs' paths,
    /// newest first. Music only (no audiobooks or podcasts).
    /// </summary>
    public static List<ForYouMix> Build(IReadOnlyList<Track> songs, IReadOnlyDictionary<string, int> plays, IReadOnlyList<string> favourites, IReadOnlyList<string> recents, long day, MixSense? sense = null)
    {
        sense ??= new();
        var favSet = favourites.ToHashSet(StringComparer.Ordinal); var recentSet = recents.Take(60).ToHashSet(StringComparer.Ordinal);
        // one entry a song, whatever its versions (in the order of their names, so the library's own order changes nothing)
        var music = songs.Where(t => MadePlaylists.IsMusic(t) && t.DurationMs is not (> 0 and < 40_000)).ToList();
        if (music.Count < 8) return [];
        var order = new List<Song>(); var byPath = new Dictionary<string, Song>(StringComparer.Ordinal);
        foreach (var (key, versions) in SongVersions.Group(music).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var t = SongVersions.Best(versions, x => plays.GetValueOrDefault(x.Path)); var s = new Song(t, key, LeadOf(t)); order.Add(s);
            foreach (var v in versions) { s.Plays += plays.GetValueOrDefault(v.Path); s.Fav |= favSet.Contains(v.Path); s.Recent |= recentSet.Contains(v.Path); byPath.TryAdd(v.Path, s); }
        }

        // the artists: how much each is played, their tags, years and sound
        var artists = new Dictionary<string, Artist>(StringComparer.Ordinal);
        foreach (var s in order)
        {
            if (NotAnArtist.Contains(s.Lead)) continue;
            if (!artists.TryGetValue(s.Lead, out var a)) artists[s.Lead] = a = new(s.Lead);
            a.Songs.Add(s); a.Score += s.Plays * 2.0 + (s.Fav ? 3 : 0);
        }
        var place = 0; foreach (var p in recents.Take(30)) { if (byPath.TryGetValue(p, out var s) && artists.TryGetValue(s.Lead, out var a)) a.Score += 2.0 - place * 0.05; place++; }
        var most = Math.Log(1 + artists.Values.Select(a => a.Score).DefaultIfEmpty(0).Max());
        foreach (var a in artists.Values)
        {
            a.Name = a.Songs.GroupBy(s => s.T.Artist).OrderByDescending(g => g.Count()).ThenBy(g => g.Key.Length).ThenBy(g => g.Key, StringComparer.Ordinal).First().Key;   // (not "Star feat. Someone")
            a.Taste = most > 0 ? Math.Log(1 + a.Score) / most : 0;
            a.Tags = a.Songs.Select(s => s.T.Genre.Trim().ToLowerInvariant()).Where(g => g.Length > 0).GroupBy(g => g).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Take(3).Select(g => g.Key).ToArray();
            var years = a.Songs.Where(s => s.T.Year >= 1900).Select(s => s.T.Year).ToList(); a.Year = years.Count > 0 ? years.Average() : 0;
            if (sense.Vibe is { } feel) { var v = a.Songs.Take(12).Select(s => feel(s.T)).OfType<Vibe>().ToList(); if (v.Count > 0) a.Vibe = new(v.Average(x => x.Energy), v.Average(x => x.Loudness), v.Average(x => x.Bpm), v.Average(x => x.Dance)); }
        }
        var byTaste = artists.Values.Where(a => a.Score > 0).OrderByDescending(a => a.Score).ThenBy(a => a.Lead, StringComparer.Ordinal).ToList();

        // how well artist [b] goes with [a]: 0.25 and up is a real tie, below it only the years or a likeness in sound speak for it
        var alsoPlayed = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        HashSet<string> Also(Artist a)
        {
            if (alsoPlayed.TryGetValue(a.Lead, out var set)) return set;
            return alsoPlayed[a.Lead] = sense.Related is not { } r ? [] : a.Songs.OrderByDescending(s => s.Known).ThenBy(s => s.Key, StringComparer.Ordinal).Take(6).SelectMany(s => r(s.T)).Select(x => Matching.PrimaryArtist(x.Artist)).ToHashSet(StringComparer.Ordinal);
        }
        double Goes(Artist a, Artist b)
        {
            var scene = 0.0; foreach (var x in a.Tags) foreach (var y in b.Tags) scene = Math.Max(scene, GenreFamily.Close(x, y));
            // (once side by side is chance, a third of the scale: only what comes back counts)
            var tie = Math.Max(Math.Clamp(((sense.Together?.Invoke(a.Lead, b.Lead) ?? 0) - 0.34) / 0.66, 0, 1), Math.Max(Also(a).Contains(b.Lead) ? 0.8 : 0, 0.6 * scene));
            var sound = a.Vibe is { } v && b.Vibe is { } w ? Math.Max(0, 1 - 2.5 * VibeMath.Distance(v, w)) : 0;
            var years = a.Year > 0 && b.Year > 0 ? Math.Max(0, 1 - Math.Abs(a.Year - b.Year) / 15) : 0;
            return tie + 0.2 * sound + 0.04 * years;
        }

        // a mix's songs: artists best first, a few songs each, more of each only when the artists run out. [core]: the first so many artists go together
        // for a real reason, and give their few songs each before any other comes in
        var fresh = Math.Clamp(sense.NewShare, 0.1, 0.6);
        List<Song> Fill(IEnumerable<Artist> from, string mix, int take, Func<Song, bool> may, Func<Artist, int> cap, Func<Song, double>? worth = null, Func<Artist, bool>? core = null, Artist? lead = null)
        {
            var per = from.Select(a => (A: a, Songs: a.Songs.Where(may).OrderByDescending(s => (worth?.Invoke(s) ?? Math.Min(2, s.Known) * 0.35 - (s.Recent ? 0.5 : 0)) + Noise(s.Key, day, mix)).ThenBy(s => s.Key, StringComparer.Ordinal).ToList())).Where(x => x.Songs.Count > 0).ToList();
            var got = new List<Song>(); var taken = new SongVersions(); var used = new Dictionary<string, int>(StringComparer.Ordinal);
            var wantNew = (int)Math.Round(take * fresh);
            // the artist a mix is named after is really in it, however many others go with them
            if (lead is not null) foreach (var s in per.Where(x => x.A == lead).SelectMany(x => x.Songs)) { if (got.Count >= cap(lead)) break; if (taken.Has(s.T)) continue; taken.Add(s.T); got.Add(s); used[lead.Lead] = got.Count; }
            // (one round an artist first, so a mix is wide before it is deep; known and new songs each wait once their share is full, while the other kind is there)
            for (var step = core is null ? 0 : -1; step <= MostPerArtist && got.Count < take; step++)
            {
                var extra = Math.Max(0, step); var asked = step < 0 ? per.Where(x => core!(x.A)).ToList() : per;
                for (var pass = 0; pass < 2 && got.Count < take; pass++)
                    for (var round = 1; round <= PerLead + extra && got.Count < take; round++)
                        foreach (var (a, list) in asked)
                        {
                            if (got.Count >= take) break;
                            var have = used.GetValueOrDefault(a.Lead); if (have >= round || have >= Math.Min(MostPerArtist, cap(a) + extra)) continue;
                            var s = list.FirstOrDefault(x => !got.Contains(x) && !taken.Has(x.T) && (pass == 1 || worth is not null || (x.IsNew ? got.Count(y => y.IsNew) < wantNew : got.Count(y => !y.IsNew) < take - wantNew)));
                            if (s is null) continue;
                            taken.Add(s.T); got.Add(s); used[a.Lead] = have + 1;
                        }
            }
            return got;
        }
        List<Track> Lay(IEnumerable<Song> list, string mix) => Space(list.OrderBy(s => Noise(s.Key, day, mix + "/order")).ThenBy(s => s.Key, StringComparer.Ordinal).Select(s => (s.T, s.Lead)).ToList(), (a, b) => artists.TryGetValue(a, out var x) && artists.TryGetValue(b, out var y) ? Goes(x, y) : 0);
        static bool Wide(IReadOnlyCollection<Song> l, int least) => l.Count >= least && l.Select(s => s.Lead).Distinct().Take(3).Count() >= 3;
        var outp = new List<ForYouMix>();

        if (byTaste.Count > 0)
        {
            // Daily mixes: each from an artist played a lot, no two of them alike while there is a choice
            // (and from one of whom enough is known to say who goes with them, or "similar" would be a guess)
            var starts = new List<Artist>(); var company = byTaste.Take(12).ToDictionary(a => a, a => artists.Values.Count(b => b != a && Goes(a, b) >= 0.25) >= 6);
            foreach (var (alike, sure) in new[] { (0.35, true), (0.65, true), (0.35, false), (0.65, false), (double.MaxValue, false) })
                foreach (var a in byTaste.Take(12)) if (starts.Count < 3 && (!sure || company[a]) && !starts.Contains(a) && starts.All(x => Math.Max(Goes(x, a), Goes(a, x)) < alike)) starts.Add(a);
            starts = [.. starts.OrderByDescending(a => a.Score).ThenBy(a => a.Lead, StringComparer.Ordinal)];
            var inDaily = new HashSet<Song>();
            for (var i = 0; i < starts.Count; i++)
            {
                var start = starts[i]; var mix = "daily" + i;
                var near = artists.Values.Where(a => a != start).Select(a => (A: a, Near: Goes(start, a)))
                    .Select(x => (x.A, Rank: (x.Near >= 0.25 ? 1 : 0) + x.Near * (0.7 + 0.3 * x.A.Taste) + 0.35 * x.A.Taste + 0.15 * Noise(x.A.Lead, day, mix)))
                    .OrderByDescending(x => x.Rank).ThenBy(x => x.A.Lead, StringComparer.Ordinal).Take(Length).Select(x => x.A).ToList();
                var list = Fill(near.Prepend(start), mix, Length, s => !inDaily.Contains(s), a => a == start ? PerLead : PerArtist, core: a => a == start || Goes(start, a) >= 0.25, lead: start);
                if (!Wide(list, i == 0 ? 5 : 12)) continue;   // (a small library makes one Daily Mix, not two scraps after it)
                inDaily.UnionWith(list);
                outp.Add(new(mix, $"Daily Mix {outp.Count + 1}", $"{start.Name} and similar", Lay(list, mix)));
            }

            // the rest of the library by how near it is to what this person plays
            var tops = byTaste.Take(8).ToList();
            var likely = artists.Values.Select(a => (A: a, Rank: Math.Max(a.Taste, tops.Max(t => t == a ? 0 : Goes(t, a) * t.Taste)))).ToDictionary(x => x.A, x => x.Rank);
            IEnumerable<Artist> Likely(string mix, double luck) => artists.Values.OrderByDescending(a => likely[a] + luck * Noise(a.Lead, day, mix)).ThenBy(a => a.Lead, StringComparer.Ordinal);
            // Suggested: near what they play, not heard lately; not in a Daily Mix either, unless the library is so small that they hold nearly all of it
            var suggested = Fill(Likely("suggested", 0.3), "suggested", Length, s => !s.Recent && !inDaily.Contains(s), _ => PerArtist);
            if (!Wide(suggested, 12)) suggested = Fill(Likely("suggested", 0.3), "suggested", Length, s => !s.Recent, _ => PerArtist);
            if (Wide(suggested, 5)) outp.Add(new("suggested", "Suggested for You", "Based on what you play", Lay(suggested, "suggested")));
            // On Repeat says what was played most, so nothing is held back for its artist
            var repeat = order.Where(s => s.Plays >= 2).OrderByDescending(s => s.Plays).ThenBy(s => s.Key, StringComparer.Ordinal).Select(s => s.T).Where(new SongVersions().Add).Take(25).ToList();
            if (repeat.Count >= 3) outp.Add(new("repeat", "On Repeat", "Your most played", repeat));
            var old = Fill(Likely("rediscover", 0.5), "rediscover", 25, s => !s.Recent && (s.Fav || s.Plays >= 2), _ => PerLead, s => Math.Min(2, s.Known) * 0.3);
            if (old.Count >= 3) outp.Add(new("rediscover", "Rediscover", "Liked songs you haven't heard lately", Lay(old, "rediscover")));
            var unplayed = Fill(Likely("discover", 0.8), "discover", Length, s => s.IsNew, _ => PerArtist, _ => 0);
            if (unplayed.Count >= 5) outp.Add(new("discover", "Discover", "Songs you haven't played yet", Lay(unplayed, "discover")));
        }
        else
        {
            var unplayed = Fill(artists.Values.OrderBy(a => Noise(a.Lead, day, "discover")), "discover", Length, s => s.IsNew, _ => PerArtist, _ => 0);
            if (unplayed.Count >= 5) outp.Add(new("discover", "Discover", "Songs you haven't played yet", Lay(unplayed, "discover")));
        }

        // genre and decade mixes: what they play of it first, wide over its artists
        void Of(string id, string title, List<Song> all, int least)
        {
            if (!Wide(all, least)) return;
            var from = all.GroupBy(s => s.Lead).Where(g => artists.ContainsKey(g.Key)).Select(g => artists[g.Key]).OrderByDescending(a => 0.6 * a.Taste + Noise(a.Lead, day, id)).ThenBy(a => a.Lead, StringComparer.Ordinal);
            var mine = all.ToHashSet(); var list = Fill(from, id, LongLength, mine.Contains, _ => PerArtist);
            if (Wide(list, least)) outp.Add(new(id, title, $"{list.Count} songs", Lay(list, id)));
        }
        // which ones: those this person plays, and with nothing played the biggest. A plain name ("Rock") takes its whole scene, once
        double Theirs(IEnumerable<Song> l) => l.Sum(s => s.Known + 0.02);
        var scenes = new HashSet<string>(StringComparer.Ordinal); var genres = 0;
        foreach (var (tag, all) in order.Where(s => s.T.Genre.Trim().Length > 0).GroupBy(s => s.T.Genre.Trim().ToLowerInvariant())
            .Select(g => (Tag: g.Key, All: GenreFamily.Whole(g.Key) is { } w ? order.Where(s => GenreFamily.Of(s.T.Genre).Contains(w)).ToList() : g.ToList(), Own: g.Count()))
            .OrderByDescending(g => Theirs(g.All)).ThenByDescending(g => g.Own).ThenBy(g => g.Tag, StringComparer.Ordinal).Select(g => (g.Tag, g.All)))
        {
            if (genres == 4) break;
            if (GenreFamily.Whole(tag) is { } whole && !scenes.Add(whole)) continue;
            genres++; var name = order.First(s => s.T.Genre.Trim().ToLowerInvariant() == tag).T.Genre.Trim(); Of("genre:" + tag, char.ToUpperInvariant(name[0]) + name[1..] + " Mix", all, 6);
        }
        // (a classical piece has the year of its recording, which says nothing about its decade)
        foreach (var d in order.Where(s => s.T.Year is >= 1950 and <= 2100 && !GenreFamily.Of(s.T.Genre).Contains("classical")).GroupBy(s => s.T.Year / 10 * 10).OrderByDescending(Theirs).ThenByDescending(g => g.Count()).ThenBy(g => g.Key).Take(3))
            Of("decade:" + d.Key, $"{d.Key}s", d.ToList(), 8);
        return outp;
    }

    /// <summary>The same songs in the same order, but never one artist twice running while another can go between, and of the next
    /// few the one that goes best with the song before it, so a mix flows instead of jumping about.</summary>
    internal static List<Track> Space(List<(Track T, string A)> left, Func<string, string, double>? goes = null)
    {
        var res = new List<Track>(left.Count); var last = "\n"; var per = left.GroupBy(x => x.A).ToDictionary(g => g.Key, g => g.Count());
        while (left.Count > 0)
        {
            // an artist with more than half of what is left goes now, or their songs would end up side by side at the end
            var i = left.FindIndex(x => x.A != last && per[x.A] * 2 > left.Count); if (i < 0) i = left.FindIndex(x => x.A != last); if (i < 0) i = 0;
            else if (goes is not null && res.Count > 0 && per[left[i].A] * 2 <= left.Count)
            {
                var best = goes(last, left[i].A);
                for (int k = i + 1, seen = 1; k < left.Count && seen < Ahead; k++) if (left[k].A != last) { seen++; var g = goes(last, left[k].A); if (g > best + 1e-9) { best = g; i = k; } }
            }
            last = left[i].A; per[last]--; res.Add(left[i].T); left.RemoveAt(i);
        }
        return res;
    }

    sealed record Kept(long Day, Library Lib, int Events, int Never, int Starts, List<ForYouMix> Mixes);
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<UserSession, Kept> kept = new();

    /// <summary>A signed-in person's mixes for today, from what they had listened to when the day began, so a mix does not change under them while they
    /// play it (on someone's first day: from what there is). Worked out once a day, and again when the library or the songs never to pick change.</summary>
    /// <param name="vibe">How a song feels, where known.</param>
    /// <param name="related">The songs a song's listeners also play, as far as already looked up (it must answer at once).</param>
    public static List<ForYouMix> For(UserSession s, Library lib, DateTime utc, IReadOnlyList<ListenEvent>? events = null, Func<Track, Vibe?>? vibe = null, Func<Track, IReadOnlyList<CatalogSong>>? related = null)
    {
        var day = Day(utc); var began = day * 86_400_000L; var never = NeverPick.Of(events);
        var before = events?.Where(e => e.At < began).ToList(); var early = before is null || !before.Any(e => e.Kind == ListenKind.Play);
        var told = early ? events : before; var count = early ? events?.Count ?? 0 : before!.Count;
        if (kept.TryGetValue(s, out var k) && k.Day == day && ReferenceEquals(k.Lib, lib) && k.Events == count && k.Never == never.Count && (!early || k.Starts == s.History.Count)) return k.Mixes;
        var made = Make(s, lib, utc, told, never, vibe, related);
        kept.AddOrUpdate(s, new(day, lib, count, never.Count, s.History.Count, made));
        return made;
    }

    static List<ForYouMix> Make(UserSession s, Library lib, DateTime utc, IReadOnlyList<ListenEvent>? events, IReadOnlySet<string> never, Func<Track, Vibe?>? vibe, Func<Track, IReadOnlyList<CatalogSong>>? related)
    {
        var recents = new List<string>(); var plays = new Dictionary<string, int>(StringComparer.Ordinal); var seen = new HashSet<string>(StringComparer.Ordinal);
        void Heard(string path, string title, string artist)
        {
            if ((lib.ByPath(path) ?? lib.Find(title, artist)) is not { } t) return;
            plays[t.Path] = plays.GetValueOrDefault(t.Path) + 1; if (seen.Add(t.Path)) recents.Add(t.Path);
        }
        // the listening log holds every play of every device, and knows a skip; the history only the last starts here
        var log = events?.Where(e => e.Kind == ListenKind.Play && !ListenClass.IsSkip(e)).OrderByDescending(e => e.At).ToList();
        if (log is { Count: > 0 }) foreach (var e in log) Heard(e.Path, e.Title, e.Artist); else foreach (var h in s.History) Heard(h.Path, h.Title, h.Artist);
        // what only other Jellyfin apps played counts too, on a curve (years of it must not drown what is played now)
        foreach (var p in s.PlayStats) if (p.Plays > 0 && lib.ByJellyfinId(p.Id) is { } t && !plays.ContainsKey(t.Path)) plays[t.Path] = 1 + (int)Math.Log2(p.Plays);
        var favs = s.Resolve(s.Favorites).Select(t => t.Path).Distinct().ToList();
        var taste = HomeBuilder.Taste(lib, s.History, s.Favorites, s.Playlists, utc, s.PlayStats, null, events);
        var songs = never.Count == 0 ? lib.Songs : lib.Songs.Where(t => !never.Contains(Matching.MatchKey(t))).ToList();
        return Build(songs, plays, favs, recents, Day(utc), new(taste.ArtistsTogether, related, vibe, NewShare.Of(events)));
    }

    /// <summary>One mix by its id, for its page.</summary>
    public static ForYouMix? Find(UserSession s, Library lib, string id, DateTime utc, IReadOnlyList<ListenEvent>? events = null, Func<Track, Vibe?>? vibe = null, Func<Track, IReadOnlyList<CatalogSong>>? related = null) =>
        For(s, lib, utc, events, vibe, related).FirstOrDefault(m => m.Id == id);

}
