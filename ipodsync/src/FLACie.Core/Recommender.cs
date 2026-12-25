namespace FLACie.Core;

/// <summary>A song as Jellyfin counts it for one user: how many times it was played (in any Jellyfin app, not only FLACie), when last, and whether it is a favourite there.</summary>
public sealed record JfPlay(string Id, int Plays, long LastMs, bool Favourite);

/// <summary>
/// What this account likes, learned from what it does: every play in FLACie (newer plays count more: the weight halves every 30 days), every play
/// Jellyfin has counted for this user in any app (so years of listening count from the first day, halving every 120 days but never below a quarter),
/// every favourite, every heart, skip, finish and thumbs-down, and the playlists this person plays from (a playlist on the account that they never
/// play from does not count for them). The signals are spread over the song's artist, genre, decade and album, so a song never
/// played can still score well because it sounds like what is played. [hits] are the best-known songs of the artists played most (from a public
/// catalog); a library song that is one of them scores for it. Nothing leaves the server except the artist names looked up in that catalog.
/// </summary>
public sealed class TasteProfile
{
    readonly Dictionary<string, double> artist = new(), genre = new(), decade = new(), album = new();
    readonly Dictionary<string, double> songs = new();
    readonly Dictionary<string, long> lastPlayed = new();
    readonly IReadOnlySet<string> hits;
    readonly Dictionary<string, double> skips = new(), lessArtist = new();
    readonly HashSet<string> favKeys = new();
    /// <summary>Two skips this close together are browsing, not a "no" (queue 0y).</summary>
    public const long RushMs = 15_000;
    readonly Dictionary<string, int> finishes = new();
    // what is being played now (owner, 12 Dec, queue 0y): plays of the last 60 days, a finish 1 and any other real play a half, halving every 14 days
    readonly Dictionary<string, double> heat = new(), artistHeat = new();
    const double HeatDays = 14, HeatWindowDays = 60;
    readonly HashSet<string> hearted = new(), thumbedDown = new();
    readonly Dictionary<string, List<string>> playedLists = new();
    // what this person plays together: songs (and artists) heard within three songs of each other in one sitting, fading as the plays age
    // (only where each song and artist was played is kept up front; a row of ties is worked out the first time it is asked for, so a big log costs nothing extra)
    List<(long At, string Key, string Artist)> sittings = [];
    readonly Dictionary<string, List<int>> songAt = new(), artistAt = new();
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, Dictionary<string, double>> withSong = new(), withArtist = new();
    double artistMax = 1, genreMax = 1, decadeMax = 1, albumMax = 1, songMax = 1;

    public bool Empty => songs.Count == 0;

    public TasteProfile(Library lib, IReadOnlyList<PlayedEntry> history, IReadOnlyList<PlaylistEntry> favourites, IReadOnlyList<Playlist> playlists, DateTime utcNow,
        IReadOnlyList<JfPlay>? jellyfin = null, IReadOnlySet<string>? hits = null, IReadOnlyList<ListenEvent>? events = null)
    {
        this.hits = hits ?? new HashSet<string>();
        var now = new DateTimeOffset(utcNow).ToUnixTimeMilliseconds();
        foreach (var h in history)
        {
            if (lib.Resolve(h.Path, h.Title, h.Artist) is not { } t) continue;
            var days = Math.Max(0, (now - h.At) / 86_400_000.0);
            Add(t, 2.0 * Math.Pow(0.5, days / 30));
            var k = Matching.MatchKey(t); lastPlayed[k] = Math.Max(lastPlayed.GetValueOrDefault(k), h.At);
            Warm(t, k, 0.5, days);
        }
        foreach (var f in favourites) if (lib.Resolve(f.Path, f.Title, f.Artist) is { } t) favKeys.Add(Matching.MatchKey(t));
        // skips that are browsing, not a "no" (owner, 12 Dec, queue 0y): a skip with another skip within RushMs either side is someone hunting
        // for a song, so it never marks that song down
        var skipAt = (events ?? []).Where(e => ListenClass.IsSkip(e) && !e.Id.StartsWith("day:", StringComparison.Ordinal) && !e.Id.StartsWith("seed:", StringComparison.Ordinal)).OrderBy(e => e.At).ToList();
        var rush = new HashSet<string>();
        for (var i = 0; i < skipAt.Count; i++)
            if ((i > 0 && skipAt[i].At - skipAt[i - 1].At <= RushMs) || (i + 1 < skipAt.Count && skipAt[i + 1].At - skipAt[i].At <= RushMs)) rush.Add(skipAt[i].Id);
        // what the person did in FLACie, oldest first so a heart taken back is taken back
        var fromList = new Dictionary<string, double>();
        var sitting = new List<(long At, string Key, string Artist)>();
        var told = new Dictionary<string, int>(); var takenBack = new HashSet<string>();
        var brought = PlayCounts.ImportWeight(events ?? []);   // (another service's plays give way to the real ones, 1r1)
        foreach (var e in (events ?? []).OrderBy(e => e.At))
        {
            var worth = e.Kind == ListenKind.Play && PlayCounts.Imported(e) ? brought : 1;
            var fade = Math.Pow(0.5, Math.Max(0, (now - e.At) / 86_400_000.0) / 30) * worth;
            if (e.Kind == ListenKind.Play && e.Context is { Length: > 0 } c) fromList[c] = fromList.GetValueOrDefault(c) + fade;
            if (e.Kind == ListenKind.LessLikeThis) { Bump(lessArtist, Matching.PrimaryArtist(e.Artist), 0.5 * fade); continue; }
            if (lib.Resolve(e.Path, e.Title, e.Artist) is not { } t)
            {
                // a song only online (from a related list) can be thumbed down too, and must stay gone
                if (e.Kind == ListenKind.ThumbDown) thumbedDown.Add(Matching.MatchKey(e.Title, e.Artist));
                continue;
            }
            var k = Matching.MatchKey(t);
            switch (e.Kind)
            {
                case ListenKind.Play:
                    // a folded day is a total of old plays, not one play, and a seeded play only says the song was started (its length is a guess):
                    // neither is ever a skip or a finish, so each weighs what an old history play did
                    var day = e.Id.StartsWith("day:", StringComparison.Ordinal) || e.Id.StartsWith("seed:", StringComparison.Ordinal);
                    var skip = !day && ListenClass.IsSkip(e); var finish = !day && ListenClass.IsFinish(e);
                    Add(t, (finish ? 3.0 : skip ? 0.3 : 2.0) * fade);
                    if (skip && !rush.Contains(e.Id)) Bump(skips, k, 0.25 * fade);
                    if (finish && now - e.At < 90L * 86_400_000) finishes[k] = finishes.GetValueOrDefault(k) + 1;
                    // a skip, rushed or not, is never "playing it a lot"
                    if (!skip) Warm(t, k, (finish ? 1 : 0.5) * worth, Math.Max(0, (now - e.At) / 86_400_000.0));
                    lastPlayed[k] = Math.Max(lastPlayed.GetValueOrDefault(k), e.At);
                    if (!skip && !e.Id.StartsWith("day:", StringComparison.Ordinal)) sitting.Add((e.At, k, Matching.PrimaryArtist(t.Artist)));
                    if (jellyfin is { Count: > 0 } && ToldJellyfin(e)) told[k] = told.GetValueOrDefault(k) + (e.Id.StartsWith("day:", StringComparison.Ordinal) && t.DurationMs > 0 ? Math.Max(1, (int)Math.Round(e.Length * 1000 / t.DurationMs)) : 1);
                    break;
                case ListenKind.Heart: if (hearted.Add(k)) Add(t, 3); takenBack.Remove(k); thumbedDown.Remove(k); break;   // (hearted after a "never": wanted again)
                case ListenKind.Unheart: hearted.Remove(k); takenBack.Add(k); break;
                case ListenKind.ThumbDown: thumbedDown.Add(k); break;
            }
        }
        // a favourite the log was never told about (hearted on a device or in a way that did not say so) is a heart too; one the log saw taken back is not
        foreach (var f in favourites)
            if (lib.Resolve(f.Path, f.Title, f.Artist) is { } t && Matching.MatchKey(t) is var fk && !hearted.Contains(fk) && !takenBack.Contains(fk))
            {
                Add(t, 3);
                if (events is not null) hearted.Add(fk);
            }
        // a playlist counts for this person by how much they play from it (the family's playlists sit on one account, each counts for whoever plays it)
        foreach (var p in playlists)
        {
            var w = 0.7 * Math.Min(2, fromList.GetValueOrDefault(p.Id));
            if (w <= 0) continue;
            foreach (var e in p.Entries)
            {
                if (lib.Resolve(e.Path, e.Title, e.Artist) is not { } t) continue;
                Add(t, w);
                var k = Matching.MatchKey(t);
                if (!playedLists.TryGetValue(k, out var ids)) playedLists[k] = ids = [];
                if (!ids.Contains(p.Id)) ids.Add(p.Id);
            }
        }
        // Jellyfin's own count for this user: the whole listening history, from every app. FLACie tells Jellyfin about each song it starts, a skipped one
        // too, so the plays the log already holds are taken off first (3w8): ten skips are not ten plays
        foreach (var p in jellyfin ?? [])
        {
            if (lib.ByJellyfinId(p.Id) is not { } t) continue;
            var days = p.LastMs > 0 ? Math.Max(0, (now - p.LastMs) / 86_400_000.0) : 365;
            var others = Math.Max(0, p.Plays - told.GetValueOrDefault(Matching.MatchKey(t)));
            var w = Math.Log(1 + others) * 1.3 * Math.Max(0.25, Math.Pow(0.5, days / 120)) + (p.Favourite ? 2 : 0);
            if (w > 0) Add(t, w);
            if (p.LastMs > 0) { var k = Matching.MatchKey(t); lastPlayed[k] = Math.Max(lastPlayed.GetValueOrDefault(k), p.LastMs); }
        }
        artistMax = Max(artist); genreMax = Max(genre); decadeMax = Max(decade); albumMax = Max(album); songMax = Max(songs);
        // the old play history counts only when there is no listening log yet (the log holds the same plays, better)
        if (events is null || events.Count == 0)
            foreach (var h in history.OrderBy(h => h.At))
                if (lib.Resolve(h.Path, h.Title, h.Artist) is { } t) sitting.Add((h.At, Matching.MatchKey(t), Matching.PrimaryArtist(t.Artist)));
        Together(sitting, now);
    }

    /// <summary>
    /// Plays (oldest first) cut into sittings (a gap of 30 minutes starts a new one), and each song tied to the three after it: the nearer, the more
    /// (owner, 25 Nov: the engine should know what this person plays after Heads Will Roll). A skip ties nothing; the tie fades as the plays age (halving every 60 days).
    /// </summary>
    void Together(List<(long At, string Key, string Artist)> plays, long now)
    {
        sittings = plays; nowMs = now;
        for (var i = 0; i < plays.Count; i++)
        {
            if (!songAt.TryGetValue(plays[i].Key, out var s)) songAt[plays[i].Key] = s = [];
            s.Add(i);
            if (!artistAt.TryGetValue(plays[i].Artist, out var a)) artistAt[plays[i].Artist] = a = [];
            a.Add(i);
        }
    }
    long nowMs;

    /// <summary>What was played within three songs of each play of [key] in the same sitting, by [of] (the song or the artist).</summary>
    Dictionary<string, double> Row(string key, Dictionary<string, List<int>> at, Func<(long At, string Key, string Artist), string> of)
    {
        var row = new Dictionary<string, double>(StringComparer.Ordinal);
        if (!at.TryGetValue(key, out var places)) return row;
        var p = sittings;
        foreach (var i in places)
        {
            var fade = Math.Pow(0.5, Math.Max(0, (nowMs - p[i].At) / 86_400_000.0) / 60);
            // after it (full weight), and before it (a little less: what led up to it)
            for (var j = i + 1; j < p.Count && j <= i + 3 && p[j].At - p[j - 1].At <= 30 * 60_000L; j++) Bump(row, of(p[j]), fade / (j - i));
            for (var j = i - 1; j >= 0 && j >= i - 3 && p[j + 1].At - p[j].At <= 30 * 60_000L; j--) Bump(row, of(p[j]), 0.6 * fade / (i - j));
        }
        row.Remove(key);
        return row;
    }

    /// <summary>0..1: how much this person plays song [b] near song [a] (by their match keys); 1 from about two sittings together.</summary>
    public double PlayedTogether(Track a, Track b) => PlayedTogether(Matching.MatchKey(a), Matching.MatchKey(b));
    internal double PlayedTogether(string a, string b) => songAt.Count == 0 ? 0 : Math.Min(1, withSong.GetOrAdd(a, k => Row(k, songAt, x => x.Key)).GetValueOrDefault(b) / 1.5);
    /// <summary>0..1: how much this person plays artist [b] near artist [a] (lead artists as <see cref="Matching.PrimaryArtist"/> spells them).</summary>
    internal double ArtistsTogether(string a, string b) => artistAt.Count == 0 ? 0 : Math.Min(1, withArtist.GetOrAdd(a, k => Row(k, artistAt, x => x.Artist)).GetValueOrDefault(b) / 3);

    /// <summary>Jellyfin counted this play as well: everything played in the web player, the phone and the car. Not Alexa's plays, not another service's
    /// imported history, and not the seed (an old play that is only known to have started).</summary>
    static bool ToldJellyfin(ListenEvent e) => e.Surface is not ("alexa" or "import") && !e.Id.StartsWith("seed:", StringComparison.Ordinal) && e.Context?.StartsWith("import:", StringComparison.Ordinal) != true;

    void Warm(Track t, string key, double w, double days)
    {
        if (days > HeatWindowDays) return;
        var x = w * Math.Pow(0.5, days / HeatDays);
        Bump(heat, key, x); Bump(artistHeat, Matching.PrimaryArtist(t.Artist), x);
    }

    /// <summary>0..1: how much this song is being played lately: finished again and again in the last weeks is near 1 (three finishes this week
    /// about 0.6), a month ago counts a quarter, two months ago nothing. Skips never count. (owner, 12 Dec, queue 0y)</summary>
    public double Heat(Track t) => Heat(Matching.MatchKey(t));
    internal double Heat(string key) => 1 - Math.Exp(-heat.GetValueOrDefault(key) / 2.5);
    /// <summary>0..1: the same for the song's lead artist, slower to fill (an artist lately played a lot lifts their other songs a little).</summary>
    internal double ArtistHeat(string lead) => 1 - Math.Exp(-artistHeat.GetValueOrDefault(lead) / 6);

    static double Max(Dictionary<string, double> d) => d.Count == 0 ? 1 : Math.Max(1, d.Values.Max());
    // a library has few decades and genres, so their names are made once rather than for every song each time
    static readonly System.Collections.Concurrent.ConcurrentDictionary<int, string> decNames = new();
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> genNames = new();
    static string Dec(Track t) => t.Year >= 1900 ? decNames.GetOrAdd(t.Year / 10 * 10, d => d.ToString()) : "";
    // the album key is remembered per song, and ends in "|" when the album name has nothing left once cleaned (working that out each time was slow)
    static bool HasAlbum(Track t) => !t.AlbumKey.EndsWith('|');
    // (looked up first: Count takes every lock of the table, and was asked for each song of the library, half the time of a recommendation; 4i2, 24 Dec)
    static string Gen(Track t) => t.Genre.Length == 0 ? "" : genNames.TryGetValue(t.Genre, out var g) ? g : genNames.Count < 10_000 ? genNames.GetOrAdd(t.Genre, x => x.Trim().ToLowerInvariant()) : t.Genre.Trim().ToLowerInvariant();

    void Add(Track t, double w)
    {
        Bump(songs, Matching.MatchKey(t), w);
        Bump(artist, Matching.PrimaryArtist(t.Artist), w);
        if (Gen(t).Length > 0) Bump(genre, Gen(t), w);
        if (Dec(t).Length > 0) Bump(decade, Dec(t), w);
        if (HasAlbum(t)) Bump(album, t.AlbumKey, w);
    }
    static void Bump(Dictionary<string, double> d, string k, double w) { if (k.Length > 0) d[k] = d.GetValueOrDefault(k) + w; }

    /// <summary>How much this account has played, saved or listed this exact song (0 = never).</summary>
    public double Known(Track t) => Known(Matching.MatchKey(t));
    // the overloads taking a song's match key (and lead artist) are for the engine, which asks all of them of every song in the library
    internal double Known(string key) => songs.GetValueOrDefault(key);
    public double Artist(Track t) => artist.GetValueOrDefault(Matching.PrimaryArtist(t.Artist));

    /// <summary>0..1, how much this song is loved: its own plays, on a curve (the tenth play counts less than the second).</summary>
    public double Love(Track t) => Love(Matching.MatchKey(t));
    internal double Love(string key) => Math.Log(1 + Known(key)) / Math.Log(1 + songMax);
    /// <summary>0..1, how much this artist is played compared with the most played.</summary>
    public double ArtistFit(Track t) => artist.GetValueOrDefault(Matching.PrimaryArtist(t.Artist)) / artistMax;
    /// <summary>0..1, how much songs of this song's album are played (the other songs of an album you play).</summary>
    public double AlbumFit(Track t) => HasAlbum(t) ? album.GetValueOrDefault(t.AlbumKey) / albumMax : 0;
    public double GenreFit(Track t) => Gen(t).Length > 0 ? genre.GetValueOrDefault(Gen(t)) / genreMax : 0;
    /// <summary>0..1, how much the person has said no to this song: thumbs-down is 1; each recent skip adds a quarter (fading over 30 days); "less like this" marks the lead artist.</summary>
    public double Penalty(Track t) => Penalty(Matching.MatchKey(t), Matching.PrimaryArtist(t.Artist));
    internal double Penalty(string key, string lead) => thumbedDown.Contains(key) ? 1
        : Math.Min(1, (hearted.Contains(key) || favKeys.Contains(key) ? 0 : skips.GetValueOrDefault(key)) + lessArtist.GetValueOrDefault(lead));   // skipping a favourite is not a "no" (0y)
    /// <summary>The person gave this song a thumbs-down.</summary>
    public bool Disliked(Track t) => Disliked(Matching.MatchKey(t));
    internal bool Disliked(string key) => thumbedDown.Contains(key);
    /// <summary>Hearted, or heard to the end three times or more in the last 90 days.</summary>
    public bool Likes(Track t) => Likes(Matching.MatchKey(t));
    internal bool Likes(string key) => hearted.Contains(key) || finishes.GetValueOrDefault(key) >= 3;

    /// <summary>Both songs are on a playlist this person plays from (a playlist on the account they never play from does not count).</summary>
    public bool SharesPlayedPlaylist(Track a, Track b) =>
        playedLists.TryGetValue(Matching.MatchKey(a), out var x) && playedLists.TryGetValue(Matching.MatchKey(b), out var y) && x.Any(y.Contains);

    /// <summary>The song is one of the best known of an artist this account plays a lot.</summary>
    public bool IsHit(Track t) => IsHit(Matching.MatchKey(t));
    internal bool IsHit(string key) => hits.Contains(key);

    /// <summary>0..1: how well the song fits the taste, from its artist, genre, decade and album (unplayed songs can score too).</summary>
    public double Fit(Track t) => Fit(t, Matching.PrimaryArtist(t.Artist));
    internal double Fit(Track t, string lead)
    {
        // each worked out once: this runs for every song in the library
        var dec = Dec(t); var gen = Gen(t);
        var d = dec.Length > 0 ? decade.GetValueOrDefault(dec) / decadeMax : 0;
        var g = gen.Length > 0 ? genre.GetValueOrDefault(gen) / genreMax : 0;
        return artist.GetValueOrDefault(lead) / artistMax * 0.45 + g * 0.30 + d * 0.10 + AlbumFit(t) * 0.15;
    }

    /// <summary>The lead artists played most, with their names as they appear in the library (to look their best-known songs up).</summary>
    public List<string> TopArtists(Library lib, int n)
    {
        // (no "Various Artists" or "Unknown Artist" circle: owner, 11 Dec)
        var names = lib.Songs.GroupBy(t => Matching.PrimaryArtist(t.Artist)).Where(g => g.Key.Length > 0 && !DjText.NoName(g.Key) && artist.GetValueOrDefault(g.Key) > 0)
            .OrderByDescending(g => artist[g.Key]).Take(n).Select(g => g.First().Artist).ToList();
        return names;
    }

    /// <summary>True when the song was played in the last [hours] hours (so it is not suggested again straight away).</summary>
    public bool PlayedWithin(Track t, DateTime utcNow, double hours) => PlayedWithin(Matching.MatchKey(t), new DateTimeOffset(utcNow).ToUnixTimeMilliseconds(), hours);
    internal bool PlayedWithin(string key, long nowMs, double hours) => lastPlayed.TryGetValue(key, out var at) && nowMs - at < hours * 3_600_000;
}

/// <summary>
/// The recommendation algorithm behind Quick picks and the "recommended" rows. Each song in the library gets a score:
///   + how much the song itself is loved (plays here and in Jellyfin, favourites, playlists)          weight 2.2
///   + how much its artist is played                                                                   weight 1.2
///   + how much its album is played (so the other songs of albums you play come up)                    weight 0.9
///   + its genre                                                                                        weight 0.35
///   + being one of the best-known songs of an artist you play (more for artists you play most)        up to 1.4
///   - a song played in the last six hours is left out, in the last day it is held back
///   + a small random part seeded by the time slot, so the list changes every hour but is steady within it.
/// A song you have never played only counts when it is tied to something you play (its artist, its album or one of that artist's hits): a song
/// that only shares a genre is no longer enough. The row is then built from two kinds, about three in five songs you already love and two in five
/// that are new to you but related, mixed in turn, so it feels like your own music with a few good finds. With no history yet it falls back to
/// recent additions and a shuffle.
/// </summary>
public static class Recommender
{
    public static List<Track> Recommend(Library lib, TasteProfile taste, DateTime utcNow, int take = 20, long seed = 0, int perArtist = 2, IEnumerable<string>? exclude = null)
    {
        var skip = exclude?.ToHashSet() ?? [];
        var rnd = new Random((int)((seed + HomeBuilder.Slot(utcNow)) % int.MaxValue));
        var now = new DateTimeOffset(utcNow).ToUnixTimeMilliseconds();
        var loved = new List<(Track T, double S)>(); var fresh = new List<(Track T, double S)>(); var other = new List<(Track T, double S)>();
        foreach (var t in lib.Songs)
        {
            if (t.DurationMs is > 0 and < 40_000) continue;
            var key = Matching.MatchKey(t);
            if (skip.Contains(key) || taste.PlayedWithin(t, utcNow, 6)) continue;
            var known = taste.Known(t);
            var a = taste.ArtistFit(t); var al = taste.AlbumFit(t); var hit = taste.IsHit(t);
            double s = taste.Love(t) * 2.2 + a * 1.2 + al * 0.9 + taste.GenreFit(t) * 0.35
                + (hit ? 0.6 + 0.8 * a : 0)
                + (t.AddedMs > 0 && now - t.AddedMs < 14L * 86_400_000 ? 0.15 : 0)
                + rnd.NextDouble() * 0.25
                - (taste.PlayedWithin(t, utcNow, 24) ? 0.6 : 0);
            if (known > 0) loved.Add((t, s));
            else if (a > 0.12 || al > 0.12 || hit) fresh.Add((t, s));
            else other.Add((t, s));
        }
        var res = new List<Track>(); var per = new Dictionary<string, int>(); var used = new HashSet<string>();
        List<Track> Take(List<(Track T, double S)> src, int n, int cap)
        {
            var got = new List<Track>();
            foreach (var x in src.OrderByDescending(x => x.S))
            {
                var ar = Matching.PrimaryArtist(x.T.Artist);
                if (per.GetValueOrDefault(ar) >= cap || used.Contains(Matching.MatchKey(x.T))) continue;
                used.Add(Matching.MatchKey(x.T));
                per[ar] = per.GetValueOrDefault(ar) + 1; got.Add(x.T);
                if (got.Count >= n) break;
            }
            return got;
        }
        if (loved.Count + fresh.Count == 0)
        {
            // no taste yet: recent additions, then a shuffle
            var any = lib.Songs.Where(t => !(t.DurationMs is > 0 and < 40_000) && !skip.Contains(Matching.MatchKey(t)))
                .OrderByDescending(t => t.AddedMs > 0 && now - t.AddedMs < 14L * 86_400_000 ? 1 : 0).ThenBy(_ => rnd.Next()).Select(t => (t, rnd.NextDouble())).ToList();
            return Take(any, take, perArtist);
        }
        var wantLoved = (int)Math.Round(take * 0.6);
        // songs you love: two of one artist at most; new ones may bring an artist to three (their best-known songs are what you want from artists you play)
        var a1 = Take(loved, wantLoved, perArtist); var b1 = Take(fresh, take - a1.Count, perArtist + 1);
        // short of songs (a small history or library): more of what you love, then more new ones with a looser limit, and only then songs that merely share a taste
        if (a1.Count + b1.Count < take) a1.AddRange(Take(loved, take - a1.Count - b1.Count, perArtist + 2));
        if (a1.Count + b1.Count < take) b1.AddRange(Take(fresh, take - a1.Count - b1.Count, perArtist + 2));
        if (a1.Count + b1.Count < take) b1.AddRange(Take(other, take - a1.Count - b1.Count, perArtist + 1));
        if (a1.Count + b1.Count < take) b1.AddRange(Take(other, take - a1.Count - b1.Count, 99));   // a library with only a few artists: no limit left
        // mix them in turn: two you love, one new, and so on
        int i = 0, j = 0;
        while (res.Count < take && (i < a1.Count || j < b1.Count))
        {
            for (var k = 0; k < 2 && i < a1.Count && res.Count < take; k++) res.Add(a1[i++]);
            if (j < b1.Count && res.Count < take) res.Add(b1[j++]);
            else if (i >= a1.Count && j < b1.Count) res.Add(b1[j++]);
        }
        return res;
    }
}
