using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>One suggestion: a library song (<see cref="Track"/>) or a song not in the library yet (<see cref="New"/>), never both.</summary>
public sealed record Pick(Track? Track, CatalogSong? New, double Score, string Why);

/// <summary>[NewShare] is the part of the picks that are new to the person (not in the library, or never played); [Explicit] false leaves explicit songs out.</summary>
public sealed record EngineOptions(int Take = 10, bool Explicit = true, double NewShare = 0.5, long Seed = 0, double RecentHours = 4, EngineWeights? Weights = null);

/// <summary>How much each part of a song's score counts (see Engine). The defaults are the ones the real-listening replay (tools/receval) chose.
/// [Heat] is what the person plays lately, so on Home a month of the same songs shows first (owner, 12 Dec, queue 0y); [Stand] how far playing its artist
/// and genre stands in for liking the song itself.</summary>
public sealed record EngineWeights(double Fit = 0.35, double Love = 0.3, double Together = 0.9, double Scene = 0.1, double Era = 0.1, double Heat = 0.5, double Stand = 1);

/// <summary>
/// What plays next, and what fills Home. Each candidate gets
///   0.35 x fit (how close it feels to the last three songs, by vibe; its genre's scene and artist only stand in when there is no vibe to go on)
/// + 0.30 x taste (how much this person loves the song or plays its artist; a best-known song of a played artist a little more); in a queue 0.50 x how
///   much they play the song itself, its artist not counting (see QueueWeights)
/// + 0.90 x together (fans of the song playing also play it, or this person plays it near those songs themselves; raised from 0.25 on 9 Dec: replaying
///   the owner's own listening, the song really played next was in the top ten 41 times in 400 against 19, and 86 in 800 against 67 with no new-song share)
/// + 0.10 x scene (the same genre tag, or a tag of the same scene: Indie Rock and Dance-Punk) + 0.10 x era (released near the songs playing)
/// - 0.60 x penalty (skips, "…") - a little for a song heard in the last day.
/// + heat (finished again and again lately, halving every 14 days): 0.50 x on Home with a tenth of that for its artist's heat, 0.30 x in a queue.
/// A song must feel close enough (fit 0.6 or more): a liked song may then cross genres (The Prodigy into David Guetta), but a song never heard also
/// needs a tie to what is playing (its artist, a related artist, its scene, or this person playing it with those songs), so a stranger only comes in
/// through something familiar. Then the rails: never a thumbs-down, never an explicit song when explicit is off, never a song heard in the last four
/// hours, never the artist that just played, never another version of a song already in the session, and no remix, live take or other recording unless
/// the session is mostly those (owner, 25 Nov: "…"). Only when that
/// leaves nothing do the rails give way, the four-hour rule first, the artist rule second. The picks are half songs the person knows and half new ones,
/// taken in turn, and spread: songs never heard by one artist at most two in any ten and never back to back (owner, 25 Nov: Heads Will Roll, then a run
/// of Yeah Yeah Yeahs); songs the person loves, or by an artist they play a lot, that fit may come more often (owner, 26 Nov: "…"), but never more than three in a row or four in any ten.
/// </summary>
public static partial class Engine
{
    const double Gate = 0.6;
    /// <summary>The score's weights when the ask gives none.</summary>
    public static readonly EngineWeights Weights = new();
    /// <summary>The same for a queue (something playing). Replaying how the owner's plays ended (16 Dec, queue 1r1: 1206 plays, 259 of them Autoplay's own
    /// picks): having played the song itself told a finish from a skip best, and playing its artist or genre a lot told nothing, or the opposite, because
    /// Autoplay then reached for songs of those artists the person had never wanted. So only the song's own plays count as liking it, and for more.</summary>
    public static readonly EngineWeights QueueWeights = new(Love: 0.5, Heat: 0.3, Stand: 0);
    /// <summary>The soft costs of an artist again (see Blend; no hard caps since 5 Dec): per song by them already picked, and for coming right after
    /// them; an earned song (one the person loves or plays a lot that fits) pays only <see cref="EarnedShare"/> of each. Scores run about 0 to 1.</summary>
    public const double Repeat = 0.08, BackToBack = 0.12, EarnedShare = 0.15, ShareLift = 0.04;
    const double EarnedFit = 0.7;
    internal static bool IsEarned(WhyParts w) => w.Liked || (w.ArtistPlayed && w.Fit >= EarnedFit);
    static readonly Regex ExplicitTag = new(@"[(\[]\s*explicit\s*[)\]]", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    // Why is worked out only for the songs picked: building it for every song in a big library took most of the time
    // (the reason's parts are kept as numbers: a closure for every song in the library cost more than the rest of the scoring)
    internal sealed record Cand(Track? Track, CatalogSong? New, string Artist, double Score, WhyParts Why, bool Fresh, bool Recent, bool SameArtist, bool Tied = true);
    internal readonly record struct WhyParts(string Artist, double Fit, double Love, bool Liked, bool ArtistPlayed, double Together);

    /// <summary>Another recording of a song: a remix, a live take, an acoustic or instrumental one, another vocal (a radio edit or a remaster is the song itself).</summary>
    public static bool IsOtherVersion(string title) => Matching.Recording(title).Length > 0 || RemixMatch.Remix(title) is not null;
    /// <summary>The same for a library song, worked out once per song.</summary>
    public static bool IsOtherVersion(Track t) => versions.GetValue(t, x => IsOtherVersion(x.Title) ? Yes : No) == Yes;
    static readonly object Yes = new(), No = new();
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<Track, object> versions = new();

    /// <summary>Half the session or more is remixes and other recordings: a remix queue, which carries on with them.</summary>
    public static bool IsRemixQueue(IReadOnlyList<Track> session) => session.Count > 0 && session.Count(IsOtherVersion) * 2 >= session.Count;

    /// <summary>A take of its own (live, acoustic, a demo) rather than a mix: a queue of club mixes goes on with mixes, not with a ballad sung live (4j7, 25 Dec).</summary>
    static bool IsTake(string title) => Take().IsMatch(Matching.Recording(title));
    [GeneratedRegex(@"\b(?:live|acoustic|unplugged|demo|karaoke|instrumental|a ?cappella|acapella|reprise)\b")] private static partial Regex Take();

    public static List<Pick> Next(Library lib, TasteProfile taste, Func<Track, Vibe?> vibe, IReadOnlyList<Track> session, IReadOnlyList<CatalogSong> related,
        DateTime utcNow, EngineOptions o)
    {
        var seed = session.Count > 0 ? session[^1] : null;
        var w = o.Weights ?? (seed is null ? Weights : QueueWeights);
        var last = session.TakeLast(3).ToList();
        var lastKeys = last.Select(Matching.MatchKey).ToList();
        var lastArtists = last.Select(t => Matching.PrimaryArtist(t.Artist)).Where(a => a.Length > 0).Distinct().ToList();
        var mood = Mean(last.Select(vibe).OfType<Vibe>().ToList());
        var inSession = session.Select(Matching.MatchKey).ToHashSet();
        // any version of a song in the session is that song (owner, 12 Nov: "Dreamer", then its other vocal)
        // (by its title alone since 25 Dec, 4j7: a remix under the remixer's name, or one written without brackets, came right after the song)
        var sessionSongs = session.Select(Matching.TuneKey).ToHashSet();
        var remixes = IsRemixQueue(session);
        var kinds = remixes ? session.Where(IsOtherVersion).Select(t => IsTake(t.Title)).ToHashSet() : [];
        var artists = session.Select(t => Matching.PrimaryArtist(t.Artist)).Where(a => a.Length > 0).ToHashSet();
        var genres = last.Select(t => t.Genre.Trim()).Where(g => g.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var years = last.Select(t => t.Year).Where(y => y >= 1900).ToList();
        var year = years.Count > 0 ? years.Average() : 0;
        var prevArtist = seed is null ? "" : Matching.PrimaryArtist(seed.Artist);
        var relatedSongs = related.Select(s => Matching.MatchKey(s.Title, s.Artist)).ToHashSet();
        var relatedArtists = related.Select(s => Matching.PrimaryArtist(s.Artist)).ToHashSet();
        var rnd = new Random((int)(o.Seed % int.MaxValue));
        var nowMs = new DateTimeOffset(utcNow).ToUnixTimeMilliseconds();
        // a library has few genres and artists: each is worked out once per ask
        var scenes = new Dictionary<string, double>(StringComparer.Ordinal); var coArtists = new Dictionary<string, double>(StringComparer.Ordinal);
        double Scene(string g)
        {
            if (scenes.TryGetValue(g, out var have)) return have;
            var best = 0.0; foreach (var x in genres) best = Math.Max(best, GenreFamily.Near(x, g));
            return scenes[g] = best;
        }
        double Era(int y) => year <= 0 || y < 1900 ? 0 : Math.Max(0, 1 - Math.Abs(y - year) / 12);
        double CoArtist(string a)
        {
            if (coArtists.TryGetValue(a, out var have)) return have;
            var best = 0.0; foreach (var x in lastArtists) if (x != a) best = Math.Max(best, taste.ArtistsTogether(x, a));
            return coArtists[a] = best;
        }

        var cands = new List<Cand>(lib.Songs.Count);
        foreach (var (t, key, _, artist) in lib.Keyed)   // (the keys come with the songs: asking for them one by one was a third of this)
        {
            if (inSession.Contains(key) || taste.Disliked(key)) continue;
            if (!o.Explicit && IsExplicit(t.Title, t.Album)) continue;
            // (Home's picks, with nothing playing, keep every version: the rule is about a queue)
            var version = seed is not null && IsOtherVersion(t);
            if (version && (!remixes || !kinds.Contains(IsTake(t.Title)))) continue;
            if (sessionSongs.Count > 0 && sessionSongs.Contains(Matching.TuneKey(t))) continue;
            var scene = seed is null ? 0 : Scene(t.Genre);
            var coSong = 0.0; foreach (var k in lastKeys) coSong = Math.Max(coSong, taste.PlayedTogether(k, key));
            var coArtist = seed is null ? 0 : CoArtist(artist);
            var link = artists.Contains(artist) || relatedArtists.Contains(artist) || scene > 0 || coSong > 0 || coArtist >= 0.3;
            // with a vibe on both sides it decides; without one, a song tied to what is playing passes and anything else does not
            var v = vibe(t);
            var tasteFit = taste.Fit(t, artist);
            var fit = seed is null ? tasteFit : mood is not null && v is not null ? 1 - VibeMath.Distance(mood, v) : link ? 0.6 + 0.1 * scene + 0.1 * Math.Max(coSong, coArtist) : 0.3;
            var liked = taste.Likes(key); var heard = taste.Known(key) > 0;
            if (seed is not null && (fit < Gate || (!heard && !liked && !link))) continue;
            // one of the best-known songs of an artist this person plays gets a little more
            var love = (liked ? 1 : Math.Max(taste.Love(key), w.Stand * tasteFit)) + (taste.IsHit(key) ? 0.2 : 0);
            // fans of what is playing play it, this person plays it near those songs, or it sits on a playlist they play from with one of the last three
            var onList = false; foreach (var s in last) if (taste.SharesPlayedPlaylist(s, t)) { onList = true; break; }
            var together = relatedSongs.Contains(key) || onList ? 1
                : Math.Max(coSong, Math.Max(relatedArtists.Contains(artist) ? 0.5 : 0, 0.6 * coArtist));
            // played lately: the song itself, and on Home its artist a little
            var hot = w.Heat * (taste.Heat(key) + (seed is null ? 0.2 * taste.ArtistHeat(artist) : 0));
            var score = w.Fit * fit + w.Love * love + w.Together * together + w.Scene * scene + w.Era * Era(t.Year) + (version ? 0.5 : 0) + hot
                - 0.6 * taste.Penalty(key, artist) - (taste.PlayedWithin(key, nowMs, 24) ? 0.05 : 0) + rnd.NextDouble() * 0.01;
            cands.Add(new(t, null, artist, score, new(t.Artist, fit, love, liked, taste.ArtistFit(t) >= 0.5, together), !heard && !liked,
                o.RecentHours > 0 && taste.PlayedWithin(key, nowMs, o.RecentHours), artist == prevArtist && artist.Length > 0, seed is null || link || together > 0));
        }
        // songs fans of this one play that are not in the library yet: tied to it by being on its list, so no vibe is needed to let them in
        foreach (var s in related)
        {
            if (lib.Find(s.Title, s.Artist) is not null || (!o.Explicit && IsExplicit(s.Title, s.Album))) continue;
            if ((IsOtherVersion(s.Title) && (!remixes || !kinds.Contains(IsTake(s.Title)))) || sessionSongs.Contains(Matching.TuneKey(s.Title))) continue;
            var artist = Matching.PrimaryArtist(s.Artist);
            var stand = new Track("", s.Title, s.Artist, s.Album, s.Artist, 0, 0, 0, 0, null, 0, TrackSource.Cloud);
            if (taste.Disliked(stand)) continue;
            var love = taste.ArtistFit(stand);
            var score = 0.35 * 0.7 + 0.3 * love + 0.25 - 0.6 * taste.Penalty(stand) + rnd.NextDouble() * 0.01;
            cands.Add(new(null, s, artist, score, new(s.Artist, 0.7, love, false, love >= 0.5, 1), true, false, artist == prevArtist && artist.Length > 0));
        }
        // one copy of each song: the best scored (the album copy and a compilation's are one song)
        // (in a queue two versions of one song are never both picked, whoever they are credited to; Home's picks go by title and artist)
        cands = BestFirst(cands).DistinctBy(c => seed is not null ? c.Track is { } q ? Matching.TuneKey(q) : Matching.TuneKey(c.New!.Title)
            : c.Track is { } t ? Matching.SongKey(t) : Matching.SongKey(c.New!.Title, c.New.Artist)).ToList();

        // a song tied to what played (its artist, a related artist or song, its genre, a playlist it is played from) before one that only has a similar
        // vibe and is loved: Voodoo People from search was followed by Party In The USA (owner, 12 Nov). Untied ones come in only when too few are tied
        // (and when every tied one was heard in the last hours: those would come round again while another song fits)
        if (cands.Count(c => c.Tied) >= o.Take && cands.Any(c => c.Tied && !c.Recent && c.Track is not null)) cands = cands.Where(c => c.Tied).ToList();
        // songs heard lately wait while there are others; the artist that just played is no rail any more, only a soft cost in Blend (5 Dec)
        var ok = cands.Where(c => !c.Recent).ToList();
        if (ok.Count == 0) ok = cands;
        return Blend(ok, o, prevArtist, seed);
    }

    /// <summary>
    /// The picks, best first, with no hard caps on an artist (owner, 5 Dec: "…"). Each next pick is
    /// the candidate with the best score after soft costs: another song by an artist already picked costs a little (<see cref="Repeat"/>), right after
    /// that artist a little more (<see cref="BackToBack"/>), and for a song the person loves or plays a lot that fits (earned) both are a fraction of that,
    /// so a run of songs they like stays together and one they don't know yet only wins when it really is the better match. The known / new share
    /// (NewShare) is a gentle lift for the kind that is behind, not a quota. Nothing is ever left out for its artist.
    /// </summary>
    static List<Pick> Blend(List<Cand> cands, EngineOptions o, string prevArtist, Track? seed) =>
        Pick(cands, o.Take, o.NewShare, prevArtist).Select(c => new Pick(c.Track, c.New, c.Score, Why(seed, c.Why.Artist, c.Why.Fit, c.Why.Love, c.Why.Liked, c.Why.ArtistPlayed, c.Why.Together))).ToList();

    /// <summary>The best score first, those with the same score in the order they came (as OrderByDescending, in a fifth of the time: plain numbers are sorted).</summary>
    internal static List<Cand> BestFirst(List<Cand> cands)
    {
        var score = new double[cands.Count]; var at = new int[cands.Count];
        for (var i = 0; i < at.Length; i++) { score[i] = -cands[i].Score; at[i] = i; }
        Array.Sort(score, at);
        for (var i = 0; i < at.Length;)
        {
            var end = i + 1; while (end < at.Length && score[end] == score[i]) end++;
            if (end - i > 1) Array.Sort(at, i, end - i);
            i = end;
        }
        var sorted = new List<Cand>(at.Length); foreach (var i in at) sorted.Add(cands[i]);
        return sorted;
    }

    /// <summary>[cands] best first. The known and the new songs are looked through apart: within one kind the lift is the same for all, so the first one whose
    /// score can't beat the best so far ends the look. Together, a library of songs scored nearly alike was gone through for each of the 60 picks (4i2, 24 Dec).</summary>
    internal static List<Cand> Pick(List<Cand> cands, int take, double newShare, string prevArtist)
    {
        var kinds = new[] { new List<int>(), new List<int>() };   // where the known and the new songs stand in the list
        for (var i = 0; i < cands.Count; i++) kinds[cands[i].Fresh ? 1 : 0].Add(i);
        var from = new int[2]; var left = cands.Count; var freshLeft = kinds[1].Count; var newSoFar = 0;
        var wantNew = (int)Math.Round(take * newShare);
        var res = new List<Cand>(); var taken = new HashSet<int>(); var per = new Dictionary<string, int>();
        while (res.Count < take && left > 0)
        {
            var before = res.Count > 0 ? res[^1].Artist : prevArtist;
            // the known / new split (NewShare) is kept while both kinds have songs left: it is about familiar and new, not about artists
            var newFull = newSoFar >= wantNew && freshLeft < left;
            var knownFull = res.Count - newSoFar >= take - wantNew && freshLeft > 0;
            var newBehind = newSoFar * take < wantNew * Math.Max(1, res.Count);
            var best = -1; var bestScore = double.MinValue;
            for (var kind = 0; kind < 2; kind++)
            {
                if (kind == 1 ? newFull : knownFull) continue;
                var list = kinds[kind];
                var lift = kind == 1 ? (newBehind ? ShareLift : 0) : (!newBehind && res.Count > 0 ? ShareLift : 0);
                while (from[kind] < list.Count && taken.Contains(list[from[kind]])) from[kind]++;
                for (var n = from[kind]; n < list.Count; n++)
                {
                    var i = list[n]; var c = cands[i];
                    if (best >= 0 && (c.Score + lift < bestScore || (c.Score + lift == bestScore && i > best))) break;
                    if (taken.Contains(i)) continue;
                    var earned = IsEarned(c.Why);
                    var same = c.Artist.Length > 0 ? per.GetValueOrDefault(c.Artist) : 0;
                    var adj = c.Score
                        - same * (earned ? Repeat * EarnedShare : Repeat)
                        - (c.Artist.Length > 0 && c.Artist == before ? (earned ? BackToBack * EarnedShare : BackToBack) : 0)
                        + lift;
                    if (adj > bestScore || (adj == bestScore && i < best)) { bestScore = adj; best = i; }
                }
            }
            var pick = cands[best]; taken.Add(best); left--; res.Add(pick); if (pick.Fresh) { freshLeft--; newSoFar++; }
            if (pick.Artist.Length > 0) per[pick.Artist] = per.GetValueOrDefault(pick.Artist) + 1;
        }
        return res;
    }

    // (asked of every song in the library twice: the word itself is looked for first, which costs a tenth of the pattern)
    static bool IsExplicit(string title, string album) => Tagged(title) || Tagged(album);
    static bool Tagged(string s) => s.Contains("explicit", StringComparison.OrdinalIgnoreCase) && ExplicitTag.IsMatch(s);

    static Vibe? Mean(List<Vibe> vs) => vs.Count == 0 ? null : new(vs.Average(v => v.Energy), vs.Average(v => v.Loudness),
        vs.Any(v => v.Bpm > 0) ? vs.Where(v => v.Bpm > 0).Average(v => v.Bpm) : 0, vs.Average(v => v.Dance));

    /// <summary>The strongest part of the score first, then the next one if it counts: "Same energy as Out of Space · you play The Prodigy a lot".</summary>
    static string Why(Track? seed, string artist, double fit, double love, bool liked, bool artistPlayed, double together)
    {
        var parts = new List<(double W, string Text)>
        {
            (0.35 * fit, seed is null ? "Fits what you play" : $"Same energy as {seed.Title}"),
            (0.3 * love, liked ? "you love this one" : artistPlayed ? $"you play {artist} a lot" : "like what you play"),
            (0.25 * together, seed is null ? "goes with what you play" : $"fans of {seed.Artist} play this"),
        };
        var top = parts.Where(p => p.W >= 0.1).OrderByDescending(p => p.W).Take(2).Select(p => p.Text).ToList();
        if (top.Count == 0) return "Fits what you play";
        top[0] = char.ToUpperInvariant(top[0][0]) + top[0][1..];
        return string.Join(" · ", top);
    }
}
