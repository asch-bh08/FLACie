using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>One thing understood without a model: a tool and its arguments, or one of the player's controls as its rules read it.</summary>
public sealed record DjAct(string Tool, Dictionary<string, object?> Args, DjControl? Control = null)
{
    public static DjAct Of(string tool, params (string Name, object? Value)[] args) => new(tool, args.Where(a => a.Value is not null).ToDictionary(a => a.Name, a => a.Value, StringComparer.Ordinal));
    public bool Same(DjAct b) => Tool == b.Tool && Control == b.Control && Args.Count == b.Args.Count && Args.All(a => b.Args.TryGetValue(a.Key, out var v) && Equals(v, a.Value));
}

/// <summary>
/// Loosely said requests read without a model (4q8): noise words, a slip put right in the same breath, several things in one sentence, names as they sound.
/// It is all or nothing: every part has to be understood and every name has to be one of the listener's own, else null and the model (or the older rules) go on.
/// Used unless FLACIE_DJ_TOOLS is "off".
/// </summary>
public sealed class DjReader(IDjAskUser u, DjReader.Names names, Track? cur, IReadOnlyList<Track> upNext, DjScene scene, IReadOnlyList<string> asked)
{
    string? lastAsked => asked.Count > 0 ? asked[^1] : null;
    /// <summary>The last request read again, with what was said before it: what "it" and "more" go back to.</summary>
    IReadOnlyList<DjAct> Before => before ??= asked.Count == 0 ? [] : new DjReader(u, names, cur, upNext, scene, [.. asked.SkipLast(1)]).Read(asked[^1]) ?? [];
    IReadOnlyList<DjAct>? before;

    /// <summary>How names are looked up in the listener's library: the engine's own ways, so a name means the same everywhere.</summary>
    public sealed record Names(Func<string, string?> Artist, Func<string, IReadOnlyList<Track>> Titles, Func<string, Playlist?> Playlist, Func<string, string?> Heard, Func<string, string> Key);

    const string This = @"(?:this|it|that|(?:this|that) (?:song|track|one|tune)|the (?:song|track)(?: playing| thats on)?|whats (?:on|playing))";
    const string Bit = @"(?:(?:just|a|an?other|wee|tiny|little|bit|touch|tad|smidge|lot|loads|way|much|right|some|more|even|slightly|really|fair|good) ?)*";
    const string Put = @"(?:add|ad|put|stick|chuck|bung|pop|throw|whack|sling|save|drop|shove|get)";
    const string PlayWord = @"(?:(?:im |we are |were )?(?:in the mood for|after|gagging for|dying to hear|craving)|(?:i |we )?(?:could (?:murder|go for)|wouldnt mind(?: hearing)?|feel like(?: hearing| listening to)?)|any chance of(?: hearing)?|(?:(?:would|is) it (?:be )?possible|is there any way|would it be ok|be (?:nice|good|lovely)) to (?:hear|have|play|get|put on)|(?:let me|let us) hear|(?:lets )?go with|treat (?:me|us) to|play|plays|played|playing|put on|stick on|bung on|whack on|chuck on|pop on|bang on|throw on|sling on|get on|lets have|lets hear(?: it for)?|give me|give us|gimme|i want to hear|i wanna hear|id like to hear|id love to hear|i want to listen to|i fancy|i could do with|we need|i need|i want|hit me with|start playing|start|spin|listen to|can i have|can we have|can i hear|can we hear|how about|what about)";

    const RegexOptions Opt = RegexOptions.CultureInvariant;
    static Regex Rx(string s) => new("^(?:" + s + ")$", Opt);

    static readonly Regex Lead = new(@"^(?:(?:hey|hi|hiya|ok|okay|right|alright|so|oh|ooh|ah|yeah|yes|yep|well|and|then|now|also|just|please|dj|deejay|flacie|mate|actually|go on|no|nah|hmm|maybe|perhaps|quickly|possibly|kindly|lets|erm|um|uh) |(?:(?:can|could|would|will) you|i (?:want|need) you to|id like you to|(?:would |do )?you mind|mind|any chance (?:you could|of)|you can|you could|do me a favour and|be a (?:star|love|dear) and|(?:youd|you had|you) (?:better|best)|you might want to|(?:remind|tell) me(?= (?:what|who|when|how|which))|i think|i reckon) )+", Opt);
    static readonly Regex Tail = new(@"(?: (?:please|mate|thanks|thank you|cheers|ta|for me|for us|will you|would you|could you|can you|yeah|ok|okay|if you can|if you could|if you dont mind|if you like|if thats (?:ok|okay|alright)|while youre at it|as well|too|then|now|right now|quickly|real quick|dj|bruv|pal|though|actually|i think|or something|or whatever|for a change|instead|to be honest|honestly))+$", Opt);
    static readonly Regex Chatter = Rx(@"(?:(?:yeah|yes|yep|ok|okay|right|alright|oh|ooh|ah|hey|hi|hiya|hello|dj|well|so|no|nah|hmm|sorry|um|uh|er|erm|thanks|thank you|cheers|ta|please|mate|go on|lovely|great|nice|nice one|perfect|brilliant|actually|you know|honestly|to be honest|if you can|if you dont mind|will you|would you|could you|while youre at it|then|lets see|lets think|what was i saying|the whole lot|all of it|dont play (?:it|anything)(?: yet| now| though)?|no need to play it(?: yet| now)?|forget i said that|i dont mind what|anything will do) ?)+");
    static readonly Regex Cut = new(@" (?:, )?(?:and then|then|and also|and|but|after that|while youre at it)(?: ,)? | , ", Opt);
    static readonly Regex Mended = new(@"(?: ,)? (?:(?:no|sorry|nah|wait|oh|actually|hang on) , ){2,}|(?: ,)? (?:no wait|wait no|no no|oh no wait|no sorry|sorry no|or no|no i mean|no i meant|(?:actually|no|or|sorry|wait)(?: ,)? make (?:it|that)|sorry i mean|sorry i meant|i mean|i meant|actually no|no actually|scratch that|make that|or rather|wait)(?: ,)? | , (?:no|sorry|nah|actually)(?: ,)? | (?:no|sorry|nah) , ", Opt);
    static readonly Regex NotThat = new(@"^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)+(?:(?:not (?:that|this|him|her|them)(?: one| song)?) (?:, )?)?(?:i (?:meant|mean|said|wanted)|it was|the one i meant was) (?:, )?(?<x>.+)$|^(?:no|nah|nope) (?:, )?not (?:that|this|him|her|them)(?: one| song)? , (?<x>.+)$", Opt);
    static readonly Regex Again = Rx(@"(?:and )?(?:(?:a )?(?:bit|little|touch|tad|lot|loads) more|(?:some |even )?more|again|once more|one more time|and again|same again|still (?:not enough|too much)|keep going|more than that)");

    /// <summary>The verbs as they are mistyped in a hurry; only ones that are no word of their own.</summary>
    static readonly Dictionary<string, string> Slips = new(StringComparer.Ordinal)
    {
        ["plya"] = "play", ["paly"] = "play", ["pla"] = "play", ["plau"] = "play", ["plasy"] = "play", ["pplay"] = "play", ["puase"] = "pause", ["pasue"] = "pause", ["pausr"] = "pause", ["skp"] = "skip", ["sikp"] = "skip", ["skpi"] = "skip", ["stpo"] = "stop", ["sotp"] = "stop",
        ["shuffel"] = "shuffle", ["shufle"] = "shuffle", ["suffle"] = "shuffle", ["qeue"] = "queue", ["queu"] = "queue", ["volum"] = "volume", ["voulme"] = "volume", ["trun"] = "turn", ["tunr"] = "turn", ["tern"] = "turn", ["playist"] = "playlist", ["playlsit"] = "playlist", ["palylist"] = "playlist",
    };
    static readonly Regex SlipRx = new(@"\b(?:" + string.Join('|', Slips.Keys) + @")\b", Opt);

    /// <summary>The words as the reader goes by them: small letters, no apostrophes, a pause or a full stop as " , ".</summary>
    public static string Clean(string text)
    {
        var s = text.ToLowerInvariant().Replace("’", "'").Replace("'", "").Replace('-', ' ');
        s = SlipRx.Replace(s, m => Slips[m.Value]); s = Regex.Replace(s, @"\bthree quarters of an hour\b", "45 minutes"); s = Regex.Replace(s, @"\bwhile you are at it\b", "while youre at it"); s = Regex.Replace(s, @"\bif you do not mind\b", "if you dont mind");
        s = Regex.Replace(s, @"(?<=\d)\s*(?:%|per ?cent\b)", " percent");
        s = Regex.Replace(s, @"(?<!\d)[.:]|[.:](?!\d)|[,;!?…—–()""]+", " , "); s = Regex.Replace(s, @"[^\p{L}\p{N}&:., ]+", " ");
        s = Regex.Replace(s, @"\b(?:um+|uh+|uhm+|erm+|er|hmm+|you know|i dunno|i dont know)\b(?! (?:huh|oh)\b)", " ");
        s = Regex.Replace(s, @"\bafter (?:the (?:current|present) (?:one|song|track)|(?:the one|whats) (?:thats )?(?:on|playing)(?: now)?)\b", "after this");
        s = Regex.Replace(s, @"\s+", " ").Trim(); s = Regex.Replace(s, @"(?: ?, ?)+", " , ").Trim(' ', ',');
        return s;
    }

    /// <summary>A part was passed over that sounded like a request: said, never hidden.</summary>
    public bool Missed { get; private set; }
    /// <summary>The words of it, when short enough to say back.</summary>
    public string? MissedPart { get; private set; }
    static readonly Regex ThatOn = new(@" , (?:it was |its |its called |it was called |called |that was )?(?<x>[^,]+) , (?:so |and )?(?:(?:can|could) you )?(?:play|put|stick|bung|whack|pop) (?:that|it|that one)(?: on)?(?: please| for me| would you)*$", Opt);
    static readonly Regex Wish = new(@"(?<!\b(?:a|the|my|phone|another) )\b(?:play|put|add|turn|skip|stop|pause|shuffle|queue|make|open|show|save|take|remove|move|set|call|rename|delete|like this|dim|send|ring|order|book|remind)\b", Opt);
    static readonly Regex NotThis = new(@"\b(?:dont|do not|never|not|without|stop|instead of|unless|if|told|said|asked)\b(?: \w+)? (?:play|put|add|turn|skip|stop|pause|shuffle|queue|make|open|save|take|remove|move|playing)\b", Opt);

    /// <summary>For when there is no model to ask, or it gave nothing: a story around the request is passed over ("people are coming at seven, so put the dinner playlist on").</summary>
    public IReadOnlyList<DjAct>? ReadLoosely(string text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 400) return null;
        var s = Regex.Replace(ThatOn.Replace(Clean(text), " , play ${x}"), @" so (?=(?:after|when|once|you|youd|can|could|please|play|put|turn|stop|pause|skip|add|lets|get|stick|bung|whack|chuck|how|what|give|i|we) )", " , "); var cuts = Cut.Matches(s); if (cuts.Count is 0 or > 14 || Mended.IsMatch(s)) return null;
        var starts = cuts.Select(c => c.Index + c.Length).Prepend(0).ToList(); var ends = cuts.Select(c => c.Index).Append(s.Length).ToList();
        var acts = new List<DjAct>(); var passed = false;
        for (var i = 0; i < starts.Count;)
        {
            var next = i + 1;
            for (var j = Math.Min(starts.Count, i + 4) - 1; j >= i; j--)
                if (s[starts[i]..ends[j]].Trim(' ', ',') is { Length: > 0 } part && Part(part) is { } got && got.All(Can))
                {
                    if (passed && Regex.IsMatch(part, @"\b(?:it|its|that|them|those)\b") && got.Any(a => !(a.Tool is "volume" || a.Tool == "sleep" && a.Control is not null || a.Tool == "playback" && a.Args["do"] is "pause" or "resume" || a.Tool is "playlist_add" or "like" && Regex.IsMatch(s[..starts[i]], @"\b(?:heard|love|like|know|remember) this\b")))) return null;
                    acts.AddRange(got); next = j + 1; break;
                }
                else if (j == i && !Chatter.IsMatch(part = s[starts[i]..ends[i]].Trim(' ', ','))) { if (NotThis.IsMatch(part)) return null; passed = true; if (Wish.IsMatch(part) || acts.Count > 0 && Music(part, false) is not null) { MissedPart = Missed ? null : Tail.Replace(Lead.Replace(part, ""), ""); Missed = true; } }
            i = next;
        }
        return acts.Count is > 0 and <= DjToolRun.MostTools ? acts : null;
    }

    /// <summary>Everything asked, in order; null when any part of it is not sure.</summary>
    public IReadOnlyList<DjAct>? Read(string text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 300) return null;
        var s = Clean(text); if (s.Length == 0) return null;
        // "a bit more": the last thing once more, when that was a turn of a knob
        if (Again.IsMatch(Lead.Replace(s, "")) && Before is { Count: > 0 } last)
            return last.Count == 1 && last[0] is { Tool: "volume", Args: var v } && v.ContainsKey("change") || last is [{ Control: { What: "speed" or "eq" or "skip", Arg: [.., '+' or '-'] or ['-' or (>= '0' and <= '9'), ..] } }] ? last : null;
        // "no, not that, i meant …": the last request with the right name in it
        if (NotThat.Match(s) is { Success: true } not) return (lastAsked is { Length: > 0 } ? Mend(Clean(lastAsked), not.Groups["x"].Value) : null) ?? All(not.Groups["x"].Value);
        if (Mended.Matches(s) is { Count: > 0 } slips)
        {
            var at = slips[^1]; var before = s[..at.Index].Trim(' ', ','); var after = s[(at.Index + at.Length)..].Trim(' ', ',');
            for (var i = slips.Count - 2; i >= 0; i--) before = s[..slips[i].Index].Trim(' ', ',');   // only the last wish counts
            if (before.Length > 0 && after.Length > 0) return Mend(before, after);
        }
        // "play some jazz", "no, rock"
        if (Regex.Match(s, @"^(?:no|nah|nope)(?: , | )(?:no , )?(?<x>[^,]+)$") is { Success: true } rather && lastAsked is { Length: > 0 } && Before is [.., { Tool: "play" }] && All(rather.Groups["x"].Value) is null or [{ Tool: "play" }] && Mend(Clean(lastAsked), rather.Groups["x"].Value) is [{ Tool: "play" }] instead) return instead;
        return All(s) ?? Further(s) ?? (Regex.Replace(s, @"\b(\w+(?: \w+)?)(?: ,)?(?: \1\b)+", "$1") is var once && once != s ? All(once) : null);
    }

    /// <summary>"and dreams too", "make it lady gaga": only a name, so it goes on with the last thing asked.</summary>
    IReadOnlyList<DjAct>? Further(string s)
    {
        if (lastAsked is not { Length: > 0 } asked || Before is not [.., var last]) return null;
        var said = s.Replace(" , ", " ");
        if (Regex.Match(Lead.Replace(said, ""), @"^(?:make|change|switch|swap) (?:it|that)(?: to| for)? (?<x>.+?)(?: instead| then)?$") is { Success: true } other) return Mend(Clean(asked), other.Groups["x"].Value);
        if (Regex.Match(said, @"^(?:(?:oh|ok|yeah|yes) )?(?:and|also|plus)(?: then| also)? (?<x>.+?)(?: too| as well| please)*$") is not { Success: true } more) return null;
        var x = more.Groups["x"].Value;
        var act = last.Tool switch
        {
            "play" => Play(x, last.Args.GetValueOrDefault("when") is "next" ? "next" : "last"),
            "playlist_add" => last.Args.GetValueOrDefault("playlist") is string list ? AddTo(x, list) : null,
            _ => null,
        };
        return act is not null && Can(act) ? [act] : null;
    }

    /// <summary>[before] put right by [after]: a whole request of its own takes the place of the last thing asked; only a name or a time goes in where it fits.</summary>
    IReadOnlyList<DjAct>? Mend(string before, string after)
    {
        var was = All(before);
        if (All(after) is { } whole) return was is { Count: > 1 } ? [.. was.Take(was.Count - 1), .. whole] : whole;
        var words = before.Split(' ');
        for (var k = words.Length - 1; k > 0; k--)
            if (All(string.Join(' ', words[..k]) + " " + after) is { } now && (was is null || now.Count == was.Count && now[^1].Tool == was[^1].Tool && !now.Zip(was).All(x => x.First.Same(x.Second)))) return now;
        // the word that was wrong stands in the middle: "stop in ten minutes, make that twenty"
        if (was is { Count: 1 }) for (var k = words.Length - 2; k > 0; k--) for (var j = k + 1; j < words.Length; j++)
            if (All(string.Join(' ', words[..k]) + " " + after + " " + string.Join(' ', words[j..])) is [var one] && one.Tool == was[0].Tool && !one.Same(was[0])) return [one];
        return null;
    }

    /// <summary>A sentence cut into its parts, the longest that make sense first ("the good the bad and the ugly" stays one name).</summary>
    IReadOnlyList<DjAct>? All(string s)
    {
        var cuts = Cut.Matches(s); if (cuts.Count > 11) return null;
        var starts = cuts.Select(c => c.Index + c.Length).Prepend(0).ToList(); var ends = cuts.Select(c => c.Index).Append(s.Length).ToList(); var n = starts.Count;
        var known = new Dictionary<int, List<DjAct>?>();
        List<DjAct>? From(int i)
        {
            if (i == n) return [];
            if (known.TryGetValue(i, out var k)) return k;
            List<DjAct>? got = null;
            for (var j = n - 1; j >= i && got is null; j--)
            {
                var part = s[starts[i]..ends[j]].Trim(' ', ','); if (part.Length == 0) continue;
                var one = Chatter.IsMatch(part) ? [] : Part(part) ?? (i > 0 ? Also(part) : null);
                if (one is not null && From(j + 1) is { } rest) got = one is [{ Tool: "undo" }] && rest is [{ Tool: "undo" }, ..] ? rest : [.. one, .. rest];
            }
            return known[i] = got;
        }
        return From(0) is { Count: > 0 and <= DjToolRun.MostTools } all && Joined(all) is { } joined && joined.All(Can) ? joined : null;
    }

    const string AlsoPlay = "also", AlsoShuffled = "shuffled";
    /// <summary>Only a name, or only "shuffled": it means something after a "play" (<see cref="Joined"/>), and nothing by itself.</summary>
    List<DjAct>? Also(string part)
    {
        var w = Tail.Replace(Lead.Replace(part.Replace(" , ", " ") + " ", "").Trim(), "");
        if (Regex.IsMatch(w, "^(?:shuffled|on shuffle|shuffle it|in any order)$")) return [DjAct.Of(AlsoShuffled)];
        w = Regex.Replace(w, @"(?<=\S) after that$", "");
        return w.Length > 0 && !Regex.IsMatch(w, "^(?:it|that|this|them|those|these)\b") && Music(w, false) is { } m ? [DjAct.Of(AlsoPlay, ("what", m.What), ("by", m.By), ("kind", m.Kind))] : null;
    }

    /// <summary>"Play dreams, then hello": the names said after it follow it in the order they were said. Null when there is nothing for them to follow.</summary>
    static List<DjAct>? Joined(List<DjAct> all)
    {
        var done = new List<DjAct>();
        for (var i = 0; i < all.Count; i++)
        {
            if (all[i].Tool is AlsoPlay or AlsoShuffled) return null;
            var (a, names) = (all[i], new List<DjAct>());
            for (; i + 1 < all.Count && all[i + 1].Tool is AlsoPlay or AlsoShuffled; i++)
            {
                var b = all[i + 1]; if (a.Tool != "play") return null;
                if (b.Tool == AlsoShuffled) a = new(a.Tool, new(a.Args) { ["shuffle"] = true });
                // "play hello, adele": who it is by, not one more
                else if (!("artist".Equals(b.Args["kind"]) && Equals(b.Args["what"], a.Args.GetValueOrDefault("by")))) names.Add(b);
            }
            var next = a.Args.GetValueOrDefault("when") is "next";
            var follow = names.Select(b => new DjAct("play", new(b.Args) { ["when"] = next ? "next" : "last" })).ToList();
            // each "next" goes before the one put there last, so they are put there from the back
            if (next) { follow.Reverse(); done.AddRange(follow); done.Add(a); } else { done.Add(a); done.AddRange(follow); }
        }
        return done;
    }

    bool Can(DjAct a) => a.Control is not null || DjAskEngine.ToolsFor(scene).FirstOrDefault(t => t.Name == a.Tool) is { } t && DjArgs.Read(t, a.Args).Args is not null;

    /// <summary>A name that can be anything (a search, a new playlist, a song to fetch) never runs over a pause or into the next request.</summary>
    static readonly Regex RunsOn = new(@" , | (?:and|then) (?:then )?(?:play|put|add|turn|skip|stop|pause|like|shuffle|queue|make|open|show|save|take|remove|set|move|call|start|dont)\b", Opt);
    static bool FreeText(DjAct a) => a.Tool is "station_make" or "playlist_rename" or "playlist_make" or "song_get" || a.Tool == "open" && a.Args.GetValueOrDefault("page") is "search" || a.Control is { What: "device" or "offline" };

    List<DjAct>? Part(string said) => Parts(said) is { } got && !(got.Any(a => FreeText(a) && RunsOn.IsMatch(a.Tool == "playlist_make" ? a.Args.GetValueOrDefault("name") is string n ? n.ToLowerInvariant() : "" : said))) ? got : null;
    List<DjAct>? Parts(string said)
    {
        var s = said.Replace(" , ", " "); var bare = Lead.Replace(s + " ", "").Trim(); var core = Tail.Replace(bare, "");
        if (Regex.Match(core, @"^(?<x>.+?) (?:but )?not too loud$") is { Success: true } low && Parts(low.Groups["x"].Value) is [{ Tool: "play" }] soft) return [.. soft, DjAct.Of("volume", ("to", 30.0))];
        // "something to keep me going, nothing slow": what it must not be says the same as the mood before it
        if (Regex.Match(core, @"^(?<x>.+?) (?:but |and )?(?:nothing|not) (?:too )?(?:slow|sad|sleepy|boring|dull|depressing|miserable)$") is { Success: true } brisk && Parts(brisk.Groups["x"].Value) is [{ Tool: "play" } glad] && glad.Args.GetValueOrDefault("kind") is "mood" && glad.Args.GetValueOrDefault("what") is "upbeat" or "happy" or "dance" or "running" or "workout") return [glad];
        if (Regex.Match(core, @"^(?<x>.+?)(?<! not| too| so) (?<q>quietly|softly|nice and quiet(?:ly)?|in the background|loudly|really loud|nice and loud|loud)$") is { Success: true } q && One(s) is null && Parts(q.Groups["x"].Value) is [{ Tool: "play" }] on)
            return [.. on, DjAct.Of("volume", ("change", q.Groups["q"].Value.Contains("loud") ? "up" : "down"))];
        if (Regex.Match(core, @"^(?<x>.+?) (?:(?:at|on|with the|with) (?:volume |a volume of )(?:at |on |to )?(?<v>.+)|at (?<v>\S+(?: \S+)? percent))$") is { Success: true } level && One(s) is null && DjControls.Read("volume " + level.Groups["v"].Value) is { What: "volume" } to && Parts(level.Groups["x"].Value) is { Count: > 0 } at)
            return [.. at, new("volume", [], to)];
        foreach (var x in new[] { s, bare, core }.Distinct()) if (x.Length > 0 && One(Regex.Replace(x, @"^(?:put|turn|skipp|add|stopp|paus|play)ing (?=\S)", m => m.Value.Trim() switch { "skipping" => "skip ", "stopping" => "stop ", "pausing" => "pause ", var w => w[..^3] + " " })) is { } a)
                return a is [{ Tool: "more" } m] && "different".Equals(m.Args.GetValueOrDefault("kind")) && Regex.IsMatch(x, @"\b(?:on|play|change)\b") ? [m, DjAct.Of("playback", ("do", "next"))] : a;
        // "add hello and dreams to gym"
        if (Regex.Match(said, "^" + Put + @" (?<x>.+?) (?:in(?: ?to)?|to|on(?: ?to)?) (?<l>[^,]+)$") is { Success: true } many && many.Groups["x"].Value.Split([" and ", " , "], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) is { Length: > 1 and <= 6 } songs
            && songs.Select(x => AddTo(x, many.Groups["l"].Value)).ToList() is var adds && adds.All(x => x is not null)) return adds!;
        // "some background music while we eat": why, not what
        return Regex.Match(core, @"^(?<x>.+?) while (?:i|we|im|were|the|my) .+$") is { Success: true } why ? Parts(why.Groups["x"].Value) : null;
    }

    List<DjAct>? One(string s)
    {
        foreach (var (rx, act) in Phrases) if (rx.Match(s) is { Success: true } m && act(this, m) is { } a) return [a];
        if (DjControls.Read(s) is { } c) return [new(c.What, [], c)];
        return DjAskRules.Parse(s) is { } p ? p.Intent switch
        {
            AskIntent.Next => [DjAct.Of("playback", ("do", "next"))], AskIntent.Pause => [DjAct.Of("playback", ("do", "pause"))], AskIntent.Resume => [DjAct.Of("playback", ("do", "resume"))],
            AskIntent.VolumeUp => [DjAct.Of("volume", ("change", "up"))], AskIntent.VolumeDown => [DjAct.Of("volume", ("change", "down"))],
            AskIntent.DjOn => [DjAct.Of("setting", ("what", "dj"), ("on", true))], AskIntent.DjOff => [DjAct.Of("setting", ("what", "dj"), ("on", false))],
            AskIntent.WhatsThis => [DjAct.Of("song_facts", ("about", "name"))], AskIntent.WhoSings => [DjAct.Of("song_facts", ("about", "artist"))],
            AskIntent.MoreLike => [DjAct.Of("more", ("kind", "like_this"), ("how", p.What))], AskIntent.LessLike => [DjAct.Of("more", ("kind", "different"))], AskIntent.ThumbsDown => [DjAct.Of("dislike")],
            AskIntent.Favourites => [DjAct.Of("play", ("kind", "liked"))], AskIntent.Loved => [DjAct.Of("play", ("kind", "loved"))], AskIntent.MostPlayed => [DjAct.Of("play", ("kind", "most_played"))],
            AskIntent.Unheard => [DjAct.Of("play", ("kind", "unheard"))], AskIntent.ShuffleLibrary => [DjAct.Of("play", ("kind", "library"), ("shuffle", true))],
            _ => null,
        } : null;
    }

    // ------------------------------------------------ names

    /// <summary>The music some words mean as arguments of "play"; null when it is not the listener's or could be two things.</summary>
    (string Kind, string What, string? By)? Music(string said, bool heard = true)
    {
        var raw = said.Trim(' ', ',');
        if (Regex.IsMatch(raw, "^(?:it|that|that one|that song)$")) return raw is "that" or "that one" && Before is [.., { Tool: "playlist_info" } told] && told.Args.GetValueOrDefault("playlist") is string shownList ? ("playlist", shownList, null) : LastList(true) is { } made ? ("playlist", made.Name, null) : Talked("it") is { } about && names.Titles(about) is [var that, ..] ? ("song", DjPick.Plain(that.Title), that.Artist) : null;
        if (Regex.IsMatch(raw, @"^(?:(?:all|some|more|a few|any) )*(?:(?:of )?(?:hers|his|theirs|them|him)|(?:of )?(?:her|his|their) (?:stuff|songs|music|ones|other stuff|other songs))$")) return ("artist", PageOf("artist") is { } open0 && names.Artist(open0) is { } theirs ? theirs : "them", null);
        if (Regex.IsMatch(raw, "^(?:(?:all|some|a few|any) )*(?:of )?(?:these|those|this lot|that lot)$") && PageOf("artist") is { } page && names.Artist(page) is { } shown) return ("artist", shown, null);
        if (raw.Contains(' ') && names.Titles(raw).Count == 0 && u.Songs.Where(t => Squeeze(DjPick.Plain(t.Title)) == names.Key(raw).Replace(" ", "")).DistinctBy(t => names.Key(t.Artist)).ToList() is [var run]) return ("song", DjPick.Plain(run.Title), run.Artist);
        var w = Regex.Replace(raw, @"^(?:(?:me|us|some|a bit of|a little|a few|a load of|loads of|all the|all|more|any|the song|the track|a song called|the one called|that song|that one|one of|some of) )+(?=\S)", "");
        if (Regex.IsMatch(w, @"^(?:this|the|that) album$")) return scene.Page is { } pg && PageAlbum(pg) is { } onPage ? ("album", onPage.Album, onPage.Artist) : cur is not null ? ("album", "this album", null) : null;
        if (Regex.IsMatch(w, @"^(?:this|that|the) (?:playlist|list|lot)$|^(?:this|that) (?:whole )?lot$|^(?:all )?(?:of )?(?:these|those)$")) return PageList() is { } open ? ("playlist", open.Name, null) : null;
        if (Regex.Match(w, @"^(?:my |the |that )?(.+?) (?:playlist|list|mix|one)$|^(?:my |the )?playlist (?:called )?(.+)$") is { Success: true } pl && List(pl.Groups[1].Success ? pl.Groups[1].Value : pl.Groups[2].Value) is { } named) return ("playlist", named.Name, null);
        if (Regex.Match(w, @"^(?:the |that )?(?:album )?(?<a>.+?)(?: album)?(?: by (?<b>.+))?$") is { Success: true } al && Regex.IsMatch(w, @"\balbum\b") && Album(al.Groups["a"].Value, al.Groups["b"].Success ? al.Groups["b"].Value : null) is { } rec) return ("album", rec.Album, rec.Artist);
        // "that fleetwood mac album": theirs, when there is only the one
        if (Regex.Match(w, @"^(?:the |that )?(?<a>.+?) (?:album|record|lp)$") is { Success: true } only && names.Artist(only.Groups["a"].Value) is { } maker && u.Songs.Where(t => names.Key(Matching.PrimaryArtist(t.Artist)) == names.Key(maker)).DistinctBy(t => t.AlbumKey).Take(2).ToList() is [{ Album.Length: > 0 } theOne]) return ("album", theOne.Album, theOne.Artist);
        var by = Regex.Match(w, @"^(?:something|anything|songs|stuff|music|tunes|tracks|bits) (?:by|from|of) (.+)$");
        if (by.Success) w = by.Groups[1].Value;
        else w = Regex.Replace(w, @"(?<=\S) (?:songs|tunes|tracks|stuff|music)$", "");
        if (w.Length == 0 || DjAskRules.NoName(w)) return null;
        if (names.Artist(w) is { } artist) return ("artist", artist, null);
        if (by.Success) return heard && names.Heard(w) is { } sounds && names.Artist(sounds) is { } meant ? ("artist", meant, null) : null;
        var songs = names.Titles(w); var who = songs.Select(t => names.Key(Matching.PrimaryArtist(t.Artist))).Distinct().Count();
        if (who == 1) return ("song", DjPick.Plain(songs[0].Title), songs[0].Artist);
        if (who == 0 && w.Length >= 4 && !w.Contains(' ') && u.Songs.Select(t => Matching.PrimaryArtist(t.Artist)).Distinct().Where(a => names.Key(a).Split(' ') is { Length: > 1 } parts && parts.Contains(names.Key(w))).DistinctBy(names.Key).Take(2).ToList() is [var whole]) return ("artist", whole, null);
        if (who > 1) return null;   // by whom? the one that asks is the model or the rules
        if (Regex.Match(w, "^(?:my )(.+)$") is { Success: true } mine && List(mine.Groups[1].Value) is { } own) return ("playlist", own.Name, null);
        if (who == 0 && u.Playlists.Where(p => names.Key(p.Name) == names.Key(w)).Take(2).ToList() is [var exact]) return ("playlist", exact.Name, null);
        // "nora jones sun rise": the artist, then the song without "by"
        var ws = w.Split(' ');
        for (var i = 1; i < ws.Length; i++)
            if ((names.Artist(string.Join(' ', ws[..i])) ?? (heard ? names.Heard(string.Join(' ', ws[..i])) is { } h0 ? names.Artist(h0) : null : null)) is { } first
                && u.Songs.Where(t => names.Key(Matching.PrimaryArtist(t.Artist)) == names.Key(Matching.PrimaryArtist(first)) && Squeeze(DjPick.Plain(t.Title)) == string.Concat(ws[i..])).ToList() is [var it, ..]) return ("song", DjPick.Plain(it.Title), it.Artist);
        return heard && w.Length >= 5 && names.Heard(w) is { } near && !near.Equals(w, StringComparison.OrdinalIgnoreCase) ? Music(Clean(near), false) : null;
        string Squeeze(string t) => names.Key(t).Replace(" ", "");
    }

    /// <summary>The playlist the last request made, or ([made] false) made, filled or renamed.</summary>
    Playlist? LastList(bool made = false) => Before is [.., { Tool: "playlist_make" or "playlist_add" or "playlist_rename" } a] && (!made || a.Tool == "playlist_make")
        && (a.Args.GetValueOrDefault(a.Tool == "playlist_add" ? "playlist" : "name") as string) is { } name ? u.Playlists.FirstOrDefault(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) : null;
    bool HasNext => upNext.Count > 0;
    Track Ahead0 => upNext[0];
    Track? Now => cur;
    bool JustAsked(string rx) => lastAsked is { Length: > 0 } && Regex.IsMatch(Clean(lastAsked), rx);
    string? Called(string said) => names.Artist(said);
    Playlist? List(string said) => Regex.Replace(said.Trim(), @"^(?:my|the|that|a) | (?:playlist|list|one)$", "") is { Length: > 0 } n && !DjAskRules.NoName(n) ? u.Playlists.FirstOrDefault(p => names.Key(p.Name) == names.Key(n)) ?? names.Playlist(n) : null;
    Track? Album(string said, string? by) => names.Key(said) is { Length: > 0 } k && u.Songs.Where(t => names.Key(t.Album) == k && (by is null || names.Key(t.Artist).Contains(names.Key(by), StringComparison.Ordinal))).DistinctBy(t => t.AlbumKey).ToList() is [var one] ? one : null;
    string? PageOf(string kind) { if (scene.Page?.StartsWith("/" + kind + "/", StringComparison.Ordinal) != true) return null; try { return Uri.UnescapeDataString(scene.Page[(kind.Length + 2)..]); } catch (UriFormatException) { return null; } }
    Playlist? PageList() => PageOf("playlist") is { } id ? u.Playlists.FirstOrDefault(p => p.Id == id) ?? u.Playlists.FirstOrDefault(p => p.Name.Equals(id, StringComparison.OrdinalIgnoreCase)) : null;
    Track? PageAlbum(string _) => PageOf("album") is { } key ? u.Songs.FirstOrDefault(t => t.AlbumKey == key) : null;
    /// <summary>Something coming up by these words: a song's title, or an artist.</summary>
    string? Coming(string said)
    {
        var w = Regex.Replace(said, @"^(?:the|that|all the|all) | (?:songs?|ones?|tracks?|stuff)$", ""); w = Regex.Replace(w, @"^(?:the|that) ", "");
        string? Is(string x) => names.Key(x) is var k && upNext.FirstOrDefault(t => names.Key(DjPick.Plain(t.Title)) == k) is { } t ? DjPick.Plain(t.Title) : upNext.FirstOrDefault(t => names.Key(Matching.PrimaryArtist(t.Artist)) == names.Key(x))?.Artist;
        return w.Length == 0 ? null : Is(w) ?? (names.Artist(w) is null && names.Titles(w).Count == 0 && names.Heard(w) is { } h ? Is(h) : null);
    }

    // ------------------------------------------------ phrases

    static (Regex, Func<DjReader, Match, DjAct?>) P(string rx, Func<DjReader, Match, DjAct?> act) => (Rx(rx), act);
    static (Regex, Func<DjReader, Match, DjAct?>) P(string rx, string tool, params (string, object?)[] args) => (Rx(rx), (_, _) => DjAct.Of(tool, args));

    DjAct? Play(string what, string? when = null, bool shuffle = false)
    {
        // "… next", "… on shuffle", "… at the end"
        for (var more = true; more;)
        {
            more = false;
            if (Regex.Match(what, @"^(.+?) (?:next|after this(?: one| song)?|up next|straight after(?: this)?)$") is { Success: true } n && names.Titles(what).Count == 0) { what = n.Groups[1].Value; when ??= "next"; more = true; }
            else if (Regex.Match(what, @"^(.+?) (?:(?:right )?at the (?:very )?end(?: of the queue)?|last|later|to the (?:end of the )?queue|in the queue)$") is { Success: true } l && names.Titles(what).Count == 0) { what = l.Groups[1].Value; when ??= "last"; more = true; }
            else if (Regex.Match(what, @"^(.+?) (?:on shuffle|shuffled|in any order|mixed up)$") is { Success: true } sh) { what = sh.Groups[1].Value; shuffle = true; more = true; }
        }
        return Music(what) is { } m ? DjAct.Of("play", ("what", m.What), ("by", m.By), ("kind", m.Kind), ("when", when), ("shuffle", shuffle ? true : null)) : null;
    }
    static readonly string[] Numbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
    static object? Seconds(string w) => double.TryParse(w, System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : Array.IndexOf(Numbers, w) is >= 0 and var i ? (double)i : 99.0;   // 99: no such fade, so it is not done
    DjAct? Feel(string w) => DjAskRules.OnlyMood(Regex.Replace(w, @"^(?:(?:a bit|a little|more|really|nice and|proper) )+", "")) is { } mood ? DjAct.Of("play", ("what", mood), ("kind", "mood")) : Feelings.GetValueOrDefault(Regex.Replace(w, @"^(?:(?:a bit|a little|more|much|really|nice and|proper) )+", "")) is { } f ? DjAct.Of("play", ("what", f), ("kind", "mood")) : null;
    static readonly Dictionary<string, string> Feelings = new()
    {
        ["calmer"] = "calm", ["quieter"] = "calm", ["softer"] = "calm", ["gentle"] = "calm", ["gentler"] = "calm", ["peaceful"] = "calm", ["soothing"] = "calm", ["slower"] = "mellow", ["easy"] = "mellow", ["chilled out"] = "chill", ["chillier"] = "chill", ["cosy"] = "mellow", ["background"] = "calm",
        ["livelier"] = "upbeat", ["lively"] = "upbeat", ["faster"] = "upbeat", ["bouncy"] = "upbeat", ["with energy"] = "upbeat", ["with a beat"] = "dance", ["with more energy"] = "upbeat", ["happier"] = "happy", ["fun"] = "happy", ["jolly"] = "happy",
        ["to dance to"] = "dance", ["to sleep to"] = "sleep", ["to fall asleep to"] = "sleep", ["to work to"] = "focus", ["to study to"] = "study", ["to run to"] = "running", ["to work out to"] = "workout", ["to cook to"] = "cooking", ["the housework"] = "cleaning", ["the cleaning"] = "cleaning", ["the washing up"] = "cleaning", ["the cooking"] = "cooking", ["a run"] = "running", ["my run"] = "running", ["to clean to"] = "cleaning", ["to relax to"] = "relaxing", ["to wake me up"] = "upbeat", ["while i cook"] = "cooking", ["while im cooking"] = "cooking", ["while i clean"] = "cleaning", ["while i work"] = "focus", ["while im working"] = "focus", ["while i study"] = "study", ["while i work out"] = "workout", ["while i run"] = "running", ["while i get ready"] = "happy", ["to wake us up"] = "upbeat", ["to keep me going"] = "upbeat", ["to keep us going"] = "upbeat", ["to get me going"] = "upbeat", ["to get us going"] = "upbeat",
    };
    DjAct? AddTo(string what, string list, string? then = null)
    {
        if (Regex.IsMatch(list, @"^(?:the |my )?(?:end of the |back of the )?(?:queue|likes|liked songs|favou?rites|hearts)$")) return list.EndsWith("queue", StringComparison.Ordinal) ? Play(what, "last") : Regex.IsMatch(what, "^" + This + "$") ? DjAct.Of("like") : null;
        if ((Regex.IsMatch(list, "^(?:it|there|that|that one)$") ? LastList() : List(list)) is not { } pl) return null;
        if (Regex.IsMatch(what, "^" + This + "$")) return cur is null ? null : DjAct.Of("playlist_add", ("what", "this"), ("playlist", pl.Name), ("then", then));
        return Music(what) is { } m ? m.Kind == "song" ? DjAct.Of("playlist_add", ("what", $"{m.What} by {m.By}"), ("playlist", pl.Name), ("then", then)) : DjAct.Of("playlist_add", ("what", m.What), ("kind", m.Kind), ("playlist", pl.Name)) : null;
    }
    DjAct? Make(string name, string? of)
    {
        name = Title(Regex.Replace(name.Trim(), "^(?:the|my|a) (?=\\S)", "")); if (name.Length is 0 or > 60 || DjAskRules.NoName(name)) return null;
        if (of is null) return null;   // what goes in it is asked by the rules
        if (Regex.IsMatch(of, @"^(?:this(?: song)?|this one|it)$")) return cur is null ? null : DjAct.Of("playlist_make", ("name", name), ("of", "this"));
        if (Regex.IsMatch(of, @"^(?:the queue|whats (?:in the queue|lined up|coming up)|everything (?:in the queue|lined up|coming up))$")) return upNext.Count == 0 ? null : DjAct.Of("playlist_make", ("name", name), ("of", "queue"));
        return Music(of) is { } m ? DjAct.Of("playlist_make", ("name", name), ("of", m.By is null ? m.What : $"{m.What} by {m.By}"), ("kind", m.Kind)) : null;
    }
    /// <summary>A name that was only heard, written as a name: "Drive to Wales".</summary>
    static string Title(string said) => string.Join(' ', said.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select((w, i) => i > 0 && w is "to" or "the" or "of" or "a" or "an" or "and" or "in" or "on" or "for" && i > 0 ? w : char.ToUpperInvariant(w[0]) + w[1..]));
    DjAct? Open(string what)
    {
        var w = Regex.Replace(what, @"(?:s)? page$", ""); var plain = Regex.Replace(what, " page$", "");
        foreach (var x in new[] { plain, w }.Distinct())
        {
            if (names.Artist(x) is { } a) return DjAct.Of("open", ("page", "artist"), ("name", a));
            if (Regex.IsMatch(x, @"\b(?:playlist|list)$") && List(x) is { } pl) return DjAct.Of("open", ("page", "playlist"), ("name", pl.Name));
            if (Album(Regex.Replace(x, @"^(?:the )?album | album$", ""), null) is { } al) return DjAct.Of("open", ("page", "album"), ("name", al.Album));
        }
        return null;
    }
    DjAct? Without(string who)
    {
        var w = Regex.Replace(who, @"^(?:any (?:more )?|more |any of |all this |that |this )+| (?:songs|music|stuff|today|tonight|right now|at the moment|any more|anymore|please|for now)+$", ""); w = Regex.Replace(w, @" (?:songs|music|stuff)$", "");
        return names.Artist(w) is { } a ? DjAct.Of("more", ("kind", "anything_but"), ("how", a)) : DjAskRules.GenreWords.Contains(w) ? DjAct.Of("more", ("kind", "anything_but"), ("how", w)) : null;
    }
    DjAct? Ahead(string what, string tool, string? place = null) => Coming(what) is { } c ? DjAct.Of(tool, ("what", c), ("place", place)) : null;
    /// <summary>The song last asked about, when that was not the one playing: "have I got X?", then "which lists is it in?".</summary>
    string? Talked(string word) => word is "it" or "that" && lastAsked is { Length: > 0 } && Clean(lastAsked) is var was && !Regex.IsMatch(was, @"\b(?:it|that)\b") && Before is [.., { Tool: "my_music" or "song_facts" } a] ? (a.Args.GetValueOrDefault("of") ?? a.Args.GetValueOrDefault("song")) as string : null;
    DjAct? About(string what, string about)
    {
        if (Talked(what) is { } it) return DjAct.Of("song_facts", ("about", about), ("song", it));
        if (Regex.IsMatch(what, "^" + This + "$")) return DjAct.Of("song_facts", ("about", about));
        return names.Titles(what) is { Count: > 0 } t && t.Select(x => x.Artist).Distinct().Count() == 1 ? DjAct.Of("song_facts", ("about", about), ("song", DjPick.Plain(t[0].Title))) : null;
    }

    static readonly (Regex Rx, Func<DjReader, Match, DjAct?> Act)[] Phrases =
    [
        // how loud
        P(@"(?:make|turn|have|put|bring|get|knock) " + This + @" " + Bit + @"(?:up|louder)(?: " + Bit + @")?|(?:turn|crank|whack) (?:the )?(?:volume|music|sound|" + This + @") up(?: " + Bit + @")?|" + Bit + @"louder|(?:i |we )?(?:can barely|can hardly|cant|cannot|can not)(?: really)? hear (?:" + This + @"|the music|anything|a thing)(?: over .+)?|(?:its|thats|this is|the musics?|the music is)? ?(?:a bit|too|way too|far too|a bit too|so|really) quiet", "volume", ("change", "up")),
        P(@"(?:make|turn|have|put|bring|get|knock) " + This + @" " + Bit + @"(?:down|quieter|lower|softer)(?: " + Bit + @")?|(?:turn|bring|knock) (?:the )?(?:volume|music|sound|" + This + @") down(?: " + Bit + @")?|" + Bit + @"(?:quieter|softer)|(?:its|thats|this is|the music is|youre)? ?(?:a bit|too|way too|far too|a bit too|so|really) (?:loud|noisy)|(?:a )?(?:bit|too|very) loud (?:that|this|it is|isnt it|innit|for me)|not (?:so|too) loud|keep it down(?: a bit)?|(?:my )?ears(?: are)? (?:hurt|hurting)", "volume", ("change", "down")),
        P(@"(?:turn |crank |whack )?(?:" + This + @" )?(?:right |all the way )?up (?:full|all the way|to the max|as (?:loud|high) as (?:it goes|it will go|you can))|as loud as (?:it goes|you can)|(?:turn|crank) " + This + @" (?:right up|all the way up)", "volume", ("to", 100.0)),
        P(@"(?:but )?(?:not too loud|(?:keep|have) it (?:down )?low|down low|on low|low volume|just in the background)", "volume", ("to", 30.0)),
        P(@"(?:(?:make|keep|have|play) it |keep (?:the music|things) )?(?:nice and |really |quite |fairly |very |good and )?(?<v>quiet|quietly|soft|softly|loud|loudly)", (_, m) => DjAct.Of("volume", ("change", m.Groups["v"].Value.StartsWith("loud", StringComparison.Ordinal) ? "up" : "down"))),
        P(@"(?:thats |its |oh |way |far |a bit )*(?:too (?:much|far)|not that much)", (r, _) => r.Before is [.., { Tool: "volume", Args: var v }] && v.GetValueOrDefault("change") is "up" or "down" ? DjAct.Of("volume", ("change", r.Before[^1].Args["change"] is "up" ? "down" : "up")) : null),
        // pause, skip, back
        P(@"(?:stop|pause|hold) (?:" + This + @"|the music)(?: there)?", "playback", ("do", "pause")),
        P(@"(?:skip|go|jump|move)(?: on)? to the next(?: one| song| track| tune)?", "playback", ("do", "next")),
        P(@"(?:whats|what is|what comes|who is|whos) (?:on |playing |coming (?:up )?|up )?(?:after this(?: one| song)?|next)", "queue_next"),
        P(@"i (?:didnt|did not|never) (?:ask|asked) for (?:that|this|it)", "undo"),
        P(@"(?:skip|lose|ditch|drop|get rid of|take out|remove|bin|not|dont play|cut) (?:that|that one|it|that song)(?: out)?", (r, _) => r.HasNext && r.JustAsked(@"\b(?:next|coming|lined up)\b") ? DjAct.Of("queue_remove", ("what", DjPick.Plain(r.Ahead0.Title))) : null),
        P(@"(?:im |i am )?(?:not|never) (?:really )?(?:feeling|into|loving|having|digging) " + This + @"(?: (?:today|tonight|right now|at all|really))?|" + This + @" (?:isnt|is not|aint) (?:doing it for me|for me|it|the one|working for me)|(?:dont|do not) (?:really )?(?:fancy|feel|want) " + This, "playback", ("do", "next")),
        P(@"(?:go|take me|take us|get) back to (?:what|whatever|the (?:one|song|thing)) (?:that )?(?:was|we had|i had|you had)(?: on| playing)?(?: before| just now| earlier)?", (r, _) => r.Before is [.., { Tool: "play" or "more" or "station" }] ? DjAct.Of("undo") : DjAct.Of("playback", ("do", "previous"))),
        P(@"(?:blend|fade|cross ?fade|mix|run) (?:the |my |all the )?(?:songs|tracks|tunes|them|music) (?:in ?to (?:each other|one another)|together)(?: a bit| a little)?(?: (?:for|by|over|say|about|like|maybe))*(?: (?<n>\w+) sec(?:ond)?s?)?", (_, m) => DjAct.Of("sound", ("fade", m.Groups["n"].Success ? Seconds(m.Groups["n"].Value) : 6.0))),
        P(@"(?:hold|hang) on(?: a)?(?: sec| second| minute| moment| bit)?|(?:just )?(?:stop|pause|hold) (?:" + This + @"|the music|everything)? ?(?:for )?(?:a|one|just a)?(?: sec| second| minute| min| moment| bit| tick)|(?:stop|pause) (?:the music|the song|everything|" + This + @")? ?(?:for now|a minute|there)|give it a rest|(?:turn|switch|shut) (?:the music|" + This + @") off|(?:turn|switch) off the music|no more music", "playback", ("do", "pause")),
        P(@"(?:right )?(?:carry on|go on|keep going|start (?:it |the music |playing )?(?:up )?again|(?:put|turn|switch) (?:it|the music) back on|back on|im back|as you were|where were we|unpause(?: it)?|get (?:it|the music) going again)(?: with (?:it|the music))?", "playback", ("do", "resume")),
        P(@"(?:skip|next|lose|ditch|get rid of|get past|bin) " + This + @"|(?:not|im bored of|im sick of|bored of|sick of|enough of|ive had enough of|had enough of|im tired of|ive heard enough of) " + This + @"(?: again| any ?more)?|(?:on to |go to |onto )?the next (?:one|song|track|tune)|(?:move|moving|get) (?:it )?(?:on|along)|another one|next please|skip", "playback", ("do", "next")),
        P(@"(?:skip|jump|go|move) (?:on |forward |ahead |past )?(?:the next )?(?<n>two|three|four|five|2|3|4|5|a couple of?|a few) ?(?:songs?|tracks?|tunes?|ones?)?(?: on| ahead| forward)?", (_, m) => DjAct.Of("playback", ("do", "next"), ("times", (m.Value.Contains("the next ") ? 1 : 0) + m.Groups["n"].Value switch { "two" or "2" or "a couple" or "a couple of" => 2.0, "three" or "3" or "a few" => 3.0, "four" or "4" => 4.0, _ => 5.0 }))),
        P(@"(?:i (?:really )?(?:hate|cant stand|dont like|do not like|dont really like|cant be doing with)|(?:ugh|urgh) (?:i hate)?) ?(?:" + This + @"|this rubbish)|" + This + @" is (?:awful|rubbish|terrible|dreadful|horrible|pants)|this is (?:awful|rubbish|terrible|dreadful|horrible)|what is this (?:rubbish|noise)", "dislike"),
        P(@"(?:never|dont ever|dont|do not|i never want to|i never ever want to|i dont ever want to|i dont want to) (?:ever )?(?:play|pick|choose|hear|give me|be given|get given|get) " + This + @"(?: for me)?(?: ever)? ?(?:again|any ?more)?(?: ever)?", "never_pick"),
        // hearts
        P(@"(?:ooh |oh |aw |i |we |absolutely |really )*(?:love|loving|like|heart|favou?rite|adore) " + This + @"(?: one| song| tune)?(?: so much| a lot)?|(?:what a|this is a) (?:tune|banger|belter)|(?:" + Put + @") " + This + @" (?:in|to|on|into|with) (?:my )?(?:likes|liked|liked songs|favou?rites|favs|faves|hearts)|this is (?:my favou?rite|great|brilliant|amazing)", "like"),
        P(@"(?:unlike|unheart|unfavou?rite) " + This + @"|(?:take|remove|get) " + This + @" (?:out of|from|off) (?:my )?(?:likes|liked|liked songs|favou?rites|favs|hearts)|i dont (?:love|like) " + This + @" any ?more", "like", ("on", false)),
        // about the song
        P(@"(?:who|whos|who is|who was|who does|who did|who sings|whos singing|who made)(?: this| it| that| is this| is it)?(?: one| song)?(?: by| again| playing)?|whos this(?: then| by)?(?: again)?|what band is this|which (?:band|artist|singer) is (?:this|it)", (_, m) => Regex.IsMatch(m.Value, "this|it|that|singing") ? DjAct.Of("song_facts", ("about", "artist")) : null),
        P(@"(?:whats|what is|what was)(?: this| it| that)(?: song| one| tune| track)?(?: called| again| playing)*|what (?:song|tune|track) is (?:this|it|that)|what (?:this|it|that)(?: song| one| tune| track)? (?:is|was)(?: called)?|whats (?:on|playing)(?: now| at the moment)?|name that tune|what (?:its|this is|that is|thats|this ones) called(?: again)?|whats the name of " + This, "song_facts", ("about", "name")),
        P(@"(?:what|which) album(?:s| is| was)? (?:this|it|that|is this|is it)?(?: song| one)? ?(?:on|from|off|come from|comes from)?|(?:whats|what is) the album(?: called)?|whats " + This + @" off", "song_facts", ("about", "album")),
        P(@"(?:what year|when|how old)(?: is| was| did| does|s)? " + This + @"(?: come)?(?: out| from| made| released| recorded)?|what years? " + This + @"(?: from)?", "song_facts", ("about", "year")),
        P(@"(?:how long|what length)(?: is|s) " + This, "song_facts", ("about", "length")),
        P(@"(?:what|which) (?:genre|style|kind of music|sort of music)(?: is|s)? " + This, "song_facts", ("about", "genre")),
        P(@"why (?:did you|are you|have you) (?:play|playing|pick|picked|choose|chosen|put on|put)(?:ed)? " + This + @"(?: on)?|whats (?:this|that) got to do with (?:it|anything)", "song_facts", ("about", "why")),
        P(@"(?:what|who)(?: was|s| were) (?:that|the|on|playing)(?: one| song| last| last song| last one| song before| one before)?(?: before| just now| just then| a minute ago| earlier| you just played)(?: this| this one| that)?|(?:and )?(?:what|who) (?:was )?(?:the )?(?:last one|one before)", "song_facts", ("about", "before")),
        // "what year is this?", "and the one before?": still a question, not the button
        P(@"(?:and )?(?:what about |how about )?the (?:one before(?: that| this)?|last one|previous one)", (r, _) => r.JustAsked("^(?:and )?(?:what|who|when|which|how)") ? DjAct.Of("song_facts", ("about", "before")) : null),
        P(@"(?:who sings|who sang|whos|who did|who does|who wrote|who is) (?<x>.+?)(?: by)?", (r, m) => r.About(m.Groups["x"].Value, "artist")),
        P(@"(?:what|which) album(?: is|s)? (?<x>.+?) (?:on|from|off)", (r, m) => r.About(m.Groups["x"].Value, "album")),
        P(@"(?:what year|when)(?: is| was| did|s)? (?<x>.+?)(?: come)? (?:out|from|made|released)", (r, m) => r.About(m.Groups["x"].Value, "year")),
        // what is coming, and changing it
        P(@"(?:i )?(?:dont|do not|no longer) (?:want|need|fancy)(?: to hear)? (?<x>.+?)(?: in the queue| in there| coming up| on the list| next| after this)?", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_remove")),
        P(@"(?:so )?(?:whats|what is|what else is|what else have (?:we|you|i) got|what have (?:we|you|i) got|what do we have|tell me whats) (?:coming(?: up)?|lined up|in the queue|up next|left)(?: next| then| after this)?|whats the plan|(?:read|tell) (?:me )?(?:out )?the queue|(?:how (?:long|many|much)(?: songs| more)?)(?: is| are)?(?: left| there)?(?: till| until| in| of)? (?:the |my )?queue(?: runs out| ends| is| left)?|how (?:many songs|much) (?:is|are) left", (r, m) => Regex.IsMatch(m.Value, @"\bnext$") ? DjAct.Of("queue_next") : DjAct.Of("queue_list")),
        P(@"(?:take|get|remove|drop|kick|pull|clear|lose|bin) (?<x>.+?) (?:out of|from|off|out) ?(?:the |my )?(?:queue|whats coming(?: up)?|up next|list of whats next|whats next)?", (r, m) => Regex.IsMatch(m.Value, "queue|next|coming| out$") ? r.Ahead(m.Groups["x"].Value, "queue_remove") : null),
        P(@"(?:clear|take|cut|chuck) out (?<x>.+?)", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_remove")),
        P(@"(?:dont|do not) play (?<x>.+?)(?: after this| next)?|(?:skip|drop|lose|forget) (?<x>.+?)(?: when it comes(?: up)?| after this| coming up)?", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_remove")),
        P(@"(?:move|put|bring|stick|shove|have|play) (?<x>.+?) (?:up )?(?:to the (?:top|front|start)|first|next|straight after this|after this(?: one| song)?)(?: of the queue| in the queue)?", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_move", "top")),
        P(@"(?:move|put|stick|shove|leave|send|save|have) (?<x>.+?) (?:(?:right )?(?:to|at|till|until|for) the (?:very )?(?:end|bottom|back|last)|last|later)(?: of the queue| in the queue)?", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_move", "last")),
        P(@"(?:skip|jump|go|get) (?:straight )?to the last (?:one )?(?:of (?:those|them|the queue|these)|in the queue)", (r, _) => r.HasNext ? DjAct.Of("queue_jump", ("what", "last")) : null),
        P(@"(?:skip|jump|go|get|cut|move)(?: straight| right| on| ahead| along)* to (?:the )?(?<x>.+?)(?: one| song)?", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_jump")),
        // playlists
        P(Put + @" (?<x>.+?) (?:in(?: ?to)?|to|too|on(?: ?to)?) (?<l>.+?)(?: playlist| list)?(?<n> and play it(?: next)?)?", (r, m) => r.AddTo(m.Groups["x"].Value, m.Groups["l"].Value, m.Groups["n"].Value switch { "" => null, var n when n.EndsWith("next", StringComparison.Ordinal) => "next", _ => "now" })),
        P(@"(?:this|this one|it) (?:belongs|goes|should go|should be|wants to be) (?:in|on) (?<l>.+?)", (r, m) => r.AddTo("this", m.Groups["l"].Value)),
        P(@"(?:take|get|remove|drop|kick|delete|pull) (?<x>.+?) (?:out of|from|off) (?<l>.+?)", (r, m) => r.List(m.Groups["l"].Value) is { } pl ? Regex.IsMatch(m.Groups["x"].Value, "^" + This + "$") ? DjAct.Of("playlist_remove", ("what", "this"), ("playlist", pl.Name)) : r.Music(m.Groups["x"].Value) is { Kind: "song" } t ? DjAct.Of("playlist_remove", ("what", t.What), ("playlist", pl.Name)) : null : null),
        P(@"(?:make|create|start|build|do|put together)(?: me| us)? (?:a |an |another )?(?:new )?(?:playlist|list|mix) (?:called |named |for )(?<n>.+?) (?:with|of|from|out of)(?: just| only)? (?<x>.+?)(?: in(?: it)?| on(?: it)?)?", (r, m) => r.Make(m.Groups["n"].Value, m.Groups["x"].Value)),
        P(@"(?:make|create|start|build|do|put together)(?: me| us)? (?:a |an |another )?(?:new )?(?:playlist|list|mix) (?:called |named |for )(?<n>.+?) (?:and )?" + Put + @" (?<x>.+?) (?:in|on|to|into|onto) (?:it|there|that)", (r, m) => r.Make(m.Groups["n"].Value, m.Groups["x"].Value)),
        P(@"(?:make|create|start|build|do|put together)(?: me| us)? (?:a |an |another )?(?:new )?(?:playlist|list|mix) (?:with|of|from|out of) (?<x>.+?) (?:called|named|and call it) (?<n>.+?)", (r, m) => r.Make(m.Groups["n"].Value, m.Groups["x"].Value)),
        P(@"(?:save|keep) (?<x>whats (?:in the queue|lined up|coming up)|the queue|everything (?:in the queue|lined up)) (?:as|to|in) (?:a (?:new )?(?:playlist|list) called )?(?<n>.+?)", (r, m) => r.List(m.Groups["n"].Value) is { } pl ? DjAct.Of("playlist_add", ("what", "queue"), ("playlist", pl.Name)) : r.Make(m.Groups["n"].Value, m.Groups["x"].Value)),
        P(@"(?:rename|call|change(?: the name of)?) (?<l>.+?) (?:to|as|into) (?<n>.+?)|call (?:my |the )(?<l>.+?)(?: playlist| list) (?<n>.+?)(?: instead)?", (r, m) => r.List(m.Groups["l"].Value) is { } pl ? DjAct.Of("playlist_rename", ("playlist", pl.Name), ("name", Title(m.Groups["n"].Value))) : null),
        P(@"(?:call|name|rename) (?:it|that)(?: to| as)? (?<n>.+?)(?: instead)?", (r, m) => r.LastList() is { } pl ? DjAct.Of("playlist_rename", ("playlist", pl.Name), ("name", Title(m.Groups["n"].Value))) : null),
        P(@"(?:(?:im |i am |were )?(?:sick|bored|tired|done|finished|fed up) (?:of|with)|i (?:dont|no longer) (?:want|need|use)) (?<l>.+?(?: playlist| list))(?: any ?more)? (?:so )?(?:delete|bin|get rid of|scrap|remove) (?:it|that)|(?:delete|bin|get rid of|scrap|remove|chuck out|throw away) (?<l>.+?(?: playlist| list| one))|(?:delete|scrap) (?<l>.+?)", (r, m) => r.List(m.Groups["l"].Value) is { } pl ? DjAct.Of("playlist_delete", ("playlist", pl.Name)) : null),
        P(@"(?:whats|what is|what have i got|what songs are|which songs are|tell me whats|how many songs are|how long is) (?:in |on )?(?<l>.+?)", (r, m) => Regex.IsMatch(m.Value, @"\b(?:in|on|playlist|list)\b") && r.List(m.Groups["l"].Value) is { } pl ? DjAct.Of("playlist_info", ("playlist", pl.Name)) : null),
        P(@"(?:what|which|whats) (?:play)?lists? (?:is |have i got |has )?(?<x>" + This + @")(?: (?:is )?(?:in|on))?|is (?<x>" + This + @") (?:in|on) any (?:of my )?(?:play)?lists?", (r, m) => DjAct.Of("playlist_info", ("song", r.Talked(m.Groups["x"].Value) ?? "this"))),
        // their music
        P(@"what(?: else| other (?:songs|stuff|ones)| songs| music| stuff|s)? (?:have (?:i|we|you) got|do (?:i|we|you) have|is there|there is|there)(?: here| in here| in my library)? (?:by|from|of) (?<x>.+?)(?: in here| in my library| on here)*", (r, m) => r.Music("songs by " + m.Groups["x"].Value) is { Kind: "artist" } a && r.Called(a.What == "them" && r.Now is { } on ? on.Artist : a.What) is { } who ? DjAct.Of("my_music", ("about", "songs"), ("of", who)) : Regex.IsMatch(m.Groups["x"].Value, "^(?:theirs|them|his|hers|him|her)$") && r.Now is { } now ? DjAct.Of("my_music", ("about", "songs"), ("of", now.Artist)) : null),
        P(@"(?:have (?:i|we) got|do (?:i|we) (?:have|own)|is there|have we|got) (?:any |any songs by |the song |anything by |some )?(?<x>.+?)(?: in here| in my library| on here| in there| anywhere)*", (r, m) => r.Music(m.Groups["x"].Value) is { Kind: "song" or "artist" } t ? DjAct.Of("my_music", ("about", "have"), ("of", t.What)) : null),
        P(@"how many (?<x>.+?) ?(?:songs|tracks|tunes) (?:have i got|do i have|have we got|are there|do we have)|how many songs (?:by|from|of) (?<x>.+?)(?: have i got| do i have| are there| have we got)?", (r, m) => r.Called(m.Groups["x"].Value) is { } a ? DjAct.Of("my_music", ("about", "how_many"), ("of", a)) : null),
        P(@"how many (?:songs|tracks|tunes) (?:have i got|do i have|are there|have we got)(?: in total| altogether| all together| in all)?|how big is my library", "my_music", ("about", "how_many")),
        // turned down, something else
        P(@"(?:im |i am |were )?(?:not (?:really )?(?:in the mood for|feeling)|sick of|fed up (?:with|of)|bored of|tired of)(?: all this| all the)? (?<x>.+?)|(?:anything|anyone|whatever|something) (?:but|except|other than|apart from) (?<x>.+?)|(?:no|no more|enough|enough of|less) (?<x>.+?)|(?:dont|do not|stop) (?:play|playing)(?: me)?(?: any| any more| so much)? (?<x>.+?)|(?:give|have) (?<x>.+?) a rest", (r, m) => r.Without(m.Groups["x"].Value)),
        P(@"(?:keep (?:it )?going|carry on|stay|more) (?:like (?:this|that)|in this vein|along (?:these|those) lines)|keep (?:it|this) (?:going )?like (?:this|that)|more (?:of (?:this|the same)|in this vein)|(?:stuff|things|songs) (?:that sound )?like this", "more", ("kind", "like_this")),
        P(@"(?:play |put on |give me |lets have |how about |i fancy )?(?:something|anything|somethin|summat) (?:else|different|other than this)(?: on)?|put something else on|change (?:the music|it|the song|it up)|(?:play |do )?(?:a )?different (?:song|one|music)", "more", ("kind", "different")),
        P(@"(?:" + PlayWord + @" |(?:have you )?got |lets have |can we have |make it |how about )?(?:me |us )?(?:some |any |a bit of )?(?:something|anything|summat|somethin|music|songs|tunes|stuff)? ?(?:thats |for )?(?<x>.+?)(?: on| music| songs| tunes| stuff)?", (r, m) => Regex.IsMatch(m.Value, @"\b(?:something|anything|summat|somethin|music|songs|tunes|stuff|some|any)\b") ? r.Feel(m.Groups["x"].Value) : null),
        // sleep
        P(@"(?:im |i am |ill be |we are |were )?(?:off to bed|going to bed|going to sleep|asleep|in bed|nodding off|turning in)(?: so)? ?(?:stop|turn it off|turn off|switch off|pause)? (?<t>in .+)", (r, m) => DjControls.Read("stop " + m.Groups["t"].Value) is { What: "sleep" } c ? new("sleep", [], c) : null),
        P(@"(?:stop|turn off|switch off|turn it off|knock it off|switch it off|play(?: this| on)?)(?: playing| the music)? (?:in|after|for)(?: about| around| another| maybe| like| say)? (?<t>.+)", (r, m) => DjControls.Read("stop in " + m.Groups["t"].Value) is { What: "sleep" } c ? new("sleep", [], c) : null),
        P(@"(?:let|when|after|once) (?:this|it)(?: one| song)?(?: is)? (?:finish|finished|finishes|ends|over)(?: and)?(?: then)?(?: just)? (?:stop|pause)(?: the music| playing| it)?|(?:last one|one more)(?: and| then)+ (?:stop|bed|im off|thats it)|stop (?:when|after|once) (?:this|this one|this song|it)s?(?: is)?(?: done| finished| over| ends)?", "sleep", ("at", "end_of_song")),
        // pages
        P(@"(?:take me to|show me|show|open(?: up)?|go to|bring up|pull up|let me see|lets see|get me to) (?<x>.+?)", (r, m) => r.Open(m.Groups["x"].Value)),
        P(@"(?:look up|search for|search|look for|do a search for|find me|find) (?<x>.+?)", (r, m) => m.Value.StartsWith("find", StringComparison.Ordinal) ? r.Play(m.Groups["x"].Value) : DjAct.Of("open", ("page", "search"), ("name", Tail.Replace(m.Groups["x"].Value, "")))),
        // the room, not the music
        P(@"(?:(?:we|i) (?:need|want|have|ought) to )?(?:liven|pep|perk|gee|cheer|brighten|lift) (?:\w+ ){1,3}?up(?: a (?:bit|little))?", (_, m) => DjAct.Of("play", ("what", m.Value.Contains("cheer") ? "happy" : "dance"), ("kind", "mood"))),
        P(@"(?:(?:we|i) (?:need|want|have|ought) to )?(?:calm|chill|mellow) (?:things|everyone|everybody|us|me|the (?:room|mood|party|kids)|this (?:room|lot)) (?:down|out)(?: a (?:bit|little))?", "play", ("what", "calm"), ("kind", "mood")),
        // as it was
        P(@"(?:oh |oops )?(?:i did not|i didnt) mean (?:that|to do that|to)|(?:put|bring|get|give me) (?:it|them|that|those) back(?: in)?", "undo"),
        P(@"(?:i shouldnt have (?:done|said) that )?(?:put|change|get|turn|make|set) (?:it|that|them|everything|things|this) (?:back )?(?:like|to|how|the way|as)(?: how| what| the way)? (?:it was|they were|things were|before)(?: before)?|(?:forget|ignore|cancel|reverse) (?:that|what i (?:just )?said|that last one)|(?:that was|thats) a mistake|go back to how it was", "undo"),
        // music by name: last, as almost anything can follow "play"
        P(@"(?<x>.+?) (?:would be|sounds) (?:nice|good|lovely|great|perfect|ideal)", (r, m) => r.Feel(Regex.Replace(m.Groups["x"].Value, "^(?:something|some|a bit of|anything) ", "")) ?? r.Play(m.Groups["x"].Value)),
        P(@"(?:put|stick|bung|chuck|pop|play|whack|get) (?:me )?(?:something|some music|some tunes|music|a bit of music|anything)(?: on)?(?: (?:for )?(?<x>.+))?", (r, m) => m.Groups["x"].Success ? r.Feel(m.Groups["x"].Value) : DjAct.Of("play")),
        P(@"(?:get hold of|download|fetch|grab) (?:me )?(?<x>.+? by .+?)(?: for later| for me| for my library)?", (r, m) => r.Music(m.Groups["x"].Value) is null ? DjAct.Of("song_get", ("what", m.Groups["x"].Value)) : null),
        P(@"(?<x>.+?) (?:is|are|would be) (?:fine|ok|okay|alright|all right|good|allowed)(?: again| now)+|(?:i|you) can (?:have|play) (?<x>.+?) again", (r, m) => r.Without(m.Groups["x"].Value) is { } no ? DjAct.Of("forget", ("what", no.Args["how"])) : null),
        P(@"(?:play |put on )?(?:that one|the one|that song|the song|what|whatever) (?:that )?i (?:always|keep|usually) (?:have on|play|playing|put on|listen to)(?: most)?", "play", ("kind", "most_played")),
        P(@"(?:put|make|start|set up|do)(?: me| us)? a (?:live |new )?station (?:of|with|from|out of) (?<x>.+?)(?: on air)?", (r, m) => DjAct.Of("station_make", ("of", m.Groups["x"].Value))),
        P(@"(?:queue|queue up|line up) (?<x>.+?)(?: up)?", (r, m) => r.Play(m.Groups["x"].Value) is { } q ? new DjAct(q.Tool, new(q.Args) { ["when"] = q.Args.GetValueOrDefault("when") ?? "last" }) : null),
        P(@"(?:shuffle|mix up) (?<x>.+?)", (r, m) => r.Play(m.Groups["x"].Value, null, true)),
        P(PlayWord + @" (?<x>.+?)(?: on| going)?", (r, m) => r.Play(m.Groups["x"].Value)),
        P(@"(?:put|stick|bung|whack|chuck|pop|bang|throw|get|have|sling) (?<x>.+?) (?:on|going|started)(?<w> next| after this| last| at the end| shuffle)?", (r, m) => r.Play(m.Groups["x"].Value + (m.Groups["w"].Value == " shuffle" ? " on shuffle" : m.Groups["w"].Value))),
        P(@"(?:put|stick|bung|whack|chuck|pop|throw|sling) (?<x>.+? (?:next|last|after this|at the end))", (r, m) => r.Play(m.Groups["x"].Value)),
        P(@"(?<x>.+?) (?:next|after this(?: one| song)?)", (r, m) => r.Play(m.Groups["x"].Value, "next")),
    ];
}

public sealed partial class DjAskEngine
{
    /// <summary>The reader goes before the model, so what is plain enough needs no wait and no call. Off only in tests of the model's own path.</summary>
    public bool ReadFirst { get; set; } = true;

    /// <summary>What <see cref="DjReader"/> understood, carried out by the tools; null when it was not sure of every part.</summary>
    async Task<DjAskAnswer?> ReadAsync(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? hour, DjScene? scene, bool loosely = false)
    {
        var run = new DjToolRun(u, text, current, recent, scene, hour, ct);
        var names = new DjReader.Names(x => ArtistCalled(u, x), x => SaidTitle(u, x), x => LoosePlaylist(u, x), x => HeardAs(u, x), Key);
        var last = (Contexts.For(u.Account).Conversation(now()) ?? []).TakeLast(4).Select(t => t.Asked).ToList();
        var reader = new DjReader(u, names, run.Cur, run.UpNext, run.Scene, last);
        if ((loosely ? reader.ReadLoosely(text) : reader.Read(text)) is not { } acts) return null;
        foreach (var a in acts)
            if (a.Control is { } c) run.Add(a.Tool, Result(Controlled(u, c)));
            else await UseAsync(run, a.Tool, a.Args);
        if (reader.Missed) run.Add("cannot", DjToolResult.No(reader.MissedPart is { Length: > 0 and <= 60 } part ? $"I couldn't do this part: {DjData.Of(part)}." : "One part of that I couldn't do."));
        return run.Answer();
    }
}
