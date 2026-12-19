using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>The three kinds of station, by the names the owner gave them (17 Dec, 2b8): a live radio station is FLACie's own, at the same second for everyone;
/// a radio station is an endless mix made for anything (GTA 6 Radio); DAB radio is the real ones (KISS, Radio 1).</summary>
public enum StationKind { Live, Mix, Dab }

/// <summary>A station asked for. [Kind] null: "play X radio", which may be any of them. [What]: the station's name, or when it is to be made, the songs for it
/// ("" when not said); [Name]: what the new one is to be called.</summary>
public sealed record StationSaid(bool Make, StationKind? Kind, string What, string? Name = null, bool Remove = false);

/// <summary>Reads what was said for a station (no model): "create a live radio station with my liked songs", "play the GTA 6 radio station", "play KISS on DAB".</summary>
public static partial class StationAsks
{
    [GeneratedRegex(@"^(?:make|create|start|build|set up)(?: me| us)?(?: a| an| my| another| new| live)+(?: (?<pre>.+?))??(?: radio)? station(?<rest>(?: (?:called|named|name it|call it|with|of|from|for|using|playing|that plays|out of|around|based on|full of|made of|made up of|filled with) .+)?)$")] private static partial Regex MakeRx();
    [GeneratedRegex(@" (?:called|named|name it|call it) (?<n>.+?)(?= (?:with|of|from|for|using|playing|that plays|out of|around|based on|full of|made of|made up of|filled with) |$)")] private static partial Regex CalledRx();
    [GeneratedRegex(@" (?:with|of|from|for|using|playing|that plays|out of|around|based on|full of|made of|made up of|filled with) (?<w>.+?)(?: (?:on|in) it)?(?= (?:called|named|name it|call it) |$)")] private static partial Regex SongsRx();
    [GeneratedRegex(@"^(?:play|put on|tune in to|tune in|tune into|tune to|join|listen to|go to|switch to|turn on|start|open|give me)(?: me)? (?:(?:the|my|a|that) )?(?<b>.+)$")] private static partial Regex PlayRx();
    [GeneratedRegex(@"^(?:dab (?:radio )?(?:station )?(?:called )?(?<w>.+)|(?<w>.+?) (?:on |from )?(?:the )?dab(?: radio)?(?: station)?)$")] private static partial Regex DabRx();
    [GeneratedRegex(@"^(?:live (?:radio )?station (?:called )?(?<w>.+)|(?<w>.+?) live (?:radio )?station)$")] private static partial Regex LiveRx();
    [GeneratedRegex(@"^(?:radio station (?:called )?(?<w>.+)|(?<w>.+?) radio station)$")] private static partial Regex MixRx();
    [GeneratedRegex(@"^(?:(?<w>.+?) radio|(?<w>radio (?:\d+|one|two|three|four|five|six|x)(?: xtra| extra| dance)?)|(?<w>.+ fm))$")] private static partial Regex AnyRx();
    [GeneratedRegex(@"^(?:delete|remove|get rid of|take down) (?:(?:my|the) )?(?:(?:live )?(?:radio )?station (?:called )?(?<w>.+)|(?<w>.+?) (?:live )?(?:radio )?station)$")] private static partial Regex GoneRx();

    public static StationSaid? Read(string? text)
    {
        var plain = Regex.Replace(Regex.Replace((text ?? "").Replace("’", "'").Replace("'", ""), @"[^\p{L}\p{N}&\- ]+", " "), @"\s+", " ").Trim();
        plain = Regex.Replace(plain, @"^(?:(?:hey|ok|okay|yo|hi) )?(?:dj )?(?:(?:please|can you|could you|will you|i want you to|id like you to) )*", "", RegexOptions.IgnoreCase);
        plain = Regex.Replace(plain, @"(?: please| for me| now| thanks| thank you)+$", "", RegexOptions.IgnoreCase).Trim();
        var s = plain.ToLowerInvariant();
        // the phone's voice search ("Hey Google, ... on FLACie") puts "play" in front of whatever was said, so "create a live radio station ..." came as
        // a song called that (found 19 Dec, 2b6): a "play" before a making word is dropped
        s = Regex.Replace(s, @"^play (?=(?:make|create|start|build|set up) )", "");
        if (s.Length is 0 or > 200) return null;
        if (MakeRx().Match(s) is { Success: true } m)
        {
            var head = m.Groups["rest"].Success ? s[..m.Groups["rest"].Index] : s;
            var rest = m.Groups["rest"].Value; var pre = Regex.Replace(m.Groups["pre"].Value, @"\b(?:live|radio|new)\b", "").Trim();
            var called = CalledRx().Match(rest);
            // the name as it was said, capitals and all
            var name = called.Success ? plain.Substring(m.Groups["rest"].Index + called.Groups["n"].Index, called.Groups["n"].Length) : null;
            // "name it whatever you think's good": the DJ names it (owner, 17 Dec, 2c4)
            if (name is not null && Regex.IsMatch(name, @"^(?:whatever|something|anything|what you|what ever|yourself|you choose|you pick|you decide)\b", RegexOptions.IgnoreCase)) name = null;
            var what = SongsRx().Match(rest) is { Success: true } w ? w.Groups["w"].Value : pre;
            return new(true, Regex.IsMatch(head, @"\blive\b") ? StationKind.Live : StationKind.Mix, Regex.Replace(what, @"^(?:just|only|all|all of) ", "").Trim(), name);
        }
        if (GoneRx().Match(s) is { Success: true } g && !s.Contains(" from ")) return new(false, StationKind.Live, g.Groups["w"].Value.Trim(), Remove: true);
        if (PlayRx().Match(s) is not { Success: true } p) return null;
        var body = p.Groups["b"].Value.Trim();
        foreach (var (rx, kind) in new (Regex, StationKind?)[] { (DabRx(), StationKind.Dab), (LiveRx(), StationKind.Live), (MixRx(), StationKind.Mix), (AnyRx(), null) })
            if (rx.Match(body) is { Success: true } b && b.Groups["w"].Value.Trim() is { Length: > 0 } what)
                return Regex.Match(what, @"^(?:with|of|from|for|playing) (.+)$") is { Success: true } of && kind is StationKind.Live or StationKind.Mix && !s.StartsWith("join") && Regex.IsMatch(what, @"^(?:with|of|from|for|playing) ")
                    ? new(true, kind, Regex.Replace(what, @"^(?:with|of|from|for|playing) ", "")) : new(false, kind, what);
        return null;
    }

    /// <summary>A station's name for comparing: no "radio", "FM", "UK", "the", "live" or "station", so "KISS FM UK" is "kiss".</summary>
    public static string Core(string name) => string.Join(' ', SearchRank.Words(name).Where(w => w is not ("radio" or "fm" or "uk" or "the" or "live" or "station" or "dab")));

    /// <summary>The station meant by [said]: the very name first, then (when [loose]) one that starts with it, then one with all its words. Earlier in the list wins.</summary>
    public static T? Best<T>(string said, IReadOnlyList<T> list, Func<T, string> name, bool loose) where T : class
    {
        static string Full(string x) => string.Join(' ', SearchRank.Words(x));
        var (full, core) = (Full(said), Core(said));
        if (full.Length == 0) return null;
        if (list.FirstOrDefault(x => Full(name(x)) == full) is { } same) return same;
        if (list.FirstOrDefault(x => Full(name(x)) == "bbc " + full) is { } bbc) return bbc;
        if (core.Length == 0) return null;
        // ("radio 1" is not just any station with a 1 in its name)
        if (!core.All(char.IsDigit) && list.FirstOrDefault(x => Core(name(x)) == core) is { } near) return near;
        if (!loose) return null;
        return list.FirstOrDefault(x => Full(name(x)).StartsWith(full + " ", StringComparison.Ordinal)) ?? list.FirstOrDefault(x => Core(name(x)).StartsWith(core + " ", StringComparison.Ordinal))
            ?? list.FirstOrDefault(x => core.Split(' ').All(Core(name(x)).Split(' ').Contains));
    }
}
