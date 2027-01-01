using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using FLACie.Core;
using FLACie.Server.Alexa;

namespace FLACie.Server.Dj;

/// <summary>What a request to the DJ is about. The names (snake case) are also what the text model may answer with.</summary>
public enum AskIntent { Play, Playlist, Favourites, Loved, MostPlayed, Unheard, ShuffleLibrary, Mood, Next, Pause, Resume, VolumeUp, VolumeDown, WhatsThis, WhoSings, MoreLike, LessLike, ThumbsDown, DjOn, DjOff, Situation, PlayFrom, AddToPlaylist, OtherOne, RemoveFromPlaylist, CreatePlaylist, FavouritesOf, PlaylistFavsFirst, LiveStation, MakeLiveStation, RadioStation, DabRadio }

/// <summary>A request understood: the intent, and what it is about (the song, artist or album for Play, the playlist's name, the mood's words, the
/// situation: car, night, morning, workout, chill or none). [Key]: a learned request's phrase; [Vibe]: "high" or "low" when the words say.</summary>
/// <summary>[Playlist]: the playlist named (F10: PlayFrom, AddToPlaylist); [AndPlay]: AddToPlaylist also plays the song next. [Then]: what AddToPlaylist
/// does after adding: "play" (play it now: "play X and add it to Y"), "shuffle" (shuffle that playlist, the song first: "... and shuffle pop").</summary>
public sealed record AskParse(AskIntent Intent, string? What = null, string? Key = null, string? Vibe = null, string? Playlist = null, bool AndPlay = false, string? Then = null,
    string? ThenPlay = null);

/// <summary>
/// The quick rules for "talk to the DJ": the phrases people say most, matched without any model. Null when none fits (then the text model is asked).
/// Song, artist and album names are left to <see cref="VoiceMatcher"/>, as Alexa does.
/// </summary>
public static partial class DjAskRules
{
    // "dj" alone and "so" only before an ask ("dj off" and "so what" stay as said); "um", "uh", "er", "erm", "hmm" wherever they lead
    [GeneratedRegex(@"^(?:(?:hey|ok|okay|yo|oi|hi) (?:dj|deejay|flacie)\b ?|(?:dj|deejay|so|well|right|ok so|okay so|alright) (?=play|put|can|could|would|will|please|what|who|skip|i |id |lets )|(?:um+|uh+|er+|erm+|uhm+|hmm+|ah+) (?!(?:huh|oh)\b)|please |can you |could you |would you mind |would you |will you |possibly |kindly |any chance of |just |go on |maybe )+")] private static partial Regex Lead();
    // never the only word after "play": "play mate" is a name (25 Dec, 4i7)
    [GeneratedRegex(@"(?<!^play|^put on|^queue)(?: please| for me| now| thanks| thank you| um+| uh+| then| mate| bruv| if you can| or whatever)+$")] private static partial Regex Tail();
    // (25 Dec, 4i7) noise before an ask ("eh play"), a change of mind ("no, play", "no i meant"), and other words for "play" ("bang on some", "gimme")
    [GeneratedRegex(@"^(?:(?:eh|yo|oh|yeah|so|like|no|nah|nope|actually|wait|sorry|ok|okay|right|alright|well) )+(?=(?:play|put on|i meant|i said|make it|skip|next|stop|pause|bang|whack|chuck|stick|gimme|something)\b)")] private static partial Regex Noise();
    [GeneratedRegex(@"^(?:(?:bang|whack|chuck|sling) on|i meant|i said|gimme|hit me with|lets have|i fancy) (?!(?:this|that|it)\b)(?=\S)|^(?:stick|bang|whack|chuck|sling) (?!(?:this|that|it)\b)(.+) on$")] private static partial Regex SlangPlay();

    /// <summary>Lower case, no punctuation (apostrophes go too, so "what's" and "whats" are one), single spaces, without "hey DJ", "please" and the like.</summary>
    public static string Normalise(string text)
    {
        var s = (text ?? "").ToLowerInvariant().Replace("’", "'").Replace("'", "");
        s = Regex.Replace(s, @"[^\p{L}\p{N}&\- ]+", " ");
        s = Regex.Replace(s, @"\s+", " ").Trim();
        // a word said while thinking counts for nothing wherever it falls ("play uh my um driving playlist"); as the last word it may be a title (24 Dec, 4i7)
        s = Regex.Replace(s, @"\b(?:um+|uh+|uhm+|erm+|hmm+) (?!(?:huh|oh)\b)(?=\S)", "");
        s = Regex.Replace(s, @"^(play )(?:play )+(?=\S+ |\S{3})", "$1");   // said twice ("play play adele")
        for (var again = true; again;) { var t = Tail().Replace(Noise().Replace(Lead().Replace(s, "").Trim(), ""), "").Trim(); again = t != s; s = t; }
        if (s.StartsWith("make it ", StringComparison.Ordinal) && GenreWords.Contains(s[8..])) return "play " + s[8..];
        if (s is "surprise me" or "you pick" or "dealers choice") return "play whatever";
        return SlangPlay().Replace(s, m => m.Groups[1].Success ? "play " + m.Groups[1].Value : "play ");
    }

    static readonly (Regex Rx, AskIntent Intent)[] Fixed =
    [
        (new(@"^(?:(?:turn|switch) (?:the )?dj on|(?:turn|switch) on (?:the )?dj|dj on|start (?:the )?dj|start talking|talk to me)$"), AskIntent.DjOn),
        (new(@"^(?:(?:turn|switch) (?:the )?dj off|(?:turn|switch) off (?:the )?dj|dj off|stop (?:the )?dj|stop talking|no more talking|be quiet(?: dj)?|(?:dj )?(?:shut up|shush|hush)(?: dj)?|stop chatting)$"), AskIntent.DjOff),
        (new(@"^(?:next|skip|skip (?:it|this|this one|this song|this track|song|track)|next (?:song|track|one)|play the next (?:song|track|one)|go to the next (?:song|track|one)|move on|next one please|skip ahead|skip forward|skipping (?:it|this)(?: one| song| track)?|next one next|skip to the next (?:song|track|one)|(?:nah |nope |no |ugh )*not this(?: one| song| again| one again)?)$"), AskIntent.Next),
        (new(@"^(?:pause|stop|hold on|pause (?:it|this|the music|music|the song)|pause (?:it |this )?for (?:a|one) (?:bit|sec|second|minute|moment|while)|stop (?:it|the music|music|playing))$"), AskIntent.Pause),
        (new(@"^(?:resume|play|continue|unpause|carry on|keep playing|resume (?:it|playing|the music|music)|play (?:it|the music) again|start (?:the )?music again)$"), AskIntent.Resume),
        (new(@"^(?:turn (?:it|this|that) up(?: a (?:bit|little|lot|touch)| more| some more)?|(?:its |thats )?(?:way |a bit )?too quiet|i cant hear (?:it|this|the music)|(?:make it )?louder|a bit louder|(?:louder )+louder|turn (?:it|this) right up|crank it|volume up|crank it up|pump it up|turn (?:the )?(?:volume|music) up|turn up (?:the )?(?:volume|music|this))$"), AskIntent.VolumeUp),
        (new(@"^(?:turn (?:it|this|that) down(?: a (?:bit|little|lot|touch)| more| some more)?|(?:its |thats |this is )?(?:way |a bit |far )?too loud|(?:make it )?quieter|a bit quieter|softer|volume down|turn (?:the )?(?:volume|music) down|turn down (?:the )?(?:volume|music|this))$"), AskIntent.VolumeDown),
        (new(@"^(?:whats|what is) (?:this|that|playing|this song|that song|this track|that track|the song|the name of this song|the name of this track|the song called|this called|that called|this song called|this track called)$|^what is (?:this|that) (?:song|track) called$|^whats this song called$|^what (?:song|track) is (?:this|that|playing)$|^what am i listening to$|^name this (?:song|track)$"), AskIntent.WhatsThis),
        (new(@"^who (?:sings|sang|is singing|s singing|is this by|performs|made|wrote) (?:this|that|it|this song|that song)$|^who is (?:this|that|the artist|the singer|the band|singing)$|^whos (?:this|that|singing|the singer|the artist|the band)$|^who(?:s| is) (?:this|that|it|this song) by$|^who(?:s| is) this song$"), AskIntent.WhoSings),
        (new(@"^(?:play )?(?:more|more songs|more music|some more) like (?:this|that|this one|this song)$|^more of (?:this|that)$|^(?:play |find me |give me )?(?:something|stuff|songs|music|more stuff|more songs|more music|more) (?:like|similar to) (?:this|that|this one|this song|that one)$|^(?:play |find me |give me )?(?:something|some|more) similar$|^similar (?:songs|music|stuff)$|^(?:play )?(?:songs|music|stuff) (?:like|similar to) (?:this|this one)$|^keep (?:this|the|that) (?:vibe|mood|feel|energy) going$|^keep it going$|^more like this one$"), AskIntent.MoreLike),
        (new(@"^(?:play )?less like (?:this|that|this one|this song)$|^(?:play )?something (?:different|else)$|^not (?:really )?my (?:thing|vibe)$|^(?:play )?(?:a )?(?:different|another) (?:song|track|tune|one)$|^(?:change|mix|switch) it up$|^(?:im |i am )?not (?:really )?feeling (?:this|it|this one|this song)$|^(?:play )?something (?:else|different) please$"), AskIntent.LessLike),
        (new(@"^(?:thumbs down|dislike(?: this| it| this song)?|i (?:dont|do not) like (?:this|it|this song)|(?:never|dont|do not) (?:ever )?play (?:this|it|that)(?: (?:song|track|one))?(?: (?:again|any ?more|ever|ever again))*|i hate (?:this|it|this song))$"), AskIntent.ThumbsDown),
        // "my favourites" / "my favs" is the Favourites list itself, shuffled, as the Favourites page plays it (owner, 5 Dec: it was the "loved" mix, so
        // songs not in their favourites came on and favourites already heard came round again); "…" keeps the mix
        (new(@"^(?:play |shuffle |put on |put )?(?:my |the )?(?:liked songs|hearted songs|hearts|likes|liked|hearted|favourites|favorites|favourite|favorite|favs|faves|fav|fave|favourite songs|favorite songs)(?: on)?$"), AskIntent.Favourites),
        (new(@"^(?:play |shuffle )?(?:my |the )?(?:loved songs|songs i (?:like|love))$"), AskIntent.Loved),
        (new(@"^(?:play )?(?:my |the )?(?:most played|most listened(?: to)?|frequently played|top|most popular)(?: songs| tracks| music)?$|^play what i play (?:the )?most$|^play my top songs$"), AskIntent.MostPlayed),
        (new(@"^(?:play )?(?:me )?something (?:i (?:havent|have not|never) (?:heard|listened to|played)|ive never heard|new to me)(?: before| yet)?$|^(?:play )?(?:songs|music) i (?:havent|have not|never) heard(?: before| yet)?$"), AskIntent.Unheard),
        (new(@"^(?:shuffle|shuffle (?:my |the )?(?:library|music|songs|everything|all|all my (?:music|songs))|play (?:my |the )?(?:whole )?library|shuffle all|play everything|play all my (?:music|songs))$"), AskIntent.ShuffleLibrary),
    ];

    /// <summary>Moods people ask for, and the Home mood shelf (<see cref="HomeBuilder.Moods"/>) and energy each one means.</summary>
    public static readonly (string Word, string Shelf, MoodEnergy Energy)[] MoodWords =
    [
        ("chill", "Relax", MoodEnergy.Low), ("chilled", "Relax", MoodEnergy.Low), ("relaxing", "Relax", MoodEnergy.Low), ("relax", "Relax", MoodEnergy.Low), ("calm", "Relax", MoodEnergy.Low),
        ("mellow", "Relax", MoodEnergy.Low), ("laid back", "Relax", MoodEnergy.Low), ("sleepy", "Relax", MoodEnergy.Low), ("quiet", "Relax", MoodEnergy.Low), ("soft", "Relax", MoodEnergy.Low),
        ("sad", "Late night", MoodEnergy.Low), ("moody", "Late night", MoodEnergy.Low), ("late night", "Late night", MoodEnergy.Any), ("dark", "Late night", MoodEnergy.Any),
        ("upbeat", "Workout", MoodEnergy.High), ("gym", "Workout", MoodEnergy.High), ("workout", "Workout", MoodEnergy.High), ("running", "Workout", MoodEnergy.High), ("energetic", "Workout", MoodEnergy.High),
        ("hype", "Workout", MoodEnergy.High), ("high energy", "Workout", MoodEnergy.High), ("pump", "Workout", MoodEnergy.High), ("loud", "Workout", MoodEnergy.High),
        ("party", "Party", MoodEnergy.High), ("dance", "Party", MoodEnergy.High), ("dancing", "Party", MoodEnergy.High), ("danceable", "Party", MoodEnergy.High),
        ("happy", "Feel good", MoodEnergy.Any), ("feel good", "Feel good", MoodEnergy.Any), ("cheerful", "Feel good", MoodEnergy.Any), ("summery", "Feel good", MoodEnergy.Any), ("sunny", "Feel good", MoodEnergy.Any),
        ("late at night", "Late night", MoodEnergy.Any), ("night time", "Late night", MoodEnergy.Any), ("nighttime", "Late night", MoodEnergy.Any), ("rainy", "Late night", MoodEnergy.Low),
        ("rainy day", "Late night", MoodEnergy.Low), ("romantic", "Late night", MoodEnergy.Low), ("love songs", "Late night", MoodEnergy.Low), ("sleep", "Relax", MoodEnergy.Low), ("bedtime", "Relax", MoodEnergy.Low),
        ("working out", "Workout", MoodEnergy.High), ("work out", "Workout", MoodEnergy.High), ("exercise", "Workout", MoodEnergy.High), ("run", "Workout", MoodEnergy.High), ("pumped", "Workout", MoodEnergy.High),
        ("morning", "Feel good", MoodEnergy.Any), ("cooking", "Feel good", MoodEnergy.Any), ("dinner", "Relax", MoodEnergy.Any), ("sunday", "Relax", MoodEnergy.Low), ("cleaning", "Feel good", MoodEnergy.High),
        ("focus", "Focus", MoodEnergy.Low), ("study", "Focus", MoodEnergy.Low), ("studying", "Focus", MoodEnergy.Low), ("concentrate", "Focus", MoodEnergy.Low), ("work", "Focus", MoodEnergy.Any),
    ];

    public static readonly string[] GenreWords = ["hip hop", "hip-hop", "r&b", "rnb", "rock", "pop", "jazz", "rap", "metal", "punk", "indie", "alternative", "soul", "blues", "country", "classical",
        "electronic", "dance", "folk", "reggae", "grunge", "techno", "house", "funk", "disco", "ambient", "soundtrack", "edm", "lo-fi", "lofi", "acoustic", "garage", "drum and bass", "trance"];

    static bool HasWord(string s, string w) => Regex.IsMatch(s, $@"(?:^|\s){Regex.Escape(w)}(?:\s|$)");
    public static bool IsMoody(string s) => MoodWords.Any(m => HasWord(s, m.Word)) || GenreWords.Any(g => HasWord(s, g)) || HasDecade(s);
    /// <summary>What was said when it is a mood or a genre and nothing more ("chill"), or a mix of them ("make me a mix of country and dance"); else null.</summary>
    public static string? OnlyMood(string s)
    {
        s = Regex.Replace(s, @"^(?:(?:play|make|give|do)(?: me| us)? )?(?:a |some )?mix of ", "");
        return Regex.Split(s, " and ").All(x => MoodWords.Any(m => m.Word == x) || GenreWords.Contains(x)) && s is not ("quiet" or "loud" or "soft") ? s : null;
    }
    /// <summary>A decade said ("90s", "the nineties", "2000s"): a request for that era, which the library answers by year.</summary>
    public static bool HasDecade(string s) => Regex.IsMatch(s, @"(?:^|\s)(?:(?:19|20)?\d0s|sixties|seventies|eighties|nineties|noughties)(?:\s|$)");

    [GeneratedRegex(@"^(?:play |put on |give me |i want |i need |id like |i would like )?(?:me |us )?(?:something|some|anything|a bit of|music|songs|tunes|stuff|a mix of|a playlist of|a playlist for)\b ?(.*)$")] private static partial Regex Vague();
    [GeneratedRegex(@"^(?:play|put on|listen to|i want to hear|i wanna hear|i want to listen to|i wanna listen to|can i hear|can we hear|can i get|could i hear|lets hear|let me hear|lets listen to|start playing|queue up|queue)\s+(?:me |us )?(?:(?:the|that|this) (?:song|track|tune|one) (?:called |named )?|a song called |the song |the track )?(.+)$")] private static partial Regex PlayRx();
    // "put maps on"
    [GeneratedRegex(@"^put (.+) on$")] private static partial Regex PutOnRx();
    // owner, 25 Nov: "…" plays X now and Y straight after
    [GeneratedRegex(@"^((?:play|put on|i want to hear|i wanna hear|can i hear|lets hear)\s.+?)\s+(?:and then later|then later|and later on|and later|later on|and then|then|followed by|and after that|after that|and next)\s+(?:play\s+|put on\s+)?(.+)$")] private static partial Regex ThenRx();
    // "put this on my pop playlist", "save this to pop"
    [GeneratedRegex(@"^(?:put|save|stick|throw|pop) (?:this|it|that|this song|this one|this track) (?:on|in|to|into|onto) (?:my |the )?(.+?)(?: playlist)?$")] private static partial Regex SaveToRx();
    // "the original", "not the remix", "the live one", "the album version": which version of the song playing
    [GeneratedRegex(@"^(?:no )?(?:not the (?:remix|mix|live one|live version|cover|edit|acoustic one|acoustic version)\b.*|(?:play )?the (?:original|normal|regular|proper|album|studio|real)(?: one| version| mix| song)?(?: please)?|(?:play )?the original one|(?:play )?(?:the )?original version)$")] private static partial Regex OriginalRx();
    [GeneratedRegex(@"^(?:no )?(?:play )?(?:the |a )?(remix|live|acoustic|extended|radio edit|club)(?: one| version| mix)?$")] private static partial Regex VersionRx();
    [GeneratedRegex(@"^((?:play|put on|shuffle|give me)\s.+?)\s+and (?:then |also )?(?:play|put on)\s.+$")] private static partial Regex TwoAsks();
    // F10: "play lovegame from my pop playlist (then the rest)"
    [GeneratedRegex(@"^(?:play|put on) (.+?) (?:from|off|out of|in) (?:my (.+?)(?: playlist)?|the (.+?) playlist)(?: (?:and )?(?:then )?(?:the rest|the rest of it|the rest of (?:it|them|the playlist)|keep going|carry on))?$")] private static partial Regex PlayFromRx();
    // "…", "add rhythm of the night to pop and play it next", "add this to my pop playlist"
    [GeneratedRegex(@"^(play|put on) (.+?) (?:and )?(?:then )?add (?:it|that|this) to (?:my |the )?(.+?)(?: playlist)?$")] private static partial Regex PlayAddRx();
    // F22: "play my favourite prodigy songs", "my favourite 90s songs", "my favorite fat of the land tracks"
    [GeneratedRegex(@"^(?:play |put on |shuffle |give me )?(?:some of )?my (?:favourite|favorite|fave|fav|liked)s? (.+?)(?: songs| tracks| tunes| music| ones)?$")] private static partial Regex FavouritesOfRx();
    // the answer to "who's it by?": "corona", "it's by corona", "by corona", "the one by corona"
    [GeneratedRegex(@"^(?:(?:it s|its|it is|that s|thats|the one|the version)\s+)?(?:by\s+)?(.+?)(?:\s+(?:please|one|version))?$")] internal static partial Regex WhoByRx();

    // F11: "not that one", "the other one", "the corona one"
    [GeneratedRegex(@"^(?:(?:no|nah|nope) )*(?:not that one|not that|wrong one|the other one|the other version|other one|(?:play )?the (.+?) (?:one|version)|(?:play )?the (?:one|version) by (.+))$")] private static partial Regex OtherRx();
    /// <summary>Where a playlist's name stops and the next ask starts: "pop playlist and shuffle pop" is Pop, then a shuffle.</summary>
    [GeneratedRegex(@"\s+(?:and |then |and then )+(?=shuffle\b|play\b|put\b)")] private static partial Regex NextAsk();
    [GeneratedRegex(@"^shuffle\b")] private static partial Regex ShuffleAsk();
    // F12: "remove this from the playlist", "take toxic off my pop playlist"; "make a backroads playlist", "make me a playlist called backroads"
    // "play 80s 90s playlist starting with my favs", "play my rally playlist with my favourites first", "... favs first"
    [GeneratedRegex(@"^(?:play |put on |shuffle )?(.+?),? (?:starting with|start with|beginning with|with) (?:my |the )?(?:favourite|favorite|fave|fav)s?(?: songs| ones)?(?: first)?$|^(?:play |put on |shuffle )?(.+?),? (?:my )?(?:favourite|favorite|fave|fav)s? first$")] private static partial Regex FavsFirstRx();
    [GeneratedRegex(@"^(?:remove|take|delete|get rid of) (.+?) (?:from|off|out of) (?:my |the |this )?(.+?)(?: playlist)?$")] private static partial Regex RemoveRx();
    [GeneratedRegex(@"^(?:play |find me |give me |queue )?(?:(?:more|some|something|anything|stuff|songs|music|tracks|tunes) )*(?:like|similar to) (?:this|that|it)(?: one| song| track)? (?:but |only |just |and )+(?:a (?:bit|little|lot) |much |way )?(?:more )?(faster|slower|calmer|calm|chill|softer|quieter|mellow|upbeat|livelier|harder|louder|energetic)$")] private static partial Regex LikeThisButRx();
    [GeneratedRegex(@"^(?:make|create|start|build)(?: me)? (?:a |an |my )?(?:new )?(?:playlist (?:called |named |for |of |with |from )?(.+)|(.+?) playlist)$")] private static partial Regex CreateRx();
    [GeneratedRegex(@"^add (.+?) to (?:my |the )?(.+?)(?: playlist)?( (?:and |then )+(?:play it|put it on|play|queue it)(?: next| after this)?)?$")] private static partial Regex AddRx();
    [GeneratedRegex(@"^(?:play |put on |give me |i want |i need |id like |i would like )?(?:me |us )?(?:some|a bit of)\s")] private static partial Regex SomeOf();
    static readonly HashSet<string> VagueRest = ["new", "different", "else", "good", "other", "more", "random", "nice", "decent", "fresh", "old", "classic", "classics", "music", "songs", "tunes", "stuff", "of it", "of that", "of this", "of them"];
    [GeneratedRegex(@"^(?:play |put on |shuffle |open |open up |start |load |bring up )?(?:my |the )?(.+?)\s+playlist$|^(?:play |put on )?(?:my |the )?playlist (?:called |named )?(.+)$")] private static partial Regex PlaylistRx();

    [GeneratedRegex(@"(?:^|\s)(?:car|cars|drive|drives|driving|road|roads|b-road|b-roads|back-road|back-roads|backroad|backroads|motorway|motorways|commute|commuting|road trip)(?:\s|$)")] private static partial Regex CarWords();
    [GeneratedRegex(@"(?:^|\s)(?:music|songs|tunes|stuff|mix)$|^(?:play |put on |give me )?(?:me )?(?:something|some|anything|music|songs|tunes|stuff)\b")] private static partial Regex Asking();

    /// <summary>The controls that are never worth a wait for the model: they mean one thing whoever says them.</summary>
    static readonly HashSet<AskIntent> InstantIntents = [AskIntent.DjOn, AskIntent.DjOff, AskIntent.Next, AskIntent.Pause, AskIntent.Resume, AskIntent.VolumeUp,
        AskIntent.VolumeDown, AskIntent.WhatsThis, AskIntent.WhoSings, AskIntent.MoreLike, AskIntent.LessLike, AskIntent.ThumbsDown, AskIntent.ShuffleLibrary, AskIntent.OtherOne];

    /// <summary>A control said plainly ("next", "turn it up", "what's this?"), done at once; null for anything the model should understand first.</summary>
    public static AskParse? Instant(string text) => Parse(text) is { } p && InstantIntents.Contains(p.Intent) ? p : null;

    /// <summary>Swear words as the phone's speech recognition writes them ("b****", "f***") put back as said, so a title such as Smack My Bitch Up is found
    /// (owner, 2 Nov: the car mic answered "sorry"). A word is only put back when its first letter and length fit one of these.</summary>
    static readonly string[] Swears = ["bitch", "bitches", "fuck", "fucking", "fucked", "shit", "ass", "asshole", "damn", "dick", "bastard", "hell", "motherfucker", "pussy", "cunt", "nigga", "whore", "slut", "crap", "piss"];

    public static string Uncensor(string text) =>
        Regex.Replace(text ?? "", @"\b(\p{L})(\*+)", m =>
            Swears.FirstOrDefault(w => w.Length == 1 + m.Groups[2].Length && char.ToLowerInvariant(w[0]) == char.ToLowerInvariant(m.Groups[1].Value[0])) ?? m.Value);

    /// <summary>The playlist's name, and what comes after it ("shuffle" for "... and shuffle pop"/"then shuffle it"; null for nothing else).</summary>
    static (string Name, string? Then) PlaylistAndThen(string raw)
    {
        var parts = NextAsk().Split(raw.Trim(), 2);
        var name = Regex.Replace(parts[0].Trim(), @"(?:^(?:my|the) | playlist$)", "").Trim();
        name = Regex.Replace(name, @"^(?:(?:a|an) )?(?:new )?(?:playlist|list) (?:called|named) ", "");
        return (name, parts.Length > 1 && ShuffleAsk().IsMatch(parts[1].Trim()) ? "shuffle" : null);
    }

    /// <summary>Feelings said in a loose ask, as the mood word that means the same. Not in <see cref="MoodWords"/>: a song may be called Easy Lover.</summary>
    static readonly (string Word, string Mood)[] Feelings =
    [
        ("easy", "chill"), ("tired", "chill"), ("sleep", "chill"), ("stressed", "chill"), ("unwind", "chill"), ("wind down", "chill"), ("hungover", "chill"), ("gentle", "chill"),
        ("hyped", "hype"), ("hype me", "hype"), ("psyched", "hype"), ("angry", "hype"), ("wake me up", "hype"), ("wake up", "hype"), ("bouncy", "dance"), ("banging", "dance"), ("bangers", "dance"),
        ("bbq", "summery"), ("barbecue", "summery"), ("sunshine", "summery"), ("beach", "summery"), ("garden", "summery"), ("friends", "party"), ("harder", "energetic"), ("heavier", "energetic"), ("faster", "energetic"), ("livelier", "energetic"), ("lively", "energetic"), ("slower", "chill"), ("slow", "chill"), ("calmer", "chill"), ("softer", "chill"), ("quieter", "chill"), ("mellower", "chill"), ("happier", "happy"), ("sadder", "sad"), ("background", "chill"),
        ("bed", "chill"), ("sleeping", "chill"), ("asleep", "chill"), ("yoga", "chill"), ("reading", "chill"), ("bath", "chill"), ("raining", "sad"), ("lonely", "sad"), ("down", "sad"),
        ("revision", "focus"), ("revising", "focus"), ("homework", "focus"), ("coding", "focus"), ("jog", "workout"), ("jogging", "workout"), ("lifting", "workout"), ("tidying", "cleaning"), ("pre drinks", "party"), ("heartbroken", "sad"), ("cry", "sad"),
    ];

    [GeneratedRegex(@"(?:^|\s)(?:play|put on|want|need|fancy|give me|gimme|hear) (?:me |us )?(?:something|some|anything|songs|music|tunes|a song)\b|^(?:something|anything|some (?:music|songs|tunes))\b")] private static partial Regex LooseAsk();

    [GeneratedRegex(@"^(?:(?:play|put on|give me|i want) )?(?:me |us )?(?:(?:anything|something|some music|some songs|music|songs|some stuff|stuff) (?:but|except|other than|apart from|not|less|not (?:so|too|as)|(?:that|which) (?:isnt|is not)|thats not) |no )(?:any )?(.+?)(?: music| songs| stuff)?$")] private static partial Regex NotRx();
    /// <summary>What an ask wants kept out ("anything but country" is country), or null (25 Dec, 4i7: it played the very thing ruled out).</summary>
    public static string? Without(string text) => NotRx().Match(Normalise(text)) is { Success: true } m ? m.Groups[1].Value : null;

    [GeneratedRegex(@"^(?:im|i am|i feel|were|we are|its|it is|ive got|feeling) (?:(?:feeling|really|so|very|just|a bit|kind of|going|off|having|doing|in|at|on|to|for|out|a|an|the|some|my) )*(\S+)$")] private static partial Regex HowItIs();

    /// <summary>A loose ask for music that nothing else understood ("i'm tired, play something easy"): the mood it means, "" for just something good; null when it is no such ask (4i7).</summary>
    public static string? Loose(string text)
    {
        var s = Normalise(text);
        // how it is, and nothing else said: "i'm sad", "it's raining", "we're having a party", "i'm bored" (26 Dec, 4i7)
        if (HowItIs().Match(s) is { Success: true } now)
        {
            var w = now.Groups[1].Value;
            return w == "bored" ? "" : Feelings.FirstOrDefault(f => f.Word == w).Mood ?? (MoodWords.Any(m => m.Word == w) ? w : null);
        }
        if (!LooseAsk().IsMatch(s)) return null;
        // "we need some milk and bread": some of what is not music, and no feeling either
        if (Regex.Match(s, @"(?:^|\s)(?:want|need|fancy|give me|gimme) (?:me |us )?some (?<x>.+)$") is { Success: true } of && !IsMoody(s) && !Feelings.Any(f => HasWord(s, f.Word))
            && !Regex.IsMatch(of.Groups["x"].Value, @"\b(?:music|songs?|tunes?|tracks?|noise|sounds?|beats?|vibes?|stuff|radio|something|more|new|good|nice|old|different|else|decent|fresh|random|classics?)\b")) return null;
        if (Feelings.FirstOrDefault(f => HasWord(s, f.Word)) is { Word: not null } feel) return feel.Mood;
        return IsMoody(s) ? s : "";
    }

    /// <summary>What is left of an ask whose first sound was cut off ("lay the prodigy", "ut on some jazz"), with the word put back; null when it does not look like one (4i7).</summary>
    public static string? Unclipped(string text)
    {
        var s = Normalise(text);
        return Regex.Match(s, @"^(?:lay|ay|pay|ley) (?=\S)(.+)$") is { Success: true } a ? "play " + a.Groups[1].Value
            : Regex.Match(s, @"^(?:ut|pit|but) on (.+)$") is { Success: true } b ? "put on " + b.Groups[1].Value
            : Regex.Match(s, @"^(?:dd|ad|at) ((?:this|it|that)\b.* to .+)$") is { Success: true } c ? "add " + c.Groups[1].Value
            : Regex.Match(s, @"^(?:kip|ext|huffle)\b(.*)$") is { Success: true } d ? (s[0] switch { 'k' => "skip", 'e' => "next", _ => "shuffle" }) + d.Groups[1].Value : null;
    }

    /// <summary>Words that name nothing by themselves: an ask that ends in them was cut off before the name came ("play the", "play some of my").</summary>
    public static bool NoName(string what) => Normalise(what).Split(' ', StringSplitOptions.RemoveEmptyEntries).All(w => w is "the" or "my" or "a" or "an" or "some" or "of" or "by" or "to" or "for" or "from" or "that" or "me" or "and" or "song" or "songs" or "called");

    public static AskParse? Parse(string text)
    {
        var s = Normalise(Uncensor(text));
        if (s.Length == 0 || s.Length > 200) return null;
        if (FavouritesOfRx().Match(s) is { Success: true } fo && fo.Groups[1].Value.Trim() is var fw && fw.Length > 0 && fw is not ("songs" or "tracks" or "tunes" or "music" or "ones" or "song"))
            return new(AskIntent.FavouritesOf, System.Text.RegularExpressions.Regex.Replace(fw, @"^(?:(?:songs|tracks|tunes|music) )?(?:by |from )", ""));
        if (OriginalRx().IsMatch(s)) return new(AskIntent.OtherOne, "original");
        if (VersionRx().Match(s) is { Success: true } vr) return new(AskIntent.OtherOne, vr.Groups[1].Value);
        if (OtherRx().Match(s) is { Success: true } oo && !(oo.Groups[1].Success && oo.Groups[1].Value is "next" or "last" or "previous" or "same" or "first" or "second"))
            return new(AskIntent.OtherOne, oo.Groups[1].Success && oo.Groups[1].Value != "other" ? oo.Groups[1].Value.Trim() : oo.Groups[2].Success ? oo.Groups[2].Value.Trim() : null);
        if (RemoveRx().Match(s) is { Success: true } rm)
        {
            var song = rm.Groups[1].Value.Trim(); var pl = rm.Groups[2].Value.Trim();
            return new(AskIntent.RemoveFromPlaylist, song is "it" or "this" or "that" or "this song" or "this one" ? null : song, Playlist: pl is "playlist" or "list" or "it" ? null : pl);
        }
        // "songs like this one but faster"
        if (LikeThisButRx().Match(s) is { Success: true } lb) return new(AskIntent.MoreLike, lb.Groups[1].Value);
        if (CreateRx().Match(s) is { Success: true } cr) return new(AskIntent.CreatePlaylist, (cr.Groups[1].Success ? cr.Groups[1].Value : cr.Groups[2].Value).Trim());
        if (PlayFromRx().Match(s) is { Success: true } pf)
            return new(AskIntent.PlayFrom, pf.Groups[1].Value.Trim(), Playlist: (pf.Groups[2].Success ? pf.Groups[2].Value : pf.Groups[3].Value).Trim());
        if (PlayAddRx().Match(s) is { Success: true } pa)
        {
            var (pl, then) = PlaylistAndThen(pa.Groups[3].Value);
            return new(AskIntent.AddToPlaylist, pa.Groups[2].Value.Trim(), Playlist: pl, AndPlay: true, Then: then ?? "play");
        }
        if (AddRx().Match(s) is { Success: true } ad)
        {
            var song = ad.Groups[1].Value.Trim();
            var (pl, then) = PlaylistAndThen(ad.Groups[2].Value);
            return new(AskIntent.AddToPlaylist, song is "it" or "this" or "that" or "this song" or "this one" ? null : song, Playlist: pl, AndPlay: ad.Groups[3].Success, Then: then);
        }
        if (SaveToRx().Match(s) is { Success: true } sv)
        {
            var (pl, then) = PlaylistAndThen(sv.Groups[1].Value);
            return new(AskIntent.AddToPlaylist, null, Playlist: pl, Then: then);
        }
        // "play maps then heads will roll": the first now, the second straight after it (owner, 25 Nov)
        if (ThenRx().Match(s) is { Success: true } th && th.Groups[2].Value.Trim() is var second && second.Length > 1
            && !Regex.IsMatch(second, @"^(?:the rest|the rest of (?:it|them|the playlist)|carry on|keep going|shuffle (?:it|them|that|this|on|off)$|shuffle$)")
            && Parse(th.Groups[1].Value) is { Intent: AskIntent.Play } first)
            return first with { ThenPlay = Regex.Replace(second, @"^(?:play|put on) ", "") };
        // two asks in one breath ("play some Prodigy and play Smack My Bitch Up"): the first is done
        if (TwoAsks().Match(s) is { Success: true } two) s = two.Groups[1].Value.Trim();
        foreach (var (rx, intent) in Fixed) if (rx.IsMatch(s)) return new(intent);
        if (FavsFirstRx().Match(s) is { Success: true } ff && ff.Groups[1].Value.Trim() is { Length: > 0 } ffw)
            return new(AskIntent.PlaylistFavsFirst, Regex.Replace(ffw, @"(?:^(?:my|the) | playlist$)", "").Trim());
        if (PlaylistRx().Match(s) is { Success: true } pm)
        {
            var name = (pm.Groups[1].Success ? pm.Groups[1].Value : pm.Groups[2].Value).Trim();
            if (name.Length > 0 && name is not ("a" or "new" or "some" or "any")) return new(AskIntent.Playlist, name);
        }
        // "shuffle the prodigy": that artist (or album), shuffled as an artist always is
        if (Regex.Match(s, @"^shuffle (?:some )?(.+)$") is { Success: true } sh && !IsMoody(sh.Groups[1].Value)) return new(AskIntent.Play, sh.Groups[1].Value.Trim());
        if (PutOnRx().Match(s) is { Success: true } po && po.Groups[1].Value.Trim() is { Length: > 1 } putWhat && !Regex.IsMatch(putWhat, @"^(?:it|this|that|something|some music|music)$"))
            s = "play " + putWhat;
        if (Regex.IsMatch(s, @"^(?:im|i am|were|we are) (?:(?:going|off|out|in|on|for|just|about|to|a|the) )*(?:car|drive|driving|road trip|motorway)(?: home| to work)?$")) return new(AskIntent.Situation, "car", "driving");
        // "play car songs", "something for the B-roads", "driving tunes": what this person plays in the car (never a song called "Road", nor a playlist named so)
        if (CarWords().IsMatch(s) && Asking().IsMatch(s)) return new(AskIntent.Situation, "car", PhraseKeys.Of(s));
        // "something chill", "some jazz", "music for the gym": a mood or a genre. Something vague without one is the model's to work out (never a song to download)
        if (Vague().Match(s) is { Success: true } vm)
        {
            var rest = Regex.Replace(vm.Groups[1].Value.Trim(), @"^(?:(?:a bit|a little|much|way|even) )+(?:more )?(?=\S)", "");
            // "something by the prodigy", "songs by corona": that artist
            if (Regex.IsMatch(rest, @"^(?:by|from) (?:someone|somebody|an artist|a band) (?:new|else|different|i (?:dont|havent).*)$")) return new(AskIntent.Unheard);
            if (Regex.Match(rest, @"^(?:(?:else|good|nice|decent|new|music|songs|tunes|stuff) )*(?:by|from) (.+)$") is { Success: true } by && !IsMoody(by.Groups[1].Value)) return new(AskIntent.Play, by.Groups[1].Value.Trim());
            // "some music", "some tunes": anything good (it looked for a song called "music": 26 Dec, 4i7)
            if (rest is "music" or "songs" or "tunes" or "stuff") return new(AskIntent.Mood, "music");
            if (IsMoody(s) || GenreWords.Contains(rest)) return new(AskIntent.Mood, rest.Length > 0 ? rest : s);
            // "some music for a bbq", "songs that make me happy": said about a feeling, never a song's name to go and find
            if (Regex.IsMatch(rest, @"^(?:(?:music|songs|tunes|stuff) )?(?:for|to|that|which|when) ")) return null;
            // "some bangers": a feeling, not a name (4i7)
            if (Feelings.FirstOrDefault(f => f.Word == Regex.Replace(rest, " (?:music|songs|tunes)$", "")) is { Word: not null } felt) return new(AskIntent.Mood, felt.Mood);
            // "some Prodigy", "a bit of the Prodigy": a name (the library says whose); "something good", "anything new" are the model's
            return SomeOf().IsMatch(s) && rest.Length > 1 && !VagueRest.Contains(rest) ? new(AskIntent.Play, rest) : null;
        }
        if (PlayRx().Match(s) is { Success: true } play)
        {
            var what = play.Groups[1].Value.Trim();
            // "all the kendrick songs", "the next song by adele": that artist; "a banger", "background music": a feeling; "the best songs", "hits": anything good (26 Dec, 4i7)
            if (Regex.Match(what, @"^all (?:the |my |of )*(.+?)(?: songs| tracks| tunes| music| stuff)$|^all my (?!favou?rites?|likes|loved|playlists?)(.+)$|^(?:the )?next (?:song|track|one|tune) (?:by|from) (.+)$") is { Success: true } allOf) return new(AskIntent.Play, string.Concat(allOf.Groups[1].Value, allOf.Groups[2].Value, allOf.Groups[3].Value));
            if (Feelings.FirstOrDefault(f => f.Word is "bangers" or "background" && Regex.IsMatch(what, $"^(?:a |some )?(?:{f.Word}|{f.Word.TrimEnd('s')})(?: music| songs| tunes)?(?: only)?$")) is { Word: not null } felt1) return new(AskIntent.Mood, felt1.Mood);
            if (Regex.IsMatch(what, @"^(?:(?:the|some|my) )?(?:best|top|good|biggest) (?:songs|tunes|music|hits)$|^(?:some |the )?hits$|^(?:a|any|me a|another) (?:good )?(?:song|tune|track)$")) return new(AskIntent.Mood, "music");
            // "play jazz", "play upbeat music": a genre or a mood, not a song called that
            if (GenreWords.Contains(what) || Regex.IsMatch(what, @"^(?:.+ )?(?:music|songs|tunes|stuff|vibes)$") && IsMoody(what)) return new(AskIntent.Mood, what);
            // "play 90s dance", "play some indie rock": a decade, or genre words and nothing else
            if (HasDecade(what) && what.Split(' ').Length <= 4 || what.Split(' ').All(w => GenreWords.Contains(w) || w is "and" or "some" or "rock" or "music"))
                return new(AskIntent.Mood, what);
            return new(AskIntent.Play, what);
        }
        // said without "play": "late night music", "chill vibes" (owner, 25 Nov)
        if (Regex.IsMatch(s, @"^(?:.+ )?(?:music|songs|tunes|vibes)$") && IsMoody(s)) return new(AskIntent.Mood, s);
        return null;
    }
}

public enum MoodEnergy { Any, Low, High }

/// <summary>The free Workers AI text model, as the DJ's request reader sees it (a fake in the tests).</summary>
public interface IDjAskModel
{
    Task<string?> AskAsync(string system, string user, CancellationToken ct);
    /// <summary>Which of the app's tools to use (<see cref="DjToolPrompt"/>): the most likely words, and room for a dozen calls.</summary>
    Task<string?> DecideAsync(string system, string user, int maxTokens, CancellationToken ct) => AskAsync(system, user, ct);
}

/// <summary>The DJ's own text model (the owner's free Cloudflare account, the same calls and daily cap as the DJ's lines).</summary>
public sealed class CloudflareAskModel(CloudflareVoice voice) : IDjAskModel
{
    /// <summary>Room for a 35-word answer wrapped in JSON (a line between songs needs fewer).</summary>
    public const int AnswerTokens = 110;
    public Task<string?> AskAsync(string system, string user, CancellationToken ct) => voice.Ready ? voice.WriteAsync(system, user, 0, ct, AnswerTokens) : Task.FromResult<string?>(null);
    public Task<string?> DecideAsync(string system, string user, int maxTokens, CancellationToken ct) => voice.Ready ? voice.WriteAsync(system, user, 0, ct, maxTokens, 0) : Task.FromResult<string?>(null);
}

/// <summary>What the text model made of something said: an action (with what it is about), or a short answer in the DJ's voice. Both null: not understood.</summary>
/// <summary>[Question]: the model wasn't sure what was meant and asks (said in the DJ's voice; the mic listens for the reply).</summary>
public sealed record AskAiResult(AskParse? Parse, string? Answer, string? Question = null);

/// <summary>
/// For what the rules don't know: the text model is asked either to map the words onto one of the same intents, or to answer a question briefly in the DJ's
/// character from the facts FLACie holds (given in the prompt). JSON only. Its answer is checked (a known action, a short query where one is needed; an answer
/// with no markdown or links and at most <see cref="MaxAnswerWords"/> words); anything else, or nothing in time, is not understood.
/// </summary>
public static partial class DjAskAi
{
    /// <summary>How long the model may take for an action (a question gets <see cref="QuestionTimeout"/>).</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(2.5);
    public static readonly TimeSpan QuestionTimeout = TimeSpan.FromSeconds(4);
    public const int MaxAnswerWords = 40, MaxAnswerChars = 260;

    public const string System =
        "You are the DJ on a personal music station, warm and knowledgeable, in British English. A listener has just said something to you. " +
        "Work out what they mean, the way a friend who knows their music would, using the facts given (their playlists, top artists, phrases they have used, the time, the conversation so far). " +
        "Reply with JSON only, no other words, in one of three forms. " +
        "1) To do something: {\"action\": \"...\", \"query\": \"...\"}. Actions: play (query: the song, artist or album named, spelt properly even when they described it), playlist (query: the playlist's name), " +
        "loved (the songs they love: what they play through and come back to, and their hearted songs; use it for \"songs I love\", \"stuff I love\"), " +
        "favourites (their Liked songs, the ones they hearted; always call them liked songs when you speak; use it for \"my liked songs\", \"my favourites\", \"my favs\", \"my faves\", hearted, liked), most_played, unheard, shuffle_library, mood (query: the mood or genre in a few words, like \"chill\" or \"upbeat gym\" or \"jazz\"), " +
        "next, pause, resume, volume_up, volume_down, whats_this, who_sings, more_like (query, optional: \"slower\" or \"faster\"), less_like, thumbs_down, dj_on, dj_off, " +
        "play_from (query: the song; add \"playlist\": the playlist's name; plays the song, then the rest of that playlist), " +
        "add_to_playlist (query: the song, or \"this\" for the one playing; add \"playlist\": the name; add \"play\": true when they also want it played next), " +
        "favourites_of (query: the artist, album, genre or decade they want their favourites of, like \"the prodigy\" or \"90s\"), " +
        "remove_from_playlist (query: the song, or \"this\"; add \"playlist\": the name when said), create_playlist (query: the new playlist's name, like \"backroads\"), " +
        "There are three kinds of station, never mixed up: live_station (query: the name of one of FLACie's own live stations to join, where everyone hears the same second), " +
        "make_live_station (query: which songs, like \"my liked songs\" or \"80s soul\"; add \"name\" when they gave one), radio_station (query: what it is about, like \"GTA 6\", \"film soundtracks\" or an artist: an endless mix), " +
        "dab_radio (query: the real broadcaster's name, like \"KISS\", \"Radio 1\" or \"Capital\"), " +
        "situation (music for a place, time or activity of their own, like driving, the school run or sunday cleaning: query is car, night, morning, workout, chill or none; " +
        "add \"key\": the request in one to three words, reusing a phrase they have used before when it means the same; add \"vibe\": \"high\" or \"low\" when the words suggest an energy). " +
        "Use mood for any feeling, activity or genre. When they say them, him, her or this artist, use the artist the conversation is about. " +
        "2) To answer a question: {\"answer\": \"...\"}: one or two short spoken sentences, at most 35 words, no lists, no markdown. " +
        "Use ONLY the facts given. If the facts do not say, answer that you're not sure; never invent years, albums, chart positions or stories. " +
        "3) When it could really mean two different things, ask one short question back: {\"ask\": \"...\"} (at most 20 words, offering the likely choices). " +
        "Only ask when you truly can't tell; never ask about something clear, and never ask again if the conversation shows you just asked: then pick the likelier. " +
        "If it is none of these, reply {\"action\": \"unknown\"}.";

    static string NameOf(AskIntent i) => Regex.Replace(i.ToString(), "(?<=[a-z])([A-Z])", "_$1").ToLowerInvariant();
    static readonly Dictionary<string, AskIntent> Names = Enum.GetValues<AskIntent>().ToDictionary(NameOf);
    static readonly HashSet<AskIntent> NeedsQuery = [AskIntent.Play, AskIntent.Playlist, AskIntent.Mood, AskIntent.CreatePlaylist, AskIntent.FavouritesOf, AskIntent.LiveStation, AskIntent.MakeLiveStation, AskIntent.RadioStation, AskIntent.DabRadio];

    /// <summary>A question rather than a command: it is given the longer time.</summary>
    public static bool LooksLikeQuestion(string text)
    {
        var s = DjAskRules.Normalise(text);
        return text.TrimEnd().EndsWith('?') || Regex.IsMatch(s, @"^(?:who|whos|what|whats|when|where|why|how|which|is|are|was|were|do|does|did|tell me)\b");
    }

    /// <summary>The model's action checked; null when it is not one of the actions, as JSON, with what it needs.</summary>
    public static AskParse? Read(string? answer) => ReadAll(answer).Parse;

    /// <summary>The model's reply checked: an action, or an answer fit to be spoken, or neither.</summary>
    public static AskAiResult ReadAll(string? answer)
    {
        AskAiResult none = new(null, null);
        if (string.IsNullOrWhiteSpace(answer)) return none;
        var a = answer.IndexOf('{'); var b = answer.LastIndexOf('}');
        if (a < 0 || b <= a) return none;
        JsonObject? o;
        try { o = JsonNode.Parse(answer[a..(b + 1)]) as JsonObject; } catch (System.Text.Json.JsonException) { return none; }
        if (o is null) return none;
        if (o["answer"] is JsonValue sv && sv.TryGetValue<string>(out var said)) return new(null, CleanAnswer(said));
        if (o["ask"] is JsonValue qv0 && qv0.TryGetValue<string>(out var asked) && CleanAnswer(asked) is { } question) return new(null, null, question);
        if (o["action"] is not JsonValue av || !av.TryGetValue<string>(out var action)) return none;
        if (!Names.TryGetValue(action.Trim().ToLowerInvariant(), out var intent)) return none;
        var query = o["query"] is JsonValue qv && qv.TryGetValue<string>(out var q) ? q.Trim() : null;
        if (query is { Length: > 120 } || query?.Any(char.IsControl) == true) query = null;
        if (intent == AskIntent.Situation)
        {
            var sit = query?.ToLowerInvariant() is { } q2 && SituationTaste.Known.Contains(q2) ? q2 : "none";
            var key = o["key"] is JsonValue kv && kv.TryGetValue<string>(out var k) && k.Length <= 60 ? PhraseKeys.Of(k) : "";
            var vibe = o["vibe"] is JsonValue vv && vv.TryGetValue<string>(out var vb) && vb.ToLowerInvariant() is "high" or "low" ? vb.ToLowerInvariant() : null;
            return new(new(intent, sit, key.Length > 0 ? key : null, vibe), null);
        }
        if (intent is AskIntent.PlayFrom or AskIntent.AddToPlaylist or AskIntent.RemoveFromPlaylist)
        {
            var pl = o["playlist"] is JsonValue pv && pv.TryGetValue<string>(out var pn) && pn.Trim() is { Length: > 0 and <= 80 } pt ? pt : null;
            if ((pl is null && intent != AskIntent.RemoveFromPlaylist) || (intent == AskIntent.PlayFrom && query is not { Length: > 0 })) return none;
            var play = o["play"] is JsonValue bv && bv.TryGetValue<bool>(out var bp) && bp;
            return new(new(intent, query is { Length: > 0 } && query.ToLowerInvariant() is not ("this" or "it") ? query : null, Playlist: pl, AndPlay: play), null);
        }
        if (intent == AskIntent.MakeLiveStation && query is { Length: > 0 })
            return new(new(intent, query, Playlist: o["name"] is JsonValue nv && nv.TryGetValue<string>(out var nn) && nn.Trim() is { Length: > 0 and <= 60 } nt && !nt.Any(char.IsControl) ? nt : null), null);
        if (NeedsQuery.Contains(intent)) return query is { Length: > 0 } ? new(new(intent, query), null) : none;
        return new(new(intent, query is { Length: > 0 } ? query : null), null);
    }

    [GeneratedRegex(@"https?:|www\.|[<>{}\[\]|]")] private static partial Regex Unsafe();

    /// <summary>An answer fit to be spoken: no markdown, quotes or "DJ:", one paragraph, whole sentences up to the word cap; null when nothing fit is left.</summary>
    public static string? CleanAnswer(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var s = raw.Replace("\r", "").Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(x => x.Trim()).FirstOrDefault(x => x.Length > 0) ?? "";
        if (Unsafe().IsMatch(s)) return null;
        s = Regex.Replace(s, "[*_`#~\"“”]", "");
        s = Regex.Replace(s, @"^\s*(?:dj|answer|presenter)\s*:\s*", "", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"^\s*[-•]\s*", "");
        s = Regex.Replace(s, @"\s+", " ").Trim();
        foreach (var r in s.EnumerateRunes())
            if (Rune.GetUnicodeCategory(r) is UnicodeCategory.OtherSymbol or UnicodeCategory.PrivateUse or UnicodeCategory.Surrogate) return null;
        if (s.Length < 2) return null;
        // whole sentences while they fit the cap
        var kept = new List<string>(); var words = 0;
        foreach (var x in Regex.Split(s, @"(?<=[.!?])\s+"))
        {
            var n = x.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
            if (words + n > MaxAnswerWords || string.Join(' ', kept.Append(x)).Length > MaxAnswerChars) break;
            kept.Add(x); words += n;
        }
        return kept.Count == 0 ? null : string.Join(' ', kept);
    }

    public static async Task<AskParse?> MapAsync(IDjAskModel? model, string text, CancellationToken ct, TimeSpan? timeout = null) =>
        (await AskAsync(model, text, "", ct, timeout)).Parse;

    /// <summary>The model asked, with [facts] (what FLACie holds: the song playing, the library, the shared context). Not understood on any failure or timeout.</summary>
    public static async Task<AskAiResult> AskAsync(IDjAskModel? model, string text, string facts, CancellationToken ct, TimeSpan? timeout = null)
    {
        AskAiResult none = new(null, null);
        if (model is null) return none;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(timeout ?? Timeout);
        try
        {
            var user = (facts.Length > 0 ? "Facts:\n" + facts + "\n" : "Facts: none.\n") + "The listener said: " + text.Trim();
            var ask = model.AskAsync(System, user, limit.Token);
            return ReadAll(await ask.WaitAsync(limit.Token));
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return none; }
        catch (TimeoutException) { return none; }
        catch (Exception e) when (e is not OperationCanceledException) { return none; }
    }
}

/// <summary>Everything the DJ's request reader needs from one person's FLACie. A fake in tests; <see cref="SessionAskUser"/> in the server.</summary>
public interface IDjAskUser
{
    /// <summary>The account (the shared <see cref="DjContext"/> and the conversation are kept per account).</summary>
    string Account { get; }
    /// <summary>What they are called ("" when not known), for the name of a station made for them.</summary>
    string Name => "";
    /// <summary>Puts a live station of these songs on air and gives its id; null where there are none.</summary>
    string? MakeStation(string name, IReadOnlyList<Track> songs) => null;
    /// <summary>Takes down a live station of theirs; false when they made none of that name.</summary>
    bool RemoveStation(string name) => false;
    /// <summary>One of FLACie's own live stations by name.</summary>
    (string Id, string Name)? LiveStation(string name) => null;
    /// <summary>A DAB station by name; [loose]: part of its name will do.</summary>
    Task<(string Id, string Name)?> DabStationAsync(string name, bool loose, CancellationToken ct) => Task.FromResult<(string Id, string Name)?>(null);
    /// <summary>Who they can invite, the jam or live station they are in now, and sending one (owner, 17 Dec, 2c6).</summary>
    IReadOnlyList<Person> People => [];
    OnNow.Spot? Joined => null;
    void Invite(Person to, OnNow.Spot at) { }
    bool Ready { get; }
    IReadOnlyList<Track> Songs { get; }
    IReadOnlyList<Playlist> Playlists { get; }
    Track? Find(string path);
    Track? FindSong(string artist, string title);
    IReadOnlyList<Track> Favourites { get; }
    /// <summary>The songs played most, most first (only those played at all).</summary>
    IReadOnlyList<Track> MostPlayed(int take);
    /// <summary>Home's "Frequently played": what they keep coming back to lately, most first.</summary>
    IReadOnlyList<Track> FrequentlyPlayed(int take) => MostPlayed(take);
    /// <summary>Played (or skipped) at least once on this account.</summary>
    bool Heard(Track t);
    IReadOnlyList<Track> RecommendNext(IReadOnlyList<string> session, int n);
    Vibe? VibeOf(Track t);
    Task RateAsync(Track t, int stars);
    /// <summary>Looks the words up in the public catalog and starts downloading the best match (as Alexa does); null when nothing matches.</summary>
    Task<AlexaRequested?> RequestDownloadAsync(string words, CancellationToken ct);
    /// <summary>The account's listening log (for what they play in the car, at night, after a phrase of their own).</summary>
    IReadOnlyList<ListenEvent> Listens => [];
    /// <summary>Writes one thing down in it: "never pick this song", or that it may be picked again.</summary>
    void NoteListen(ListenKind kind, Track t) { }
    /// <summary>The account's learned requests, oldest first.</summary>
    IReadOnlyList<PhraseAsk> Phrases => [];
    void NotePhrase(PhraseAsk p) { }
    /// <summary>The version this person picked of a title (its <see cref="DjPick.TitleKey"/> to the song's match key), after "the other one" (owner, 6 Nov:
    /// "…").</summary>
    IReadOnlyDictionary<string, string> Chosen => new Dictionary<string, string>();
    void NoteChosen(string title, string song) { }
    /// <summary>How well known the song is (higher is better; 0 when unknown), for picking between versions (F11).</summary>
    int Popularity(Track t) => 0;
    /// <summary>F26.4: how often Jellyfin says the song was played (every app, from before FLACie's own log began); 0 when unknown.</summary>
    int JellyfinPlays(Track t) => 0;
    /// <summary>Finds out how well known these songs are, before <see cref="Popularity"/> is asked about them.</summary>
    Task LookUpPopularityAsync(IReadOnlyList<Track> songs, CancellationToken ct) => Task.CompletedTask;
    /// <summary>More that FLACie holds for certain about a song (how often it was played, what the MusicBrainz cache says), as "key: value" lines; "" when nothing.</summary>
    string About(Track t) => "";
    /// <summary>The song's lyrics, for "go to the bit where they sing ..."; null where there are none.</summary>
    Task<Lyrics?> LyricsAsync(Track t, CancellationToken ct) => Task.FromResult<Lyrics?>(null);
    /// <summary>Songs of the public catalog for some words: looked at only, nothing is fetched.</summary>
    Task<IReadOnlyList<(string Artist, string Title)>> SearchOnlineAsync(string words, CancellationToken ct) => Task.FromResult<IReadOnlyList<(string, string)>>([]);
}

/// <summary>
/// "Talk to the DJ": turns what was said into a <see cref="DjAskAnswer"/> for one person's player. The quick rules first, then the text model (an action, or a
/// short answer from the facts FLACie holds); songs, artists, albums and playlists are found with Alexa's <see cref="VoiceMatcher"/>, and a song the library
/// lacks is downloaded the way Alexa does it. Each account has its own <see cref="DjContext"/> (shared with the lines between songs), holding the last few
/// exchanges for ten minutes so "play more from them" follows on.
/// </summary>
public sealed partial class DjAskEngine(IDjAskModel? model = null, DjContexts? contexts = null, Func<DateTime>? clock = null)
{
    /// <summary>The replies that are always the same words: made ahead in FLACie's own voice (free), so these answers start at once (DjService.WarmRepliesAsync).
    /// Keep in step with the replies below.</summary>
    public static readonly string[] FixedReplies =
    [
        "Sorry, I didn't catch that.", "Here's what you love.", "I don't know what you love yet. Play a few, or tap the heart on a song you love.", "I'm here. I'll say a word between songs.", "Okay, I'll keep quiet.", "Nothing's playing right now.",
        "Sorry, I couldn't save that.", "Fair enough. I won't play that as much.", "Play something first, and I'll find more like it.",
        "Something like this, a bit slower.", "Something like this, with more pace.", "More like this, coming up.", "I couldn't find anything like this yet.",
        "Okay, moving on.", "Got it. Something different.", "You haven't got any liked songs yet. Tap the heart on a song you love.", "Here are your liked songs.",
        "I don't know what you play most yet.", "Your most played, coming up.", "You've heard everything in your library. Impressive.",
        "Here's something you haven't heard yet.", "There's nothing in your library yet.", "Shuffling your library.",
        "I'm still loading your library. Try again in a moment.", "Can't find that one anywhere, sorry.", "Can't find that one, getting it now.",
        DjConversation.Anytime,
    ];

    public const string DidntCatch = "Sorry, I didn't catch that.";
    public TimeSpan AiTimeout { get; set; } = DjAskAi.Timeout;
    public TimeSpan QuestionTimeout { get; set; } = DjAskAi.QuestionTimeout;
    public DjContexts Contexts { get; } = contexts ?? new DjContexts();
    /// <summary>The server's rate limits ("dj-ask": text-model asks a minute per account). Null: no limit (tests, the Windows app's own copy).</summary>
    public RateLimits? Limits { get; set; }
    readonly Func<DateTime> now = clock ?? (() => DateTime.UtcNow);
    DjPick? pick;
    DjPick Pick => pick ??= new(now);
    DjConversationState? talk;
    DjConversationState Talk => talk ??= new(now);

    sealed class Index(IReadOnlyList<Track> songs, IReadOnlyList<Playlist> lists) { public readonly IReadOnlyList<Track> Songs = songs; public readonly IReadOnlyList<Playlist> Lists = lists; public readonly VoiceMatcher M = new(songs, lists); }
    readonly ConditionalWeakTable<IDjAskUser, Index> indexes = new();

    VoiceMatcher MatcherFor(IDjAskUser u)
    {
        var songs = u.Songs; var lists = u.Playlists;
        lock (indexes)
        {
            if (indexes.TryGetValue(u, out var have) && ReferenceEquals(have.Songs, songs) && ReferenceEquals(have.Lists, lists)) return have.M;
            var fresh = new Index(songs, lists); indexes.AddOrUpdate(u, fresh); return fresh.M;
        }
    }

    static string T(string s) => Phonetic.CleanTitle(s).Trim();
    static bool Playable(Track t) => t.JellyfinId is { Length: > 0 } || t.FilePath is { Length: > 0 };
    /// <summary>What the DJ may choose from by itself: the library without the songs this person said never to pick. A song, album, artist or playlist asked for by name still has them.</summary>
    static IEnumerable<Track> Free(IDjAskUser u) => NotNever(u, u.Songs).Where(Playable);
    static IEnumerable<Track> NotNever(IDjAskUser u, IEnumerable<Track> songs)
    {
        IReadOnlySet<string> never;
        try { never = NeverPick.Of(u.Listens); } catch (Exception) { return songs; }
        return never.Count == 0 ? songs : songs.Where(t => !never.Contains(Matching.MatchKey(t)));
    }

    [GeneratedRegex(@"^(?:play |put on |give me |some )?(?:some )?(?:more|something else|anything else|another|another one|another song|something) (?:from|by|of) (?:them|him|her|that artist|this artist|the same artist|the same band|that band|this band|those guys|that lot)$|^play (?:them|him|her) (?:again|more)$|^(?:play |put on |give me )?(?:some |any )?(?:more|another|another one|something else|one more) of (?:theirs|his|hers|their \w+|his \w+|her \w+)$|^(?:play |put on )(?:some of |the rest of |all of )?(?:their|his|her) (?:(?:other|best|top|biggest|own) )?(?:songs|stuff|music|tracks|tunes|hits)$")]
    private static partial Regex MoreFromThem();

    /// <summary>The answer to [text]. [current]: the song playing (null when none); [recent]: the last few played, the last one playing now; [localHour]: the listener's hour.</summary>
    /// <summary>
    /// Shuffle as an ask (9 Dec, owner): "shuffle again" / "…" is the same songs in a new order after the one
    /// playing ("…" from the first song): nothing added or taken away. "…", "…",
    /// "…": the ask without the shuffle words, played shuffled.
    /// </summary>
    async Task<DjAskAnswer> AnsweringAsync(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? localHour, DjScene? scene)
    {
        began.Value ??= Environment.TickCount64;
        // lower case, no punctuation, every word kept (Normalise drops a trailing "again", the word that matters here)
        var said = Regex.Replace(Regex.Replace(DjAskRules.Uncensor(text ?? "").ToLowerInvariant().Replace("’", "'").Replace("'", ""), @"[^\p{L}\p{N}&\- ]+", " "), @"\s+", " ").Trim();
        said = Regex.Replace(said, @"^(?:hey |ok |okay )?(?:dj )?(?:please |can you |could you )*", "").Trim();
        // "invite dad to this station": the DJ invites people to the jam or live station they are in (owner, 17 Dec, 2c6, 2c7)
        if (InviteRx().Match(said) is { Success: true } inv) { var ia = Invited(u, inv.Groups["who"].Value); Contexts.For(u.Account).Asked(text ?? "", ia.Say, now()); return ia; }
        // the answer to "what should go in it?" or "what should I call it?" for a playlist asked for with nothing else (owner, 17 Dec, 2c7)
        if (await MakingAnswerAsync(u, said, current, recent, ct, localHour) is { } making) { Contexts.For(u.Account).Asked(text ?? "", making.Say, now()); return making; }
        // free speech (4q8): the reader (DjReader.cs), then the model with the app's tools (DjLoop.cs): anything but a plain command. When it gives nothing the rules below answer, and no model is asked twice
        if (Mode != DjToolsMode.Off && !tooling.Value && !string.IsNullOrWhiteSpace(text) && !Plain(u, text, said))
        {
            if (Talk.Waiting(u.Account) && Talk.Answer(u.Account, text) is { } replied) { Contexts.For(u.Account).Asked(text, replied.Say, now()); return replied; }
            var (looped, asked) = await LoopFirstAsync(u, DjAskRules.Uncensor(text), said, current, recent, ct, localHour, scene);
            if (looped is not null) return looped;
            if (asked) tooling.Value = true;
            if (DjReader.Tells(text)) { Contexts.For(u.Account).Asked(text, DidntCatch, now()); return DjAskAnswer.Said(DidntCatch); }
        }
        if (await EverydayAsync(u, said, current, recent, ct, localHour) is { } everyday) { Contexts.For(u.Account).Asked(text ?? "", everyday.Say.Length > 0 ? everyday.Say : "(done)", now()); return everyday; }
        // a control ("stop in half an hour", "more bass", "show me the lyrics"), alone or mixed into a longer ask (DjMixed.cs)
        if (await MixedAsync(u, text ?? "", current, recent, ct, localHour) is { } mixed) { Contexts.For(u.Account).Asked(text ?? "", mixed.Say, now()); return mixed; }
        if (StationAsks.Read(text) is { } station && await StationAsync(u, station, current, recent, ct, localHour) is { } tuned) { Contexts.For(u.Account).Asked(text ?? "", tuned.Say, now()); return tuned; }
        if (ReshuffleRx().Match(said) is { Success: true } rs)
            return rs.Groups[1].Success ? new(DjAskDo.Reshuffle, "Shuffled from the start.", Replace: true) : new(DjAskDo.Reshuffle, "Shuffled what's coming up.");
        // a shuffle rule the DJ keeps: "no shuffle", "don't repeat artists back to back", "shuffle but favourites first" (PLAN-2026-12-09 section 5)
        var rules = ShuffleBook.For(u.Account);
        if (rules.Change(said) is { } changed)
        {
            ShuffleBook.Set(u.Account, changed.Rules);
            return changed.ShuffleOn is { } on ? new(DjAskDo.Shuffle, changed.Say, Shuffle: on, Intent: "ShuffleRule") : DjAskAnswer.Said(changed.Say, "ShuffleRule");
        }
        // several things in one go: "…" (DjChain.cs)
        if (await ChainAsync(u, text ?? "", current, recent, ct) is { } chain)
        {
            Contexts.For(u.Account).Asked(text ?? "", chain.Say, now());
            return chain;
        }
        if (await OnRepeatAsync(said, x => Listed(x, x)) is { } repeated) return Ruled(u, rules, repeated, false);
        if (ShuffleTailRx().Match(said) is { Success: true } tail && tail.Groups[1].Value.Trim() is { Length: > 0 } rest)
            return await Shuffled(rest);
        if (ShuffleHeadRx().Match(said) is { Success: true } head && head.Groups[1].Value.Trim() is { Length: > 0 } what && !Regex.IsMatch(what, @"^(?:my |the )?(?:library|everything|all|it|them|this)$"))
            return await Shuffled("play " + Regex.Replace(what, @"^(?:(?:the )?(?:songs|tracks|tunes|music) )?(?:from |off |out of |in )(?=(?:my |the )?\S)", ""));
        var answer = await Listed(text ?? "", said);
        return Ruled(u, rules, answer, answer.Intent == nameof(AskIntent.ShuffleLibrary));

        async Task<DjAskAnswer> Shuffled(string ask)
        {
            var a = await Listed(ask, ask);
            a = a.Do is DjAskDo.Play or DjAskDo.UpNext && a.Paths is { Count: > 0 } ps ? a with { Shuffle = true, Paths = ps.OrderBy(_ => Random.Shared.Next()).ToList() } : a;
            return Ruled(u, rules, a, true);
        }

        // "my most played but not my favourites" leaves those out; "queue my most played" puts the list after this song instead of over it
        async Task<DjAskAnswer> Listed(string ask, string plain)
        {
            if (NotFavouritesRx().Match(plain) is { Success: true } nf)
            {
                var all = await Listed(nf.Groups[1].Value.Trim(), nf.Groups[1].Value.Trim());
                if (all.Paths is not { Count: > 0 } ps || all.Do is not (DjAskDo.Play or DjAskDo.UpNext)) return all;
                var mine = u.Favourites.Select(t => t.Path).ToHashSet(StringComparer.Ordinal);
                var left = ps.Where(x => !mine.Contains(x)).ToList();
                return left.Count == 0 ? DjAskAnswer.Said("Those are all in your liked songs, so there's nothing left to play.") : all with { Paths = left };
            }
            if (QueueListRx().Match(plain) is { Success: true } ql && DjAskRules.Parse("play " + ql.Groups[1].Value) is { Intent: AskIntent.Favourites or AskIntent.Loved or AskIntent.MostPlayed or AskIntent.Unheard })
            {
                var list = await AnswerCoreAsync(u, "play " + ql.Groups[1].Value, current, recent, ct, localHour);
                return list.Do == DjAskDo.Play ? list with { Do = DjAskDo.UpNext } : list;
            }
            return await AnswerCoreAsync(u, ask, current, recent, ct, localHour);
        }
    }

    /// <summary>Each account's shuffle rules, kept until changed (<see cref="ShuffleRules"/>).</summary>
    public ShuffleRuleBook ShuffleBook { get; init; } = new();

    /// <summary>
    /// The person's shuffle rules on an answer's queues. "No shuffle": a queue the DJ would have shuffled of its own accord (favourites, most played, a
    /// genre) is played in order; an ask that says shuffle ([asked]) still shuffles. Favourites first / no artist back to back: the DJ puts the shuffled
    /// queue in that order itself and hands it over as it is (the players' own shuffle doesn't know the rules).
    /// </summary>
    static DjAskAnswer Ruled(IDjAskUser u, ShuffleRules rules, DjAskAnswer a, bool asked)
    {
        if (rules == new ShuffleRules()) return a;
        var favs = u.Favourites.Select(t => t.Path).ToHashSet(StringComparer.Ordinal);
        (IReadOnlyList<string>? Paths, bool Shuffle) Apply(IReadOnlyList<string>? paths, bool shuffle)
        {
            if (paths is not { Count: > 1 }) return (paths, shuffle);
            if (rules.NoShuffle) return asked ? (paths, shuffle) : (paths, false);
            if (!rules.Orders || !(shuffle || asked)) return (paths, shuffle);
            return (rules.Order(paths, p => u.Find(p)?.Artist ?? "", favs.Contains, Random.Shared), false);
        }
        if (a.Do == DjAskDo.Play) { var (ps, sh) = Apply(a.Paths, a.Shuffle); a = a with { Paths = ps, Shuffle = sh }; }
        if (a.Steps is { } steps)
            a = a with { Steps = steps.Select(st => st.Do == DjAskDo.Play ? Apply(st.Paths, st.Shuffle) is var (ps, sh) ? st with { Paths = ps, Shuffle = sh } : st : st).ToList() };
        return a;
    }

    [GeneratedRegex(@"^(?:i (?:dont|don't|do not) like (?:this|the) (?:queue|order|mix),? )?(?:re)?shuffle(?: it| them| this| the queue| everything| these| those)?(?= again| from the (?:start|beginning|top))(?: again)?( from the (?:start|beginning|top))?$")] private static partial Regex ReshuffleRx();
    [GeneratedRegex(@"^(.+?),?\s+(?:but not|not|without|except(?: for)?|apart from|minus|leaving out)(?: any of)? (?:my |the )?(?:favourites|favorites|favs|faves|hearted|liked)(?: songs| ones)?$")] private static partial Regex NotFavouritesRx();
    [GeneratedRegex(@"^(?:queue|queue up|line up) (.+)$")] private static partial Regex QueueListRx();
    [GeneratedRegex(@"^(.+?),?\s+(?:and |then )*(?:shuffle(?: (?:them|it|that|those|these|the lot))?(?: up)?|(?<=^(?:play|put on|queue|start|give me)\s.*)(?:all )?(?:shuffled|on shuffle))$")] private static partial Regex ShuffleTailRx();
    [GeneratedRegex(@"^shuffle (?:me )?(?:some )?(.+)$")] private static partial Regex ShuffleHeadRx();

    async Task<DjAskAnswer> AnswerCoreAsync(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct = default, int? localHour = null)
    {
        if (string.IsNullOrWhiteSpace(text)) return DjAskAnswer.Said(DidntCatch);
        if (text.Length > 300) text = text[..300];
        // "smack my b**** up" as the phone heard it: the words as said, for the rules and the model alike
        text = DjAskRules.Uncensor(text);
        // "thanks", "bye", "that's all": the conversation is over, with a fixed reply that is already made in the voice (nothing to understand, no model)
        if (DjConversation.IsGoodbye(text) && Talk.Drop(u.Account)) return DjAskAnswer.Said(DjConversation.Anytime, "Goodbye");
        // F12: a yes, a no or a new name for the question the DJ just asked
        if (Talk.Answer(u.Account, text) is { } replied) return replied;
        var ctx = Contexts.For(u.Account);
        var cur = current is { Length: > 0 } ? u.Find(current) : null;
        var at = now();
        // the answer to "who's it by?": a few words that are not a command name the artist of the song it asked about ("corona", "it's by corona")
        AskParse? whoByParse = null;
        if (ctx.TakeWhoBy(at) is not null && cur is not null && DjAskRules.Instant(text) is null
            && DjAskRules.WhoByRx().Match(DjAskRules.Normalise(text)) is { Success: true } wb && wb.Groups[1].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length is > 0 and <= 4)
            whoByParse = new(AskIntent.OtherOne, wb.Groups[1].Value.Trim());
        // "play more from them": the artist the conversation is about, else the one playing
        AskParse? parse = whoByParse; string? answered = null; var more = false;
        if (MoreFromThem().IsMatch(DjAskRules.Normalise(text)) && (ctx.Subject(at) ?? cur?.Artist) is { Length: > 0 } them) { parse = new(AskIntent.Play, them); more = true; }
        // a plain control is done at once; anything else the model understands first (owner: "…"), and the quick rules are what's left when the model has no answer (not set up, over the cap, too slow)
        parse ??= DjAskRules.Instant(text);
        // "play X then Y": the rules see both songs, the model's one action would drop the second (owner, 25 Nov)
        if (parse is null && DjAskRules.Parse(text) is { ThenPlay.Length: > 0 } both) parse = both;
        string? clarify = null;
        // past the account's "dj-ask" limit a minute (far beyond anyone talking to it) the model, a paid call, is left out as if it were not set up: the
        // quick rules still answer, so "next", "pause" and plain requests keep working, and a runaway client cannot spend the day's allowance
        if (parse is null && model is not null && !tooling.Value && (Limits is null || Limits.TryTake("dj-ask", RateKey.Of(u.Account), out _)))
        {
            var question = DjAskAi.LooksLikeQuestion(text);
            var ai = await DjAskAi.AskAsync(model, text, Facts(u, ctx, cur, text, localHour), ct, question ? QuestionTimeout : AiTimeout);
            parse = ai.Parse; answered = ai.Answer; clarify = ai.Question;
        }
        if (parse is null && answered is null && clarify is null) parse = DjAskRules.Parse(text);
        // a command answered with words ("play my car songs playlist" -> "not sure"): the rules' action, when they see one, beats a chatty answer
        if (parse is null && answered is not null && !DjAskAi.LooksLikeQuestion(text) && DjAskRules.Parse(text) is { } plain) { parse = plain; answered = null; }
        // the mic missed the first sound ("lay the prodigy"), or only a name came through ("the prodigy"): read as the ask it was (4i7)
        if (parse is null && answered is null && clarify is null && DjAskRules.Loose(text) is null)
        {
            // "played", "plays", "place", "plate": how "play" is written down when it runs into the name, so only before a name they have
            var named = Regex.Replace(DjAskRules.Normalise(text), @"^(?:played|plays|place|plate|clay) (?=\S)", "");
            parse = (DjAskRules.Unclipped(text) is { } whole ? DjAskRules.Parse(whole) : null) ?? (OnlyAName(u, named) ? new AskParse(AskIntent.Play, named) : null)
                // "chill", "party", "a mix of country and dance": the feeling alone, or the kinds of music to mix
                ?? (DjAskRules.OnlyMood(named) is { } mood ? new AskParse(AskIntent.Mood, mood) : null);
        }
        DjAskAnswer answer;
        if (DjAskRules.Without(text) is { } unwanted && AllBut(u, unwanted, cur, recent) is { } others) { answer = others; parse = null; }
        else if (parse is not null) answer = (await RunAsync(u, parse, cur, recent, ct, text)) with { Intent = parse.Intent.ToString() };
        else if (clarify is not null) answer = DjAskAnswer.Said(clarify, "Clarify");
        else if (answered is not null) answer = DjAskAnswer.Said(answered, "Answer");
        // a loose ask for music always gets music, never "sorry" (24 Dec, 4i7)
        else if (DjAskRules.Loose(text) is { } feel) answer = AnythingGood(u, feel, cur, recent);
        else answer = DjAskAnswer.Said(DidntCatch);
        // more of theirs is not the song playing now over again
        if (more && cur is not null && answer.Paths is { Count: > 1 } theirs) answer = answer with { Paths = theirs.Where(x => x != cur.Path).ToList() };
        Remember(u, ctx, text, parse, answer, cur, at);
        NoteList(u, answer);
        // it asked who the song is by: the next short reply is the answer
        if (cur is not null && answer.Say.Contains("who it’s by", StringComparison.Ordinal)) ctx.AwaitWhoBy(cur.Title, at);
        return answer;
    }

    /// <summary>Whether the last thing each account was given to play was a list (an artist, a mood) rather than one song asked for.</summary>
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, bool> listed = new();
    void NoteList(IDjAskUser u, DjAskAnswer a) { if (a.Do == DjAskDo.Play && a.Paths is { Count: > 0 } ps) listed[u.Account] = ps.Count > 1; }

    /// <summary>Music without the genre, mood or artist named; null when the words name none of those (then they are read as usual).</summary>
    DjAskAnswer? AllBut(IDjAskUser u, string unwanted, Track? cur, IReadOnlyList<string> recent)
    {
        static string K(string x) { var n = Matching.NormTitle(x); return n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n; }
        var genre = DjAskRules.GenreWords.Contains(unwanted) ? unwanted : null;
        var mood = DjAskRules.MoodWords.FirstOrDefault(m => m.Word == unwanted);
        var artist = u.Songs.Any(t => K(Matching.PrimaryArtist(t.Artist)) == K(unwanted));
        if (genre is null && mood.Word is null && !artist) return null;
        var genresOfMood = mood.Word is null ? [] : HomeBuilder.Moods.First(x => x.Name == mood.Shelf).Genres.ToArray();
        bool Out(Track t) => genre is not null ? SaysGenre(t.Genre, genre)
            : mood.Word is not null ? genresOfMood.Any(g => t.Genre.Contains(g, StringComparison.OrdinalIgnoreCase))
                || (u.VibeOf(t) is { } v && (mood.Energy == MoodEnergy.Low && v.Energy < 0.45 || mood.Energy == MoodEnergy.High && v.Energy > 0.55))
            : K(Matching.PrimaryArtist(t.Artist)) == K(unwanted);
        var songs = Picks(u, cur, recent, 40).Concat(Free(u).OrderBy(_ => Random.Shared.Next())).Where(t => !Out(t) && t.Path != cur?.Path).DistinctBy(t => t.Path).ToList();
        var paths = DjMix.Of(songs, 40).Select(t => t.Path).ToList();
        var word = artist && genre is null && mood.Word is null ? ArtistCalled(u, unwanted) ?? Capital(unwanted) : unwanted;
        return paths.Count == 0 ? DjAskAnswer.Said($"I haven't got anything that isn't {word}.")
            : new(DjAskDo.Play, $"Here's some music, nothing {word}.", paths, "No " + word, Intent: nameof(AskIntent.Mood));
    }

    /// <summary>
    /// (25 Dec, 4i7) Words that are not a name, so nothing is fetched for them: "whatever", "the one from the film", "track 3", "five songs",
    /// "songs from 2015", "the best of" an artist they have, two artists at once. Null when the words may well be a name.
    /// </summary>
    async Task<DjAskAnswer?> NotANameAsync(IDjAskUser u, string what, string text, Track? cur, IReadOnlyList<string> recent, CancellationToken ct)
    {
        if (!u.Ready || what.Length == 0 || SaidTitle(u, what).Count > 0) return null;
        static string K(string x) { var n = Matching.NormTitle(x); return n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n; }
        string? Theirs(string name) => u.Songs.FirstOrDefault(t => K(Matching.PrimaryArtist(t.Artist)) == K(name))?.Artist ?? (K(name).Length >= 5 ? SoundsOf(u.Songs).Artists.Where(x => K(x.Name).StartsWith(K(name) + " ", StringComparison.Ordinal)).Take(2).ToList() is [var part] ? part.Name : null : null);
        if (what is "whatever" or "whatever you like" or "anything you like") return AnythingGood(u, "", cur, recent);
        if (Regex.Match(what, @"^(.+?) (?:you know|or something)$") is { Success: true } tail) return await PlayAsync(u, tail.Groups[1].Value, cur, recent, ct);
        if (Regex.Match(what, @"^(?:that )?(.+?)(?: one)? (?:from|in) the (?:film|movie|advert)$") is { Success: true } film && film.Groups[1].Value is not ("that" or "the" or "one" or "song" or "music"))
            return await PlayAsync(u, film.Groups[1].Value, cur, recent, ct);
        if (Regex.IsMatch(what, @"^(?:that (?:goes|says)|which goes|from the (?:film|movie|advert)|(?:number|track) \d+$)\b")
            || what.StartsWith("from ", StringComparison.Ordinal) && Regex.IsMatch(DjAskRules.Normalise(text), @"\b(?:that|the) (?:one|song|track|tune) from\b"))
            return DjAskAnswer.Said("I don't know it by that. What's it called, or who's it by?", "Clarify");
        const string N = @"(?<n>\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twenty)";
        if (Regex.Match(what, "^" + N + @"(?: (?<x>.+?))? (?:songs|tracks|tunes)$") is { Success: true } few)
        {
            var n = int.TryParse(few.Groups["n"].Value, out var d) ? d : Number(few.Groups["n"].Value) is > 0 and var w ? w : Array.IndexOf(["seven", "eight", "nine"], few.Groups["n"].Value) + 7;
            var picked = few.Groups["x"].Success ? await PlayAsync(u, few.Groups["x"].Value, cur, recent, ct) : AnythingGood(u, "", cur, recent);
            return picked.Do == DjAskDo.Play && picked.Paths is { } ps ? picked with { Paths = ps.Take(Math.Max(1, n)).ToList() } : picked;
        }
        if (Regex.Match(what, @"^(?:(?:songs|music) )?(?:from )?((?:19|20)\d\d)$") is { Success: true } year && DjAskRules.Normalise(text).Contains("from " + year.Groups[1].Value, StringComparison.Ordinal))
        {
            var y = int.Parse(year.Groups[1].Value, CultureInfo.InvariantCulture);
            var then = DjMix.Of(Free(u).Where(t => t.Year == y).OrderBy(_ => Random.Shared.Next())).Select(t => t.Path).ToList();
            return then.Count == 0 ? DjAskAnswer.Said($"I couldn't find anything from {y} in your library.") : new(DjAskDo.Play, $"Songs from {y}, coming up.", then, year.Groups[1].Value);
        }
        if (u.Songs.Any(t => K(t.Album) == K(what)) || Theirs(what) is not null) return null;
        if (Regex.Match(what, @"^(?:the )?(?:best|greatest hits|biggest songs|top songs|best songs|hits) (?:of|by) (.+)$") is { Success: true } best && Theirs(best.Groups[1].Value) is { } act)
            return await PlayAsync(u, act, cur, recent, ct);
        // "that corona song", "that prodigy song breathe" (26 Dec, 4i7)
        if (Regex.Match(what, @"^that (.+?) (?:song|track|tune|one)(?: (?:called )?(.+))?$") is { Success: true } that && Theirs(that.Groups[1].Value) is { } whose)
            return await PlayAsync(u, that.Groups[2].Success ? $"{that.Groups[2].Value} by {whose}" : whose, cur, recent, ct);
        if (Regex.Match(what, @"^(?:a|any|another|one|some) (?:songs?|tracks?|tunes?) (?:by|from|of) (.+)$") is { Success: true } anyOf) return await PlayAsync(u, anyOf.Groups[1].Value, cur, recent, ct);
        // "the latest by kendrick": the newest year they have of theirs
        if (Regex.Match(what, @"^(?:the )?(?:latest|newest|new)(?: (song|track|single|one|album|stuff|songs))? (?:by|from|of) (.+)$") is { Success: true } late && Theirs(late.Groups[2].Value) is { } fresh
            && Free(u).Where(t => K(t.Artist) == K(fresh) && t.Year > 0).ToList() is { Count: > 0 } dated)
        {
            var newest = dated.OrderByDescending(t => t.Year).ThenByDescending(t => t.AddedMs).ToList(); var top1 = newest[0];
            if (late.Groups[1].Value is "song" or "track" or "single" or "one") return new(DjAskDo.Play, $"{T(top1.Title)}, by {top1.Artist}.", [top1.Path], T(top1.Title));
            var fromIt = newest.Where(t => t.Year == top1.Year && t.AlbumKey == top1.AlbumKey).OrderBy(t => t.Disc).ThenBy(t => t.TrackNo).Select(t => t.Path).ToList();
            return new(DjAskDo.Play, $"The newest I've got by {top1.Artist}.", fromIt, top1.Album.Length > 0 ? top1.Album : T(top1.Title));
        }
        if (Regex.Match(what, @"^(?:the )?(?:best|top|biggest) song (?:of|by) (.+)$") is { Success: true } top && Theirs(top.Groups[1].Value) is { } one)
        {
            var song = Free(u).Where(t => K(t.Artist) == K(one)).OrderByDescending(u.JellyfinPlays).ThenByDescending(u.Popularity).First();
            return new(DjAskDo.Play, $"{T(song.Title)}, by {song.Artist}.", [song.Path], T(song.Title));
        }
        if (Regex.Split(what, " and ") is [var a, var b] && Theirs(a) is { } first && Theirs(b) is { } second)
        {
            var both = DjMix.Spread(Free(u).Where(t => K(t.Artist) == K(first) || K(t.Artist) == K(second)).OrderBy(_ => Random.Shared.Next()).ToList()).Select(t => t.Path).ToList();
            if (both.Count > 0) return new(DjAskDo.Play, $"Here's some {first} and {second}.", both, $"{first} and {second}");
        }
        return null;
    }

    /// <summary>The words are exactly an artist, a song or a playlist of theirs, with nothing said to do with it.</summary>
    static bool OnlyAName(IDjAskUser u, string text)
    {
        var said = DjAskRules.Normalise(text);
        if (said.Length < 3 || said.Split(' ').Length > 8 || DjAskRules.NoName(said) || DjAskAi.LooksLikeQuestion(text)) return false;
        static string K(string x) { var n = Digits(Matching.NormTitle(x)); return n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n; }
        var key = K(said);
        return key.Length >= 3 && (u.Songs.Any(t => K(Matching.PrimaryArtist(t.Artist)) == key) || u.Playlists.Any(p => K(p.Name) == key) || SaidTitle(u, said).Count > 0);
    }

    /// <summary>The conversation and what the person asked for go into the shared context (the asked words are forgotten after <see cref="DjContext.TalkLife"/>).</summary>
    void Remember(IDjAskUser u, DjContext ctx, string text, AskParse? p, DjAskAnswer a, Track? cur, DateTime at)
    {
        if (a.Say != DidntCatch) ctx.Asked(text, a.Say.Length > 0 ? a.Say : "(done)", at);
        if (p is null)
        {
            // an answer about an artist in the library: later "them" means that artist
            if (a.Say != DidntCatch && ArtistsIn(u, text).FirstOrDefault() is { } named) ctx.About(named, at);
            return;
        }
        switch (p.Intent)
        {
            case AskIntent.Play when a.Do == DjAskDo.Play && a.Paths is { Count: > 0 } ps && u.Find(ps[0]) is { } first:
                ctx.About(first.Artist, at);
                ctx.Requested(p.What ?? "", at);
                break;
            case AskIntent.Play when a.Wait is { } w: ctx.About(w.Artist, at); ctx.Requested(p.What ?? "", at); break;
            case AskIntent.Playlist or AskIntent.Mood or AskIntent.Situation when a.Do == DjAskDo.Play: ctx.Requested(a.Title ?? p.What ?? "", at); break;
            case AskIntent.Favourites or AskIntent.Loved or AskIntent.MostPlayed or AskIntent.Unheard or AskIntent.ShuffleLibrary when a.Do == DjAskDo.Play: ctx.Requested(a.Title ?? "", at); break;
            case AskIntent.MoreLike or AskIntent.LessLike when a.Do is DjAskDo.UpNext or DjAskDo.Play: ctx.Requested(p.Intent == AskIntent.MoreLike ? "more like " + (cur is null ? "this" : T(cur.Title)) : "something different", at); break;
            case AskIntent.WhatsThis or AskIntent.WhoSings when cur is not null: ctx.About(cur.Artist, at); break;
        }
    }

    /// <summary>
    /// The songs this person loves, most loved first: in their listening, a play heard nearly to the end counts for a song and a skip in the first 30 seconds
    /// (or under a fifth) against it; a heart counts for three plays, and their most played add on top. A song skipped more than it is played through is left
    /// out. "My favourites" means this (the owner: not only the hearted ones).
    /// </summary>
    public static IReadOnlyList<Track> Loved(IDjAskUser u, int take = 200)
    {
        var score = new Dictionary<string, double>();
        foreach (var e in u.Listens)
        {
            if (e.Kind != ListenKind.Play || e.Path.Length == 0) continue;
            var through = e.Length > 0 ? e.Heard >= e.Length * 0.8 : e.Heard >= 120;
            var skipped = e.Heard < 30 || e.Length > 0 && e.Heard < e.Length * 0.2;
            score[e.Path] = score.GetValueOrDefault(e.Path) + (through ? 1 : skipped ? -1 : 0.3);
        }
        foreach (var t in u.Favourites) score[t.Path] = score.GetValueOrDefault(t.Path) + 3;
        var most = u.MostPlayed(100);
        for (var i = 0; i < most.Count; i++) score[most[i].Path] = score.GetValueOrDefault(most[i].Path) + 1 + (100 - i) / 100.0;
        return score.Where(kv => kv.Value >= 1).OrderByDescending(kv => kv.Value).Select(kv => u.Find(kv.Key)).OfType<Track>().Take(take).ToList();
    }

    /// <summary>Library artists named in [text] (whole words, at least three letters), longest name first.</summary>
    static IEnumerable<string> ArtistsIn(IDjAskUser u, string text)
    {
        var s = " " + DjAskRules.Normalise(text) + " ";
        return u.Songs.Select(t => t.Artist).Where(a => a.Length >= 3).Distinct(StringComparer.OrdinalIgnoreCase)
            .Where(a => DjAskRules.Normalise(a) is { Length: >= 3 } n && (s.Contains(" " + n + " ") || n.StartsWith("the ") && s.Contains(" " + n[4..] + " ")))
            .OrderByDescending(a => a.Length);
    }

    /// <summary>
    /// What FLACie holds, for the model to answer from: the song playing (its tags, plays, MusicBrainz cache and the engine's reason for picking it), what the
    /// library has of any artist named (or the one being talked about), and the shared context. Compact; nothing guessed.
    /// </summary>
    public string Facts(IDjAskUser u, DjContext ctx, Track? cur, string text, int? localHour = null)
    {
        var sb = new StringBuilder();
        var at = now();
        if (cur is not null)
        {
            sb.Append("Playing now: ").Append(T(cur.Title)).Append(" by ").Append(cur.Artist);
            if (cur.Album.Length > 0) sb.Append(", from the album ").Append(cur.Album);
            if (cur.Year is >= 1900 and <= 2100) sb.Append(", ").Append(cur.Year.ToString(CultureInfo.InvariantCulture));
            if (cur.Genre.Length > 0) sb.Append(", genre ").Append(cur.Genre);
            sb.Append('\n');
            if (u.VibeOf(cur) is { } v)
                sb.Append("Its feel: ").Append(v.Energy < 0.35 ? "calm" : v.Energy > 0.65 ? "high energy" : "mid energy").Append(v.Bpm > 0 ? $", about {Math.Round(v.Bpm).ToString(CultureInfo.InvariantCulture)} bpm" : "").Append('\n');
            try { if (u.About(cur) is { Length: > 0 } more) sb.Append(more.Trim()).Append('\n'); } catch (Exception) { }
            if (ctx.WhyOf(cur.Path) is { Length: > 0 } why) sb.Append("Why you picked it: ").Append(string.Join("; ", DjWhy.Parts(why))).Append('\n');
            else sb.Append("Why it is playing: they chose it (not your pick)\n");
        }
        else sb.Append("Nothing is playing.\n");
        var artists = ArtistsIn(u, text).Take(2).ToList();
        if (artists.Count == 0 && ctx.Subject(at) is { } subj) artists.Add(subj);
        foreach (var a in artists)
        {
            var key = Matching.PrimaryArtist(a);
            var theirs = u.Songs.Where(t => Matching.PrimaryArtist(t.Artist) == key).ToList();
            if (theirs.Count == 0) { sb.Append("In their library by ").Append(a).Append(": nothing\n"); continue; }
            var albums = theirs.Select(t => t.Album).Where(x => x.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(5).ToList();
            var years = theirs.Select(t => t.Year).Where(y => y is >= 1900 and <= 2100).ToList();
            sb.Append("In their library by ").Append(a).Append(": ").Append(theirs.Count.ToString(CultureInfo.InvariantCulture)).Append(" songs");
            if (albums.Count > 0) sb.Append(", albums: ").Append(string.Join(", ", albums));
            if (years.Count > 0) sb.Append(", years ").Append(years.Min().ToString(CultureInfo.InvariantCulture)).Append('-').Append(years.Max().ToString(CultureInfo.InvariantCulture));
            var genres = theirs.Select(t => t.Genre).Where(g => g.Length > 0).GroupBy(g => g, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Select(g => g.Key).Take(2).ToList();
            if (genres.Count > 0) sb.Append(", genre ").Append(string.Join(", ", genres));
            sb.Append('\n');
        }
        if (u.Playlists.Select(p => p.Name).Where(n => n.Length > 0).Take(25).ToList() is { Count: > 0 } pls) sb.Append("Their playlists: ").Append(string.Join(", ", pls)).Append('\n');
        try
        {
            var top = u.MostPlayed(60).Select(t => t.Artist).Where(a => a.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList();
            if (top.Count > 0) sb.Append("Their top artists: ").Append(string.Join(", ", top)).Append('\n');
        }
        catch (Exception) { }
        try { if (u.Phrases.Select(x => x.Key).Distinct().TakeLast(12).ToList() is { Count: > 0 } ks) sb.Append("Phrases they have used before: ").Append(string.Join(", ", ks)).Append('\n'); } catch (Exception) { }
        sb.Append(ctx.Summary(at, localHour));
        return sb.ToString();
    }

    async Task<DjAskAnswer> RunAsync(IDjAskUser u, AskParse p, Track? cur, IReadOnlyList<string> recent, CancellationToken ct, string text = "")
    {
        // the owner's own playlist names come before styles, eras and moods (9 Dec: "…" is their playlist "…",
        // not 80s and 90s songs); only when no playlist has most of the words is it the style
        if (p.Intent is AskIntent.Play or AskIntent.Mood or AskIntent.Situation && p.What is { Length: > 0 } saidName && LoosePlaylist(u, saidName) is { } ownList)
            return Playlist(u, ownList.Name);
        switch (p.Intent)
        {
            case AskIntent.LiveStation or AskIntent.MakeLiveStation or AskIntent.RadioStation or AskIntent.DabRadio:
                return await StationAsync(u, new(p.Intent == AskIntent.MakeLiveStation, p.Intent switch { AskIntent.RadioStation => StationKind.Mix, AskIntent.DabRadio => StationKind.Dab, _ => StationKind.Live }, (p.What ?? "").ToLowerInvariant(), p.Playlist),
                    cur?.Path, recent, ct, null) ?? DjAskAnswer.Said(DidntCatch);
            case AskIntent.PlaylistFavsFirst: return FavsFirst(u, p.What ?? "", text);
            case AskIntent.Next: return new(DjAskDo.Next, "");
            case AskIntent.Pause: return new(DjAskDo.Pause, "");
            case AskIntent.Resume: return new(DjAskDo.Resume, "");
            case AskIntent.VolumeUp: return new(DjAskDo.VolumeUp, "");
            case AskIntent.VolumeDown: return new(DjAskDo.VolumeDown, "");
            case AskIntent.DjOn: return new(DjAskDo.DjOn, "I'm here. I'll say a word between songs.");
            case AskIntent.DjOff: return new(DjAskDo.DjOff, "Okay, I'll keep quiet.");
            case AskIntent.WhatsThis:
                return cur is null ? DjAskAnswer.Said("Nothing's playing right now.") : DjAskAnswer.Said($"This is {T(cur.Title)}, by {cur.Artist}.");
            case AskIntent.WhoSings:
                return cur is null ? DjAskAnswer.Said("Nothing's playing right now.") : DjAskAnswer.Said($"That's {cur.Artist}.");
            case AskIntent.ThumbsDown:
                if (cur is null) return DjAskAnswer.Said("Nothing's playing right now.");
                try { await u.RateAsync(cur, 1).WaitAsync(Left(), ct); } catch (Exception) { return DjAskAnswer.Said("Sorry, I couldn't save that."); }
                return new(DjAskDo.Next, "Fair enough. I won't play that as much.");
            case AskIntent.MoreLike:
            {
                if (cur is null) return DjAskAnswer.Said("Play something first, and I'll find more like it.");
                // "like this but slower" (or faster): the engine's picks, kept to those calmer (or livelier) than this one where the feel is known
                var slower = p.What is { } w1 && Regex.IsMatch(w1, @"\b(?:slow|slower|calm|calmer|chill|softer|quieter|mellow)\b", RegexOptions.IgnoreCase);
                var faster = p.What is { } w2 && Regex.IsMatch(w2, @"\b(?:fast|faster|upbeat|livelier|harder|louder|energetic|more energy)\b", RegexOptions.IgnoreCase);
                var e = u.VibeOf(cur)?.Energy;
                bool Pace(Track t) => e is null || !(slower || faster) || u.VibeOf(t)?.Energy is not { } te || (slower ? te < e.Value - 0.05 : te > e.Value + 0.05);
                var picks = Picks(u, cur, recent, 40).Where(t => t.Path != cur.Path && Pace(t)).Take(15).Select(t => t.Path).ToList();
                // nothing learned yet: songs of the same kind, near its year, a few by the same artist among them (4i7)
                if (picks.Count == 0 && cur.Genre.Length > 0)
                    picks = Free(u).Where(t => t.Path != cur.Path && !recent.Contains(t.Path) && Pace(t) && t.Genre.Equals(cur.Genre, StringComparison.OrdinalIgnoreCase))
                        .OrderBy(t => (cur.Year > 0 && t.Year > 0 ? Math.Abs(t.Year - cur.Year) / 5 : 2) + Random.Shared.NextDouble()).Take(15).Select(t => t.Path).ToList();
                var said = slower ? "Something like this, a bit slower." : faster ? "Something like this, with more pace." : "More like this, coming up.";
                return picks.Count == 0 ? DjAskAnswer.Said("I couldn't find anything like this yet.") : new(DjAskDo.UpNext, said, picks, Replace: true);
            }
            case AskIntent.LessLike:
            {
                if (cur is null) return DjAskAnswer.Said("Nothing's playing right now.");
                var artist = Matching.PrimaryArtist(cur.Artist);
                // away from this song: not this artist, not its genre, and a different energy where the vibes are known
                var e = u.VibeOf(cur)?.Energy;
                var away = Free(u).Where(t => Matching.PrimaryArtist(t.Artist) != artist && (cur.Genre.Length == 0 || !t.Genre.Equals(cur.Genre, StringComparison.OrdinalIgnoreCase)))
                    .Where(t => e is null || u.VibeOf(t)?.Energy is not { } te || Math.Abs(te - e.Value) > 0.15)
                    .OrderBy(_ => Random.Shared.Next()).Take(15).Select(t => t.Path).ToList();
                return away.Count == 0 ? new(DjAskDo.Next, "Okay, moving on.") : new(DjAskDo.UpNext, "Got it. Something different.", away, Replace: true);
            }
            case AskIntent.Loved:
            {
                var loved = Loved(u).Where(Playable).Select(t => t.Path).Distinct().Take(200).ToList();
                return loved.Count == 0 ? DjAskAnswer.Said("I don't know what you love yet. Play a few, or tap the heart on a song you love.")
                    : new(DjAskDo.Play, "Here's what you love.", loved, "Songs you love", Shuffle: false);
            }
            case AskIntent.Favourites:
            {
                var fav = u.Favourites.Where(Playable).Select(t => t.Path).Distinct().Take(500).ToList();
                return fav.Count == 0 ? DjAskAnswer.Said("You haven't got any liked songs yet. Tap the heart on a song you love.") : new(DjAskDo.Play, "Here are your liked songs.", fav, "Liked songs", Shuffle: true);
            }
            case AskIntent.MostPlayed:
            {
                var often = text.Contains("frequent", StringComparison.OrdinalIgnoreCase);   // the row on Home by that name, not the count over the years
                var top = NotNever(u, often ? u.FrequentlyPlayed(100) : u.MostPlayed(100)).Where(Playable).Select(t => t.Path).ToList();
                return top.Count == 0 ? DjAskAnswer.Said("I don't know what you play most yet.") : new(DjAskDo.Play, "Your most played, coming up.", top, often ? "Frequently played" : "Most played", Shuffle: true);
            }
            case AskIntent.Unheard:
            {
                var fresh = DjMix.Of(Free(u).Where(t => !u.Heard(t)).OrderBy(_ => Random.Shared.Next()), 100).Select(t => t.Path).ToList();
                return fresh.Count == 0 ? DjAskAnswer.Said("You've heard everything in your library. Impressive.") : new(DjAskDo.Play, "Here's something you haven't heard yet.", fresh, "Something new to you");
            }
            case AskIntent.ShuffleLibrary:
            {
                var all = DjMix.Spread(Free(u).OrderBy(_ => Random.Shared.Next()).Take(500).ToList()).Select(t => t.Path).ToList();
                return all.Count == 0 ? DjAskAnswer.Said("There's nothing in your library yet.") : new(DjAskDo.Play, "Shuffling your library.", all, "Your library");
            }
            case AskIntent.Mood: return Mood(u, p.What ?? "", cur, recent);
            case AskIntent.Situation: return Situation(u, p, text, cur, recent);
            case AskIntent.Playlist: return Playlist(u, p.What ?? "");
            case AskIntent.PlayFrom: return PlayFrom(u, p.What ?? "", p.Playlist ?? "", text);
            case AskIntent.AddToPlaylist: return await AddToAsync(u, p, cur, ct);
            case AskIntent.RemoveFromPlaylist: return RemoveFrom(u, p, cur);
            case AskIntent.FavouritesOf: return await FavouritesOfAsync(u, p.What ?? "", ct);
            case AskIntent.CreatePlaylist: return await MakePlaylistAsync(u, p.What ?? "", cur, recent, ct, text);
            case AskIntent.OtherOne:
            {
                // "no, not that one" after an artist or a mood means another song, not another recording of this one (25 Dec, 4i7)
                if (p.What is null && listed.GetValueOrDefault(u.Account) && DjAskRules.Normalise(text).Contains("not ", StringComparison.Ordinal)) return new(DjAskDo.Next, "");
                // "the original", "not the remix", "the live one": that version of the song playing (owner, 25 Nov)
                if (p.What is { } vw && VersionWords.Contains(vw))
                    return cur is null ? DjAskAnswer.Said("Nothing's playing right now.") : VersionOf(u, cur, vw);
                // says which version it is now (owner, 9 Nov): "…"
                if (Pick.Other(u.Account, p.What) is { } o) { Remember(u, o); return new(DjAskDo.Play, $"Here's {DjPick.VersionName(o)} of {T(DjPick.Plain(o.Title))}, by {o.Artist}.", [o.Path], T(o.Title)); }
                // "the corona one": this song by them (fetched when the library lacks it), not anything by them
                if (p.What is { Length: > 0 } w)
                {
                    // "the gym one": a playlist of theirs or a kind of music, when it is nobody they have (it went looking for this song by "gym": 26 Dec, 4i7)
                    if (ArtistCalled(u, w) is null)
                    {
                        if (LoosePlaylist(u, w) is { } one1) return Playlist(u, one1.Name);
                        if (DjAskRules.IsMoody(w)) return Mood(u, w, cur, recent);
                    }
                    var named = await PlayAsync(u, cur is null ? w : $"{cur.Title} by {w}", cur, recent, ct);
                    // the version of this song by them, played: theirs from now on
                    if (cur is not null && named.Paths is [var first, ..] && u.Find(first) is { } got && DjPick.TitleKey(got.Title) == DjPick.TitleKey(cur.Title)) Remember(u, got);
                    return named;
                }
                return DjAskAnswer.Said(cur is null ? "That's the only one I've got." : $"That's the only {T(cur.Title)} I've got. Tell me who it’s by and I'll get theirs.");
            }
            default:
            {
                var first = await NotANameAsync(u, p.What ?? "", text, cur, recent, ct) ?? await PlayAsync(u, p.What ?? "", cur, recent, ct);
                if (p.ThenPlay is not { Length: > 0 } then || first.Do != DjAskDo.Play || first.Paths is not { Count: > 0 } now) return first;
                // "play this, then later shuffle my rally playlist" (owner, 9 Dec): the second ask answered as if said on its own, and every song it
                // plays goes after the first, shuffled when it was a shuffle (no cap: a whole playlist is a whole playlist)
                if (then.StartsWith("shuffle ", StringComparison.Ordinal))
                {
                    var asked = await AnswerCoreAsync(u, then, cur?.Path, recent, ct);
                    if (asked.Do != DjAskDo.Play || asked.Paths is not { Count: > 0 } all)
                        return first with { Say = $"{first.Say} I couldn't find {then[8..]} to shuffle after it." };
                    var mixed = all.Where(x => !now.Contains(x)).OrderBy(_ => Random.Shared.Next()).ToList();
                    return new(DjAskDo.Play, $"{first.Title ?? T(p.What ?? "")}, then {asked.Title ?? T(then[8..])} shuffled.", now, first.Title, first.Shuffle)
                        { Steps = [new(DjAskDo.Play, now, first.Title, first.Shuffle), new(DjAskDo.UpNext, mixed)] };
                }
                // "play maps then heads will roll": the first now, the second straight after it (owner, 25 Nov)
                var second = await PlayAsync(u, then, cur, recent, ct);
                if (second.Do != DjAskDo.Play || second.Paths is not { Count: > 0 } after)
                    return first with { Say = $"{first.Say} I couldn't find {then} to play after it." };
                var queued = after.Take(20).ToList();
                var said = $"{first.Title ?? T(p.What ?? "")}, then {second.Title ?? T(then)}.";
                return new(DjAskDo.Play, said, now, first.Title, first.Shuffle) { Steps = [new(DjAskDo.Play, now, first.Title, first.Shuffle), new(DjAskDo.UpNext, queued)] };
            }
        }
    }

    static readonly HashSet<string> VersionWords = ["original", "live", "remix", "acoustic", "extended", "radio edit", "club"];

    /// <summary>The version of the song playing that [word] names ("original": the album one), by the same artist; said plainly when there is none.</summary>
    DjAskAnswer VersionOf(IDjAskUser u, Track cur, string word)
    {
        var lead = Matching.PrimaryArtist(cur.Artist);
        var others = DjPick.SameTitle(u, cur).Where(t => Playable(t) && t.Path != cur.Path && Matching.PrimaryArtist(t.Artist) == lead).ToList();
        static bool Acoustic(Track t) => Regex.IsMatch(t.Title + " " + t.Album, @"\b(?:acoustic|unplugged)\b", RegexOptions.IgnoreCase);
        var fits = others.Where(t => word switch
        {
            "original" => DjPick.VersionRank(t) <= 1,
            "live" => DjPick.VersionRank(t) == 2 && !Acoustic(t),
            "acoustic" => Acoustic(t),
            "remix" or "club" => DjPick.VersionRank(t) == 3,
            _ => Regex.IsMatch(t.Title, $@"\b{Regex.Escape(word)}\b", RegexOptions.IgnoreCase),
        }).ToList();
        var name = T(DjPick.Plain(cur.Title));
        if (fits.Count == 0)
            return DjAskAnswer.Said(word == "original" && DjPick.VersionRank(cur) <= 1 ? $"This is the original {name}." : $"I've only got this version of {name}.");
        var pick = DjPick.Rank(u, fits, cur.Title)[0];
        Remember(u, pick);
        return new(DjAskDo.Play, $"Here's {DjPick.VersionName(pick)} of {name}, by {pick.Artist}.", [pick.Path], T(pick.Title));
    }

    /// <summary>The engine's picks after the songs played lately (or this one), best first.</summary>
    static IReadOnlyList<Track> Picks(IDjAskUser u, Track? cur, IReadOnlyList<string> recent, int n)
    {
        var session = recent.Count > 0 ? recent.TakeLast(20).ToList() : cur is null ? [] : [cur.Path];
        try { return NotNever(u, u.RecommendNext(session, n)).Where(Playable).ToList(); } catch (Exception) { return []; }
    }

    /// <summary>Music for a loose ask: the feeling said when there is one and the library has it, else what this person likes: the engine's picks, what they play most, anything.</summary>
    DjAskAnswer AnythingGood(IDjAskUser u, string feel, Track? cur, IReadOnlyList<string> recent)
    {
        if (feel.Length > 0 && Mood(u, feel, cur, recent) is { Do: DjAskDo.Play } mood) return mood with { Intent = nameof(AskIntent.Mood) };
        var skip = recent.ToHashSet(StringComparer.Ordinal);
        var songs = Picks(u, cur, recent, 40).Concat(NotNever(u, u.MostPlayed(100)).Where(Playable).OrderBy(_ => Random.Shared.Next())).Concat(Free(u).OrderBy(_ => Random.Shared.Next()).Take(40))
            .Where(t => !skip.Contains(t.Path)).ToList() is { } some ? DjMix.Of(some, 40).Select(t => t.Path).ToList() : [];
        return songs.Count == 0 ? DjAskAnswer.Said(DidntCatch) : new(DjAskDo.Play, "Here's something I think you'll like.", songs, "Picked for you", Intent: nameof(AskIntent.Mood));
    }

    DjAskAnswer Mood(IDjAskUser u, string what, Track? cur, IReadOnlyList<string> recent)
    {
        var words = DjAskRules.Normalise(what);
        if (words is "music") return AnythingGood(u, "", cur, recent);
        var moods = DjAskRules.MoodWords.Where(m => Regex.IsMatch(words, $@"(?:^|\s){Regex.Escape(m.Word)}(?:\s|$)")).ToList();
        var genres = DjAskRules.GenreWords.Where(g => Regex.IsMatch(words, $@"(?:^|\s){Regex.Escape(g)}(?:\s|$)")).ToList();
        var shelves = moods.Select(m => HomeBuilder.Moods.First(x => x.Name == m.Shelf)).Distinct().ToList();
        var energy = moods.Select(m => m.Energy).FirstOrDefault(e => e != MoodEnergy.Any);
        // "some 90s music", "the nineties": that decade, by the songs' years (with any genre or mood said as well)
        var decade = words.Split(' ').Select(DjFavourites.Decade).FirstOrDefault(d => d is not null);
        if (decade is { } y)
        {
            bool InDecade(Track t) => t.Year >= y && t.Year <= y + 9;
            bool Also(Track t) => (genres.Count == 0 || genres.Any(g => SaysGenre(t.Genre, g)))
                && (energy == MoodEnergy.Any || u.VibeOf(t) is not { } v0 || (energy == MoodEnergy.Low ? v0.Energy < 0.45 : v0.Energy > 0.55));
            var era = Picks(u, cur, recent, 50).Where(t => InDecade(t) && Also(t)).ToList();
            var have = era.Select(t => t.Path).ToHashSet();
            era.AddRange(Free(u).Where(t => !have.Contains(t.Path) && InDecade(t) && Also(t)).OrderBy(_ => Random.Shared.Next()));
            if (cur is not null && era.Count > 1) era.RemoveAll(t => t.Path == cur.Path);   // never the song that is on over again
            var eraPaths = DjMix.Of(era).Select(t => t.Path).ToList();
            var label = $"{y % 100:00}s" + (genres.FirstOrDefault() is { } gn ? " " + gn : "");
            return eraPaths.Count == 0 ? DjAskAnswer.Said($"I couldn't find anything from the {label} in your library.")
                : new(DjAskDo.Play, $"Some {label}, coming up.", eraPaths, Capital(label));
        }
        bool GenreFits(Track t) => t.Genre.Length > 0 && (genres.Count > 0 ? genres.Any(g => SaysGenre(t.Genre, g))
            : shelves.SelectMany(m => m.Genres).Any(g => t.Genre.Contains(g, StringComparison.OrdinalIgnoreCase)));
        bool EnergyFits(Track t) => energy == MoodEnergy.Any || u.VibeOf(t) is not { } v || (energy == MoodEnergy.Low ? v.Energy < 0.45 : v.Energy > 0.55);
        bool Fits(Track t) => genres.Count > 0 ? GenreFits(t) && EnergyFits(t)
            : (GenreFits(t) && EnergyFits(t)) || (energy != MoodEnergy.Any && u.VibeOf(t) is { } v && (energy == MoodEnergy.Low ? v.Energy < 0.35 : v.Energy > 0.65));
        // the engine's picks first (they know the person's taste), then the rest of the library that fits, shuffled
        var list = Picks(u, cur, recent, 50).Where(Fits).ToList();
        var taken = list.Select(t => t.Path).ToHashSet();
        list.AddRange(Free(u).Where(t => !taken.Contains(t.Path) && Fits(t)).OrderBy(_ => Random.Shared.Next()));
        // a mood the library has little of: filled up with songs whose known feel is right, whatever their genre (4i7)
        if (genres.Count == 0 && energy != MoodEnergy.Any && list.Count is > 0 and < DjMix.Full)
            list.AddRange(Free(u).Where(t => u.VibeOf(t) is not null && EnergyFits(t)).OrderBy(_ => Random.Shared.Next()).Take(DjMix.Full));
        var paths = DjMix.Of(list).Select(t => t.Path).ToList();
        // "a mix of rap and pop" is both, so both are said
        var name = words.Contains(" and ", StringComparison.Ordinal) && genres.Count == 2 && !genres[1].Contains(genres[0]) && !genres[0].Contains(genres[1]) ? $"{genres[0]} and {genres[1]}" : genres.FirstOrDefault() ?? moods.FirstOrDefault().Word ?? words;
        if (paths.Count == 0) return DjAskAnswer.Said($"I couldn't find anything {name} in your library.");
        var say = genres.Count > 0 ? $"Here's some {name}." : name switch
        {
            "gym" => "Something for the gym, coming up.", "run" or "party" or "workout" => $"Something for a {name}, coming up.", "work" or "study" or "studying" or "exercise" or "sleep" or "bedtime" or "dinner" or "cooking" or "cleaning" or "focus" => $"Something for {name}, coming up.",
            _ => $"Something {name}, coming up.",
        };
        return new(DjAskDo.Play, say, paths, Capital(name));
    }

    /// <summary>
    /// A learned request: the songs this person plays in that situation (the car, night, morning) and after the same phrase before, best first, kept to the
    /// vibe; then the engine's picks, the artists they favour there first. With nothing learned yet, the vibe alone (and the DJ says so lightly). The phrase
    /// is noted, so the plays after it teach it.
    /// </summary>
    DjAskAnswer Situation(IDjAskUser u, AskParse p, string text, Track? cur, IReadOnlyList<string> recent)
    {
        var sit = p.What is { } w && SituationTaste.Known.Contains(w) ? w : "none";
        var nowMs = new DateTimeOffset(DateTime.SpecifyKind(now(), DateTimeKind.Utc)).ToUnixTimeMilliseconds();
        IReadOnlyList<ListenEvent> events; IReadOnlyList<PhraseAsk> asks;
        try { events = u.Listens; asks = u.Phrases; } catch (Exception) { events = []; asks = []; }
        var key = PhraseKeys.Closest(p.Key ?? PhraseKeys.Of(text), asks.Select(a => a.Key));
        if (key.Length == 0) key = sit;
        var score = SituationTaste.Score(events, e => SituationTaste.In(e, sit), nowMs);
        foreach (var (path, v) in SituationTaste.Phrase(events, asks, key, nowMs)) score[path] = score.GetValueOrDefault(path) + 2 * v;
        try { u.NotePhrase(new(key, nowMs)); } catch (Exception) { }

        var energy = p.Vibe switch { "high" => MoodEnergy.High, "low" => MoodEnergy.Low, _ => sit switch { "car" or "workout" => MoodEnergy.High, "night" or "chill" => MoodEnergy.Low, _ => MoodEnergy.Any } };
        bool Fits(Track t) => energy == MoodEnergy.Any || u.VibeOf(t) is not { } v || (energy == MoodEnergy.Low ? v.Energy < 0.45 : v.Energy > 0.55);
        var byPath = new Dictionary<string, ListenEvent>(StringComparer.Ordinal);
        foreach (var e in events) if (e.Kind == ListenKind.Play) byPath[e.Path] = e;
        Track? Of(string path) => u.Find(path) ?? (byPath.TryGetValue(path, out var e) ? u.FindSong(e.Artist, e.Title) : null);
        var learned = NotNever(u, score.Where(x => x.Value > 0).OrderByDescending(x => x.Value).Select(x => Of(x.Key)).OfType<Track>()).Where(Playable).DistinctBy(t => t.Path).ToList();
        var against = score.Where(x => x.Value < 0).Select(x => Of(x.Key)?.Path).OfType<string>().ToHashSet();
        var label = sit is "none" ? key : sit;
        if (learned.Count == 0)
        {
            if (sit is "workout" or "chill") return Mood(u, sit, cur, recent);
            var fresh = Picks(u, cur, recent, 60).Where(t => Fits(t) && !against.Contains(t.Path)).ToList();
            var taken = fresh.Select(t => t.Path).ToHashSet();
            fresh.AddRange(Free(u).Where(t => !taken.Contains(t.Path) && !against.Contains(t.Path) && Fits(t) && u.VibeOf(t) is not null).OrderBy(_ => Random.Shared.Next()).Take(40));
            // back roads are country roads: those songs first; and a library whose songs have no known feel yet still has music for a drive (24 Dec, 4i7)
            var roads = Regex.IsMatch(DjAskRules.Normalise(text), @"\bb(?:ack)?[ -]?roads?\b");
            string[] kinds = roads ? ["Country", "Folk", "Americana", "Southern"] : sit switch { "car" => ["Rock", "Electronic", "Dance", "Hip-Hop", "Rap", "Pop", "Country"], "night" => ["Ambient", "R&B", "Soul", "Electronic"], _ => [] };
            bool Kind(Track t) => t.Genre.Length > 0 && kinds.Any(k => t.Genre.Contains(k, StringComparison.OrdinalIgnoreCase));
            var fit = kinds.Length == 0 || (!roads && fresh.Count >= 10) ? [] : Free(u).Where(t => !against.Contains(t.Path) && Kind(t) && Fits(t)).OrderBy(_ => Random.Shared.Next()).Take(40).ToList();
            if (roads && fit.Count >= 8) return new(DjAskDo.Play, "Back road songs, coming up.", DjMix.Of(fit, 40).Select(t => t.Path).ToList(), "Back road songs");
            fresh = [.. fresh, .. fit];
            var paths = DjMix.Of(fresh, 40).Select(t => t.Path).ToList();
            if (paths.Count == 0) return AnythingGood(u, "", cur, recent) is { Do: DjAskDo.Play } any ? any : DjAskAnswer.Said($"I haven't got any {label} songs from you yet. Play a few and I'll learn them.");
            var feel = sit switch { "car" => "with a bit of drive", "night" => "a bit mellower", "morning" => "to ease you in", _ => energy == MoodEnergy.High ? "with some energy" : energy == MoodEnergy.Low ? "a bit calmer" : "I think you'll like" };
            return new(DjAskDo.Play, $"Haven't got many {label} songs from you yet, so here's something {feel}.", paths, Capital(label) + " songs");
        }
        var artists = learned.Select(t => Matching.PrimaryArtist(t.Artist)).ToHashSet();
        var list = learned.Where(Fits).Concat(learned.Where(t => !Fits(t))).ToList();
        var have = list.Select(t => t.Path).ToHashSet();
        var more = Picks(u, cur, recent, 80).Where(t => !have.Contains(t.Path) && !against.Contains(t.Path) && Fits(t))
            .OrderByDescending(t => artists.Contains(Matching.PrimaryArtist(t.Artist))).ToList();
        var all = list.Concat(more).Select(t => t.Path).Distinct().Take(40).ToList();
        return new(DjAskDo.Play, $"Your {label} songs, coming up.", all, Capital(label) + " songs");
    }

    /// <summary>The tag is the genre said, or the other name for it: a library tags its rap Hip-Hop, or its hip hop Rap (4i7).</summary>
    static bool SaysGenre(string tag, string said) => GenreParts.Says(tag, said)
        || said is "rap" && GenreParts.Says(tag, "hip hop") || said is "hip hop" or "hip-hop" && GenreParts.Has(tag, "Rap");

    static string Capital(string s) => s.Length == 0 ? s : char.ToUpperInvariant(s[0]) + s[1..];

    DjAskAnswer Playlist(IDjAskUser u, string name)
    {
        if (PlaylistFor(u, name) is not { } pl) return DjAskAnswer.Said($"I can't find a playlist called {name}.");
        var paths = PathsOf(u, pl);
        return paths.Count == 0 ? DjAskAnswer.Said($"Your {pl.Name} playlist has nothing I can play yet.") : new(DjAskDo.Play, $"Here's your {pl.Name} playlist.", paths, pl.Name);
    }

    /// <summary>
    /// The playlist whose name holds the words said, or most of them ("80s 90s rally" and "80s 90s playlist" both find "80s 90s rally music"):
    /// every said word in the name, or at least two and two thirds of them; one word alone only for a name of one or two words ("the 80s" stays the
    /// era beside "80s 90s rally music"). "playlist", "my", "the" and "songs" are not name words. One and many are the same word ("backroad" and Backroads). Null when none does.
    /// </summary>
    public static Playlist? LoosePlaylist(IDjAskUser u, string said)
    {
        static string[] Words(string x) => Regex.Split(Matching.NormTitle(x), @"[^\p{L}\p{N}']+").Where(w => w.Length > 0 && w is not ("my" or "the" or "a" or "playlist" or "list" or "songs" or "song" or "please"))
            .Select(w => w.Length > 3 && w.EndsWith('s') && !w.EndsWith("ss") ? w[..^1] : w).ToArray();
        var asked = Words(said);
        if (asked.Length == 0) return null;
        Playlist? best = null; var bestScore = 0.0;
        foreach (var pl in u.Playlists)
        {
            var name = Words(pl.Name).ToHashSet();
            if (name.Count == 0) continue;
            var hit = asked.Count(name.Contains);
            if (!(hit == asked.Length || (hit >= 2 && hit * 3 >= asked.Length * 2))) continue;
            if (asked.Length == 1 && name.Count > 2) continue;   // one word ("80s") is a playlist only when the name is about that word; else the era
            var score = hit / (double)asked.Length + hit / (double)name.Count * 0.01;   // all said words first, then the closest name
            if (score > bestScore) { bestScore = score; best = pl; }
        }
        return best;
    }

    /// <summary>"Play 80s 90s playlist starting with my favs": the playlist's favourites first in the recommender's order (shuffled when asked),
    /// then the rest of it (shuffled when asked, else in its own order).</summary>
    DjAskAnswer FavsFirst(IDjAskUser u, string name, string text)
    {
        if (PlaylistFor(u, name) is not { } pl) return DjAskAnswer.Said($"I can't find a playlist called {name}.");
        var songs = PathsOf(u, pl).Select(u.Find).OfType<Track>().ToList();
        if (songs.Count == 0) return DjAskAnswer.Said($"Your {pl.Name} playlist has nothing I can play yet.");
        var shuffle = Regex.IsMatch(DjAskRules.Normalise(text), @"\bshuffle");
        var favs = FavouritesIn(u, songs);
        if (shuffle) favs = favs.OrderBy(_ => Random.Shared.Next()).ToList();
        var rest = songs.Where(t => !favs.Contains(t)).ToList();
        if (shuffle) rest = rest.OrderBy(_ => Random.Shared.Next()).ToList();
        var say = favs.Count == 0 ? $"None of {pl.Name} is in your liked songs yet, so here it is." : $"Your liked songs from {pl.Name} first, then the rest.";
        return new(DjAskDo.Play, say, [.. favs.Select(t => t.Path), .. rest.Select(t => t.Path)], pl.Name);
    }

    /// <summary>The songs of [scope] the person loves most: hearted ones first, in the recommender's order (DjFavourites.Rank).</summary>
    List<Track> FavouritesIn(IDjAskUser u, IReadOnlyList<Track> scope)
    {
        var hearted = u.Favourites.Select(Matching.MatchKey).ToHashSet();
        var inIt = scope.Where(t => hearted.Contains(Matching.MatchKey(t))).ToList();
        return inIt.Count == 0 ? [] : DjFavourites.Rank(u, inIt, now()).Where(inIt.Contains).Concat(inIt).Distinct().ToList();
    }

    Playlist? PlaylistFor(IDjAskUser u, string name)
    {
        if (LoosePlaylist(u, name) is { } loose) return loose;
        // asked for as a playlist by one word of its name ("my gym playlist" for GYM MIX 2026), when only one has that word (4i7)
        if (Matching.NormTitle(name) is { Length: > 2 } word && !word.Contains(' ') && u.Playlists.Where(x => (" " + Matching.NormTitle(x.Name) + " ").Contains(" " + word + " ")).Take(2).ToList() is [var only]) return only;
        var m = MatcherFor(u).Match(new VoiceQuery(null, null, null, name, null, null, null));
        return m.Decision == Decision.NotFound ? HeardList(u, name) : m.Ranked[0].Item as Playlist;
    }

    /// <summary>The playlist whose name, or one word of it, sounds the same as what was said ("jim" is Gym, "drivin" is Driving), when only one does (4i7).</summary>
    static Playlist? HeardList(IDjAskUser u, string name)
    {
        var key = DjSoundsLike.Key(name); if (key.Length < 3) return null;
        if (u.Playlists.Where(p => DjSoundsLike.Key(p.Name) == key).Take(2).ToList() is [var same]) return same;
        if (u.Playlists.Where(p => Regex.Split(p.Name, @"[^\p{L}\p{N}']+").Any(w => w.Length > 2 && DjSoundsLike.Key(w) == key)).Take(2).ToList() is [var part]) return part;
        return DjSoundsLike.Nearest(name, u.Playlists.Select(p => (p.Name, DjSoundsLike.Key(p.Name))), 0.77) is { } near ? u.Playlists.First(p => p.Name == near) : null;
    }

    /// <summary>A song in the library by its name (and artist, when said), or null.</summary>
    Track? SongFor(IDjAskUser u, string what, IReadOnlyList<Track>? among = null)
    {
        var key = Matching.NormTitle(what);
        if (among?.FirstOrDefault(t => Matching.NormTitle(t.Title) == key) is { } inList) return inList;
        var m = MatcherFor(u).Match(VoiceParser.FromRaw("play " + what));
        return m.Decision != Decision.NotFound && m.Ranked[0].Item is Track t && Playable(t) ? t : null;
    }

    /// <summary>F10: "play lovegame from my pop playlist": that song, then the rest of the playlist (shuffled when asked).</summary>
    DjAskAnswer PlayFrom(IDjAskUser u, string what, string name, string text)
    {
        if (PlaylistFor(u, name) is not { } pl) return DjAskAnswer.Said($"I can't find a playlist called {name}.");
        var paths = PathsOf(u, pl);
        var first = SongFor(u, what, paths.Select(u.Find).OfType<Track>().ToList());
        if (first is null) return DjAskAnswer.Said($"I can't find {what} to play.");
        var rest = paths.Where(x => x != first.Path).ToList();
        if (Regex.IsMatch(DjAskRules.Normalise(text), @"\bshuffle")) rest = rest.OrderBy(_ => Random.Shared.Next()).ToList();
        return new(DjAskDo.Play, $"{T(first.Title)}, then the rest of {pl.Name}.", [first.Path, .. rest], pl.Name);
    }

    /// <summary>F10: "…": the add step, then Up next when asked. A new name makes the playlist.</summary>
    async Task<DjAskAnswer> AddToAsync(IDjAskUser u, AskParse p, Track? cur, CancellationToken ct)
    {
        // "add this to the playlist": no name said, so nothing is made called "Playlist" (owner, 6 Nov: an empty one appeared)
        if (p.Playlist is null || DjAskRules.NoName(p.Playlist) || p.Playlist is "a" or "an" or "new" or "a new" or "playlist" or "list" or "a playlist" or "a list" or "my list" or "the list" or "it" or "one" or "a new one" or "my playlist" or "my playlists" or "one of my playlists")
        {
            if (p.What is null && cur is null) return DjAskAnswer.Said("Nothing's playing right now.");
            var which = p.What is { Length: > 0 } w0 ? SongFor(u, w0) : cur;
            if (which is null) return DjAskAnswer.Said("Which playlist should I add it to?", "Clarify");
            return AskWhichPlaylist(u, which);
        }
        var pl = PlaylistFor(u, p.Playlist);
        // "add it to the shopping list": a list of the house, unless they have a playlist called that
        if (pl is null && Regex.IsMatch(p.Playlist, @"^(?:shopping|grocer(?:y|ies)|to ?do|guest|waiting|packing|task|chores?) list$", RegexOptions.IgnoreCase)) return DjAskAnswer.Said(DidntCatch);
        var name = pl?.Name ?? Capital(p.Playlist);
        var song = p.What is { Length: > 0 } w ? SongFor(u, w) : cur;
        // "rhythm of the night by corona" is Corona's: another artist's song of that name is not it (owner, 6 Nov: DeBarge's was added)
        if (song is not null && p.What is { Length: > 0 } w2 && !ArtistFits(VoiceParser.FromRaw("play " + w2).Artist, song)) song = null;
        if (song is null)
        {
            if (p.What is null) return DjAskAnswer.Said("Nothing's playing right now.");
            // not in the library: fetched, then added (and played) by the player when it lands
            var (req, slow) = await FetchAsync(u, p.What, ct);
            if (slow) return DjAskAnswer.Said(TooSlow);
            if (req is null) return DjAskAnswer.Said($"I can't find {p.What} anywhere, sorry.");
            if (req.InLibrary && u.FindSong(req.Artist, req.Title) is { } have && Playable(have)) song = have;
            else return new(DjAskDo.None, $"Getting {T(req.Title)} by {req.Artist}. I'll add it to {name} when it lands.", Wait: new(req.Artist, req.Title, name, p.Then == "shuffle"));
        }
        var add = DjAskStep.AddTo(name, [song.Path]);
        if (p.Then == "shuffle")
        {
            // the playlist shuffled, the song first (it is in the playlist by then)
            var rest = (pl is null ? [] : PathsOf(u, pl)).Where(x => x != song.Path).OrderBy(_ => Random.Shared.Next()).ToList();
            List<string> all = [song.Path, .. rest];
            return new(DjAskDo.Play, $"Added {T(song.Title)} to {name}. Shuffling {name}.", all, name) { Steps = [add, new(DjAskDo.Play, all, name)] };
        }
        if (p.Then == "play") return new(DjAskDo.Play, $"Added {T(song.Title)} to {name}. Here it is.", [song.Path], T(song.Title)) { Steps = [add, new(DjAskDo.Play, [song.Path], T(song.Title))] };
        if (!p.AndPlay) return new(DjAskDo.None, $"Added {T(song.Title)} to {name}.") { Steps = [add] };
        return new(DjAskDo.UpNext, $"Added {T(song.Title)} to {name}, and it's up next.", [song.Path]) { Steps = [add, new(DjAskDo.UpNext, [song.Path])] };
    }

    /// <summary>"Which playlist should I add it to? Pop, Running or Gym?": the reply (a name, "the second one", "yes" for the first, or a new name) adds it.</summary>
    DjAskAnswer AskWhichPlaylist(IDjAskUser u, Track song)
    {
        var names = u.Playlists.Select(x => x.Name).Where(n => n.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(3).ToList();
        DjAskAnswer Add(string name) => new(DjAskDo.None, $"Added {T(song.Title)} to {name}.", Intent: "AddToPlaylist") { Steps = [DjAskStep.AddTo(name, [song.Path])] };
        var q = names.Count switch
        {
            0 => "Which playlist should I add it to? Say a name and I'll make it.",
            1 => $"Which playlist should I add it to? {names[0]}, or a new one?",
            _ => $"Which playlist should I add it to? {string.Join(", ", names.Take(names.Count - 1))} or {names[^1]}?",
        };
        Talk.Choose(u.Account, names.Select(n => (n, Add(n))).ToList(), reply =>
        {
            // a name not offered: one of theirs by that name, or a new playlist called that (a few words, not a request)
            var said = Regex.Replace(DjAskRules.Normalise(reply), @"^(?:(?:add it |put it )?(?:to|in|into) )?(?:my |the )?|(?: one| playlist| list)$", "").Trim();
            if (said.Length == 0 || said.Split(' ').Length > 4 || DjAskRules.Parse(reply) is not null) return null;
            return Add(PlaylistFor(u, said)?.Name ?? Capital(said));
        });
        return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
    }

    /// <summary>The song whose title is what was said, when the match only contains it: "play macarena" is Los Del Rio's "Macarena - Bayside Boys Remix",
    /// not Tyga's "Ayy Macarena" (owner, 6 Nov). Titles compared without what follows " - " or sits in brackets; the match itself when it is that already.</summary>
    static Track ExactTitle(IDjAskUser u, VoiceQuery q, string what, Track matched)
    {
        static string Core(string s) => Matching.NormTitle(Regex.Replace(s.Split(" - ")[0], @"[(\[][^)\]]*[)\]]", " "));
        var said = Core(q.Title is { Length: > 0 } ti ? ti : what);
        if (said.Length == 0 || Core(matched.Title) == said) return matched;
        return u.Songs.Where(t => Playable(t) && Core(t.Title) == said && ArtistFits(q.Artist, t)).OrderByDescending(u.Popularity).FirstOrDefault() ?? matched;
    }

    static string? Chosen(IDjAskUser u, Track t)
    {
        try { return u.Chosen.TryGetValue(DjPick.TitleKey(t.Title), out var mk) ? mk : null; } catch (Exception) { return null; }
    }

    /// <summary>"The other one" played [t]: that is the version of its title from now on.</summary>
    static void Remember(IDjAskUser u, Track t)
    {
        try { u.NoteChosen(DjPick.TitleKey(t.Title), Matching.MatchKey(t)); } catch (Exception) { }
    }

    /// <summary>The artist said ("by corona") is this song's, or none was said.</summary>
    static bool ArtistFits(string? said, Track t)
    {
        if (said is not { Length: > 0 }) return true;
        static string K(string s) { var n = Matching.NormTitle(s); return n.StartsWith("the ") ? n[4..] : n; }
        var a = K(said);
        return K(t.Artist).Contains(a) || K(t.AlbumArtist).Contains(a) || a.Contains(K(Matching.PrimaryArtist(t.Artist)));
    }

    /// <summary>A download of what was said, as Alexa fetches it; null when it is nowhere.</summary>
    async Task<(AlexaRequested? Got, bool Slow)> FetchAsync(IDjAskUser u, string what, CancellationToken ct)
    {
        var q = VoiceParser.FromRaw("play " + what);
        var words = q.Title is { Length: > 0 } ti ? (q.Artist is { Length: > 0 } ar ? $"{ti} {ar}" : ti) : q.Album ?? q.Raw ?? q.Artist ?? what;
        return words.Trim().Length < 2 ? (null, false) : await SearchAsync(u, words, ct);
    }

    static string? NearArtist(List<Track> songs, string said)
    {
        if (said.Length < 4) return null;
        var max = said.Length >= 9 ? 2 : 1;
        var near = songs.Select(t => { var n = Matching.NormTitle(Matching.PrimaryArtist(t.Artist)); return n.StartsWith("the ") ? n[4..] : n; }).Distinct()
            .Where(a => a.Length >= 4 && a[0] == said[0] && SearchRank.Distance(a, said, max) <= max).Take(2).ToList();
        if (near.Count == 1) return near[0];
        if (near.Count > 1 || said.Length < 6) return null;
        // a worse typo ("procguy" for prodigy, owner 17 Dec, 2c3): up to three letters out, but only when the first three letters agree, the length is
        // within one, and no other artist in the library comes as close
        var loose = songs.Select(t => { var n = Matching.NormTitle(Matching.PrimaryArtist(t.Artist)); return n.StartsWith("the ") ? n[4..] : n; }).Distinct()
            .Where(a => a.Length >= 6 && Math.Abs(a.Length - said.Length) <= 1 && a[..3] == said[..3] && SearchRank.Distance(a, said, 3) <= 3).Take(2).ToList();
        return loose.Count == 1 ? loose[0] : null;
    }

    /// <summary>F22: "play my favourite prodigy songs": their real favourites among an artist's, an album's, a genre's or a decade's songs (DjFavourites).</summary>
    async Task<DjAskAnswer> FavouritesOfAsync(IDjAskUser u, string what, CancellationToken ct)
    {
        if (!u.Ready) return DjAskAnswer.Said("I'm still loading your library. Try again in a moment.");
        static string Key(string s) { var n = Matching.NormTitle(s); return n.StartsWith("the ") ? n[4..] : n; }
        var songs = u.Songs.Where(Playable).ToList();
        List<Track> scope; string name;
        what = Regex.Replace(what.Trim(), @"^(?:the|my) ", "");
        // a playlist of theirs by (most of) that name comes first: its hearted songs (9 Dec, owner: "…")
        if (LoosePlaylist(u, what) is { } pl && PathsOf(u, pl).Select(u.Find).OfType<Track>().ToList() is { Count: > 0 } inList)
        {
            var favs = FavouritesIn(u, inList);
            if (favs.Count > 0) return new(DjAskDo.Play, $"Your liked songs from {pl.Name}.", favs.Select(t => t.Path).ToList(), $"Your liked songs from {pl.Name}");
            scope = inList; name = pl.Name;
        }
        else if (DjFavourites.Decade(what) is { } y) { scope = songs.Where(t => t.Year >= y && t.Year <= y + 9).ToList(); name = $"{y % 100:00}s"; }
        else if (songs.Where(t => Key(Matching.PrimaryArtist(t.Artist)) == Key(what) || Key(t.AlbumArtist) == Key(what)).ToList() is { Count: > 0 } byArtist)
        { scope = byArtist; name = byArtist.GroupBy(t => t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist).OrderByDescending(g => g.Count()).First().Key; }
        // a letter or two out ("prodiy", "prodgy"), typed or misheard: the nearest artist of theirs, when only one is that near (owner, 17 Dec, 2c3)
        else if (NearArtist(songs, Key(what)) is { } near && songs.Where(t => Key(Matching.PrimaryArtist(t.Artist)) == near || Key(t.AlbumArtist) == near).ToList() is { Count: > 0 } byNear)
        { scope = byNear; name = byNear.GroupBy(t => t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist).OrderByDescending(g => g.Count()).First().Key; }
        else if (songs.Where(t => Key(t.Album) == Key(what)).ToList() is { Count: > 0 } byAlbum) { scope = byAlbum; name = byAlbum[0].Album; }
        else if (songs.Where(t => t.Genre.Equals(what, StringComparison.OrdinalIgnoreCase) || (what is "hip hop" or "hip-hop" or "rap" && t.Genre.Contains("hip", StringComparison.OrdinalIgnoreCase))).ToList() is { Count: > 0 } byGenre)
        { scope = byGenre; name = Capital(what); }
        else return DjAskAnswer.Said($"I can't find {what} in your library.");
        // how well known each is, for filling up with their most popular songs (a few looked up; the rest as already known)
        // the hits to fill up with: a handful of Deezer asks for the scope's songs, kept on frank (F26.4)
        // at most 2.5 s: the DJ answers with what is known by then; the rest finish in the background for next time
        var looking = u.LookUpPopularityAsync(scope.Where(t => u.Popularity(t) == 0).DistinctBy(Matching.MatchKey).Take(15).ToList(), CancellationToken.None);
        await Task.WhenAny(looking, Task.Delay(2500, ct));
        var pick = DjFavourites.Pick(u, scope, now());
        if (pick.Songs.Count == 0) return DjAskAnswer.Said($"I couldn't find {name} songs you'd want to hear.");
        return new(DjAskDo.Play, DjFavourites.Say(pick, name, byArtist: scope.Count > 0 && scope.All(t => Key(Matching.PrimaryArtist(t.Artist)) == Key(Matching.PrimaryArtist(scope[0].Artist)))),
            pick.Songs.Select(t => t.Path).ToList(), $"Your most played {name}");
    }

    /// <summary>F12: "remove this from the playlist" asks first; the removal is done on a yes within a minute.</summary>
    DjAskAnswer RemoveFrom(IDjAskUser u, AskParse p, Track? cur)
    {
        var song = p.What is { Length: > 0 } w ? SongFor(u, w) : cur;
        if (song is null) return DjAskAnswer.Said(p.What is null ? "Nothing's playing right now." : $"I can't find {p.What} in your library.");
        bool Has(Playlist l) => l.Entries.Any(e => e.Path == song.Path || Matching.MatchKey(e.Title, e.Artist) == Matching.MatchKey(song));
        var pl = p.Playlist is { Length: > 0 } n ? PlaylistFor(u, n) : u.Playlists.Where(Has).Take(2).ToList() is [var only] ? only : null;
        if (pl is null) return DjAskAnswer.Said(p.Playlist is { Length: > 0 } ? $"I can't find a playlist called {p.Playlist}." : $"Which playlist should I take {T(song.Title)} out of?", "Clarify");
        if (!Has(pl)) return DjAskAnswer.Said($"{T(song.Title)} isn't in {pl.Name}.");
        Talk.Confirm(u.Account, new(DjAskDo.None, $"Done, {T(song.Title)} is out of {pl.Name}.", Intent: "Confirm") { Steps = [DjAskStep.RemoveFrom(pl.Name, [song.Path])] });
        var q = $"Take {T(song.Title)} out of {pl.Name}? Are you sure?";
        return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
    }

    [GeneratedRegex(@"^(?:invite|send an invite to|send (?:a )?invite to) (?<who>.+?)(?: (?:to|into|in to|onto|on to|to join|in on) (?:this|the|my|our)? ?(?:live station|station|radio|jam|session|music|one|this))?(?: (?:to join|too|as well|please|now))?$")] private static partial Regex InviteRx();

    /// <summary>[askFirst]: the model chose this, not the listener's own plain words, so nothing is sent before a yes.</summary>
    DjAskAnswer Invited(IDjAskUser u, string who, bool askFirst = false)
    {
        if (u.Joined is not { } at) return DjAskAnswer.Said("You're not in a Jam or on a live station right now. Join one and I'll invite them.", "Invite");
        var people = u.People;
        if (people.Count == 0) return DjAskAnswer.Said("Nobody else on this server has used FLACie yet, so there's nobody to invite.", "Invite");
        var where = at.Kind == "jam" ? (at.Name.Contains("Jam", StringComparison.OrdinalIgnoreCase) ? at.Name : $"the Jam") : at.Name;
        string Sent(IReadOnlyList<Person> ps) => $"Sent. {Names(ps.Select(p => p.Name))} {(ps.Count == 1 ? "gets" : "get")} a notification to join {where}.";
        if (Regex.IsMatch(who, @"^(?:everyone|everybody|all of them|them all|all|every one)$"))
        {
            var all = people.ToList();
            Talk.Confirm(u.Account, DjAskAnswer.Said(Sent(all), "Invite"), () => { foreach (var p in all) u.Invite(p, at); });
            return Asking($"Invite all {all.Count} people to {where}: {Names(all.Select(p => p.Name))}?");
        }
        var names = Regex.Split(who, @"\s*(?:,|\band\b|&|\bplus\b)\s*").Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
        var sure = new List<Person>(); (string Said, Person Guess)? ask = null; var unknown = new List<string>();
        foreach (var n in names)
            switch (People.Find(n, people))
            {
                case { Sure: true } f: if (!sure.Contains(f.Person)) sure.Add(f.Person); break;
                case { } g: ask ??= (n, g.Person); break;
                default: unknown.Add(n); break;
            }
        if (askFirst && sure.Count > 0)
        {
            Talk.Confirm(u.Account, DjAskAnswer.Said(Sent(sure), "Invite"), () => { foreach (var p in sure) u.Invite(p, at); });
            return Asking($"Invite {Names(sure.Select(p => p.Name))} to {where}?");
        }
        foreach (var p in sure) u.Invite(p, at);
        var start = sure.Count > 0 ? Sent(sure) + " " : "";
        if (ask is { } q)
        {
            Talk.Confirm(u.Account, DjAskAnswer.Said(Sent([q.Guess]), "Invite"), () => u.Invite(q.Guess, at), q.Guess.Name);
            return Asking($"{start}There's nobody called {Capital(q.Said)} here. Did you mean {q.Guess.Name}?");
        }
        if (unknown.Count > 0) return DjAskAnswer.Said($"{start}There's nobody called {Names(unknown.Select(Capital))} on this server.".Trim(), "Invite");
        return DjAskAnswer.Said(Sent(sure), "Invite");
    }
    static DjAskAnswer Asking(string q) => new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
    static string Names(IEnumerable<string> ns) { var l = ns.ToList(); return l.Count <= 1 ? l.FirstOrDefault() ?? "" : string.Join(", ", l.Take(l.Count - 1)) + " and " + l[^1]; }

    /// <summary>A playlist being made in questions (owner, 17 Dec, 2c7: "…"): [Songs] null while the songs are still being asked for.</summary>
    sealed record Making(List<string>? Songs, DateTime At);
    readonly System.Collections.Concurrent.ConcurrentDictionary<string, Making> making = new();
    const string WhatGoesIn = "What should go in it? Say an artist, a mood or vibe, or your liked songs. Or say none and I'll leave it empty.";
    const string WhatName = "And what should I call it? Or say none and I'll leave it unnamed.";
    [GeneratedRegex(@"^(?:none|nothing|no|nope|nah|leave it|leave it empty|leave it blank|empty|blank|no name|dont mind|i dont mind|dont care|i dont care|anything|whatever|skip|skip it|nothing yet|none yet|not yet|no songs)$")] private static partial Regex NoneRx();

    static bool BareName(string what) => Regex.IsMatch(what.Trim().ToLowerInvariant(), @"^(?:|a|an|the|one|new|a new|me a|me one|another|another one|playlist|for me)$");

    DjAskAnswer AskWhatGoesIn(IDjAskUser u) { making[u.Account] = new(null, now()); return new(DjAskDo.None, WhatGoesIn, Intent: "Clarify") { Steps = [DjAskStep.Question(WhatGoesIn)] }; }

    async Task<DjAskAnswer?> MakingAnswerAsync(IDjAskUser u, string said, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? hour)
    {
        if (!making.TryGetValue(u.Account, out var m)) return null;
        if (now() - m.At > TimeSpan.FromMinutes(2) || Regex.IsMatch(said, @"^(?:cancel|stop|forget it|never mind|nevermind)$")) { making.TryRemove(u.Account, out _); return Regex.IsMatch(said, "^(?:cancel|stop|forget it|never mind|nevermind)$") ? DjAskAnswer.Said("Okay, no playlist.", "Clarify") : null; }
        var words = Regex.Replace(said, @"^(?:um |uh |er |erm |ok |okay |so |well |just |put |make it |call it |name it |id like |i want )+", "").Trim();
        if (m.Songs is null)
        {
            List<string> songs;
            if (NoneRx().IsMatch(words)) songs = [];
            else if (Regex.IsMatch(Regex.Replace(words, @"^(?:my|all my|the) ", ""), @"^(?:liked|hearted|favou?rites?|favs?|faves?|like)(?: songs| ones| list)?$")) songs = u.Favourites.Where(Playable).Select(t => t.Path).Distinct().ToList();
            else
            {
                DjAskAnswer found; gathering.Value = true;
                try { found = await AnswerCoreAsync(u, "play " + words, current, recent, ct, hour); } finally { gathering.Value = false; }
                songs = (found.Paths ?? found.AllSteps.FirstOrDefault(x => x.Do == DjAskDo.Play)?.Paths ?? []).ToList();
                if (songs.Count == 0) { making[u.Account] = m with { At = now() }; var again = $"I couldn't find songs for {words}. Try an artist, a mood, or say none."; return new(DjAskDo.None, again, Intent: "Clarify") { Steps = [DjAskStep.Question(again)] }; }
            }
            making[u.Account] = new(songs, now());
            return new(DjAskDo.None, WhatName, Intent: "Clarify") { Steps = [DjAskStep.Question(WhatName)] };
        }
        making.TryRemove(u.Account, out _);
        var name = NoneRx().IsMatch(words) || BareName(words) ? "New playlist" : string.Join(' ', words.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(Capital));
        var made = FreeName(u, name);
        var list = m.Songs;
        if (list.Count == 0) return new(DjAskDo.None, $"Done: {made} is ready, empty for now.", Intent: "CreatePlaylist") { Steps = [DjAskStep.Create(made, list)] };
        return new(DjAskDo.None, $"I've made {made} with {(list.Count == 1 ? "1 song" : list.Count + " songs")}, and it's playing.", Intent: "CreatePlaylist") { Steps = [DjAskStep.Create(made, list), new(DjAskDo.Play, list, made)] };
    }

    /// <summary>F12: "make a backroads playlist": filled the way "play some backroads music" would be, named Backroads, played, then a rename offered.</summary>
    async Task<DjAskAnswer> MakePlaylistAsync(IDjAskUser u, string what, Track? cur, IReadOnlyList<string> recent, CancellationToken ct, string text)
    {
        // "create a playlist" and nothing more: ask what goes in it and what it's called (owner, 17 Dec, 2c7)
        if (BareName(what)) return AskWhatGoesIn(u);
        var name = string.Join(' ', what.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(Capital));
        var ask = DjAskRules.Parse($"play some {Regex.Replace(what, @"\s+(?:songs|music|tunes|tracks)$", "")} music") ?? new(AskIntent.Mood, what);
        var fill = ask.Intent is AskIntent.Mood or AskIntent.Situation ? (await RunAsync(u, ask, cur, recent, ct, text)).Paths ?? [] : [];
        if (fill.Count == 0) fill = Picks(u, cur, recent, 30).Where(Playable).Select(t => t.Path).ToList();
        if (fill.Count == 0) fill = Free(u).OrderBy(_ => Random.Shared.Next()).Take(30).Select(t => t.Path).ToList();
        if (fill.Count == 0) return DjAskAnswer.Said("There's nothing in your library to fill it with yet.");
        // never over a playlist they already have: its songs would be lost (4i7)
        name = FreeName(u, name);
        Talk.OfferRename(u.Account, name);
        var q = $"I've made {name} and it's playing. Want a different name?";
        return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Create(name, fill), new(DjAskDo.Play, fill, name), DjAskStep.Question(q)] };
    }

    /// <summary>[name], or "[name] 2" and so on when they already have a playlist called that.</summary>
    static string FreeName(IDjAskUser u, string name)
    {
        var made = name; for (var i = 2; u.Playlists.Any(x => x.Name.Equals(made, StringComparison.OrdinalIgnoreCase)); i++) made = $"{name} {i}";
        return made;
    }

    static List<string> PathsOf(IDjAskUser u, Playlist p) =>
        FLACie.Core.Library.SongsOf(p, u.Find, u.Songs).Where(Playable).Select(t => t.Path).Distinct().Take(500).ToList();

    static readonly string[] NumberWords = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
        "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    static readonly string[] TensWords = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

    /// <summary>Numbers said as words written as digits ("song seven" → "song 7", "twenty one" → "21"), as speech recognition often writes them out.</summary>
    static string Digits(string s)
    {
        var w = s.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        var res = new List<string>();
        for (var i = 0; i < w.Count; i++)
        {
            var tens = Array.IndexOf(TensWords, w[i]);
            if (tens >= 2)
            {
                var unit = i + 1 < w.Count ? Array.IndexOf(NumberWords, w[i + 1]) : -1;
                if (unit is >= 1 and <= 9) { res.Add((tens * 10 + unit).ToString(CultureInfo.InvariantCulture)); i++; } else res.Add((tens * 10).ToString(CultureInfo.InvariantCulture));
                continue;
            }
            var n = Array.IndexOf(NumberWords, w[i]);
            res.Add(n >= 0 ? n.ToString(CultureInfo.InvariantCulture) : w[i]);
        }
        return string.Join(' ', res);
    }

    /// <summary>The playable library songs whose title (without its brackets and " - " note) is what was said, numbers as digits; "X by Y": only Y's.</summary>
    static DjShelf ShelfOf(IDjAskUser u) => DjShelf.Of(u.Songs, t => Digits(Matching.NormTitle(DjPick.Plain(t))), Key);
    static List<Track> SaidTitle(IDjAskUser u, string what)
    {
        static string K(string s) => Digits(Matching.NormTitle(s));
        var said = K(what); string? artist = null;
        var by = said.LastIndexOf(" by ", StringComparison.Ordinal);
        if (said.Length == 0) return [];
        var shelf = ShelfOf(u); var all = shelf.Title(said).Where(Playable).ToList();
        if (all.Count == 0 && by > 0) { artist = said[(by + 4)..]; said = said[..by]; all = shelf.Title(said).Where(t => Playable(t) && ArtistFits(artist, t)).ToList(); }
        return all;
    }

    /// <summary>The sounds of a library's artists and titles, worked out once per library.</summary>
    static readonly System.Runtime.CompilerServices.ConditionalWeakTable<IReadOnlyList<Track>, Sounds> sounds = new();
    sealed record Sounds(int Count, List<(string Name, string Key)> Artists, List<(string Name, string Key)> Titles);
    static Sounds SoundsOf(IReadOnlyList<Track> songs)
    {
        if (sounds.TryGetValue(songs, out var have) && have.Count == songs.Count) return have;
        static List<(string, string)> Keys(IEnumerable<string> names) => names.Distinct(StringComparer.OrdinalIgnoreCase).Select(n => (n, DjSoundsLike.Key(n))).Where(x => x.Item2.Length > 0).ToList();
        var made = new Sounds(songs.Count, Keys(songs.Select(t => Matching.PrimaryArtist(t.Artist))), Keys(songs.Select(t => DjPick.Plain(t.Title))));
        sounds.AddOrUpdate(songs, made); return made;
    }

    /// <summary>What was said, in the library's own spelling, when it sounds like an artist or a song there or is the first name of just one artist; null when nothing does.</summary>
    static string? HeardAs(IDjAskUser u, string what)
    {
        var said = DjAskRules.Normalise(what); var lib = SoundsOf(u.Songs);
        string? Artist(string a)
        {
            var k = Matching.NormTitle(a);
            if (k.Length >= 5 && !k.Contains(' ') && lib.Artists.Where(x => Matching.NormTitle(x.Name).StartsWith(k + " ", StringComparison.Ordinal)).Take(2).ToList() is [var one]) return one.Name;
            if (DjSoundsLike.Nearest(a, lib.Artists, 0.77) is { } near) return near;
            // a first name as it sounds ("kendrik"), when only one of theirs starts so (26 Dec, 4i7)
            return k.Length >= 6 && !k.Contains(' ') && DjSoundsLike.Key(k) is { Length: >= 5 } ear && lib.Artists.Where(x => Matching.NormTitle(x.Name).Split(' ') is [var head, _, ..] && DjSoundsLike.Key(head) == ear).Take(2).ToList() is [var heard1] ? heard1.Name : null;
        }
        if (said.LastIndexOf(" by ", StringComparison.Ordinal) is > 0 and var by && Artist(said[(by + 4)..]) is { } who)
        {
            var theirs = u.Songs.Where(t => ArtistFits(who, t)).Select(t => DjPick.Plain(t.Title)).Distinct().Select(n => (n, DjSoundsLike.Key(n))).ToList();
            var title = said[..by];
            return $"{theirs.Select(x => x.n).FirstOrDefault(n => Matching.NormTitle(n) == Matching.NormTitle(title)) ?? DjSoundsLike.Nearest(title, theirs, 0.7) ?? title} by {who}";
        }
        return Artist(said) ?? DjSoundsLike.Nearest(said, lib.Titles, 0.84);
    }

    /// <summary>The nearest name is only a bit like the one said ("adelaide" and Adele, "freak out" and Freaks): another name, to be looked for as itself (4i7).
    /// One that holds the words said, is a letter or two out, or sounds the same is the one meant.</summary>
    static bool FarOff(VoiceQuery q, string what, VoiceMatch best)
    {
        if (best.Confidence >= VoiceMatcher.ConfidentThreshold || q.Raw is null || q.Artist is { Length: > 0 }) return false;
        var names = best.Item switch { Track t => [t.Title, DjPick.Plain(t.Title), $"{t.Title} {t.Artist}", $"{t.Artist} {t.Title}"], FLACie.Core.Group g => [g.Name], Playlist p => [p.Name], _ => Array.Empty<string>() };
        var said = Digits(Matching.NormTitle(what)); var key = DjSoundsLike.Key(what);
        return !names.Any(n =>
        {
            var k = Digits(Matching.NormTitle(n));
            return (" " + k + " ").Contains(" " + said + " ", StringComparison.Ordinal) || DjSoundsLike.Letters(said, k) >= 0.75 || DjSoundsLike.Alike(key, DjSoundsLike.Key(n)) >= 0.77;
        });
    }

    async Task<DjAskAnswer> PlayAsync(IDjAskUser u, string what, Track? cur, IReadOnlyList<string> recent, CancellationToken ct, bool again = false)
    {
        if (!u.Ready) return DjAskAnswer.Said("I'm still loading your library. Try again in a moment.");
        // cut off before the name ("play the"), or after it ("play halo by"): nothing is fetched for the word that is left (4i7)
        if (SaidTitle(u, what).Count == 0)
        {
            if (DjAskRules.NoName(what)) return DjAskAnswer.Said(DidntCatch);
            what = Regex.Replace(what, @"\s+(?:by|by the|from the)$", "");
        }
        var query = VoiceParser.FromRaw("play " + what);
        if (query.Genre is not null || query.Decade is not null) return Mood(u, what, cur, recent);
        if (query.SimilarTo is not null) query = query with { Artist = query.SimilarTo };
        var m = MatcherFor(u).Match(query);
        // a mood said ("late night music") is a mood unless a song really has that title (owner, 25 Nov: it played "Fight Music")
        if (DjAskRules.IsMoody(DjAskRules.Normalise(what)) && !(m.Decision != Decision.NotFound && m.Ranked[0].Item is Track named
                && Matching.NormTitle(DjPick.Plain(named.Title)) == Matching.NormTitle(query.Title ?? what)))
            return Mood(u, what, cur, recent);
        if (m.Decision != Decision.NotFound && !FarOff(query, what, m.Ranked[0]))
        {
            var best = m.Ranked[0];
            switch (best.Item)
            {
                case Track t1 when Playable(t1) && ArtistFits(query.Artist, t1) && ExactTitle(u, query, what, t1) is var t0:
                    // F11: several versions match: own plays, popularity, then the title said; the rest kept for "not that one"
                    // with an artist said, only theirs, but still ranked: "out of space by the prodigy" played a demo (owner, 9 Nov)
                    var versions = DjPick.SameTitle(u, t0).Where(x => Playable(x) && ArtistFits(query.Artist, x)).Prepend(t0).DistinctBy(x => x.Path).ToList();
                    if (query.Artist is not { Length: > 0 } && versions.Count > 1) await Task.WhenAny(u.LookUpPopularityAsync(versions, CancellationToken.None), Task.Delay(TimeSpan.FromSeconds(1), ct));   // (what is known by then will do)
                    var ranked = DjPick.Rank(u, versions, query.Title ?? what);
                    // the version picked before with "the other one" comes first
                    if (Chosen(u, t0) is { } mk && ranked.FirstOrDefault(v => Matching.MatchKey(v) == mk) is { } picked)
                        ranked = [picked, .. ranked.Where(v => v.Path != picked.Path)];
                    var song = ranked[0];
                    Pick.Keep(u.Account, ranked.Skip(1).ToList());
                    // the song asked for alone: Autoplay follows with a spread of artists (owner, 25 Nov: one song asked for queued 25 more by its artist)
                    return new(DjAskDo.Play, $"{T(song.Title)}, by {song.Artist}.", [song.Path], T(song.Title));
                case Track t when !Playable(t) && ArtistFits(query.Artist, t):
                    return DjAskAnswer.Said($"{T(t.Title)} is on its way into your library. Give it a minute.");
                case FLACie.Core.Group g when best.Kind == MatchKind.Artist:
                    var songs = g.Tracks.Where(Playable).Select(x => x.Path).Take(300).ToList();
                    if (songs.Count > 0) return new(DjAskDo.Play, $"Here's some {g.Name}.", songs, g.Name, Shuffle: true);
                    break;
                case FLACie.Core.Group a:
                    var tracks = a.Tracks.Where(Playable).OrderBy(x => x.Disc).ThenBy(x => x.TrackNo).Select(x => x.Path).ToList();
                    if (tracks.Count > 0) return new(DjAskDo.Play, $"Here's {a.Name}.", tracks, a.Name);
                    break;
                case Playlist p:
                    var paths = PathsOf(u, p);
                    if (paths.Count > 0) return new(DjAskDo.Play, $"Here's your {p.Name} playlist.", paths, p.Name);
                    break;
            }
        }
        // a library song whose title is exactly what was said: "play Song 7" (the phone's DJ test, 25 Nov: the words "song" and "7" were read as a kind and
        // a title, and nothing was found), "play song seven", "play Song 7 by Artist 008"
        if (SaidTitle(u, what) is { Count: > 0 } exact)
        {
            var ranked = DjPick.Rank(u, exact, what);
            Pick.Keep(u.Account, ranked.Skip(1).ToList());
            return new(DjAskDo.Play, $"{T(ranked[0].Title)}, by {ranked[0].Artist}.", [ranked[0].Path], T(ranked[0].Title));
        }
        // written as it was heard ("SD kid"): the artist or song in the library that sounds like it, before anything is looked for elsewhere (24 Dec, 4i7)
        if (!again && HeardAs(u, what) is { } meant && await PlayAsync(u, meant, cur, recent, ct, again: true) is { Do: DjAskDo.Play } found) return found;
        // not in the library: fetched as Alexa fetches it, and played when it lands
        var words = query.Title is { Length: > 0 } ti ? (query.Artist is { Length: > 0 } ar ? $"{ti} {ar}" : ti) : query.Album ?? query.Raw ?? query.Artist ?? what;
        if (words.Trim().Length < 2) return DjAskAnswer.Said(DidntCatch);
        var (req, slow) = await SearchAsync(u, words, ct);
        if (slow) return DjAskAnswer.Said(TooSlow);
        if (req is null) return DjAskAnswer.Said("Can't find that one anywhere, sorry.");
        if (req.InLibrary && u.FindSong(req.Artist, req.Title) is { } have && Playable(have))
            return new(DjAskDo.Play, $"{T(have.Title)}, by {have.Artist}.", [have.Path], T(have.Title));
        return new(DjAskDo.None, "Can't find that one, getting it now.", Wait: new(req.Artist, req.Title));
    }

    /// <summary>Whether a song asked for (and downloading) has landed: its path once it can be played, else null.</summary>
    public static string? Landed(IDjAskUser u, string artist, string title) => u.FindSong(artist, title) is { } t && Playable(t) ? t.Path : null;
}
