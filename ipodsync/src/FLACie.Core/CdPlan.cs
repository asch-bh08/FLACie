using System.Globalization;
using System.Text;

namespace FLACie.Core;

/// <summary>
/// Songs on audio CDs a car can play (4e6, 23 Dec). A disc of 80 minutes holds 79:57 and at most 99 songs; every song is followed by the two seconds of
/// silence the format was made with, so the length here is what a burning program counts. Which files go on it and how: <see cref="Cue"/> and the server's
/// CdEndpoints (44.1 kHz, 16 bit, stereo WAV: the only thing an old car stereo reads for sure).
/// </summary>
public static class CdPlan
{
    /// <summary>What fits on an 80 minute disc, with a little left: some burners stop at the edge.</summary>
    public const long DiscMs = 79 * 60_000 + 30_000;
    public const long GapMs = 2_000;
    public const int MaxSongs = 99;
    /// <summary>Longer than this is a mix or a side of a record: it would take a fifth of the disc.</summary>
    public const long LongestMs = 12 * 60_000;

    public sealed record Disc(IReadOnlyList<Track> Songs)
    {
        /// <summary>As a burning program counts it: every song and the gap before it.</summary>
        public long Ms => Songs.Sum(t => t.DurationMs + GapMs);
    }

    static bool Fits(long ms, int songs, Track t, long disc) => songs < MaxSongs && ms + t.DurationMs + GapMs <= disc;

    /// <summary>A playlist in its own order over as many discs as it takes; a song without a length, or longer than a whole disc, is left out.</summary>
    public static List<Disc> Split(IEnumerable<Track> songs, long discMs = DiscMs)
    {
        var discs = new List<Disc>(); var now = new List<Track>(); long ms = 0;
        foreach (var t in songs)
        {
            if (t.DurationMs <= 0 || t.DurationMs + GapMs > discMs) continue;
            if (!Fits(ms, now.Count, t, discMs)) { discs.Add(new(now)); now = []; ms = 0; }
            now.Add(t); ms += t.DurationMs + GapMs;
        }
        if (now.Count > 0) discs.Add(new(now));
        return discs;
    }

    /// <summary>The songs of some years somebody likes most, best first: liked ones first, then by how much they are listened to; each song once (an
    /// album and a best-of often hold the same one), nothing without a year or length, no remakes named live, karaoke or remix.</summary>
    /// <param name="score">How much it is listened to (<see cref="PlayCounts.Scores"/>), 0 when never.</param>
    /// <param name="year">When the song first came out; the file's own year when that is all there is.</param>
    public static List<Track> Favourites(IEnumerable<Track> songs, Func<Track, bool> liked, Func<Track, double> score, Func<Track, int> year, int from, int to) =>
        [.. songs.Where(t => t.DurationMs is > 60_000 and <= LongestMs && year(t) >= from && year(t) <= to && !Remixes.IsRemix(t.Title) && !Other(t.Title))
            .Select(t => (Song: t, Liked: liked(t), Score: score(t)))
            .Where(x => x.Liked || x.Score > 0)
            .OrderByDescending(x => x.Liked).ThenByDescending(x => x.Score).ThenBy(x => x.Song.Title, StringComparer.OrdinalIgnoreCase)
            .DistinctBy(x => Matching.MatchKey(x.Song)).Select(x => x.Song)];

    static bool Other(string title) => System.Text.RegularExpressions.Regex.IsMatch(title, @"\b(live|karaoke|instrumental|demo)\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// <summary>Fills [discs] discs from the best down: at most [perArtist] of one artist on a disc, and what is left at the end of a disc goes to the best
    /// song that still fits, so little stays empty. On each disc the songs are then spread so no artist comes twice in a row.</summary>
    public static List<Disc> Fill(IReadOnlyList<Track> best, int discs, int perArtist = 3, long discMs = DiscMs)
    {
        var made = new List<Disc>(); var left = best.Where(t => t.DurationMs > 0).ToList();
        for (var d = 0; d < discs && left.Count > 0; d++)
        {
            var on = new List<Track>(); long ms = 0; var by = new Dictionary<string, int>();
            foreach (var t in left)
            {
                var who = Matching.PrimaryArtist(t.Artist);
                if (by.GetValueOrDefault(who) >= perArtist || !Fits(ms, on.Count, t, discMs)) continue;
                on.Add(t); ms += t.DurationMs + GapMs; by[who] = by.GetValueOrDefault(who) + 1;
            }
            if (on.Count == 0) break;
            var taken = on.ToHashSet(); left.RemoveAll(taken.Contains);
            made.Add(new(Spread(on)));
        }
        return made;
    }

    /// <summary>The same songs, no artist twice in a row while that can be helped, the best near the front.</summary>
    public static List<Track> Spread(IReadOnlyList<Track> songs)
    {
        var left = songs.ToList(); var o = new List<Track>(); string? last = null;
        while (left.Count > 0)
        {
            // an artist with more than half of what is left has to go now, or two of theirs meet at the end
            var most = left.GroupBy(t => Matching.PrimaryArtist(t.Artist)).MaxBy(g => g.Count())!;
            var next = most.Count() * 2 > left.Count && most.Key != last ? most.First() : left.FirstOrDefault(t => Matching.PrimaryArtist(t.Artist) != last) ?? left[0];
            o.Add(next); left.Remove(next); last = Matching.PrimaryArtist(next.Artist);
        }
        return o;
    }

    /// <summary>"80s and 90s favourites", "2000s favourites", "1985 to 1992 favourites", or just "Favourites" for all years.</summary>
    public static string YearsName(int from, int to)
    {
        if (from <= 1900 && to >= 2100) return "Favourites";
        if (from % 10 != 0 || to % 10 != 9 || to - from > 29) return from == to ? $"{from} favourites" : $"{from} to {to} favourites";
        var tens = Enumerable.Range(0, (to - from + 1) / 10).Select(i => from + i * 10).Select(y => y is >= 1930 and < 2000 ? $"{y % 100}s" : $"{y}s").ToList();
        return (tens.Count == 1 ? tens[0] : string.Join(", ", tens.SkipLast(1)) + " and " + tens[^1]) + " favourites";
    }

    /// <summary>The song's file on the disc's list: "07 Artist - Title.wav".</summary>
    public static string FileName(int no, Track t) => $"{no:00} {FileNames.Clean($"{t.Artist} - {t.Title}")}.wav";

    /// <summary>What a car's display can show: CD-Text is plain letters, so é becomes e and a curly quote a straight one.</summary>
    public static string Plain(string s)
    {
        var o = new StringBuilder();
        foreach (var c in s.Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
            o.Append(c switch
            {
                '’' or '‘' or '“' or '”' or '"' => "'", '–' or '—' => "-", '…' => "...", 'ß' => "ss", 'ø' => "o", 'Ø' => "O", 'æ' => "ae", 'Æ' => "Ae", 'ł' => "l", 'Ł' => "L",
                _ => c is >= ' ' and < (char)127 ? c.ToString() : "",
            });
        }
        return o.ToString().Trim();
    }

    /// <summary>The disc as a cue sheet: a burning program that opens it (ImgBurn, CDBurnerXP, Burn on a Mac) has every song in its place, the gaps and the
    /// names for the car's display (CD-Text).</summary>
    public static string Cue(string title, Disc disc)
    {
        var o = new StringBuilder().Append("PERFORMER \"Various Artists\"\r\nTITLE \"").Append(Plain(title)).Append("\"\r\n");
        for (var i = 0; i < disc.Songs.Count; i++)
        {
            var t = disc.Songs[i];
            o.Append($"FILE \"{FileName(i + 1, t)}\" WAVE\r\n  TRACK {i + 1:00} AUDIO\r\n    TITLE \"{Plain(t.Title)}\"\r\n    PERFORMER \"{Plain(t.Artist)}\"\r\n");
            if (i > 0) o.Append("    PREGAP 00:02:00\r\n");   // (the first song's two seconds are written by the burner itself)
            o.Append("    INDEX 01 00:00:00\r\n");
        }
        return o.ToString();
    }

    /// <summary>How to burn it so a car plays it: the file beside the songs. The choices that matter are the ones that go wrong: a data disc of files, an RW disc,
    /// the fastest speed.</summary>
    public static string HowTo(string cueName, Disc disc) => string.Join("\r\n",
    [
        $"{disc.Songs.Count} songs, {disc.Ms / 60_000}:{disc.Ms / 1000 % 60:00} minutes: one 80 minute disc.", "",
        "The disc: a CD-R (700 MB, 80 min). Not CD-RW and not a DVD: many car players do not read them.", "",
        "1. Unpack this zip to a folder.",
        $"2. Windows: ImgBurn (free), \"Write image file to disc\", choose \"{cueName}\". The songs, their order and the names on the display are in it.",
        "   Mac: Burn (free), the Audio tab, drag the songs in, tick CD-Text.",
        "3. Speed: 16x, or the slowest there is up to that. Fast discs skip in a car.",
        "4. Another program? Make an AUDIO CD (not a data CD), Disc-at-Once, 2 seconds between songs, and finalize or close the disc.", "",
        "The songs are already as an audio CD needs them (44.1 kHz, 16 bit, stereo) and as loud as each other: leave Normalize off.", "",
    ]);
}
