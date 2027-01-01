using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>One thing understood without a model: a tool and its arguments, or one of the player's controls as its rules read it.</summary>
public sealed record DjAct(string Tool, Dictionary<string, object?> Args, DjControl? Control = null)
{
    public static DjAct Of(string tool, params (string Name, object? Value)[] args) => new(tool, args.Where(a => a.Value is not null).ToDictionary(a => a.Name, a => a.Value, StringComparer.Ordinal));
    public bool Same(DjAct b) => Tool == b.Tool && Control == b.Control && Args.Count == b.Args.Count && Args.All(a => b.Args.TryGetValue(a.Key, out var v) && Equals(v, a.Value));
}

/// <summary>A library's names, worked out once per library, so a name is looked up and never searched for.</summary>
sealed class DjShelf
{
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<IReadOnlyList<Track>, DjShelf> all = new();
    readonly int count; readonly ILookup<string, Track> titles, runs, albums, artists;
    public readonly IReadOnlyList<string> Artists;
    DjShelf(IReadOnlyList<Track> songs, Func<string, string> title, Func<string, string> key)
    {
        count = songs.Count; titles = songs.ToLookup(t => title(t.Title), StringComparer.Ordinal); runs = songs.ToLookup(t => key(DjPick.Plain(t.Title)).Replace(" ", ""), StringComparer.Ordinal);
        albums = songs.ToLookup(t => key(t.Album), StringComparer.Ordinal); artists = songs.ToLookup(t => key(Matching.PrimaryArtist(t.Artist)), StringComparer.Ordinal); Artists = artists.Select(g => g.Key).ToList();
    }
    public static DjShelf Of(IReadOnlyList<Track> songs, Func<string, string> title, Func<string, string> key)
    {
        if (all.TryGetValue(songs, out var have) && have.count == songs.Count) return have;
        var made = new DjShelf(songs, title, key); all.AddOrUpdate(songs, made); return made;
    }
    public IEnumerable<Track> Title(string key) => titles[key];
    /// <summary>By the letters alone: "sun rise".</summary>
    public IEnumerable<Track> Run(string key) => runs[key];
    public IEnumerable<Track> Album(string key) => albums[key];
    public IEnumerable<Track> By(string key) => artists[key];
}

/// <summary>
/// Loosely said requests read without a model (4q8): noise words, a slip put right in the same breath, several things in one sentence, names as they sound.
/// It is all or nothing: every part has to be understood and every name has to be one of the listener's own, else null and the model (or the older rules) go on.
/// Used unless FLACIE_DJ_TOOLS is "off".
/// </summary>
public sealed class DjReader(IDjAskUser u, DjReader.Names names, Track? cur, IReadOnlyList<Track> upNext, DjScene scene, IReadOnlyList<string> asked, Track? prev = null)
{
    string? lastAsked => asked.Count > 0 ? asked[^1] : null;
    /// <summary>The last request read again, with what was said before it: what "it" and "more" go back to.</summary>
    IReadOnlyList<DjAct> Before => before ??= asked.Count == 0 ? [] : new DjReader(u, names, cur, upNext, scene, [.. asked.SkipLast(1)], prev).Read(asked[^1]) ?? [];
    IReadOnlyList<DjAct>? before;

    /// <summary>How names are looked up in the listener's library: the engine's own ways, so a name means the same everywhere.</summary>
    public sealed record Names(Func<string, string?> Artist, Func<string, IReadOnlyList<Track>> Titles, Func<string, Playlist?> Playlist, Func<string, string?> Heard, Func<string, string> Key)
    {
        internal DjShelf Shelf { get; init; } = null!;
    }

    const string This = @"(?:this|it|that|(?:this|that) (?:song|track|one|tune)|the (?:song|track)(?: playing| thats on)?|whats (?:on|playing))";
    const string Bit = @"(?:(?:just|a|an?other|wee|tiny|little|bit|touch|tad|smidge|lot|loads|way|much|right|some|more|even|slightly|really|fair|good|notch|notches|couple of|few|hair|fraction|little bit) ?)*";
    const string Put = @"(?:add|ad|put|stick|chuck|bung|pop|throw|whack|sling|save|drop|shove|get)";
    const string Want = @"(?:(?:i |ive |im |we |weve |were )?(?:got |have |having |had )?(?:a |an )(?:real |bit of a |massive |sudden )?(?:hankering|craving|yearning|urge|itch|longing) (?:for|to (?:hear|play|listen to|have))|(?:i |we )?wouldnt say no to|(?:id|i would|i could) kill for|(?:im |i am )?itching (?:for|to hear)|(?:im |i am |were )?desperate (?:for|to hear)|(?:you know what )?(?:id|i would) (?:really )?(?:love|like|enjoy)|its time for|time for|bring on|cue up|cue|load up|fire up|crack on with|(?:start|begin|kick|open|lead|finish|end|close|follow) (?:us |it |that |this )?(?:off |up )?(?:with|by playing)|(?:is there |theres )?any chance (?:of|i could (?:hear|have|get)|we could (?:hear|have|get))(?: hearing| having| getting)?|(?:can|could|may) (?:i|we) (?:get|hear|have|listen to)|do me|see if you can (?:play|find))";
    const string PlayWord = @"(?:" + Want + "|" + @"(?:im |we are |were )?(?:in the mood for|after|gagging for|dying to hear|craving)|(?:i |we )?(?:could (?:murder|go for)|wouldnt mind(?: hearing)?|feel like(?: hearing| listening to)?)|any chance of(?: hearing)?|(?:(?:would|is) it (?:be )?possible|is there any way|would it be ok|be (?:nice|good|lovely)) to (?:hear|have|play|get|put on)|(?:let me|let us) hear|(?:lets )?go with|treat (?:me|us) to|play|plays|played|playing|put on|stick on|bung on|whack on|chuck on|pop on|bang on|throw on|sling on|get on|lets have|lets hear(?: it for)?|give me|give us|gimme|i want to hear|i wanna hear|id like to hear|id love to hear|i want to listen to|i fancy|i could do with|we need|i need|i want|hit me with|start playing|start|spin|listen to|can i have|can we have|can i hear|can we hear|how about|what about)";

    const RegexOptions Opt = RegexOptions.CultureInvariant;
    static Regex Rx(string s) => new("^(?:" + s + ")$", Opt);

    static readonly Regex Lead = new(@"^(?:(?:hey|hi|hiya|ok|okay|right|alright|so|oh|ooh|ah|yeah|yes|yep|well|and|then|now|also|just|please|dj|deejay|flacie|mate|actually|go on|no|nah|hmm|maybe|perhaps|definitely|quickly|first|firstly|second|secondly|third|thirdly|lastly|finally|possibly|kindly|lets|erm|um|uh) |(?:(?:can|could|would|will) you|i (?:want|need) you to|id like you to|(?:would |do )?you mind|mind|any chance (?:you could|of)|you can|you could|do me a favour and|be a (?:star|love|dear) and|(?:youd|you had|you) (?:better|best)|you might want to|(?:remind|tell) me(?= (?:what|who|when|how|which))|(?:would|will) it (?:kill|hurt) (?:you|ya) to|i think|i reckon|on second thoughts?|come to think of it|great|lovely|cool|perfect|brilliant|sweet|nope|anyway|anyways|sorry|listen|look|basically|in fact|oi|yo|aw|i was (?:just )?(?:wondering|hoping) (?:if )?you (?:could|can|would|might)|i wonder if you (?:could|can)|if you (?:could|can|would|wouldnt mind)(?: just)?|(?:is there any|any) way (?:you can|you could|to)|(?:is|would) it (?:be )?possible to|why dont you|how about you|go ahead and|feel free to|you should|you need to|can we|could we|shall we|time to|id (?:appreciate|love) it if you(?: could| would)?|ill have you|try and|try to) )+", Opt);
    static readonly Regex Tail = new(@"(?: (?:please|mate|thanks|thank you|cheers|ta|for me|for us|will you|would you|could you|can you|yeah|ok|okay|if you can|if you could|if you dont mind|if you like|if thats (?:ok|okay|alright)|while youre at it|as well|too|then|now|right now|quickly|quick|real quick|dj|bruv|pal|though|actually|i think|or something|or whatever|for a change|instead|to be honest|honestly|will do|is fine|is enough|is plenty|if possible|if thats possible|if youd be so kind|when you get a (?:sec|chance|minute)|my friend|buddy|man|darling|love|straight ?away|immediately|for (?:him|her|them|everyone|everybody|(?:the|my) (?:kids|guests|baby|boys|girls|lads|mum|dad|wife|husband|sister|brother|nan|gran|girlfriend|boyfriend|friend|friends|family|dog|cat))))+$", Opt);
    static readonly Regex Chatter = Rx(@"(?:(?:yeah|yes|yep|ok|okay|right|alright|oh|ooh|ah|hey|hi|hiya|hello|dj|well|so|no|nah|hmm|sorry|um|uh|er|erm|thanks|thank you|cheers|ta|please|mate|go on|lovely|great|nice|nice one|perfect|brilliant|actually|you know|honestly|to be honest|if you can|if you dont mind|will you|would you|could you|while youre at it|then|lets see|lets think|what was i saying|the whole lot|all of it|dont play (?:it|anything)(?: yet| now| though)?|no need to play it(?: yet| now)?|forget i said that|i dont mind what|anything will do|anyway|anyways|sorted|cool|sweet|so yeah|thats it|thats all|(?:a )?change of plans?|new plan|tell you what|you know what|scratch that|thats better|i dont (?:really )?(?:like|love) (?:it|this) (?:that|all that|so) much|if thats alright|i suppose|i guess|on second thoughts?|come to think of it|in there|never mind|nevermind|my bad|oops|whoops|hang on|hold on|wait) ?)+");
    static readonly Regex Cut = new(@" (?:, )?(?:(?:and )?(?:then )?after that|and then|then|and also|and|but|so(?= (?:can|could|please|just|play|put|turn|keep|stop|pause|skip|lets|make|stick)\b)|followed by|while youre at it)(?: ,)? | , ", Opt);
    /// <summary>What people say while they put themselves right, in any order and number: "oh no not that one", "no hang on", "or better make it".</summary>
    const string Sorry = @"(?:no|nah|nope|sorry|wait|actually|not (?:that|this|him|her|them)(?: one| song| playlist| list)?|i (?:mean|meant)|scratch that|make (?:it|that)|rather|better|the other (?:one|song|playlist|list|album)|(?:my|a) (?:bad|mistake)|(?:thats |its |was )?(?:a )?(?:bit|too|way too) (?:much|loud|quiet|low|high|far|long|short)|[^,]{1,30} (?:was|is) wrong|i (?:wanted|asked for|was after|said)|(?:on )?second thoughts?|come to think of it|thinking about it|tell a lie)";
    const string SorryToo = @"(?:" + Sorry + @"|oh|ah|er|or|hang on|hold on|just|well|still|even|yet|lets)";
    static readonly Regex Mended = new(@" , (?:" + SorryToo + @"(?: ,)? )*" + Sorry + @"(?:(?: ,)? " + SorryToo + @")*(?: , | )(?=\S)|(?: ,)? (?:(?:no|sorry|nah|wait|oh|actually|hang on) , ){2,}|(?: ,)? (?:no wait|wait no|no no|oh no wait|no sorry|sorry no|or no|no i mean|no i meant|(?:actually|no|or|sorry|wait)(?: ,)? make (?:it|that)|sorry i mean|sorry i meant|i mean|i meant|actually no|no actually|scratch that|make that|or rather|wait)(?: ,)? | , (?:no|sorry|nah|actually)(?: ,)? | (?:no|sorry|nah) , ", Opt);
    static readonly Regex SorryFirst = new(@"^(?:" + SorryToo + @"(?: ,)? )*" + Sorry + @"(?:(?: ,)? " + SorryToo + @")* , (?<x>\S.*)$", Opt);
    /// <summary>"If it's not too much trouble …" in front of a request.</summary>
    static readonly Regex Polite = new(@"^(?:if (?:its|it is|thats|that is|it isnt|thats) (?:not |no |all |ok|okay|alright|right|possible|cool|fine|easy)[^,]{0,30}?|if you (?:dont mind|wouldnt mind|get a (?:sec|minute|moment|chance)|have a (?:sec|minute|moment)))(?: ,)? (?=(?:can|could|may|might|would|will|id|i|play|put|turn|lets|please|stick|give|skip|stop)\b)", Opt);
    static readonly Regex NotThat = new(@"^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)*(?:(?:thats )?(?:the )?wrong(?: one| song| playlist| list| artist| band| album| track)?|thats not (?:it|the one|what i (?:said|meant|wanted|asked for))) (?:, )?(?:(?:i (?:meant|mean|said|wanted)|it was|(?:it |that )?(?:should (?:be|have been|go in)|was (?:meant|supposed) to be|needs to be|goes in)) (?:in |on |to )?)?(?<x>.+)$|^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)+(?:(?:not (?:that|this|him|her|them)(?: one| song)?) (?:, )?)?(?:i (?:meant|mean|said|wanted)|it was|the one i meant was) (?:, )?(?<x>.+)$|^(?:i (?:meant|mean|said)|i was after|make that) (?:, )?(?<x>.+)$|^(?:no|nah|nope) (?:, )?not (?:that|this|him|her|them)(?: one| song)? , (?<x>.+)$", Opt);
    static readonly Regex Again = Rx(@"(?:and )?(?:(?:a )?(?:bit|little|touch|tad|lot|loads) more|(?:some |even )?more|again|once more|one more time|and again|same again|still (?:not enough|too much)|keep going|more than that)");

    /// <summary>"Not gym, dinner", "dinner, not gym": one name of the last request for another.</summary>
    static readonly Regex Rather = new(@"^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)*(?:not|i didnt (?:say|mean)) (?:the |my )?(?<o>[^,]+) , (?:(?:i (?:said|meant|mean)|the|my) )*(?<x>[^,]+)$|^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)*(?:(?:i (?:said|meant|mean)|the|my) )*(?<x>[^,]+) ,? ?not (?:the |my )?(?<o>[^,]+)$", Opt);
    /// <summary>What else was said before the wish that counts: "no, i mean just turn it down".</summary>
    static readonly Regex Restart = new(@"^(?:(?:i mean|i meant|i said|sorry|just|no|nah|wait|actually|hang on|oh|erm|definitely|definately|deffo|only|tell you what|you know what|lets (?:go with|do|say|have)|go with|ill have|make (?:it|that)) (?:, )?)+(?=\S)", Opt);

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
        s = Regex.Replace(s, @"\b(half )?a dozen\b", m => m.Groups[1].Success ? "six" : "12");
        s = Regex.Replace(s, @"(?<=\d)\s*(?:%|per ?cent\b)", " percent");
        s = Regex.Replace(s, @"(?<!\d)[.:]|[.:](?!\d)|[,;!?…—–()""]+", " , "); s = Regex.Replace(s, @"[^\p{L}\p{N}&:., ]+", " ");
        s = Regex.Replace(s, @"\b(?:um+|uh+|uhm+|erm+|er|hmm+|you know|i dunno|i dont know)\b(?! (?:huh|oh)\b)", " ");
        // as it was heard: "paws the music", "cue the next one"
        s = Regex.Replace(s, @"\b(?:paws|pores|pours|pours|pose|pulse|porz|pawz|pause is) (?=(?:the |this )(?:music|song|track|tune)\b)|^(?:paws|pawz)(?= it$|$)", m => m.Value.EndsWith(' ') ? "pause " : "pause");
        s = Regex.Replace(s, @"\b(?:skit|skips|skid|scip|ship) (?=(?:this|that|the) (?:one|song|track|tune)\b)", "skip "); s = Regex.Replace(s, @"\b(?:valium|volumes|vol) (?=(?:up|down|to|at|\d)\b)", "volume "); s = Regex.Replace(s, @"\b(?:cue|que|q)(?: up)? (?=\S)", "queue "); s = Regex.Replace(s, @"\bplay ?list\b", "playlist");
        s = Regex.Replace(s, @"\bafter (?:the (?:current|present) (?:one|song|track)|(?:the one|whats) (?:thats )?(?:on|playing)(?: now)?)\b", "after this");
        s = Regex.Replace(s, @"\bthe (?:one|song|track|tune) (?:(?:thats|that is|which is|youre|you are) )?(?:on|playing)(?: right)?(?: now| at the moment)?(?= ,|$| (?:and|to|in|into|on|from|then)\b)", "this one");
        s = Regex.Replace(s, @"(?<=\b(?:by|from|of|like) )(?:(?:this|that|the same|the) )(?:guy|bloke|lad|man|woman|girl|lady|band|lot|group|singer|artist|fella|chap|people|guys|duo)(?= ,|$| (?:and|please|on|have|do|did)\b)", "them");
        s = Regex.Replace(s, @"(?<=\S )(?:whats (?:her|his|their|its) (?:name|names|face)|whatshername|whatshisname|whatsisname|thingy|whatsit)(?: ,)? (?=\S)", "");
        s = Regex.Replace(s, @"\s+", " ").Trim(); s = Regex.Replace(s, @"(?: ?, ?)+", " , ").Trim(' ', ',');
        return s;
    }

    static readonly Regex Once = new(@"^(?:(?:and|so|but|well|oh|yeah|back then|once) )*(?:i|we|he|she|they|you|it|everyone|people|(?:my|our|the|his|her) \w+(?: and i)?) (?:(?:always|never|just|only|both|all) )?(?:used to|would always|would never|went to|had to|(?:was|were) (?!wondering|hoping|thinking|after)\w+ing)\b[^,]*$", Opt);
    /// <summary>"We used to play some radiohead in the band": one sentence about then, and nothing asked now.</summary>
    public static bool Tells(string text) => Once.IsMatch(Clean(text));

    /// <summary>A part was passed over that sounded like a request: said, never hidden.</summary>
    public bool Missed { get; private set; }
    /// <summary>The words of it, when short enough to say back.</summary>
    public string? MissedPart { get; private set; }
    static readonly Regex ThatOn = new(@" , (?:it was |its |its called |it was called |called |that was )?(?<x>[^,]+) , (?:so |and )?(?:(?:can|could) you )?(?:(?:find|get) (?:it|that)(?: for me)? and )?(?:play|put|stick|bung|whack|pop) (?:that|it|that one)(?: on)?(?: please| for me| would you)*$", Opt);
    static readonly Regex Wish = new(@"(?<!\b(?:a|the|my|phone|another) )\b(?:play|put|add|turn|skip|stop|pause|shuffle|queue|make|open|show|save|take|remove|move|set|call|rename|delete|like this|dim|send|ring|order|book|remind)\b", Opt);
    static readonly Regex NotThis = new(@"\b(?:dont|do not|never|not|without|stop|instead of|unless|if|told|said|asked)\b(?: \w+)? (?:play|put|add|turn|skip|stop|pause|shuffle|queue|make|open|save|take|remove|move|playing)\b", Opt);

    /// <summary>"Carry on like that and you'll be in trouble": said to someone in the room.</summary>
    static readonly Regex Warning = new(@"^(?:youll|you will|youre going to|youre gonna|ill|im going to|im gonna|therell|there will) (?:\w+ )?(?:be (?:in trouble|sorry|late|sick|grounded|trouble|tears)|regret|end up|get (?:it|told|a smack|hurt)|have (?:you|an accident)|tell (?:your|mum|dad)|scream|go mad)\b", Opt);

    static readonly Regex PlayIt = new(@" , (?:(?:so|and|anyway|but|then|well|please) )*(?:(?:can|could|would|will) (?:you|we) )?(?:please |just |maybe )?(?:play|put|stick|bung|whack|pop|chuck|get|lets (?:have|hear)|give (?:us|me)|id (?:love|like) to hear|i want to hear|i need to hear|i fancy) (?:it|that|that one|that song|them|him|her|(?:some|a bit) of (?:it|that|them|his|hers|theirs)|(?:some of )?(?:her|his|their) (?:stuff|songs|music))(?: on)?(?: now| again)?$", Opt);
    static readonly Regex Told = new(@"\b(?:said|says|say|asked|ask|asking|told|tell|tells|telling|was like|goes|shouted|shouting|texted|wrote|wondering|if|what|how|why|when|where|who)\b[^,]{0,24}$", Opt);

    /// <summary>The one name of theirs in a story, as words to play it by: the longest, and the last of those. Null when it is not clear which.</summary>
    string? Mentioned(string story)
    {
        foreach (var part in story.Split(" , ").Reverse())
        {
            var ws = part.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            for (var n = Math.Min(7, ws.Length); n > 0; n--)
            {
                var found = new HashSet<string>(StringComparer.Ordinal);
                for (var i = 0; i + n <= ws.Length; i++)
                {
                    var x = string.Join(' ', ws[i..(i + n)]); if (n == 1 && x.Length < 4 || DjAskRules.NoName(x)) continue;
                    if (names.Artist(x) is { } a) found.Add(Clean(a));
                    else if (names.Titles(x) is { Count: > 0 } t) { if (t.Select(y => names.Key(Matching.PrimaryArtist(y.Artist))).Distinct().Count() > 1) return null; found.Add($"{Clean(DjPick.Plain(t[0].Title))} by {Clean(t[0].Artist)}"); }
                    else if (Album(x, null) is { } al) found.Add($"the album {Clean(al.Album)} by {Clean(al.Artist)}");
                    else if (Regex.IsMatch(x, @"\S (?:playlist|list)$") && List(x) is { } pl) found.Add($"the {Clean(pl.Name)} playlist");
                }
                if (found.Count > 0) return found.Count == 1 ? found.First() : null;
            }
        }
        return null;
    }

    /// <summary>For when there is no model to ask, or it gave nothing: a story around the request is passed over ("people are coming at seven, so put the dinner playlist on").</summary>
    public IReadOnlyList<DjAct>? ReadLoosely(string text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 400) return null;
        var clean = Clean(text); var end = Tail.Replace(clean, "");
        // "is it ok computer or something, the radiohead album, play that"
        if (PlayIt.Match(end) is { Success: true } that && Pieces(end[..that.Index]) is { } whole0) return [DjAct.Of("play", ("what", whole0.What), ("by", whole0.By), ("kind", whole0.Kind))];
        var s = Regex.Replace(ThatOn.Replace(clean, " , play ${x}"), @" so (?=(?:after|when|once|you|youd|can|could|please|play|put|turn|stop|pause|skip|add|lets|get|stick|bung|whack|chuck|how|what|give|i|we|drop|lower|raise|crank|set|queue|shuffle|open|maybe|perhaps|start|make|like|save|take|remove|move) )", " , ");
        // the recogniser leaves the pauses out: "the baby is asleep can you turn it down"
        var whole = s; s = Regex.Replace(s, @"(?<=[^ ,]) (?=(?:can|could|would|will) you )", m => Told.IsMatch(whole[..m.Index]) ? " " : " , ");
        if (Regex.Match(s, @"^(?<a>.+) (?:because|cause|cos|coz|cuz|otherwise|or else) .+$") is { Success: true } why && !why.Groups["a"].Value.Contains(" , ") && All(why.Groups["a"].Value) is { } plain) return plain;
        var bare = Tail.Replace(s, ""); if (PlayIt.Match(bare) is { Success: true } it && Mentioned(bare[..it.Index]) is { } name) s = bare[..it.Index] + " , play " + name;
        if (Mended.Matches(s) is { Count: > 0 } slips) { var (b4, last) = (s[..slips[^1].Index], s[(slips[^1].Index + slips[^1].Length)..]); return Told.IsMatch(b4) || NotThis.IsMatch(b4) ? null : All(Restart.Replace(last, "")); }
        var cuts = Cut.Matches(s); if (cuts.Count is 0 or > 14) return null;
        var starts = cuts.Select(c => c.Index + c.Length).Prepend(0).ToList(); var ends = cuts.Select(c => c.Index).Append(s.Length).ToList();
        var acts = new List<DjAct>(); var passed = false; var behind = -1;
        for (var i = 0; i < starts.Count;)
        {
            var next = i + 1;
            for (var j = Math.Min(starts.Count, i + 4) - 1; j >= i; j--)
                if (s[starts[i]..ends[j]].Trim(' ', ',') is { Length: > 0 } part && (Part(part) ?? (i == j ? Loosely(() => Part(part)) : null)) is { } got && got.All(Can))
                {
                    if (passed && Regex.IsMatch(part, @"\b(?:it|its|that|them|those)\b") && got.Any(a => !(a.Tool == "play" && a.Args.GetValueOrDefault("what") is string named && part.Contains(Clean(named), StringComparison.Ordinal) || a.Tool is "volume" or "sleep" || a.Tool == "playback" && a.Args["do"] is "pause" or "resume" || a.Tool is "playlist_add" or "like" && Regex.IsMatch(s[..starts[i]], @"\b(?:heard|love|like|know|remember) this\b")))) return null;
                    acts.AddRange(got); behind = next = j + 1; break;
                }
                // "start with sunrise and then those sweet words": only a name, right behind something to play
                else if (j == i && behind == i && acts[^1] is { Tool: "play" } first && Also(s[starts[i]..ends[i]].Trim(' ', ',')) is [{ Tool: AlsoPlay } b])
                {
                    var soon = first.Args.GetValueOrDefault("when") is "next"; acts.Insert(soon ? acts.Count - 1 : acts.Count, new("play", new(b.Args) { ["when"] = soon ? "next" : "last" })); behind = next;
                }
                else if (j == i && !Chatter.IsMatch(part = s[starts[i]..ends[i]].Trim(' ', ','))) { if (NotThis.IsMatch(part) || Warning.IsMatch(part)) return null; passed = true; if (Wish.IsMatch(part) || acts.Count > 0 && Music(part, false) is not null) { MissedPart = Missed ? null : Tail.Replace(Lead.Replace(part, ""), ""); Missed = true; } }
            i = next;
        }
        return acts.Count is > 0 and <= DjToolRun.MostTools ? acts : null;
    }

    /// <summary>Everything asked, in order; null when any part of it is not sure.</summary>
    public IReadOnlyList<DjAct>? Read(string text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 300) return null;
        var s = Polite.Replace(Clean(text), ""); if (s.Length == 0) return null;
        // "a bit more": the last thing once more, when that was a turn of a knob
        if (Again.IsMatch(Lead.Replace(s, "")) && Before is { Count: > 0 } last)
            return last.Count == 1 && last[0] is { Tool: "volume", Args: var v } && v.ContainsKey("change") || last is [{ Control: { What: "speed" or "eq" or "skip", Arg: [.., '+' or '-'] or ['-' or (>= '0' and <= '9'), ..] } }] ? last : null;
        // "not gym, dinner"
        if (Rather.Match(s) is { Success: true } swap && lastAsked is { Length: > 0 } && Clean(lastAsked) is var then && Regex.Replace(then, @"\b" + Regex.Escape(swap.Groups["o"].Value) + @"\b", swap.Groups["x"].Value.Replace("$", "$$")) is var put && put != then && All(put) is { } right) return Redone(right);
        // "i said dreams not levels"
        if (Regex.Match(s, @"^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)*i (?:said|meant|wanted|asked for) (?<x>[^,]+?)(?: ,)? (?:and )?not (?<o>[^,]+)$") is { Success: true } meant && names.Titles(meant.Groups["x"].Value + " not " + meant.Groups["o"].Value).Count == 0)
            return (lastAsked is { Length: > 0 } ? Redone(Mend(Clean(lastAsked), meant.Groups["x"].Value)) : null) ?? All(meant.Groups["x"].Value) ?? All("play " + meant.Groups["x"].Value);
        // "no, not that, i meant …": the last request with the right name in it
        if (NotThat.Match(s) is { Success: true } not) return (lastAsked is { Length: > 0 } ? Redone(Mend(Clean(lastAsked), not.Groups["x"].Value)) : null) ?? All(not.Groups["x"].Value);
        // "no, the other one, dinner": the last request with this name in it, unless it is a request of its own
        if (Regex.Match(s, @"^(?:(?:no|nah|nope|oh|sorry|wait) (?:, )?)*[^,]{1,30} (?:was|is) wrong , (?:i (?:wanted|meant|said|asked for) )?(?<x>[^,]+)$") is { Success: true } bad0 && lastAsked is { Length: > 0 }) return Redone(Mend(Clean(lastAsked), bad0.Groups["x"].Value));
        if (Regex.Match(s, @"^(?:(?:oh|no|thats|its|ok|a|bit|way|far|too|still|slightly) )+(?:much|loud|quiet|low|high|long|short)(?: that)? , (?:(?:make|set|put) (?:it|that) )?(?:to |at )?(?<x>[^,]+)$") is { Success: true } far0 && Before is [.., { Tool: "volume" or "sleep" }] && Mend(Clean(lastAsked!), far0.Groups["x"].Value) is { } nearer) return nearer;
        if (SorryFirst.Match(s) is { Success: true } sorry && lastAsked is { Length: > 0 } && Before is [.., var wrong] && wrong.Tool is "play" or "playlist_add" or "volume" or "sleep" && Cuts(sorry.Groups["x"].Value) is null && Mend(Clean(lastAsked), sorry.Groups["x"].Value) is { } better) return Redone(better);
        if (Mended.Matches(s) is { Count: > 0 } slips)
        {
            var at = slips[^1]; var before = s[..at.Index].Trim(' ', ','); var after = s[(at.Index + at.Length)..].Trim(' ', ',');
            after = Regex.Replace(after, @"(?: , " + SorryToo + ")+$", "");
            for (var i = slips.Count - 2; i >= 0; i--) before = s[..slips[i].Index].Trim(' ', ',');   // only the last wish counts
            if (slips.Count > 1 && before.EndsWith(" " + after, StringComparison.Ordinal) && All(before) is { } first0) return first0;   // and back to the first
            if (before.Length > 0 && after.Length > 0) 
            {
                // "no that's too low, forty", "no, tell you what, dreams": the reason in between is no wish
                for (var x = after; ;)
                {
                    if ((Mend(before, x) ?? (Restart.Replace(x, "") is var short0 && short0 != x ? Mend(before, short0) : null)) is { } mended) return mended;
                    if (x.IndexOf(" , ", StringComparison.Ordinal) is > 0 and var comma) x = x[(comma + 3)..]; else break;
                }
                return null;
            }
        }
        // "play some jazz", "no, rock"
        if (Regex.Match(s, @"^(?:no|nah|nope)(?: , | )(?:no , )?(?<x>[^,]+)$") is { Success: true } rather && lastAsked is { Length: > 0 } && Before is [.., { Tool: "play" }] && All(rather.Groups["x"].Value) is null or [{ Tool: "play" }] && Mend(Clean(lastAsked), rather.Groups["x"].Value) is [{ Tool: "play" }] instead) return instead;
        return All(s) ?? Further(s) ?? (Regex.Replace(s, @"\b(\w+(?: \w+){0,3})(?: ,)?(?: \1\b)+", "$1") is var once && once != s ? All(once) : null) ?? Bare(s);
    }

    /// <summary>A sentence nobody could read, once more with a plain name ("sunrise by norah jones", "the gym playlist") taken as a wish to hear it.</summary>
    IReadOnlyList<DjAct>? Bare(string s)
    {
        byName = true; var kept = new Dictionary<string, List<DjAct>?>(read); read.Clear();
        try { return All(s); } finally { byName = false; read.Clear(); foreach (var (k, v) in kept) read[k] = v; }
    }
    bool byName;
    static readonly Regex NameAlone = new(@"^(?:(?:just|only|maybe) )*(?:the |that |this |my )?(?:one )?(?:(?<s>song|track|tune|album|record|playlist) )?(?:called )?(?<x>.+?)(?<l>(?: playlist| list| mix| album)?(?: on shuffle| shuffled)?)$", Opt);
    DjAct? Alone(string said)
    {
        if (Regex.Match(said, "^(?:some|a (?:little )?bit of|a little|a few|more) (?<x>.+)$") is { Success: true } some) return Play(some.Groups["x"].Value);
        if (said.Split(' ').Length is < 2 or > 9 || NameAlone.Match(said) is not { Success: true } m) return null;
        var (kind, x) = (m.Groups["s"].Value, m.Groups["x"].Value); var list = kind == "playlist" || Regex.IsMatch(m.Groups["l"].Value, "list|mix");
        if (list) return List(x) is { } p ? DjAct.Of("play", ("what", p.Name), ("kind", "playlist"), ("shuffle", m.Groups["l"].Value.Contains("shuffle") ? true : null)) : null;
        if (kind is "song" or "track" or "tune") return names.Titles(x).FirstOrDefault() is { } t ? DjAct.Of("play", ("what", DjPick.Plain(t.Title)), ("by", t.Artist), ("kind", "song")) : null;
        // a name alone may be talk; a song with who it is by is not
        return (Regex.IsMatch(x, " (?:by|from) ") ? Music(x, false) : Pieces(x)) is { Kind: "song" or "album", By: not null } a ? DjAct.Of("play", ("what", a.What), ("by", a.By), ("kind", a.Kind)) : null;
    }

    /// <summary>The last request again with another name in it: what went in a list or the queue by the wrong one comes out first.</summary>
    IReadOnlyList<DjAct>? Redone(IReadOnlyList<DjAct>? now) => now is [{ Tool: "playlist_add" or "play" } a] && scene.Hands && Before is [{ } was] && was.Tool == a.Tool && !was.Same(a)
        && (a.Tool == "playlist_add" || was.Args.GetValueOrDefault("when") is "next" or "last") ? [DjAct.Of("undo"), a] : now;

    /// <summary>"and dreams too", "make it lady gaga": only a name, so it goes on with the last thing asked.</summary>
    IReadOnlyList<DjAct>? Further(string s)
    {
        if (lastAsked is not { Length: > 0 } asked || Before is not [.., var last]) return null;
        var said = s.Replace(" , ", " ");
        if (Regex.Match(Lead.Replace(said, ""), @"^(?:make|change|switch|swap) (?:it|that)(?: to| for)? (?<x>.+?)(?: instead| then)?$") is { Success: true } other) return Mend(Clean(asked), other.Groups["x"].Value);
        if (Regex.Match(said, @"^(?:(?:oh|ok|yeah|yes) )?(?:and|also|plus)(?: then| also)? (?<x>.+?)(?: too| as well| please)*$") is not { Success: true } more) return null;
        var x = more.Groups["x"].Value;
        if (Shared(Clean(asked), x) is [var shared] && Can(shared)) return [shared];
        x = Regex.Replace(x, " (?:after|behind|following) (?:it|that|that one|this)$", "");
        var act = last.Tool switch
        {
            "play" => Play(x, last.Args.GetValueOrDefault("when") is "next" && x == more.Groups["x"].Value ? "next" : "last"),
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
    IReadOnlyList<DjAct>? All(string s) => Cuts(s) ?? (loose ? null : Loosely(() => Cuts(s)));
    /// <summary>What a name sounds like goes past every name in the library (tens of milliseconds in a large one), so only the first, strict reading asks for it, and only for a few names short enough to be one.</summary>
    string? Heard(string said) => loose || byName || Clause.IsMatch(said) || said.Count(c => c == ' ') > (said.Contains(" by ") ? 9 : 4) || sounded.Count >= MostHeard && !sounded.ContainsKey(said) ? null : sounded.TryGetValue(said, out var was) ? was : sounded[said] = names.Heard(said);
    readonly Dictionary<string, string?> sounded = new(StringComparer.Ordinal);
    static readonly Regex Clause = new(@"^(?:i|we|he|she|they|it|the \w+ (?:is|are|was|were)) \w+ \w+", Opt);   // a sentence, no name
    const int MostHeard = 10;
    /// <summary>In the second reading a clause may stand in any sentence, as long as what it asks is plainly about the music.</summary>
    bool loose;
    T? Loosely<T>(Func<T?> read) where T : class { loose = true; try { return read(); } finally { loose = false; } }
    IReadOnlyList<DjAct>? Cuts(string s)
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
                var one = Chatter.IsMatch(part) ? [] : i > 0 && PlayThat.IsMatch(part) ? [DjAct.Of(AlsoIt)] : n > 1 && Undone(part) ? [] : Part(part) ?? (i > 0 ? Shared(s[starts[i - 1]..ends[i - 1]].Trim(' ', ','), part) ?? Also(part) : null);
                if (one is not null && From(j + 1) is { } rest) got = one is [{ Tool: "undo" }] && rest is [{ Tool: "undo" }, ..] ? rest : [.. one, .. rest];
            }
            return known[i] = got;
        }
        return From(0) is { Count: > 0 and <= DjToolRun.MostTools } all && Joined(all) is { } joined && joined.All(Can) ? joined : null;
    }

    const string AlsoPlay = "also", AlsoShuffled = "shuffled", AlsoIt = "it";
    static readonly Regex PlayThat = Rx(@"(?:(?:can|could|would|will) you |just |then |please )*(?:play|put|stick|bung|whack|pop|start) (?:it|that|that one|them)(?: on)?(?: now| please| for me)*");
    /// <summary>"… and play it": what was named just before, or nothing more when that plays already. Null when nothing was named.</summary>
    static List<DjAct>? It(List<DjAct> done) => done is not [.., var a] ? null : a.Tool switch
    {
        "play" => [], "playlist_make" when a.Args.GetValueOrDefault("name") is string n => [DjAct.Of("play", ("kind", "playlist"), ("what", n))],
        "my_music" or "song_facts" or "playlist_add" or "like" when (a.Args.GetValueOrDefault("of") ?? a.Args.GetValueOrDefault("song") ?? a.Args.GetValueOrDefault("what")) is string what and not "this" => [DjAct.Of("play", ("what", what))], _ => null,
    };
    /// <summary>"Save this to my likes and also to the road trip list": what begins with "to" or "in" goes with the verb before it.</summary>
    List<DjAct>? Shared(string before, string part)
    {
        if (!Regex.IsMatch(part = Regex.Replace(part, "^(?:(?:also|then|even) )+", ""), @"^(?:to|in|into|on|onto|from|off|out of) \S")) return null;
        var ws = before.Split(' ');
        for (var k = ws.Length - 1; k > 0; k--) if (Parts(string.Join(' ', ws[..k]) + " " + part) is { } got) return got;
        return null;
    }
    /// <summary>Only a name, or only "shuffled": it means something after a "play" (<see cref="Joined"/>), and nothing by itself.</summary>
    List<DjAct>? Also(string part)
    {
        var w = Tail.Replace(Lead.Replace(part.Replace(" , ", " ") + " ", "").Trim(), "");
        if (Regex.IsMatch(w, "^(?:shuffled|on shuffle|shuffle it|in any order)$")) return [DjAct.Of(AlsoShuffled)];
        w = Regex.Replace(w, @"(?<=\S) after that$", "");
        return w.Length > 0 && !Regex.IsMatch(w, "^(?:it|that|this|them|those|these)\b") && (Music(w, false) ?? Genre(w)) is { } m ? [DjAct.Of(AlsoPlay, ("what", m.What), ("by", m.By), ("kind", m.Kind))] : null;
    }

    /// <summary>"Play dreams, then hello": the names said after it follow it in the order they were said. Null when there is nothing for them to follow.</summary>
    static List<DjAct>? Joined(List<DjAct> all)
    {
        var done = new List<DjAct>();
        for (var i = 0; i < all.Count; i++)
        {
            // the same said twice in other words ("not that, take it out") is done once
            if (i > 0 && all[i].Tool is "queue_remove" or "like" && all[i].Same(all[i - 1])) continue;
            // "i'm not feeling this, next please": one song further, not two
            if (i > 0 && all[i] is { Tool: "playback" } on && on.Args.GetValueOrDefault("do") is "next" && all[i].Same(all[i - 1])) continue;
            if (all[i].Tool is AlsoPlay or AlsoShuffled) return null;
            if (all[i].Tool == AlsoIt) { if (It(done) is { } it) done.AddRange(it); else return null; continue; }
            // "some quiet, turn the music off": the last word is that it stops
            if (all[i] is { Tool: "playback" } stop && stop.Args.GetValueOrDefault("do") is "pause" && done is [.., { Tool: "play" } loud] && !loud.Args.ContainsKey("when")) done.RemoveAt(done.Count - 1);
            var (a, names) = (all[i], new List<DjAct>());
            if (a.Tool == "play" && !a.Args.ContainsKey("when") && done.Any(x => x.Tool == "play")) a = new(a.Tool, new(a.Args) { ["when"] = "last" });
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

    /// <summary>"Don't turn it off, just turn it down": what is not to be done is nothing to do, and no reason to leave the rest.</summary>
    bool Undone(string part) => Regex.Match(part, "^(?:(?:no|oh|please|just|but) )*(?:dont|do not|no need to|never) (?<x>.+)$") is { Success: true } m && Parts(part) is null && Parts(m.Groups["x"].Value) is not null;
    List<DjAct>? Part(string said) => (Parts(said) ?? Retold(said) ?? (loose ? Inside(said) : null)) is { } got && !(got.Any(a => FreeText(a) && RunsOn.IsMatch(a.Tool == "playlist_make" ? a.Args.GetValueOrDefault("name") is string n ? n.ToLowerInvariant() : "" : said))) ? got : null;
    // ------------------------------------------------ the sentence around a request

    static HashSet<string> Words(string s) => [.. s.Split(' ', StringSplitOptions.RemoveEmptyEntries)];
    /// <summary>Words that carry no wish of their own. Before the verb or the name only these may stand; one other word ("she", "did", "when") and it is a story, not a request.</summary>
    static readonly HashSet<string> Around = Words("""
        i id you youd we us me it its if not too much trouble bother problem would could can will might may should do be is able to want like love need appreciate grateful glad happy nice great good lovely kind enough so reckon think suppose guess
        maybe perhaps possibly just please wondering hoping wonder hope chance way any there possible ok okay alright mind dont wouldnt a an the favour sec second minute moment now right well honestly dj flacie go ahead help let lets
        rather prefer actually really see try that for of with one thing all what how about know bit some little something today tonight im ive weve got get have having having wanting had feel feeling felt fancy craving mood hear hearing listen listening
        up this got music song songs tune tunes in maybe kinda sort proper only time bring treat myself ourselves best better perfect ideal amazing brilliant fantastic tell ya mate oh yeah at being more
        """);
    static readonly HashSet<string> Wishing = Words("want wanting need fancy craving mood hear hearing listen listening prefer rather how lets let great perfect ideal nice good lovely brilliant amazing fantastic feel feeling");
    static readonly HashSet<string> Verbs = Words("play put stick bung whack chuck pop bang throw sling turn stop pause skip add save like love heart favourite shuffle queue line make create build start open show take remove delete drop lower raise crank bring knock set switch shut kill clear move bump cut lose get give mute unmute repeat loop resume find fetch rename swap nudge go jump cancel tell");
    static string Base(string w)
    {
        if (Verbs.Contains(w)) return w;
        foreach (var end in new[] { "ing", "ed", "s" })
            if (w.Length > end.Length + 2 && w.EndsWith(end, StringComparison.Ordinal) && w[..^end.Length] is var b)
            {
                if (Verbs.Contains(b)) return b; if (Verbs.Contains(b + "e")) return b + "e";
                if (b.Length > 2 && b[^1] == b[^2] && Verbs.Contains(b[..^1])) return b[..^1];
            }
        return w;
    }
    /// <summary>"If it's not too much trouble", "would you mind": a no that is only manners. Any other no before a verb turns the request round.</summary>
    static readonly Regex Manners = new(@"\b(?:if )?(?:its |thats )?(?:not|no) (?:too )?(?:much )?(?:of )?(?:a |an )?(?:trouble|bother|problem)\b|\b(?:dont|wouldnt) mind\b|\bwhy dont (?:you|we)\b", Opt);
    static readonly Regex No = new(@"\b(?:not|dont|wouldnt|no)\b", Opt);
    static readonly Regex AfterThis = new(@"^(?:after|when|once|as soon as) (?:(?:this|it|that)(?: one| song| track)?|the song|this ones|its)(?: is| has|s)?(?: (?:finish|finishes|finished|ends|ended|done|over|stops|been))* (?:(?:can|could|would|will) you |please |just |then )*(?<x>\S.+)$", Opt);
    static readonly Regex Closing = new(@"(?: (?:or (?:something|anything|somebody|someone|whatever)(?: (?:like|along) (?:that|this|them|those lines))?|(?:would|will) (?:be|do|hit the spot|go down)(?: (?:really|very|so|just|absolutely))?(?: (?:nice|nicely|good|great|lovely|well|perfect|perfectly|fine|ideal|amazing|brilliant|the trick))?|if (?:youve|you have|weve|we have|ive|i have) got (?:it|any|some|that|one|them)|if (?:its|thats) (?:there|in there|on here|not too much (?:trouble|bother))|right about now|about now|at the moment|next door|for (?:a while|a bit|a minute|a moment|a sec|now|the moment|the time being)|or so|or thereabouts|ish|(?:there )?(?:for )?(?:just )?a (?:second|sec|minute|moment|tick)|(?:kind|sort|type) of (?:a )?(?:day|night|evening|morning|afternoon|weather|mood|vibe)|i (?:think|reckon|guess|suppose)))+$", Opt);

    /// <summary>Verbs that mean the same, each family told by one of its own. Tried only on what was not understood, and what comes out must be a whole request about music of theirs.</summary>
    static readonly (Regex Rx, string As)[] Families =
    [
        (new("^(?:bin|ditch|scrap|chuck|kick|yank|pull|cut|lose|drop|strike|knock|boot|whip|wipe|shift|take|clear|throw|cross|toss|axe|ax|nix|forget about|get (?:shot|shut|rid) of|do away with)(?: off| out| away)? (?=\\S)", Opt), "remove "),
        (new("^(?:leave|keep) (?<x>.+?) out(?: of (?:it|this|there))?$", Opt), "remove ${x}"),
        (new("^(?:move|get|go|pass|jump|hop)(?: on| along| past| over| off)*(?: from| of)? (?:this|it|that)(?: one| song| track| tune)?$", Opt), "skip this"),
        (new("^(?:(?:go|move|roll|segue|switch|change|flip|head|dive|slide|lead|fade)(?: back| over| straight| on)*(?: into| onto| to)|blast(?: out)?|find(?: me)?|grab(?: me)?|get(?: me| us)?|rustle up|sort (?:me|us) out with|hook (?:me|us) up with|serve up|let rip with|give (?:it |us |me )?|see to it that we hear|follow (?:it|that|this) (?:up )?with|put|stick|bung|whack|pop|chuck|have|run|do|bust out|dig out|wheel out|break out|roll out) (?=\\S)", Opt), "play "),
        (new("^(?:slot|slip|tuck|file|lob|plonk|plop|park|include|place|drop|copy|log|note|squeeze|shift|move|send) (?=\\S)", Opt), "put "),
        (new("\\b(who|what) (this|it|that)(?: song| one| tune| track)? (is|was)\\b", Opt), "$1 $3 $2"),
        (new("^(?:you |ya )?(?:cant|can never) (?:go wrong with|beat|say no to) |^(?:hmm |i |im |i am |we |were )*(?:was |were )?(?:more )?(?:thinking|hoping for|leaning towards|up for|down for|feeling)(?: more| of| about| along the lines of| like| maybe| perhaps)* (?=\\S)|^(?:today|tonight|it|this) (?:feels|sounds|looks) like (?:a |an )?", Opt), "play "),
        (new("^(?:i (?:want|need|would like)|id like|have|let|get|make) (?:the music|it|everything) (?:to )?(?:go off|stop|turn off|switch off|finish|end|shut off)\\b", Opt), "stop"),
        (new("^(?:(?:go|turn|get|put|set|take|bring)(?: it| us)?(?: up| down)? (?:to|at) )?(?<n>\\S+(?: \\S+)??)(?: percent)? volume$", Opt), "volume ${n}"),
        (new("^(?:give|show) (this|it|that)(?: one| song| tune)?(?: some| a bit of| a lot of)? love", Opt), "like $1"),
    ];

    /// <summary>A part that was not understood as it stands, told plainly: the sentence around it taken off, the verb in its plain form, "after this finishes" at the end. What is left is read by the same rules, so each rule needs to know only the plain way.</summary>
    List<DjAct>? Retold(string said)
    {
        var s = said.Replace(" , ", " ");
        if (!No.IsMatch(Manners.Replace(s, "")) && Louder(Tail.Replace(Lead.Replace(s + " ", "").Trim(), "")) is { } loud) return [loud];
        if (AfterThis.Match(Lead.Replace(s, "")) is { Success: true } wait && (Parts(wait.Groups["x"].Value + " after this") ?? Parts(wait.Groups["x"].Value + " after this song")) is { } then) return then;
        if (Closing.Replace(s, "") is var open && open != s && open.Contains(' ') && Parts(open) is { } opened) return opened;
        s = Tail.Replace(open, "");
        foreach (var (rx, plain0) in Families) if (rx.Replace(Lead.Replace(s, ""), plain0, 1) is var kin && kin != Lead.Replace(s, "") && Parts(kin) is { } same) return same;
        var ws = s.Split(' ', StringSplitOptions.RemoveEmptyEntries); if (ws.Length is < 2 or > 30) return null;
        var n = 0; while (n < ws.Length && Around.Contains(ws[n]) && !(Verbs.Contains(ws[n]) && (n == 0 || ws[n - 1] == "you"))) n++;
        if (n == ws.Length) n--;
        var frame = string.Join(' ', ws[..n]); if (No.IsMatch(Manners.Replace(frame, "")) || said.IndexOf(" , ", StringComparison.Ordinal) is > 0 and var pause && pause < frame.Length && Parts(said[..pause]) is not null) return null;
        // "i'd appreciate it if you turned the music off": a verb, and what it is done to
        if (Base(ws[n]) is var verb && Verbs.Contains(verb))
        {
            var rest = ws[(n + 1)..]; if (rest.Length == 0 && !ws[..n].Contains("you")) return null;
            var plain = string.Join(' ', rest.Prepend(verb)); if (plain != s && (Parts(plain) ?? (Louder(plain) is { } l ? [l] : null)) is { } did) return did;
        }
        // "all i want is a bit of metallica": a wish, and a name of theirs. The name may begin with a word of the sentence ("the chain", "so what")
        for (var i = n; i > 0 && i >= n - 4; i--)
            if (ws[..i].Any(Wishing.Contains) && (Play(string.Join(' ', ws[i..])) ?? (ws[..i].Contains("something") ? Feel(string.Join(' ', ws[i..])) : null)) is { } wish) return [wish];
        return null;
    }

    /// <summary>Words before a request that make it somebody else's, something past, a question or a no.</summary>
    static readonly HashSet<string> Story = Words("after before later minutes minute hour hours tomorrow she he they said says saying told telling asked her him his their was were did didnt had went never not dont cant couldnt wont isnt when while because who whom why where how ill shes hes theyre theyll youll youd used last yesterday unless until whether whoever");
    static readonly Regex LongAgo = new(@"^(?:i |we |ive |weve |its |it has |its been )*(?:(?:havent|have not|aint|never) (?:really )?(?:heard|listened to|played|had|put on)|(?:been )?(?:ages|years|a while|a long time|forever|months|weeks) since (?:i|we) (?:last )?(?:heard|listened to|played|had)) (?:any |some |a bit of )?(?<x>.+?)(?: on)?(?: (?:in|for) (?:ages|years|a while|a long time|forever|months|weeks|so long|yonks)(?: now)?)?$", Opt);
    static readonly Regex SomeOf = new(@"(?:^| )(?:some|any|a bit of|a little|a spot of|a dose of|a dash of|a few|more|plenty of|lots of|nothing but|none other than) (?<x>\S.*)$", Opt);
    /// <summary>A clause with a request somewhere in it, whatever stands before: only what names the music itself counts ("the volume", "the next song", a name of theirs), never a bare "turn it off".</summary>
    List<DjAct>? Inside(string said)
    {
        if (said.Contains(" , ")) return null;
        var s = Tail.Replace(Closing.Replace(said, ""), ""); var ws = s.Split(' ', StringSplitOptions.RemoveEmptyEntries); if (ws.Length is < 3 or > 24) return null;
        if (LongAgo.Match(Lead.Replace(s, "")) is { Success: true } missed && Music(missed.Groups["x"].Value, false) is { Kind: "artist" or "album" or "song" } old) return [DjAct.Of("play", ("what", old.What), ("by", old.By), ("kind", old.Kind))];
        for (var i = 1; i < ws.Length - 1 && !Story.Contains(ws[i - 1]); i++)
        {
            if (!(Verbs.Contains(Base(ws[i])) || ws[i] is "the")) continue;
            var x = string.Join(' ', ws[(i + 1)..].Prepend(Base(ws[i])));
            if ((Parts(x) ?? (Louder(x) is { } l ? [l] : null)) is { } got && (Regex.IsMatch(x, @"\b(?:music|volume|songs?|tunes?|tracks?|playlists?|album|queue|timer|shuffle|lyrics|likes|favou?rites)\b") || got.All(a => a.Tool is "play" && a.Args.GetValueOrDefault("kind") is "song" or "artist" or "album" or "playlist" || a.Tool is "playlist_add"))) return got;
        }
        // "the only thing for it is some lady gaga", "if there is any daft punk in there"
        if (SomeOf.Match(s) is { Success: true } some && !ws[..^1].Any(w => Story.Contains(w)))
            for (var (tail, n) = (some.Groups["x"].Value.Split(' '), some.Groups["x"].Value.Count(c => c == ' ') + 1); n > 0; n--)
                // what stands behind a name goes on with the sentence, else it is a longer name ("some adele tickets")
                if ((n == tail.Length || tail[n] is "in" or "on" or "id" or "i" or "ill" or "we" or "that" or "which" or "would" or "might" or "could" or "is" or "for" or "to" or "while" or "right" or "please" or "about" or "at" or "playing" or "when" or "if") && Music(string.Join(' ', tail[..n]), false) is { Kind: "artist" or "album" } some0) return [DjAct.Of("play", ("what", some0.What), ("by", some0.By), ("kind", some0.Kind))];
        return null;
    }

    static readonly HashSet<string> LoudWords = Words("louder quieter softer volume"), LoudUp = Words("up louder higher raise increase boost crank double"), LoudDown = Words("down lower quieter softer reduce drop half halve"), LoudOf = Words("volume sound music level noise it this that things everything song next one track"),
        LoudHow = Words("a an one two three four five ten twenty few couple of bit bits little touch tad smidge smidgen smidgeon notch notches step steps lot loads way much more some slightly by percent fair good whole tiny wee hair fraction another again further right still even quite rather peg pegs"),
        LoudDo = Words("turn bring take knock put make have get nudge push pull shift bump dial tone ease set give the my just back all");
    /// <summary>A turn of the volume knob by its words, in any order: which way, what, how much, and nothing else in the sentence.</summary>
    static DjAct? Louder(string s)
    {
        var ws = s.Split(' ', StringSplitOptions.RemoveEmptyEntries); bool up = ws.Any(LoudUp.Contains), down = ws.Any(LoudDown.Contains);
        // "knock it back a bit"
        if (!up && !down && ws.Contains("back") && ws.Any(w => w is "knock" or "dial" or "ease" or "pull" or "scale" or "bring" or "tone")) down = true;
        if (up == down || ws.Any(w => !(LoudUp.Contains(w) || LoudDown.Contains(w) || LoudOf.Contains(w) || LoudHow.Contains(w) || LoudDo.Contains(w) || int.TryParse(w, out _) || Around.Contains(w) && ws.Any(x => x is "louder" or "quieter" or "volume")))) return null;
        // "put that down" is said to a child: the knob is named, or how far it goes
        return ws.Any(w => LoudWords.Contains(w) || w is "music" or "sound") || ws.Any(LoudOf.Contains) && ws.Any(w => LoudHow.Contains(w) && w is not ("a" or "an" or "of")) ? DjAct.Of("volume", ("change", up ? "up" : "down")) : null;
    }


    readonly Dictionary<string, List<DjAct>?> read = new(StringComparer.Ordinal);
    /// <summary>The same words come by many times while a sentence is cut up: read once.</summary>
    List<DjAct>? Parts(string said) => read.TryGetValue(said, out var known) ? known : read[said] = Plainly(said);
    List<DjAct>? Plainly(string said)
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
        // "make a playlist called barbecue, put digital love and just dance in there"
        if (Regex.Match(said, @"^(?:make|create|start|build|do|put together|set up)(?: me| us)? (?:a |an |another )?(?:new |fresh )?(?:playlist|list|mix) (?:called |named |for )(?<n>[^,]+?)(?: ,)?(?: and| then| with)* (?:" + Put + @" )?(?<x>.+?) (?:in|on|to|into|onto) (?:it|there|that)(?: too| as well)?$") is { Success: true } fill && fill.Groups["x"].Value.Split([" and ", " , "], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) is { Length: > 1 and <= 6 } into
            && Make(fill.Groups["n"].Value, into[0]) is { } made && into.Skip(1).Select(x => Music(x) is { Kind: "song" } t ? DjAct.Of("playlist_add", ("what", $"{t.What} by {t.By}"), ("playlist", made.Args["name"])) : null).ToList() is var others && others.All(x => x is not null)) return [made, .. others!];
        if (Regex.Match(said, @"^(?:make|create|start|build|do|put together|set up)(?: me| us)? (?:a |an |another )?(?:new |fresh )?(?:playlist|list|mix) (?:called |named |for )(?<n>[^,]+?) (?:with|of|from|out of) (?<x>.+)$") is { Success: true } fill2 && fill2.Groups["x"].Value.Split([" and ", " , "], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) is { Length: > 1 and <= 6 } into2
            && into2.Select(x => Music(x) is { Kind: "song" } t ? t : ((string Kind, string What, string? By)?)null).ToList() is var each && each.All(x => x is not null) && Make(fill2.Groups["n"].Value, into2[0]) is { } made2) return [made2, .. each.Skip(1).Select(t => DjAct.Of("playlist_add", ("what", $"{t!.Value.What} by {t.Value.By}"), ("playlist", made2.Args["name"])))];
        // "take the chain out of road trip and put karma police in instead"
        if (Regex.Match(core, @"^(?<a>.+? (?:out of|from|off) (?<l>.+?)) (?:and then|and|then) " + Put + @" (?<x>.+?) (?:in|on)(?: it| there)?(?: instead| in its place)?$") is { Success: true } place && List(place.Groups["l"].Value) is { } there && Parts(place.Groups["a"].Value) is [{ Tool: "playlist_remove" } gone] && AddTo(place.Groups["x"].Value, there.Name) is { } instead0) return [instead0, gone];
        // "swap levels for hello", "play hello instead of levels"
        if (Regex.Match(core, @"^(?:swap|switch|replace|change) (?<o>.+?) (?:for|with|to) (?<x>.+)$|^(?:" + PlayWord + @"|queue) (?<x>.+?) (?:instead of|rather than|in place of) (?<o>.+)$") is { Success: true } trade)
        {
            var o = trade.Groups["o"].Value; var here = Regex.IsMatch(o, "^" + This + "$");
            if (here || Coming(o) is not null) if (Play(trade.Groups["x"].Value, here ? null : "next") is { } new0) return here ? [new0] : [DjAct.Of("queue_remove", ("what", Coming(o)!)), new0];
        }
        // "play the gym playlist but start with levels"
        if (Regex.Match(core, @"^(?<x>.+?) (?:but |and )?(?:start|starting|begin|beginning|kicking off) (?:it )?(?:with|from|on) (?<f>.+)$") is { Success: true } from && Parts(from.Groups["x"].Value) is [{ Tool: "play" } all0] && all0.Args.GetValueOrDefault("kind") is "playlist" && Music(from.Groups["f"].Value) is { Kind: "song" } first0) return [new("play", new(all0.Args) { ["first"] = first0.What })];
        // "play three songs by adele"
        if (Regex.Match(core, "^" + PlayWord + @" (?:me |us )?(?:another |the )?(?<n>two|three|four|five|six|seven|eight|nine|ten|\d{1,2}|a couple(?: of)?|couple of|a few|a handful of) (?:(?:more )?(?:songs|tracks|tunes|ones|numbers) (?:by|from|of) (?<x>.+)|(?<x>.+?) (?:songs|tracks|tunes|ones|numbers))$") is { Success: true } some && Play(some.Groups["x"].Value) is { } theirs0 && (some.Groups["n"].Value switch { "a couple of" or "a couple" or "couple of" => 2.0, "a few" => 3.0, "a handful of" => 5.0, var w => Seconds(w) }) is double and not 99.0 and var num) return [new("play", new(theirs0.Args) { ["count"] = num })];
        // "something, just not metal", "some rock but no radiohead"
        if (Regex.Match(core, @"^(?<x>.+?) (?:(?:but|just|only|and|(?:as|so) long as (?:its|it is|theres|it isnt)|ideally|i|we) )*(?:not|nothing|no|no more|(?:dont|do not) (?:want|fancy|like|play|feel like|include)|leave out|without|except|apart from|other than|but) (?:(?:for|by|from|any|too much) )*(?<no>.+)$") is { Success: true } bar && Without(bar.Groups["no"].Value) is { } never && Parts(bar.Groups["x"].Value) is [{ Tool: "play" or "more" } wanted])
            return wanted.Tool == "more" || wanted.Args.Count == 0 ? [never] : [never, wanted];
        if (Regex.Match(core, @"^(?<x>.+?) (?:but |just |only |i |we )*(?:not|(?:dont|do not) (?:want|fancy|like|play|feel like|include)|leave out|without|except|apart from|other than|but) (?:for )?(?<no>.+)$") is { Success: true } bar1 && Music(bar1.Groups["no"].Value, false) is { Kind: "song" } gone1 && Parts(bar1.Groups["x"].Value) is [{ Tool: "play" } rest1]) return [new("play", new(rest1.Args) { ["except"] = gone1.What })];
        // "the song so what, not the album": which of the two was meant
        if (Regex.Match(core, @"^(?<x>.*\b(?:song|album|playlist|track|band|artist)\b.*?) (?:and |but )?not the (?:whole )?(?:album|song|track|playlist|band|artist|single|record|film)$") is { Success: true } which && (Parts(which.Groups["x"].Value) ?? Retold(which.Groups["x"].Value)) is { } meant0) return meant0;
        if (byName && (!said.Contains(',') || said.Split(',').Length == 2 && !Regex.IsMatch(said, " (?:by|from) ")) && Alone(core) is { } alone) return [alone];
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

    /// <summary>A genre or a decade and no more, as they mean it: "some jazz", "a bit of nineties rock".</summary>
    static (string Kind, string What, string? By)? Genre(string said)
    {
        var w = Regex.Replace(said.Trim(' ', ','), @"^(?:(?:me|us|some|a bit of|a little|a few|a load of|loads of|more|any|proper|good|old|classic) )+(?=\S)", ""); w = Regex.Replace(w, @"(?<=\S) (?:songs|tunes|tracks|stuff|music|numbers|classics)$", "");
        return DjAskRules.GenreWords.Contains(w) || Regex.IsMatch(w, @"^(?:the )?(?:(?:19|20)?\d0s|sixties|seventies|eighties|nineties|noughties)$") ? ("mood", Regex.Replace(w, "^the ", ""), null) : null;
    }

    /// <summary>The music some words mean as arguments of "play"; null when it is not the listener's or could be two things.</summary>
    (string Kind, string What, string? By)? Music(string said, bool heard = true)
    {
        var raw = said.Trim(' ', ',');
        // "play them all" after "how many adele songs have i got"
        if (Regex.IsMatch(raw, "^(?:them|them all|(?:all|some|a bit|more|a few) of (?:them|those|it|that)|all those|those|the lot|the whole lot|all)$") && Before is [.., { Tool: "my_music" } counted] && counted.Args.GetValueOrDefault("of") is string ofWhom && names.Artist(ofWhom) is { } all1) return ("artist", all1, null);
        if (Regex.Match(raw, "^(?:now |and )?(?:the|that|her|his|their) other (?:song |one |track |tune )?(?:(?:by|of|from) )?(?<a>.*?)(?: ?(?:one|song|track|tune))?$") is { Success: true } second && (second.Groups["a"].Value is { Length: > 0 } whose && whose is not ("one" or "song") ? names.Artist(whose) : cur?.Artist) is { } they1 && OnlyOther(they1) is { } another) return ("song", DjPick.Plain(another.Title), another.Artist);
        if (Pointing.IsMatch(raw) && ThatOne is { } pointed) return ("song", DjPick.Plain(pointed.Title), pointed.Artist);
        if (Regex.IsMatch(raw, "^(?:that|this|the same|the) (?:playlist|list|mix)$") && LastList() is { } filled) return ("playlist", filled.Name, null);
        if (Regex.IsMatch(raw, "^(?:it|that|that one|that song)$")) return raw is "that" or "that one" && Before is [.., { Tool: "playlist_info" } told] && told.Args.GetValueOrDefault("playlist") is string shownList ? ("playlist", shownList, null) : LastList(true) is { } made ? ("playlist", made.Name, null) : Talked("it") is { } about ? names.Artist(about) is { } they ? raw is "that one" or "that song" && OnlyOther(they) is { } other ? ("song", DjPick.Plain(other.Title), other.Artist) : ("artist", they, null) : names.Titles(about) is [var that, ..] ? ("song", DjPick.Plain(that.Title), that.Artist) : null : null;
        if (Regex.IsMatch(raw, @"^(?:(?:all|some|more|a few|any) )*(?:(?:of )?(?:hers|his|theirs|them|him)|(?:of )?(?:her|his|their) (?:stuff|songs|music|ones|other stuff|other songs))$")) return ("artist", PageOf("artist") is { } open0 && names.Artist(open0) is { } theirs ? theirs : "them", null);
        if (Regex.IsMatch(raw, "^(?:(?:all|some|a few|any) )*(?:of )?(?:these|those|this lot|that lot)$") && PageOf("artist") is { } page && names.Artist(page) is { } shown) return ("artist", shown, null);
        if (raw.Contains(' ') && names.Titles(raw).Count == 0 && names.Shelf.Run(names.Key(raw).Replace(" ", "")).DistinctBy(t => names.Key(t.Artist)).ToList() is [var run]) return ("song", DjPick.Plain(run.Title), run.Artist);
        var w = Regex.Replace(raw, @"^(?:(?:me|us|some|a bit of|a little|a few|a load of|loads of|all the|all|more|any|the song|the track|a song called|the one called|that song|that one|one of|some of) )+(?=\S)(?!(?:by|from|of) )", "");
        if (Regex.IsMatch(w, @"^(?:this|the|that) album$")) return Before is [.., { Tool: "song_facts" }] && !w.StartsWith("this", StringComparison.Ordinal) && ThatOne is { Album.Length: > 0 } its ? ("album", its.Album, its.Artist) : scene.Page is { } pg && PageAlbum(pg) is { } onPage ? ("album", onPage.Album, onPage.Artist) : cur is not null ? ("album", "this album", null) : null;
        if (Regex.IsMatch(w, @"^(?:this|that|the) (?:playlist|list|lot)$|^(?:this|that) (?:whole )?lot$|^(?:all )?(?:of )?(?:these|those)$")) return PageList() is { } open ? ("playlist", open.Name, null) : null;
        if (Regex.Match(w, @"^(?:my |the |that )?(.+?) (?:playlist|list|mix|one)$|^(?:my |the )?playlist (?:called )?(.+)$") is { Success: true } pl && List(pl.Groups[1].Success ? pl.Groups[1].Value : pl.Groups[2].Value) is { } named) return ("playlist", named.Name, null);
        if (Regex.Match(w, @"^(?:the |that )?(?:album )?(?<a>.+?)(?: album)?(?: by (?<b>.+))?$") is { Success: true } al && Regex.IsMatch(w, @"\balbum\b") && Album(al.Groups["a"].Value, al.Groups["b"].Success ? al.Groups["b"].Value : null) is { } rec) return ("album", rec.Album, rec.Artist);
        // "that fleetwood mac album": theirs, when there is only the one
        if (Regex.Match(w, @"^(?:the |that )?(?<a>.+?) (?:album|record|lp)$") is { Success: true } only && names.Artist(only.Groups["a"].Value) is { } maker && names.Shelf.By(names.Key(Matching.PrimaryArtist(maker))).DistinctBy(t => t.AlbumKey).Take(2).ToList() is [{ Album.Length: > 0 } theOne]) return ("album", theOne.Album, theOne.Artist);
        // "the first song on rumours", "karma police off ok computer"
        if (Regex.Match(w, @"^(?:the )?(?<n>first|second|third|fourth|fifth|last|opening|closing) (?:song|track|tune|one|number) (?:on|off|from|of) (?:the (?:album |record )?)?(?<a>.+?)(?: album)?$|^(?:the )?(?<n>opener|closer) (?:on|off|from|of) (?<a>.+)$") is { Success: true } nth && Album(nth.Groups["a"].Value, null) is { } on0
            && names.Shelf.Album(names.Key(on0.Album)).Where(t => t.AlbumKey == on0.AlbumKey).OrderBy(t => t.DiscNo).ThenBy(t => t.TrackNo).ToList() is { Count: > 0 } tracks && Array.IndexOf(["first", "second", "third", "fourth", "fifth"], nth.Groups["n"].Value) is var at && (at < tracks.Count))
            return tracks[at >= 0 ? at : nth.Groups["n"].Value.StartsWith("open", StringComparison.Ordinal) ? 0 : ^1] is var t0 ? ("song", DjPick.Plain(t0.Title), t0.Artist) : null;
        if (Regex.Match(w, @"^(?<t>.+?) (?:off|from|on) (?:(?:the|their|his|her) )?(?:album |record )?(?<a>.+?)(?: album)?$") is { Success: true } off && Album(off.Groups["a"].Value, null) is { } source && names.Titles(off.Groups["t"].Value).FirstOrDefault(t => t.AlbumKey == source.AlbumKey) is { } piece) return ("song", DjPick.Plain(piece.Title), piece.Artist);
        var by = Regex.Match(w, @"^(?:(?:something|anything|songs|stuff|music|tunes|tracks|bits|more|others)(?: else)?|(?:a |an |one |another |any |a different )?(?:song|track|tune|one|number)) (?:by|from|of) (.+)$");
        if (by.Success && !w.Contains(" else ") && by.Groups[1].Value is "them" or "her" or "him") return ("artist", "them", null);
        if (by.Success) w = by.Groups[1].Value;
        else w = Regex.Replace(w, @"(?<=\S) (?:songs|tunes|tracks|stuff|music)$", "");
        if (w.Length == 0 || DjAskRules.NoName(w)) return null;
        if (names.Artist(w) is { } artist) return ("artist", artist, null);
        if (by.Success) return Pieces(raw) is { } told1 ? told1 : heard && Heard(w) is { } sounds && names.Artist(sounds) is { } meant ? ("artist", meant, null) : null;
        var songs = names.Titles(w); var who = songs.Select(t => names.Key(Matching.PrimaryArtist(t.Artist))).Distinct().Count();
        if (who == 1) return ("song", DjPick.Plain(songs[0].Title), songs[0].Artist);
        if (who == 0 && w.Length >= 4 && !w.Contains(' ') && names.Shelf.Artists.Where(a => a.Length > w.Length && a.Split(' ').Contains(names.Key(w))).Take(2).ToList() is [var whole]) return ("artist", Matching.PrimaryArtist(names.Shelf.By(whole).First().Artist), null);
        if (who > 1) return null;   // by whom? the one that asks is the model or the rules
        if (Regex.Match(w, "^(?:my )(.+)$") is { Success: true } mine && List(mine.Groups[1].Value) is { } own) return ("playlist", own.Name, null);
        if (who == 0 && u.Playlists.Where(p => names.Key(p.Name) == names.Key(w)).Take(2).ToList() is [var exact]) return ("playlist", exact.Name, null);
        // "nora jones sun rise": the artist, then the song without "by"
        var ws = w.Split(' ');
        for (var i = 1; i < ws.Length; i++)
            if ((names.Artist(string.Join(' ', ws[..i])) ?? (heard && i <= 3 ? Heard(string.Join(' ', ws[..i])) is { } h0 ? names.Artist(h0) : null : null)) is { } first
                && names.Shelf.By(names.Key(Matching.PrimaryArtist(first))).Where(t => Squeeze(DjPick.Plain(t.Title)) is var sq && (sq == string.Concat(ws[i..]) || i + 1 < ws.Length && ws[i] is "song" or "track" or "tune" or "one" or "number" or "classic" or "hit" && sq == string.Concat(ws[(i + 1 < ws.Length - 1 && ws[i + 1] is "called" ? i + 2 : i + 1)..]))).ToList() is [var it, ..]) return ("song", DjPick.Plain(it.Title), it.Artist);
        if (Pieces(raw) is { } whole1) return whole1;
        return heard && w.Length >= 5 && Heard(w) is { } near && !near.Equals(w, StringComparison.OrdinalIgnoreCase) ? Music(Clean(near), false) : null;
        string Squeeze(string t) => names.Key(t).Replace(" ", "");
    }

    static readonly HashSet<string> Glue = Words("something anything some any song songs tune tunes track tracks number one album albums record lp single hit classic by from off of on the a an that this is it its called i think reckon believe or something band singer s you know theirs his hers their her what whats was maybe and with in has got thats where us me");
    /// <summary>A name given in pieces, in any order: "that tune by avicii, levels i think it's called", "kind of blue, the miles davis album". Two names of theirs that belong together, and only words that tie names around them.</summary>
    (string Kind, string What, string? By)? Pieces(string said)
    {
        var ws = said.Split([' ', ','], StringSplitOptions.RemoveEmptyEntries); if (ws.Length is < 2 or > 16) return null;
        string? artist = null, album = null; IReadOnlyList<Track> titles = []; var found = 0;
        for (var i = 0; i < ws.Length;)
        {
            var n = Math.Min(6, ws.Length - i);
            for (; n > 0; n--)
            {
                if (n == 1 && Glue.Contains(ws[i])) continue;
                var x = string.Join(' ', ws[i..(i + n)]); if (DjAskRules.NoName(x)) continue;
                if (artist is null && (names.Artist(x) ?? (x.EndsWith('s') && x.Length > 4 ? names.Artist(x[..^1]) : null)) is { } a) { artist = a; break; }
                if (titles.Count == 0 && names.Titles(x) is { Count: > 0 } t) { titles = t; if (album is null && Album(x, null) is not null) album = x; break; }
                if (album is null && Album(x, null) is not null) { album = x; break; }
            }
            if (n > 0) { found++; i += n; } else if (Glue.Contains(ws[i])) i++; else return null;
        }
        if (found == 1 && titles.Count > 0 && ws.Contains("with") && ws.Any(w => w is "album" or "record" or "lp") && titles.DistinctBy(t => t.AlbumKey).ToList() is [{ Album.Length: > 0 } holds]) return ("album", holds.Album, holds.Artist);
        if (found < 2) return null;
        var owned = titles.Where(t => (artist is null || names.Key(Matching.PrimaryArtist(t.Artist)) == names.Key(artist)) && (album is null || names.Key(t.Album) == names.Key(album))).ToList();
        if (owned.Count > 0) return ("song", DjPick.Plain(owned[0].Title), owned[0].Artist);
        return titles.Count == 0 && album is not null && Album(album, artist) is { } rec1 ? ("album", rec1.Album, rec1.Artist) : null;
    }

    /// <summary>"That one" after "what else have we got of theirs": the one song of theirs that is not on, when there is only one.</summary>
    Track? OnlyOther(string artist) => names.Shelf.By(names.Key(Matching.PrimaryArtist(artist))).Where(t => t.Path != cur?.Path && !upNext.Take(2).Contains(t) && (cur is null || names.Key(t.Title) != names.Key(cur.Title))).DistinctBy(t => names.Key(DjPick.Plain(t.Title))).Take(2).ToList() is [var one] ? one : null;

    /// <summary>The playlist the last request made, or ([made] false) made, filled or renamed.</summary>
    Playlist? LastList(bool made = false) => Before is [.., { Tool: "playlist_make" or "playlist_add" or "playlist_rename" } a] && (!made || a.Tool == "playlist_make")
        && (a.Args.GetValueOrDefault(a.Tool == "playlist_add" ? "playlist" : "name") as string) is { } name ? u.Playlists.FirstOrDefault(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase)) : null;
    bool HasNext => upNext.Count > 0;
    Track Ahead0 => upNext[0];
    Track? Now => cur;
    bool IsPaused => scene.Paused;
    Track? Titled(string said) => names.Titles(said).FirstOrDefault();
    bool JustAsked(string rx) => lastAsked is { Length: > 0 } && Regex.IsMatch(Clean(lastAsked), rx);
    string? Called(string said) => names.Artist(said);
    Playlist? List(string said) => Regex.Replace(said.Trim(), @"^(?:my|the|that|a) | (?:playlist|list|one)$", "") is { Length: > 0 } n && !DjAskRules.NoName(n) ? u.Playlists.FirstOrDefault(p => names.Key(p.Name) == names.Key(n)) ?? names.Playlist(n) : null;
    Track? Album(string said, string? by) => names.Key(said) is { Length: > 0 } k && names.Shelf.Album(k).Where(t => (by is null || names.Key(t.Artist).Contains(names.Key(by), StringComparison.Ordinal))).DistinctBy(t => t.AlbumKey).ToList() is [var one] ? one : null;
    string? PageOf(string kind) { if (scene.Page?.StartsWith("/" + kind + "/", StringComparison.Ordinal) != true) return null; try { return Uri.UnescapeDataString(scene.Page[(kind.Length + 2)..]); } catch (UriFormatException) { return null; } }
    Playlist? PageList() => PageOf("playlist") is { } id ? u.Playlists.FirstOrDefault(p => p.Id == id) ?? u.Playlists.FirstOrDefault(p => p.Name.Equals(id, StringComparison.OrdinalIgnoreCase)) : null;
    Track? PageAlbum(string _) => PageOf("album") is { } key ? u.Songs.FirstOrDefault(t => t.AlbumKey == key) : null;
    /// <summary>Something coming up by these words: a song's title, or an artist.</summary>
    string? Coming(string said)
    {
        var w = Regex.Replace(said, @"^(?:the|that|all the|all) | (?:songs?|ones?|tracks?|stuff)$", ""); w = Regex.Replace(w, @"^(?:the|that) ", "");
        if (!said.Contains("last") && Placed(said) is { } placed && upNext.Contains(placed)) return DjPick.Plain(placed.Title);
        if (Pointing.IsMatch(said) && ThatOne is { } meant) return upNext.Contains(meant) ? DjPick.Plain(meant.Title) : null;
        string? Is(string x) => names.Key(x) is var k && upNext.FirstOrDefault(t => names.Key(DjPick.Plain(t.Title)) == k) is { } t ? DjPick.Plain(t.Title) : upNext.FirstOrDefault(t => names.Key(Matching.PrimaryArtist(t.Artist)) == names.Key(x))?.Artist;
        return w.Length == 0 ? null : Is(w) ?? (names.Artist(w) is null && names.Titles(w).Count == 0 && Heard(w) is { } h ? Is(h) : null);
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
            if (Regex.Match(what, @"^(.+?) (?:next|after this(?: one| song)?|up next|straight after(?: this)?)$") is { Success: true } n && names.Titles(what).Count == 0) { what = Regex.Replace(n.Groups[1].Value, @"(?<=\S) on$", ""); when ??= "next"; more = true; }
            else if (Regex.Match(what, @"^(.+?) (?:(?:right )?at the (?:very )?end(?: of the queue)?|last|later|to the (?:end of the )?queue|in the queue)$") is { Success: true } l && names.Titles(what).Count == 0) { what = l.Groups[1].Value; when ??= "last"; more = true; }
            else if (Regex.Match(what, @"^(.+?) (?:on shuffle|shuffled|in any order|mixed up)$") is { Success: true } sh) { what = sh.Groups[1].Value; shuffle = true; more = true; }
        }
        what = Regex.Replace(what, @"(?<=\S) (?:tonight|today|this (?:morning|afternoon|evening)|for (?:a bit|a while|now))$", "");
        return (Music(what, false) ?? Genre(what) ?? Music(what)) is { } m ? DjAct.Of("play", ("what", m.What), ("by", m.By), ("kind", m.Kind), ("when", when), ("shuffle", shuffle ? true : null)) : null;
    }
    static readonly string[] Numbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
    static object? Seconds(string w) => double.TryParse(w, System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : Array.IndexOf(Numbers, w) is >= 0 and var i ? (double)i : 99.0;   // 99: no such fade, so it is not done
    DjAct? Feel(string w) => DjAskRules.OnlyMood(Regex.Replace(w, @"^(?:(?:a bit|a little|more|really|nice and|proper) )+", "")) is { } mood ? DjAct.Of("play", ("what", mood), ("kind", "mood")) : Feelings.GetValueOrDefault(Regex.Replace(w, @"^(?:(?:a bit|a little|more|much|really|nice and|proper) )+", "")) is { } f ? DjAct.Of("play", ("what", f), ("kind", "mood")) : Doing(w) is { } d ? DjAct.Of("play", ("what", d), ("kind", "mood")) : null;
    /// <summary>"... i can concentrate to", "... to have a bath to": what they do meanwhile.</summary>
    static string? Doing(string w) => Regex.Match(w, @"^(?:(?:that )?(?:i|we) can |for |to |good (?:for|to) |while (?:i|we|im|were) )(?:my |the |a |our |some |have (?:a |my )?|do (?:the |my |some )?|be )?(?<v>[a-z ]+?)(?: to| with| along to| by)?$") is { Success: true } m ? m.Groups["v"].Value switch
    {
        "concentrate" or "focus" or "focusing" or "concentrating" or "think" or "write" or "writing" or "code" or "coding" or "read" or "reading" or "revise" or "revising" or "study" or "studying" or "work" or "working" or "essay" or "homework" or "revision" => "focus",
        "chill" or "chill out" or "relax" or "unwind" or "wind down" or "relaxing" or "bath" or "a bath" or "meditate" or "yoga" or "stretch" or "lie down" or "nap" => "calm", "sleep" or "fall asleep" or "drift off" or "nod off" or "doze off" or "bed" or "bedtime" => "sleep",
        "dance" or "boogie" or "dancing" or "party" => "dance", "sing" or "sing along" or "sing along to" or "drive" or "driving" or "drive home" or "road" or "car" => "feel good", "cook" or "cooking" => "cooking", "clean" or "tidy" or "tidying" or "cleaning" or "hoover" or "hoovering" or "iron" or "ironing" or "housework" or "dishes" => "cleaning",
        "run" or "running" or "jog" or "train" or "training" or "exercise" or "work out" or "workout" or "lift" or "lift weights" or "cycle" => "workout", "eat" or "eating" or "dinner" or "eat dinner" or "tea" or "lunch" or "breakfast" or "dine" => "dinner", "cry" or "crying" => "sad", "get ready" or "getting ready" or "shower" => "happy", _ => null,
    } : null;
    static readonly Dictionary<string, string> Feelings = new()
    {
        ["calmer"] = "calm", ["quieter"] = "calm", ["softer"] = "calm", ["gentle"] = "calm", ["gentler"] = "calm", ["peaceful"] = "calm", ["soothing"] = "calm", ["slower"] = "mellow", ["easy"] = "mellow", ["chilled out"] = "chill", ["chillier"] = "chill", ["cosy"] = "mellow", ["background"] = "calm",
        ["livelier"] = "upbeat", ["lighter"] = "mellow", ["light"] = "mellow", ["easier"] = "mellow", ["less heavy"] = "mellow", ["less intense"] = "calm", ["nicer"] = "mellow", ["heavier"] = "energetic", ["harder"] = "energetic", ["rockier"] = "rock", ["jazzier"] = "jazz", ["jazzy"] = "jazz", ["poppier"] = "pop", ["sadder"] = "sad", ["cheerier"] = "happy", ["cheery"] = "happy", ["uplifting"] = "happy", ["cheesy"] = "party", ["danceable"] = "dance", ["less slow"] = "upbeat", ["less boring"] = "upbeat", ["less depressing"] = "happy", ["quicker"] = "upbeat", ["punchier"] = "energetic", ["banging"] = "dance", ["lively"] = "upbeat", ["faster"] = "upbeat", ["bouncy"] = "upbeat", ["with energy"] = "upbeat", ["with a beat"] = "dance", ["with more energy"] = "upbeat", ["happier"] = "happy", ["fun"] = "happy", ["jolly"] = "happy",
        ["to dance to"] = "dance", ["to sleep to"] = "sleep", ["to fall asleep to"] = "sleep", ["to work to"] = "focus", ["to study to"] = "study", ["to run to"] = "running", ["to work out to"] = "workout", ["to cook to"] = "cooking", ["the housework"] = "cleaning", ["the cleaning"] = "cleaning", ["the washing up"] = "cleaning", ["the cooking"] = "cooking", ["a run"] = "running", ["my run"] = "running", ["to clean to"] = "cleaning", ["to relax to"] = "relaxing", ["to wake me up"] = "upbeat", ["while i cook"] = "cooking", ["while im cooking"] = "cooking", ["while i clean"] = "cleaning", ["while i work"] = "focus", ["while im working"] = "focus", ["while i study"] = "study", ["while i work out"] = "workout", ["while i run"] = "running", ["while i get ready"] = "happy", ["to wake us up"] = "upbeat", ["to keep me going"] = "upbeat", ["to keep us going"] = "upbeat", ["to get me going"] = "upbeat", ["to get us going"] = "upbeat",
    };
    DjAct? AddTo(string what, string list, string? then = null)
    {
        if (Regex.IsMatch(list, @"^(?:the |my )?(?:end of the |back of the )?(?:queue|likes|liked songs|favou?rites|hearts)$")) return list.EndsWith("queue", StringComparison.Ordinal) ? Play(what, "last") : Regex.IsMatch(what, "^" + This + "$") ? DjAct.Of("like") : null;
        if ((Regex.IsMatch(list, "^(?:it|there|that|that one)$") ? LastList() : List(list)) is not { } pl) return null;
        if ((Pointing.IsMatch(what) ? ThatOne : Placed(what)) is { } other) return DjAct.Of("playlist_add", ("what", $"{DjPick.Plain(other.Title)} by {other.Artist}"), ("playlist", pl.Name), ("then", then));
        if (Regex.IsMatch(what, "^" + This + "$")) return cur is null ? null : DjAct.Of("playlist_add", ("what", "this"), ("playlist", pl.Name), ("then", then));
        return Music(what) is { } m ? m.Kind == "song" ? DjAct.Of("playlist_add", ("what", $"{m.What} by {m.By}"), ("playlist", pl.Name), ("then", then)) : DjAct.Of("playlist_add", ("what", m.What), ("kind", m.Kind), ("playlist", pl.Name)) : null;
    }
    DjAct? Make(string name, string? of)
    {
        name = Title(Regex.Replace(name.Trim(), "^(?:the|my|a) (?=\\S)", "")); if (name.Length is 0 or > 60 || DjAskRules.NoName(name)) return null;
        if (of is null) return null;   // what goes in it is asked by the rules
        if (Regex.IsMatch(of, @"^(?:this(?: song)?|this one|it)$")) return cur is null ? null : DjAct.Of("playlist_make", ("name", name), ("of", "this"));
        if (Regex.IsMatch(of, @"^(?:the queue|whats (?:in the queue|lined up|coming up)|everything (?:in the queue|lined up|coming up))$")) return upNext.Count == 0 ? null : DjAct.Of("playlist_make", ("name", name), ("of", "queue"));
        return (Music(of, false) ?? Genre(of) ?? Music(of)) is { } m ? DjAct.Of("playlist_make", ("name", name), ("of", m.By is null ? m.What : $"{m.What} by {m.By}"), ("kind", m.Kind)) : null;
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
        var w = Regex.Replace(who, @"^(?:any (?:more )?|more |any of |all this |that |this )+|(?: (?:songs|music|stuff|today|tonight|right now|at the moment|any more|anymore|please|for now|thanks|ever|at all))+$", ""); w = Regex.Replace(w, @" (?:songs|music|stuff)$", "");
        return names.Artist(w) is { } a ? DjAct.Of("more", ("kind", "anything_but"), ("how", a)) : DjAskRules.GenreWords.Contains(w) ? DjAct.Of("more", ("kind", "anything_but"), ("how", w)) : null;
    }
    DjAct? Ahead(string what, string tool, string? place = null) => Coming(what) is { } c ? DjAct.Of(tool, ("what", c), ("place", place)) : null;
    /// <summary>What "that one" is, when the last answer named something that is not playing: the one that is next, the one before, the one asked about, put somewhere or taken away.</summary>
    Track? ThatOne => Before is not [.., var a] ? null : a.Tool switch
    {
        "queue_next" or "queue_list" => upNext.FirstOrDefault(), _ when a.Control is { What: "whatsnext" } || JustAsked(@"^(?:so )?what.*\b(?:next|coming|lined up)\b") => upNext.FirstOrDefault(), "song_facts" when a.Args.GetValueOrDefault("about") is "before" => prev,
        "song_facts" or "my_music" or "playlist_add" or "playlist_remove" or "queue_remove" or "queue_move" or "like" or "playlist_info" when (a.Args.GetValueOrDefault("song") ?? a.Args.GetValueOrDefault("of") ?? a.Args.GetValueOrDefault("what")) is string t and not "this" and not "queue" => Regex.Match(Clean(t), "^(?<t>.+?)(?: by (?<b>.+))?$") is var m && names.Artist(t) is null ? names.Titles(m.Groups["t"].Value).FirstOrDefault(x => !m.Groups["b"].Success || Clean(x.Artist) == m.Groups["b"].Value) : null,
        _ => null,
    };
    /// <summary>A song by where it stands: "the next one", "the one after next", "the last song", "the third one in the queue".</summary>
    Track? Placed(string said) => Regex.Match(said, @"^(?:the |that )?(?<n>next|first|second|third|fourth|fifth|one after next|one after that|previous|last|one before)(?: one| song| track| tune)?(?: before(?: this| that)?| in the queue| in line| coming up| just now)?$") is not { Success: true } m ? null
        : m.Groups["n"].Value switch { "previous" or "one before" => prev, "last" => m.Value.Contains("queue") || m.Value.Contains("coming") ? upNext.LastOrDefault() : prev, "next" or "first" => upNext.ElementAtOrDefault(0), "second" or "one after next" or "one after that" => upNext.ElementAtOrDefault(1), "third" => upNext.ElementAtOrDefault(2), "fourth" => upNext.ElementAtOrDefault(3), _ => upNext.ElementAtOrDefault(4) };
    static readonly Regex Pointing = Rx("(?:that|that one|that song|that track|that again|that one again|it again|it)");
    /// <summary>The song last asked about, when that was not the one playing: "have I got X?", then "which lists is it in?".</summary>
    string? Talked(string word) => word is "it" or "that" && lastAsked is { Length: > 0 } && Clean(lastAsked) is var was && !Regex.IsMatch(was, @"\b(?:it|that)\b") && Before is [.., { Tool: "my_music" or "song_facts" } a] ? (a.Args.GetValueOrDefault("of") ?? a.Args.GetValueOrDefault("song")) as string : null;
    DjAct? About(string what, string about)
    {
        if (Talked(what) is { } it) return DjAct.Of("song_facts", ("about", about), ("song", it));
        if (Regex.IsMatch(what, "^" + This + "$")) return DjAct.Of("song_facts", ("about", about));
        return names.Titles(what) is { Count: > 0 } t && t.Select(x => x.Artist).Distinct().Count() == 1 ? DjAct.Of("song_facts", ("about", about), ("song", DjPick.Plain(t[0].Title))) : null;
    }

    const string LoudVerb = @"(?:set|put|turn|change|make|bring|take|drop|lower|reduce|raise|increase|push|crank|get|have|keep|dial|knock|whack|pump|move)";
    const string Off = @"(?:(?:the )?music (?:off|to stop)|(?:just |please |then |can you |you can )*(?:stop|pause|finish|end|turn|switch|shut|kill|cut|knock|power|go)(?: playing)?(?: (?:it|this|that|the music|the song|everything|yourself|the tunes))?(?: (?:off|down|to sleep|all))?(?: (?:it|the music|everything|playing|yourself))?(?: please)?)";
    /// <summary>"... to fifteen", "... to half".</summary>
    static DjAct? Level(string v0) => Regex.Replace(v0, "^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) (one|two|three|four|five|six|seven|eight|nine)$", m => (10 * (2 + Array.IndexOf(Tens, m.Groups[1].Value)) + Array.IndexOf(Numbers, m.Groups[2].Value)).ToString(System.Globalization.CultureInfo.InvariantCulture)) is var v ? DjControls.Read("volume " + ((Array.IndexOf(Teens, v) is >= 0 and var teen ? (11 + teen).ToString(System.Globalization.CultureInfo.InvariantCulture) : v) switch { "half" or "halfway" or "the middle" or "medium" => "50", "max" or "maximum" or "full" or "the max" or "the top" => "100", "a third" => "33", "two thirds" => "67", "a quarter" => "25", "three quarters" => "75", "nothing" or "zero" => "0", var w => w })) is { What: "volume" } c ? new("volume", [], c) : null : null;
    static readonly string[] Teens = ["eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    static readonly string[] Tens = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

    static readonly (Regex Rx, Func<DjReader, Match, DjAct?> Act)[] Phrases =
    [
        // how loud
        P(@"(?:make|turn|have|put|bring|get|knock) " + This + @" " + Bit + @"(?:up|louder)(?: " + Bit + @")?|(?:turn|crank|whack) (?:the )?(?:volume|music|sound|" + This + @") up(?: " + Bit + @")?|" + Bit + @"louder|(?:i |we )?(?:can barely|can hardly|cant|cannot|can not)(?: really)? hear (?:" + This + @"|the music|anything|a thing)(?: over .+)?|(?:its|thats|this is|the musics?|the music is)? ?(?:a bit|too|way too|far too|a bit too|so|really) quiet", "volume", ("change", "up")),
        P(@"(?:make|turn|have|put|bring|get|knock) " + This + @" " + Bit + @"(?:down|quieter|lower|softer)(?: " + Bit + @")?|(?:turn|bring|knock) (?:the )?(?:volume|music|sound|" + This + @") down(?: " + Bit + @")?|" + Bit + @"(?:quieter|softer)|(?:its|thats|this is|the music is|youre)? ?(?:a bit|too|way too|far too|a bit too|so|really) (?:loud|noisy)|(?:a )?(?:bit|too|very) loud (?:that|this|it is|isnt it|innit|for me)|not (?:so|too) loud|keep it down(?: a bit)?|(?:my )?ears(?: are)? (?:hurt|hurting)", "volume", ("change", "down")),
        P(@"(?:turn |crank |whack )?(?:" + This + @" )?(?:right |all the way )?up (?:full|all the way|to the max|as (?:loud|high) as (?:it goes|it will go|you can))|as loud as (?:it goes|you can)|(?:turn|crank) " + This + @" (?:right up|all the way up)", "volume", ("to", 100.0)),
        P(@"(?:but )?(?:not too loud|(?:keep|have) (?:it|this|the music|the volume|things) (?:nice and |really |quite |a bit |down )?(?:low|quiet|down)|down low|on low|low volume|just in the background)", "volume", ("to", 30.0)),
        P(@"(?:(?:make|keep|have|play) it |keep (?:the music|things) )?(?:nice and |really |quite |fairly |very |good and )?(?<v>quiet|quietly|soft|softly|loud|loudly)", (_, m) => DjAct.Of("volume", ("change", m.Groups["v"].Value.StartsWith("loud", StringComparison.Ordinal) ? "up" : "down"))),
        P(@"(?:thats |its |oh |way |far |a bit )*(?:too (?:much|far)|not that much)", (r, _) => r.Before is [.., { Tool: "volume", Args: var v }] && v.GetValueOrDefault("change") is "up" or "down" ? DjAct.Of("volume", ("change", r.Before[^1].Args["change"] is "up" ? "down" : "up")) : null),
        P(LoudVerb + @" (?:the )?(?:volume|sound|music|level|noise|" + This + @")(?: back| right| all the way)?(?: up| down)?(?: back)? (?:to|at) (?:about |around |like |say |maybe )?(?<v>.+?)(?: percent| per cent)?|(?:volume|sound)(?: up| down| back)? (?:to |at |on )?(?:about |around |like |say |maybe )?(?<v>.+?)(?: percent)?", (_, m) => m.Value.Contains(" up to ") && Level(m.Groups["v"].Value) is { Control: { } c0 } && int.TryParse(c0.Arg, out var n0) && n0 <= 11 ? null : Level(m.Groups["v"].Value)),
        P(@"(?:drop|lower|reduce|ease|dial|knock|take|bring|notch|nudge|cut|turn|tone|keep) (?:the )?(?:volume|sound|music|level|noise|racket|din|" + This + @")(?: back| right| all)* down(?: " + Bit + @")?|(?:drop|lower|reduce|ease off) the (?:volume|sound|music|noise|level)(?: down)?(?: " + Bit + @")?|(?:turn|tone|bring|dial|knock|take) down (?:the (?:volume|music|sound|noise|racket)|" + This + @")(?: " + Bit + @")?|" + Bit + @"(?:quieter|softer|less loud|lower) than (?:that|this)|(?:still )?(?:(?:a )?(?:bit|little) |way |far )?too (?:loud|noisy)(?: still)?|(?:i )?cant hear myself think|(?:im |i am )?going deaf(?: here)?|not that loud|less (?:noise|volume)", "volume", ("change", "down")),
        P(@"(?:raise|increase|boost|bump|pump|up|nudge|ramp|whack|bring|push|crank) (?:the )?(?:volume|sound|music|level|" + This + @")(?: right| back)?(?: up)(?: " + Bit + @")?|(?:raise|increase|boost|pump up|crank up|up|bump up) the (?:volume|sound|music|level)(?: " + Bit + @")?|(?:crank|pump) it|" + Bit + @"(?:louder|higher) than (?:that|this)|(?:still )?(?:(?:a )?(?:bit|little) |way |far )?too quiet(?: still)?|(?:i )?still cant hear (?:it|this|that|the music)|(?:more|some more) volume|speak up", "volume", ("change", "up")),
        // pause, skip, back
        P(@"(?:stop|pause|hold) (?:" + This + @"|the music)(?: there)?", "playback", ("do", "pause")),
        P(@"(?:stop|pause|hold|kill|cut|freeze|halt|shut) (?:off )?(?:the (?:music|song|track|tunes|sound)|everything|all (?:the )?(?:music|sound))(?: off)?(?: there| for now| please)?|(?:stop|pause) playing(?: music)?|(?:some |a bit of |can (?:i|we) have some )?(?:silence|peace and quiet)(?: please| for a (?:bit|minute|sec|second))?|(?:thats )?enough (?:music|tunes)(?: for (?:now|today|one day))?|(?:press|hit) (?:pause|stop)", "playback", ("do", "pause")),
        P(@"(?:press|hit) play|(?:you can )?(?:carry on|start|play|continue|go on)(?: playing)? again(?: now)?|(?:pick up|carry on|continue|start) (?:from )?where (?:we|i|you|it) (?:left off|were|was|stopped)|(?:put|get|bring|turn|start) (?:it|the music|the tunes) back(?: on| up)?(?: again)?|(?:lets have |can we have )?the music back(?: on)?|(?:continue|resume)(?: (?:it|the music|playing|playback|this))?|(?:right |ok )?(?:im|were) (?:back|done|off the phone)(?: now)?", (r, _) => !r.IsPaused ? null : DjAct.Of("playback", ("do", "resume"))),
        P(@"(?:go |skip |take (?:it|us|me) )?back (?:one|a (?:song|track|tune)|one (?:song|track))|(?:play |put on |go back to |put )(?:the )?(?:(?:last|previous) (?:one|song|track)|(?:one|song) (?:we |i )?(?:just )?(?:had|heard)|what (?:was|we had) (?:on )?(?:just )?before)(?: again| back on)*", "playback", ("do", "previous")),
        P(@"(?:keep|put|have|play|leave|stick|get) " + This + @" (?:on (?:a )?(?:repeat|loop)|going round(?: and round)?|over and over(?: again)?)|(?:loop|repeat) " + This + @"|(?:put )?repeat (?:on )?" + This, "playback", ("do", "repeat_one")),
        P(@"(?:repeat|loop) (?:the |this )?(?:whole )?(?:playlist|album|queue|lot|list)|(?:put|have) the (?:whole )?(?:playlist|album|queue|lot|list) on (?:repeat|a loop|loop)", "playback", ("do", "repeat_all")),
        P(@"(?:stop|no more|quit) (?:repeating|looping)(?: " + This + @")?|(?:take|get) " + This + @" off (?:repeat|loop)|(?:turn|switch) (?:off repeat|repeat off)|no more repeat", "playback", ("do", "repeat_off")),
        P(@"(?:from the top|once more from the top|start " + This + @" (?:from scratch|all over(?: again)?))", "playback", ("do", "restart")),
        P(@"(?:move|moving) (?:along|swiftly on)|(?:skip|next|change) (?:the )?(?:record|track|song|tune)|next (?:one|song|track|tune)|(?:can we |lets )?(?:lose|skip|ditch|bin) this(?: one| song| track)?|(?:ive |weve )?(?:heard|had) (?:this(?: one| song)?) (?:too many times|enough|to death|a million times)|anything but this|next up", "playback", ("do", "next")),
        P(@"(?:(?:this|that) (?:song|track|tune|music|one)|the music|the song)s? (?:is |are )?(?:(?:just|a bit|a little|way|far|really|so|too|very|much) )+(?<w>heavy|intense|shouty|aggressive|full on|angry|slow|sleepy|dull|boring|depressing|sad|miserable|gloomy|dreary)(?: for (?:me|us|now|this))?", (r, m) => r.Now is null ? null : DjAct.Of("play", ("what", Regex.IsMatch(m.Groups["w"].Value, "^(?:heavy|intense|shouty|aggressive|full on|angry)$") ? "calm" : "upbeat"), ("kind", "mood"))),
        P(@"(?:skip|go|jump|move)(?: on)? to the next(?: one| song| track| tune)?", "playback", ("do", "next")),
        P(@"(?:whats|what is|what comes|who is|whos) (?:on |playing |coming (?:up )?|up )?(?:after this(?: one| song)?|next)", "queue_next"),
        P(@"i (?:didnt|did not|never) (?:ask|asked) for (?:that|this|it)", "undo"),
        P(@"(?:skip|lose|ditch|drop|get rid of|take out|remove|bin|not|dont play|cut) (?:that|that one|it|that song)(?: out)?", (r, _) => r.HasNext && (r.Before is [.., { Tool: "queue_next" }] || r.JustAsked(@"\b(?:next|coming|lined up)\b")) ? DjAct.Of("queue_remove", ("what", DjPick.Plain(r.Ahead0.Title))) : null),
        P(@"(?:im |i am )?(?:not|never) (?:really )?(?:feeling|into|loving|having|digging) " + This + @"(?: (?:today|tonight|right now|at all|really))?|" + This + @" (?:isnt|is not|aint) (?:doing it for me|for me|it|the one|working for me)|(?:dont|do not) (?:really )?(?:fancy|feel|want) " + This, "playback", ("do", "next")),
        P(@"(?:go|take me|take us|get) back to (?:what|whatever|the (?:one|song|thing|music|stuff)) (?:that )?(?:(?:i|we) (?:was|were) (?:just )?(?:listening to|playing|hearing|enjoying|on)|was|we had|i had|you had)(?: on| playing)?(?: before| just now| earlier)?", (r, _) => r.Before is [.., { Tool: "play" or "more" or "station" }] ? DjAct.Of("undo") : DjAct.Of("playback", ("do", "previous"))),
        P(@"(?:blend|fade|cross ?fade|mix|run) (?:the |my |all the )?(?:songs|tracks|tunes|them|music) (?:in ?to (?:each other|one another)|together)(?: a bit| a little)?(?: (?:for|by|over|say|about|like|maybe))*(?: (?<n>\w+) sec(?:ond)?s?)?", (_, m) => DjAct.Of("sound", ("fade", m.Groups["n"].Success ? Seconds(m.Groups["n"].Value) : 6.0))),
        P(@"(?:hold|hang) on(?: a)?(?: sec| second| minute| moment| bit)?|(?:just )?(?:stop|pause|hold) (?:" + This + @"|the music|everything)? ?(?:for )?(?:a|one|just a)?(?: sec| second| minute| min| moment| bit| tick)|(?:stop|pause) (?:the music|the song|everything|" + This + @")? ?(?:for now|a minute|there)|give it a rest|(?:turn|switch|shut) (?:the music|" + This + @") off|(?:turn|switch) off the music|no more music", "playback", ("do", "pause")),
        P(@"(?:right )?(?:carry on|go on|keep going|start (?:it |the music |playing )?(?:up )?again|(?:put|turn|switch) (?:it|the music) back on|back on|im back|as you were|where were we|unpause(?: it)?|get (?:it|the music) going again)(?: with (?:it|the music))?", "playback", ("do", "resume")),
        P(@"(?:skip|next|lose|ditch|get rid of|get past|bin) " + This + @"|(?:not|im bored of|im sick of|bored of|sick of|enough of|ive had enough of|had enough of|im tired of|ive heard enough of) " + This + @"(?: again| any ?more)?|(?:on to |go to |onto )?the next (?:one|song|track|tune)|(?:move|moving|get) (?:it )?(?:on|along)|another one|next please|skip", "playback", ("do", "next")),
        P(@"(?:skip|jump|go|move) (?:on |forward |ahead |past )?(?:the next )?(?<n>two|three|four|five|2|3|4|5|(?:a )?couple(?: of)?|(?:a )?few) ?(?:songs?|tracks?|tunes?|ones?)?(?: on| ahead| forward)?", (_, m) => DjAct.Of("playback", ("do", "next"), ("times", (m.Value.Contains("the next ") ? 1 : 0) + m.Groups["n"].Value switch { "two" or "2" or "a couple" or "a couple of" or "couple" or "couple of" => 2.0, "three" or "3" or "a few" or "few" => 3.0, "four" or "4" => 4.0, _ => 5.0 }))),
        P(@"(?:i (?:really )?(?:hate|cant stand|dont like|do not like|dont really like|cant be doing with)|(?:ugh|urgh) (?:i hate)?) ?(?:" + This + @"|this rubbish)|" + This + @" is (?:awful|rubbish|terrible|dreadful|horrible|pants)|this is (?:awful|rubbish|terrible|dreadful|horrible)|what is this (?:rubbish|noise)", "dislike"),
        P(@"(?:never|dont ever|dont|do not|i never want to|i never ever want to|i dont ever want to|i dont want to) (?:ever )?(?:play|pick|choose|hear|give me|be given|get given|get) " + This + @"(?: for me)?(?: ever)? ?(?:again|any ?more)?(?: ever)?", "never_pick"),
        // hearts
        P(@"(?:ooh |oh |aw |i |we |absolutely |really )*(?:love|loving|like|heart|favou?rite|adore) " + This + @"(?: one| song| tune)?(?: so much| a lot)?|(?:what a|this is a) (?:tune|banger|belter)|(?:" + Put + @") " + This + @" (?:in|to|on|into|with) (?:my )?(?:likes|liked|liked songs|favou?rites|favs|faves|hearts)|this is (?:my favou?rite|great|brilliant|amazing)|(?:give|put) (?:" + This + @" )?(?:a )?(?:heart|like|thumbs up)(?: on)?(?: " + This + @")?|(?:this(?: one| song)?|it)(?: is|s) a keeper|(?:remember|keep) this (?:song|one|track|tune)(?: for later| for me)?", "like"),
        P(@"(?:unlike|unheart|unfavou?rite) " + This + @"|(?:take|remove|get) " + This + @" (?:out of|from|off) (?:my )?(?:likes|liked|liked songs|favou?rites|favs|hearts)|i dont (?:love|like) " + This + @" any ?more|(?:take|remove|get rid of|lose) (?:the |that |its |my )?(?:heart|like)(?: (?:off|from|on|back))?(?: (?:this|it|that)(?: one| song)?)?|(?:take back|undo) (?:the|that|my) (?:heart|like)", "like", ("on", false)),
        // about the song
        P(@"(?:who|whos|who is|who was|who does|who did|who sings|whos singing|who made)(?: this| it| that| is this| is it)?(?: one| song)?(?: by| again| playing)?|whos this(?: then| by)?(?: again)?|what band is this|which (?:band|artist|singer) is (?:this|it)", (_, m) => Regex.IsMatch(m.Value, "this|it|that|singing") ? DjAct.Of("song_facts", ("about", "artist")) : null),
        P(@"(?:whats|what is|what was)(?: this| it| that)(?: song| one| tune| track)?(?: called| again| playing)*|what (?:song|tune|track) is (?:this|it|that)|what (?:this|it|that)(?: song| one| tune| track)? (?:is|was)(?: called)?|whats (?:on|playing)(?: now| at the moment)?|name that tune|what (?:its|this is|that is|thats|this ones) called(?: again)?|whats the name of " + This, "song_facts", ("about", "name")),
        P(@"(?:what|which) album(?:s| is| was)? (?:this|it|that|is this|is it)?(?: song| one)? ?(?:on|from|off|come from|comes from)?|(?:whats|what is) the album(?: called)?|whats " + This + @" off", "song_facts", ("about", "album")),
        P(@"(?:what year|when|how old)(?: is| was| did| does|s)? " + This + @"(?: come)?(?: out| from| made| released| recorded)?|what years? " + This + @"(?: from)?", "song_facts", ("about", "year")),
        P(@"(?:how long|what length)(?: is|s) " + This, "song_facts", ("about", "length")),
        P(@"(?:what|which) (?:genre|style|kind of music|sort of music)(?: is|s)? " + This, "song_facts", ("about", "genre")),
        P(@"why (?:did you|are you|have you) (?:play|playing|pick|picked|choose|chosen|put on|put)(?:ed)? " + This + @"(?: on)?|whats (?:this|that) got to do with (?:it|anything)", "song_facts", ("about", "why")),
        P(@"(?:what|who)(?: was|s| were) (?:that|the|on|playing)(?: one| song| last| last song| last one| song before| one before)?(?: before| just now| just then| a minute ago| earlier| you just played)(?: this| this one| that)?(?: called| by)?|(?:what|who) (?:was|did) (?:that|the) (?:last|previous) (?:one|song|track|tune)(?: called| by)?|(?:and )?(?:what|who) (?:was )?(?:the )?(?:last one|one before)", "song_facts", ("about", "before")),
        // "what year is this?", "and the one before?": still a question, not the button
        P(@"(?:and )?(?:what about |how about )?the (?:one before(?: that| this)?|last one|previous one)", (r, _) => r.JustAsked("^(?:and )?(?:what|who|when|which|how)") ? DjAct.Of("song_facts", ("about", "before")) : null),
        P(@"(?:what|which)(?: other| else)? ?(?:songs|stuff|music|tunes)? ?(?:else )?(?:did|does|do|has|have) (?<x>.+?) (?:also )?(?:do|done|sing|sung|make|made|got|write|written|release|released|record|recorded)(?: besides| apart from| other than)?(?: this| that| it)?", (r, m) => Regex.IsMatch(m.Value, "else|other|also|songs") ? (Regex.IsMatch(m.Groups["x"].Value, "^(?:she|he|they|her|him|them|this (?:band|artist|singer|lot|guy|woman|man)|that (?:band|artist|singer|lot|guy|woman|man))$") ? (r.Before is [.., { Tool: "song_facts" or "my_music" } q] && (q.Args.GetValueOrDefault("song") ?? q.Args.GetValueOrDefault("of")) is string of0 ? r.Called(of0) ?? r.Titled(of0)?.Artist : null) ?? r.Now?.Artist : r.Called(m.Groups["x"].Value)) is { } who ? DjAct.Of("my_music", ("about", "songs"), ("of", who)) : null : null),
        P(@"is (?:this|that|it)(?: one| song)? (?:by )?(?<x>.+?)(?: playing| singing| then| again)?", (r, m) => r.Now is not null && r.Music(m.Groups["x"].Value, false) is { Kind: "song" or "artist" } ? DjAct.Of("song_facts", ("about", "name")) : null),
        P(@"whos? (?:is |are |was )?(?:this|these|they|the) ?(?:lot|band|singer|artist|guys?|woman|group)?(?: then| again)?(?: singing| playing)?|whose (?:song|tune|track)?(?: is)? ?(?:this|it)(?: one| song)?(?: is)?|(?:tell me )?the (?:artist|singer|band)s? name", (r, m) => r.Now is null ? null : DjAct.Of("song_facts", ("about", "artist"))),
        P(@"(?:whats |tell me )?the (?:name|title)(?: of (?:this|that|the)(?: one| song| tune| track)?)?", (r, m) => r.Now is null ? null : DjAct.Of("song_facts", ("about", "name"))),
        P(@"(?:who sings|who sang|whos|who did|who does|who wrote|who is) (?<x>.+?)(?: by)?", (r, m) => r.About(m.Groups["x"].Value, "artist")),
        P(@"(?:what|which) album(?: is|s)? (?<x>.+?) (?:on|from|off)", (r, m) => r.About(m.Groups["x"].Value, "album")),
        P(@"(?:what year|when)(?: is| was| did|s)? (?<x>.+?)(?: come)? (?:out|from|made|released)", (r, m) => r.About(m.Groups["x"].Value, "year")),
        // what is coming, and changing it
        P(@"how (?:many|much)(?: songs| tracks| tunes| more| music)*(?: have| are| is| do| weve)?(?: we| i| you| there)?(?: got| have)?(?: still)? (?:lined up|queued(?: up)?|coming(?: up)?|to (?:go|come)|left|in the queue|up next|waiting)(?: to play| in the queue)?|(?:whats|what is) the (?:queue|line ?up)(?: looking like| like)?|(?:whats|what have we got) (?:queued|lined) up(?: next)?", "queue_list"),
        P(@"(?:is|are|have (?:we|i|you) got|did (?:you|i) (?:add|put|queue))(?: there| any)? (?<x>.+?) (?:(?:still |already )?(?:in the queue|coming(?: up| on)?|lined up|queued(?: up)?|up next|on next|next(?: up)?|on the list))(?: at all| soon| later)?|when(?: is|s) (?<x>.+?) (?:coming(?: on| up)?|on|up|playing)", (r, m) => r.Music(m.Groups["x"].Value, false) is { Kind: "song" or "artist" } t && !DjAskRules.NoName(m.Groups["x"].Value) ? DjAct.Of("queue_list", ("has", t.What)) : null),
        P(@"(?:get rid of|ditch|bin|scrap|kill|cancel|remove|drop|chuck|delete|cut|lose|take (?:out|off)|no) (?<x>.+?)(?: (?:from|off|in) the queue| coming up| next)?", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_remove")),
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
        P(@"(?:(?:what|which) (?:play)?lists (?:have (?:i|we) got|do (?:i|we) have|are (?:there|mine|on here)|did i make|have i made)|(?:whats|what are|tell me|list|name|read(?: out)?|read me)(?: all)? (?:of )?my playlists(?: called)?|how many playlists (?:have (?:i|we) got|do (?:i|we) have|are there))(?: here| again| on here| then)?", "playlist_info", ("playlist", "*")),
        P(@"(?:is there|have (?:i|we) got|do (?:i|we) have) (?:a |any |my )?(?:playlist|list) (?:called |named |for )?(?<l>.+)|(?:is there|have (?:i|we) got|do (?:i|we) have) (?:a |my )(?<l>.+?) (?:playlist|list)", (r, m) => r.List(m.Groups["l"].Value) is { } pl ? DjAct.Of("playlist_info", ("playlist", pl.Name)) : null),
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
        P(@"(?:have (?:i|we) got|do (?:i|we) (?:have|own)|is there|have we|got) (?:any |any songs by |the song |anything by |some )?(?<x>.+?)(?: in here| in my library| on here| in there| anywhere)*", (r, m) => r.Music(m.Groups["x"].Value) is { Kind: "song" or "artist" } t ? t.What == "them" ? r.Now is { } by0 ? DjAct.Of("my_music", ("about", "songs"), ("of", by0.Artist)) : null : DjAct.Of("my_music", ("about", "have"), ("of", t.What)) : null),
        P(@"how many (?<x>.+?) ?(?:songs|tracks|tunes) (?:have i got|do i have|have we got|are there|do we have)|how many songs (?:by|from|of) (?<x>.+?)(?: have i got| do i have| are there| have we got)?", (r, m) => r.Called(m.Groups["x"].Value) is { } a ? DjAct.Of("my_music", ("about", "how_many"), ("of", a)) : null),
        P(@"how many (?:songs|tracks|tunes) (?:have i got|do i have|are there|have we got)(?: in total| altogether| all together| in all)?|how big is my library", "my_music", ("about", "how_many")),
        // turned down, something else
        P(@"(?:im |i am |were )?(?:not (?:really )?(?:in the mood for|feeling)|sick of|fed up (?:with|of)|bored of|tired of)(?: all this| all the)? (?<x>.+?)|(?:anything|anyone|whatever|something) (?:but|except|other than|apart from) (?<x>.+?)|(?:no|no more|enough|enough of|less) (?<x>.+?)|(?:dont|do not|stop) (?:play|playing)(?: me)?(?: any| any more| so much)? (?<x>.+?)|(?:give|have) (?<x>.+?) a rest", (r, m) => r.Without(m.Groups["x"].Value)),
        P(@"(?:keep (?:it )?going|carry on|stay|more) (?:like (?:this|that)|in this vein|along (?:these|those) lines)|keep (?:it|this) (?:going )?like (?:this|that)|more (?:of (?:this|the same)|in this vein)|(?:stuff|things|songs) (?:that sound )?like this", "more", ("kind", "like_this")),
        P(@"(?:play |put on |give me |lets have |how about |i fancy )?(?:something|anything|somethin|summat) (?:else|different|other than this)(?: on)?|put something else on|change (?:the music|it|the song|it up)|(?:play |do )?(?:a )?different (?:song|one|music)", "more", ("kind", "different")),
        P(@"(?:" + PlayWord + @" |(?:have you )?got |lets have |can we have |make it |how about )?(?:me |us )?(?:some |any |a bit of )?(?:something|anything|summat|somethin|music|songs|tunes|stuff)? ?(?:thats |for )?(?<x>.+?)(?: on| music| songs| tunes| stuff)?", (r, m) => Regex.IsMatch(m.Value, @"\b(?:something|anything|summat|somethin|music|songs|tunes|stuff|some|any)\b") ? r.Feel(m.Groups["x"].Value) : null),
        // sleep
        P(@"(?:cancel|forget|stop|turn off|switch off|kill|scrap|clear|get rid of|remove|lose|drop|undo|no|never mind) (?:the |that |my |about the )?(?:sleep )?timer|(?:dont|do not) (?:stop|turn off|switch off|turn it off|switch it off) after all|(?:just )?(?:keep|leave) (?:it|the music) (?:on|playing|going|running) all night", "sleep", ("at", "off")),
        P(@"(?<v>.+? )?(?:when|once|after|at the end of|as soon as) (?:this |the |that )(?<w>album|record|song|track|tune|one)(?:s| is| has)?(?: (?:been )?(?:done|finished|over|ends|finishes|ended|complete|through|up))?(?: (?<t>.+))?", (_, m) => m.Groups["v"].Success != m.Groups["t"].Success && Regex.IsMatch((m.Groups["v"].Success ? m.Groups["v"].Value : m.Groups["t"].Value).Trim(), "^" + Off + "$") ? DjAct.Of("sleep", ("at", m.Groups["w"].Value is "album" or "record" ? "end_of_album" : "end_of_song")) : null),
        P(Off + @" (?:in|after)(?: about| around| another| maybe| like| say| roughly)? (?<t>.+)|(?:give (?:it|me|us) |keep (?:it )?(?:going|playing) (?:for )?|play (?:for )?)(?:about |another |maybe )*(?<t>.+?)(?: more)?(?: and)? (?:then|and) " + Off + @"|(?:in|after) (?:about |another )?(?<t>.+?) " + Off, (_, m) => DjControls.Read("stop in " + m.Groups["t"].Value) is { What: "sleep" } c ? new("sleep", [], c) : null),
        P(@"(?:im |i am |ill be |we are |were )?(?:off to bed|going to bed|going to sleep|asleep|in bed|nodding off|turning in)(?: so)? ?(?:stop|turn it off|turn off|switch off|pause)? (?<t>in .+)", (r, m) => DjControls.Read("stop " + m.Groups["t"].Value) is { What: "sleep" } c ? new("sleep", [], c) : null),
        P(@"(?:stop|turn off|switch off|turn it off|knock it off|switch it off|play(?: this| on)?)(?: playing| the music)? (?:in|after|for)(?: about| around| another| maybe| like| say)? (?<t>.+)", (r, m) => DjControls.Read("stop in " + m.Groups["t"].Value) is { What: "sleep" } c ? new("sleep", [], c) : null),
        P(@"(?:let|when|after|once) (?:this|it)(?: one| song)?(?: is)? (?:finish|finished|finishes|ends|over)(?: and)?(?: then)?(?: just)? (?:stop|pause)(?: the music| playing| it)?|(?:last one|one more)(?: and| then)+ (?:stop|bed|im off|thats it)|stop (?:when|after|once) (?:this|this one|this song|it)s?(?: is)?(?: done| finished| over| ends)?", "sleep", ("at", "end_of_song")),
        // pages
        P(@"(?:take me to|show me|show|open(?: up)?|go to|bring up|pull up|let me see|lets see|get me to) (?<x>.+?)", (r, m) => r.Open(m.Groups["x"].Value)),
        P(@"(?:look up|search for|search|look for|do a search for|find me|find) (?<x>.+?)", (r, m) => m.Value.StartsWith("find", StringComparison.Ordinal) ? r.Play(m.Groups["x"].Value) : DjAct.Of("open", ("page", "search"), ("name", Tail.Replace(m.Groups["x"].Value, "")))),
        P("(?:just )?(?:keep|leave|let) (?:it|the music)(?: on| playing| going| running| be| play)+", (r, _) => r.Before is [.., { Tool: "sleep" } or { Control.What: "sleep" }] ? DjAct.Of("sleep", ("at", "off")) : DjAct.Of("playback", ("do", "resume"))),
        P(@"(?:go|skip|jump) back to (?:it|that|that one|that song)|(?:i |we )?(?:liked|loved|preferred|enjoyed) (?:the|that) (?:one|song|last one|previous one)(?: before| just now)?,? go back(?: to it)?", "playback", ("do", "previous")),
        P(@"(?:has|have|did|does|do) (?:he|she|they)(?: got| have| do| done| made?)? (?:any(?:thing|more)?|any more|other|more)(?: else| songs| other songs| others| ones)*", (r, _) => r.Now is { } on ? DjAct.Of("my_music", ("about", "songs"), ("of", on.Artist)) : null),
        P(@"(?:is|are|have you got|do you have) (?<x>.+?) (?:on|in) (?:here|there|my library|the library|my collection)", (r, m) => r.Music(m.Groups["x"].Value, false) is { Kind: "song" or "artist" } t && t.What != "them" ? DjAct.Of("my_music", ("about", "have"), ("of", t.What)) : null),
        P(This + @" (?:shouldnt|should not|doesnt|does not|dont) (?:be|belong|go|fit) (?:in|on) (?<l>.+)", (r, m) => r.Now is not null && r.List(m.Groups["l"].Value) is { } p ? DjAct.Of("playlist_remove", ("what", "this"), ("playlist", p.Name)) : null),
        P(This + @" (?:should (?:be|go)|belongs|goes|needs to (?:be|go)|wants to (?:be|go)) (?:in|on) (?<l>.+)", (r, m) => r.Now is null ? null : r.AddTo("this", m.Groups["l"].Value)),
        P(@"(?:id |i would |i )?(?:rather not|dont want(?: to)?|dont need(?: to)?|prefer not to) (?:have |hear |get )?(?<x>.+?)(?: (?:to )?(?:come|coming) on| to play| playing| to be)? (?:next|after this|later)", (r, m) => r.Ahead(m.Groups["x"].Value, "queue_remove")),
        P(Put + @" (?<x>.+?) in (?:its|her|his|their) place|" + Put + @" (?<x>.+?) in instead", (r, m) => r.Play(m.Groups["x"].Value, "next")),
        P(@"(?<x>(?:the|her|his|their) other (?:\S+ ){0,4}?(?:one|song|track|tune))(?<l> after (?:it|this|that)(?: one)?)?", (r, m) => r.Play(m.Groups["x"].Value, m.Groups["l"].Success ? "last" : null)),
        P(@"(?:and )?(?:the )?next(?: one| song| track| tune)?(?: up| on)? (?:should|can|could|has to|must|needs to|ought to|had better) be (?<x>.+)|(?:make|have|let) (?<x>.+?) (?:be )?(?:the )?next (?:one|song|track|tune)", (r, m) => r.Play(m.Groups["x"].Value, "next")),
        P("(?:(?:play|put on) (?:me |us )?whatever|(?:(?:play|put on) )?(?:me |us )?(?:anything|something))(?: (?:you (?:like|want|fancy|think|reckon)|at all|really|will do|goes))*", (r, m) => m.Value.Contains(' ') ? DjAct.Of("play") : null),
        // the room, not the music
        P(@"(?:(?:we|i) (?:need|want|have|ought) to )?(?:liven|pep|perk|gee|cheer|brighten|lift) (?:\w+ ){1,3}?up(?: a (?:bit|little))?", (_, m) => DjAct.Of("play", ("what", m.Value.Contains("cheer") ? "happy" : "dance"), ("kind", "mood"))),
        P(@"(?:(?:we|i) (?:need|want|have|ought) to )?(?:calm|chill|mellow) (?:things|everyone|everybody|us|me|the (?:room|mood|party|kids)|this (?:room|lot)) (?:down|out)(?: a (?:bit|little))?", "play", ("what", "calm"), ("kind", "mood")),
        // as it was
        P(@"(?:scrap|undo|reverse|cancel|revert|scratch|ignore|forget|take back|unpick) (?:that|it|(?:the|that|my) last (?:thing|one|bit|change|request|command)|what (?:you|i) (?:just )?(?:did|said|asked))(?: you did| i said| i asked)?|(?:i |no i )?(?:preferred|liked) (?:what|it how|the one) (?:was on|it was|we had|i had)(?: on)?(?: before| better)*|(?:thats|this is) not what i (?:wanted|asked for|meant|said|was after)|(?:i |oh )?(?:changed|change) my mind|put back what was (?:on|playing)(?: before)?|(?:put|bring) the (?:other|last|old) (?:one|song|music) back(?: on)?|(?:go|take (?:it|me|us)) back to (?:how|the way) (?:it|things|they) (?:was|were)(?: before)?", "undo"),
        P(@"(?:oh |oops )?(?:i did not|i didnt) mean (?:that|to do that|to)|(?:put|bring|get|give me) (?:it|them|that|those) back(?: in)?", "undo"),
        P(@"(?:i shouldnt have (?:done|said) that )?(?:put|change|get|turn|make|set) (?:it|that|them|everything|things|this) (?:back )?(?:like|to|how|the way|as)(?: how| what| the way)? (?:it was|they were|things were|before)(?: before)?|(?:forget|ignore|cancel|reverse) (?:that|what i (?:just )?said|that last one)|(?:that was|thats) a mistake|go back to how it was", "undo"),
        // music by name: last, as almost anything can follow "play"
        P(@"(?<x>.+?) (?:would be|sounds) (?:nice|good|lovely|great|perfect|ideal)", (r, m) => r.Feel(Regex.Replace(m.Groups["x"].Value, "^(?:something|some|a bit of|anything) ", "")) ?? r.Play(m.Groups["x"].Value)),
        P(@"(?:(?:its |its a )?\w+ night )?(?:lets )?(?:get|start|kick off) (?:this|the) party(?: (?:started|going|off|moving))?|(?:get|have) (?:everyone|everybody|us|people|them) (?:dancing|moving|up and dancing|on their feet)", "play", ("what", "party"), ("kind", "mood")),
        // "what year is this?", "play something else from around then"
        P(@"(?:" + PlayWord + @" )?(?:me )?(?:some |more )?(?:something|anything|stuff|songs|music|others?|ones|more)(?: else| like this)? (?:from|of) (?:around |about )?(?:then|that (?:year|time|era|decade|period)|the same (?:year|time|era|decade|period)|those days)", (r, _) => (r.Before is [.., { Tool: "song_facts" } f] && f.Args.GetValueOrDefault("song") is string n ? r.Titled(n) : r.Now) is { Year: > 1900 } t ? DjAct.Of("play", ("what", $"{(t.Year >= 2000 ? t.Year / 10 * 10 : t.Year / 10 % 10 * 10)}s"), ("kind", "mood")) : null),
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
        // each name is looked up once a request, however often the sentence is cut another way
        static Func<string, T> Once<T>(Func<string, T> look) { var seen = new Dictionary<string, T>(StringComparer.Ordinal); return x => seen.TryGetValue(x, out var was) ? was : seen[x] = look(x); }
        var names = new DjReader.Names(Once(x => ArtistCalled(u, x)), Once(x => SaidTitle(u, x)), Once(x => LoosePlaylist(u, x)), Once(x => HeardAs(u, x)), Key) { Shelf = ShelfOf(u) };
        var last = (Contexts.For(u.Account).Conversation(now()) ?? []).TakeLast(4).Select(t => t.Asked).ToList();
        var reader = new DjReader(u, names, run.Cur, run.UpNext, run.Scene, last, recent.Where(p => p != current).Select(u.Find).LastOrDefault(t => t is not null));
        if ((loosely ? reader.ReadLoosely(text) : reader.Read(text)) is not { } acts) return null;
        foreach (var a in acts)
            if (a.Control is { } c) run.Add(a.Tool, Result(Controlled(u, c)));
            else await UseAsync(run, a.Tool, a.Args);
        if (reader.Missed) run.Add("cannot", DjToolResult.No(reader.MissedPart is { Length: > 0 and <= 60 } part ? $"I couldn't do this part: {DjData.Of(part)}." : "One part of that I couldn't do."));
        return run.Answer();
    }
}
