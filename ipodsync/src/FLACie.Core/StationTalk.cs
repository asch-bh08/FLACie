using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// What a live station's presenter says between songs (owner, queue 1v1: "add dj words in there like a real station , but share them and diont make them
/// unles someones lsitieing"). The words follow from the station and the two songs alone, so everyone hears the same line and its clip is made once, ever.
/// </summary>
public static class StationTalk
{
    static readonly string[] Lines =
    [
        "That was {0}. You're on {4}, and this is {2}, by {3}.", "{4}, always on. Here's {3}, with {2}.", "{1} from {0}, and now {3}.",
        "You're listening to {4}. This one is {2}, by {3}.", "{0} there. Staying with you on {4}, here's {3}.", "More from {4} now. {3}, and {2}.",
        "This is {4}. That was {1}. Next up, {3}.", "{4}. No seeking, no waiting, just {3}, with {2}.", "Good to have you on {4}. {3} now, with {2}.", "From {0} to {3}. This is {2}, on {4}.",
    ];

    /// <summary>The first artist credited, as it is written (Matching.PrimaryArtist is for comparing: all small letters).</summary>
    public static string Artist(Track t) => System.Text.RegularExpressions.Regex.Split(t.Artist, @"\s*[,;/]\s+|\s+[\(\[]?(?:feat|ft|featuring)\.?\s", RegexOptions.IgnoreCase)[0].Trim();

    /// <summary>The line over the start of <paramref name="song"/>, or null when the station just plays on (two times in three).</summary>
    public static string? Over(StationDef def, Track before, Track song)
    {
        var seed = StationSongs.Seed(def.Id + "|" + before.JellyfinId + "|" + song.JellyfinId);
        if (seed % 3 != 0 || DjText.NoName(song.Artist) || DjText.NoName(before.Artist)) return null;
        return DjText.Tidy(string.Format(Lines[seed / 3 % Lines.Length], Artist(before), DjText.Title(before.Title), DjText.Title(song.Title), Artist(song), def.Name));
    }
}

/// <summary>Something a listener asked the station's DJ for, read from plain words.</summary>
public sealed record StationWish(bool Skip, string What, Action<LiveStation.StationEditor>? Change, string? Sorry = null);

/// <summary>Reads "skip", "no more Coldplay", "more 80s", "only jazz" and "add Gold Dust by DJ Fresh" (owner, 1v1: ask the DJ to skip, add or remove songs, or change the flow).</summary>
public static partial class StationWords
{
    [GeneratedRegex(@"^(?:please |can you |could you |dj |hey dj )*", RegexOptions.IgnoreCase)] private static partial Regex Manners();
    [GeneratedRegex(@"^(?:skip|next|change)(?: to)?(?: (?:the|this|it|that|a))*(?: (?:next|song|one|track|tune|this|it))*(?: please)?[.!]?$", RegexOptions.IgnoreCase)] private static partial Regex Skipping();
    [GeneratedRegex(@"^(?:no more|no|less|take off|take out|remove|ban|without|stop playing|don'?t play|get rid of)(?: any(?: more)?)? (.+)$", RegexOptions.IgnoreCase)] private static partial Regex Off();
    [GeneratedRegex(@"^(?:play )?(?:only|just|nothing but)(?: play)? (.+)$", RegexOptions.IgnoreCase)] private static partial Regex OnlyThis();
    [GeneratedRegex(@"^(?:(?:play|add|give (?:me|us))(?: (?:some|a bit|a few))? more|more|mostly|switch to|change (?:it|the flow|the music|to)(?: to)?|make it(?: more)?|play some|add some|some)(?: of)? (.+)$", RegexOptions.IgnoreCase)] private static partial Regex MoreOf();
    [GeneratedRegex(@"^(?:add|play|put on|queue(?: up)?)(?: the song)? (.+?)(?: next)?$", RegexOptions.IgnoreCase)] private static partial Regex Add();
    [GeneratedRegex(@"\s*(?:\b(?:please|songs?|music|stuff|tracks?|tunes?|on this station|from the|from)\b)\s*", RegexOptions.IgnoreCase)] private static partial Regex Padding();
    [GeneratedRegex(@"^(?:the )?(?:19|20)?([0-9])0'?s$", RegexOptions.IgnoreCase)] private static partial Regex Decade();

    static readonly string[] DecadeWords = ["noughties", "tens", "twenties", "", "", "fifties", "sixties", "seventies", "eighties", "nineties"];

    public static StationWish? Read(string words, IReadOnlyList<Track> library)
    {
        var s = Manners().Replace(words.Trim().TrimEnd('.', '!', '?'), "").Trim();
        if (s.Length == 0) return null;
        if (Skipping().IsMatch(s)) return new(true, "Skip this song", null);
        if (Off().Match(s) is { Success: true } off && About(off.Groups[1].Value, library) is { } gone)
            return new(false, "No more " + gone.Name, e => e.Remove(gone.Is));
        if (OnlyThis().Match(s) is { Success: true } only && About(only.Groups[1].Value, library) is { } one)
            return Enough(library, one, t => new(false, "Only " + one.Name, e => e.Follow(t)));
        if (MoreOf().Match(s) is { Success: true } more && About(more.Groups[1].Value, library) is { } lots)
            return Enough(library, lots, t => new(false, "More " + lots.Name, e => e.Mix(t)));
        if (Add().Match(s) is { Success: true } add)
        {
            var q = add.Groups[1].Value.Trim();
            if (Song(q, library) is { } t) return new(false, $"Play {t.Title} by {t.Artist}", e => e.AddNext([t]));
            if (About(q, library) is { } kind) return Enough(library, kind, x => new(false, "More " + kind.Name, e => e.Mix(x)));
            return new(false, "", null, $"I can't find {q} in the library, so it can't go on the station.");
        }
        return null;
    }

    static StationWish Enough(IReadOnlyList<Track> lib, (string Name, Func<Track, bool> Is) a, Func<IReadOnlyList<Track>, StationWish> then)
    {
        var t = StationSongs.Songs(new("wish " + a.Name, a.Name, "", 0, a.Is), lib).Take(60).ToList();
        return t.Count == 0 ? new(false, "", null, $"There's no {a.Name} in the library that can go on the station.") : then(t);
    }

    static Track? Song(string q, IReadOnlyList<Track> lib)
    {
        var by = q.LastIndexOf(" by ", StringComparison.OrdinalIgnoreCase);
        var (title, artist) = by > 0 ? (q[..by], Matching.NormTitle(q[(by + 4)..])) : (q, "");
        var n = Matching.NormTitle(title); if (n.Length < 2) return null;
        var hits = lib.Where(t => t.JellyfinId is not null && Matching.NormTitle(t.Title) == n).ToList();
        return artist.Length == 0 ? hits.FirstOrDefault() : hits.FirstOrDefault(t => Matching.NormTitle(t.Artist).Contains(artist));
    }

    /// <summary>A decade, an artist, a kind of music or a song: which songs the words are about.</summary>
    static (string Name, Func<Track, bool> Is)? About(string words, IReadOnlyList<Track> lib)
    {
        var w = Padding().Replace(words, " ").Trim();
        if (w.Length < 2) return null;
        var d = Decade().Match(w); var ten = d.Success ? d.Groups[1].Value[0] - '0' : Array.IndexOf(DecadeWords, w.ToLowerInvariant().Replace("the ", ""));
        if (ten >= 0) { var from = ten <= 2 ? 2000 + ten * 10 : 1900 + ten * 10; return (from + "s", t => t.Year >= from && t.Year < from + 10); }
        var n = Matching.NormTitle(w); if (n.Length < 2) return null;
        if (lib.FirstOrDefault(t => Matching.NormTitle(Matching.PrimaryArtist(t.Artist)) == n) is { } a) return (StationTalk.Artist(a), t => Matching.NormTitle(t.Artist).Contains(n));
        if (lib.Any(t => Matching.NormTitle(t.Genre).Contains(n))) return (w.ToLowerInvariant(), t => Matching.NormTitle(t.Genre).Contains(n));
        if (Song(w, lib) is { } s) return (s.Title, t => Matching.NormTitle(t.Title) == Matching.NormTitle(s.Title));
        return null;
    }
}
