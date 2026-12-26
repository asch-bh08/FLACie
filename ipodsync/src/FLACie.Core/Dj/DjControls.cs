using System.Globalization;
using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>One of the player's own controls, asked for in words: what it is, its value, and what the DJ says about it.</summary>
public sealed record DjControl(string What, string Arg, string Say)
{
    public DjAskStep Step => new(DjAskDo.Control, Title: What, Playlist: Arg);
}

/// <summary>
/// Everything on FLACie's buttons and menus, said to the DJ (owner, 16 Dec, 1r2: "…"). Whole phrases only:
/// "more bass" is the sound, "…" is a song. A longer ask is cut into its parts first (DjAskEngine), so these mix with any other.
/// What and Arg, the same on the web and the phone:
/// sleep (minutes, song, album, off) · speed (a number, +, -) · eq (a preset, or bass/mids/treble with + or -) · volume (0 to 100, back) · seek (seconds) ·
/// skip (seconds, - for back) · previous · whatsnext · clearqueue · autoplay, captions, level (on, off) · rate (0 to 5) · open (a page or a part of Now
/// Playing) · jam (start, leave) · device (its name, here) · savestation · offline (song, or a playlist's name) · deleteplaylist (its name).
/// </summary>
public static partial class DjControls
{
    const string This = @"(?:this|it|that|this (?:song|track|one|tune)|the (?:song|track)|the music|the sound|everything)";
    const string N = @"(?:\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|twenty five|thirty|forty|forty five|fifty|sixty|seventy|eighty|ninety|a hundred|half an?)";
    const string Unit = @"(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)";
    const string Time = "(?<t>" + N + " " + Unit + @"(?: (?:and )?(?:a half|" + N + " " + Unit + "))?|half an hour)";

    static double Num(string w) => double.TryParse(w, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n : w switch
    {
        "a" or "an" or "one" => 1, "two" => 2, "three" => 3, "four" => 4, "five" => 5, "six" => 6, "seven" => 7, "eight" => 8, "nine" => 9, "ten" => 10, "fifteen" => 15,
        "twenty" => 20, "twenty five" => 25, "thirty" => 30, "forty" => 40, "forty five" => 45, "fifty" => 50, "sixty" => 60, "seventy" => 70, "eighty" => 80, "ninety" => 90,
        "a hundred" => 100, "half an" or "half a" => 0.5, _ => -1,
    };
    static double UnitSecs(string u) => u[0] == 'h' ? 3600 : u[0] == 'm' ? 60 : 1;

    /// <summary>"an hour and a half", "2 minutes 15 seconds", "1:30", in seconds; -1 when it isn't a time.</summary>
    static int Secs(string t)
    {
        if (Regex.Match(t, @"^(\d+):(\d\d)(?::(\d\d))?$") is { Success: true } c)
            return c.Groups[3].Success ? int.Parse(c.Groups[1].Value) * 3600 + int.Parse(c.Groups[2].Value) * 60 + int.Parse(c.Groups[3].Value) : int.Parse(c.Groups[1].Value) * 60 + int.Parse(c.Groups[2].Value);
        var sum = 0.0; var last = 0.0; var any = false;
        foreach (Match m in Regex.Matches(t, $@"(?<n>{N}) (?<u>{Unit})")) { last = UnitSecs(m.Groups["u"].Value); sum += Num(m.Groups["n"].Value) * last; any = true; }
        if (t.EndsWith("and a half", StringComparison.Ordinal)) sum += last / 2;
        return any ? (int)Math.Round(sum) : -1;
    }

    static string Spoken(int secs) => secs % 3600 == 0 ? secs == 3600 ? "an hour" : $"{secs / 3600} hours" : secs >= 60 && secs % 60 == 0 ? secs == 60 ? "a minute" : $"{secs / 60} minutes"
        : secs > 60 ? $"{secs / 60}:{secs % 60:00}" : $"{secs} seconds";

    static bool Is(string s, string rx, out Match m) { m = Regex.Match(s, "^(?:" + rx + ")$", RegexOptions.CultureInvariant); return m.Success; }
    static string OnOff(string s) => Regex.IsMatch(s, @"\b(?:off|stop|disable|no|hide|dont)\b") ? "off" : "on";

    public static string Plain(string text)
    {
        var s = text.ToLowerInvariant().Replace("’", "'").Replace("'", "");
        s = Regex.Replace(s, @"(?<=\d)\s*(?:%|per ?cent\b)", " percent"); s = Regex.Replace(s, @"(?<=\d)\s*x\b", "");
        s = Regex.Replace(s, @"[^\p{L}\p{N}:. ]+", " "); s = Regex.Replace(s, @"[.:](?=\s|$)", " "); s = Regex.Replace(s, @"\s+", " ").Trim();
        s = Regex.Replace(s, @"^(?:(?:hey|ok|okay|yo) )?(?:(?:dj|flacie) )?(?:(?:please|can you|could you|would you|will you|i want you to|just|now|and|then) )*", "");
        return Regex.Replace(s, @"(?: please| for me| thanks| thank you| now)+$", "");
    }

    /// <summary>The control these words ask for, or null when they are about something else.</summary>
    public static DjControl? Read(string? text)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 160) return null;
        var s = Plain(text);

        // a private session (owner, 17 Dec, 2c4: "…"): what plays is kept out of their listening history and
        // what FLACie learns from it, until it is turned off (or six hours pass)
        if (Is(s, @"(?:(?:end|stop|leave|turn off|switch off|come out of|get out of) (?:the |my |a )?private (?:session|mode|listening)|private (?:session|mode) off|(?:no more|stop) (?:playing |listening )?privately)", out _))
            return new("private", "off", "Private session over: what you play counts again.");
        if (Is(s, @"(?:(?:start|begin|turn on|switch on|go into|go in to|open|use) )?(?:a |the |my )?private (?:session|mode|listening)(?: on)?|(?:go|be) private|(?:play|listen|listen to (?:this|it)|play (?:this|it|them)) (?:in (?:a )?private(?: session| mode)?|privately)|in (?:a )?private (?:session|mode)|privately", out _))
            return new("private", "on", "Private session on: nothing you play now goes into your history.");

        // the sleep timer
        if (Is(s, @"(?:turn|switch) (?:the )?sleep ?timer off|(?:turn off|cancel|stop|clear|remove|no|switch off) (?:the |my )?(?:sleep ?)?timer|(?:turn|switch) off the sleep ?timer|sleep ?timer off", out _)) return new("sleep", "off", "The sleep timer is off.");
        if (Is(s, $@"(?:(?:set|start|put on) )?(?:a |the |my )?(?:sleep ?)?timer(?: for| to| in| of)? {Time}|(?:set )?(?:a )?{Time} (?:sleep )?timer|(?:stop|stop playing|stop {This}|stop the music|turn off|turn {This} off|switch off|go to sleep|sleep|pause) (?:in|after) {Time}", out var sl)
            && Secs(sl.Groups["t"].Value) is >= 60 and <= 86_400 and var ss) return new("sleep", ((int)Math.Round(ss / 60.0)).ToString(CultureInfo.InvariantCulture), $"I’ll stop in {Spoken((int)Math.Round(ss / 60.0) * 60)}.");
        if (Is(s, @"(?:stop|stop playing|turn off|sleep|pause)(?: the music)? (?:after|at the end of|when) (?:this|the)(?: (?:song|track|one))?(?: (?:ends|finishes|is over|has finished))?", out _)) return new("sleep", "song", "I’ll stop after this song.");
        if (Is(s, @"(?:stop|stop playing|turn off|sleep|pause)(?: the music)? (?:after|at the end of|when) (?:this|the) album(?: (?:ends|finishes|is over|has finished))?", out _)) return new("sleep", "album", "I’ll stop at the end of the album.");

        // the speed
        if (Is(s, @"(?:(?:play|set|put|go|back) )?(?:" + This + @" )?(?:back )?(?:to |at )?(?:the )?normal speed|(?:reset|normal) (?:the )?speed", out _)) return new("speed", "1", "Back to normal speed.");
        if (Is(s, @"(?:speed (?:" + This + @" )?up|(?:play|make) " + This + " (?:a (?:bit|little) )?(?:faster|quicker)|faster|(?:a (?:bit|little) )faster)", out _)) return new("speed", "+", "A bit faster.");
        if (Is(s, @"(?:slow (?:" + This + @" )?down|(?:play|make) " + This + " (?:a (?:bit|little) )?slower|slower|(?:a (?:bit|little) )slower)", out _)) return new("speed", "-", "A bit slower.");
        if (Is(s, @"(?:(?:play|set|put) )?(?:" + This + @" )?(?:(?:the )?(?:playback )?speed )?(?:at |to |on )?(?<v>\d(?:\.\d+)?|half|double|one and a half|one and a quarter|two)(?: times)?(?: (?:the )?speed)?", out var sp) && s.Contains("speed"))
        {
            var v = sp.Groups["v"].Value switch { "half" => 0.5, "double" or "two" => 2, "one and a half" => 1.5, "one and a quarter" => 1.25, var x => Num(x) };
            if (v is >= 0.5 and <= 3) return new("speed", v.ToString("0.##", CultureInfo.InvariantCulture), v == 1 ? "Back to normal speed." : $"Playing at {v.ToString("0.##", CultureInfo.InvariantCulture)} times the speed.");
        }

        // the sound
        const string Band = @"(?:the )?(?<b>bass|treble|mids?|middle|vocals?|voice|highs?|lows?|top end|bottom end)";
        static string BandOf(string b) => b switch { "bass" or "low" or "lows" or "bottom end" => "bass", "treble" or "high" or "highs" or "top end" => "treble", _ => "mids" };
        static string BandWord(string b) => b == "mids" ? "voices" : b;
        if (Is(s, $@"(?:turn|put) {Band} up|(?:turn up|boost|raise|increase) {Band}|(?:(?:add|give me|i want|put on) )?(?:(?:some|a bit|a little) )?more {Band}|{Band} up", out var up)) { var b = BandOf(up.Groups["b"].Value); return new("eq", b + "+", $"More {BandWord(b)}."); }
        if (Is(s, $@"(?:turn|put|bring) {Band} down|(?:turn down|cut|lower|reduce) {Band}|(?:(?:i want|with) )?(?:(?:a bit|a little) )?less {Band}|{Band} down", out var dn)) { var b = BandOf(dn.Groups["b"].Value); return new("eq", b + "-", $"Less {BandWord(b)}."); }
        const string Eq = @"(?:the )?(?:eq|equali[sz]er|sound)";
        if (Is(s, $@"(?:turn|switch) {Eq} off|(?:turn off|switch off|reset|flatten) {Eq}|(?:no|flat) (?:eq|equali[sz]er)", out _)) return new("eq", "FLAT", "The equaliser is flat.");
        if (Is(s, $@"(?:(?:set|change|switch|turn|put) )?{Eq} (?:(?:to|on|on to) )?(?<p>flat|rock|pop|jazz|classic(?:al)?|vocals?|bass(?: boost)?)|(?:(?:set|change|switch|turn|put) (?:on )?)?(?:the )?(?<p>flat|rock|pop|jazz|classical|vocal|bass(?: boost)?) (?:eq|equali[sz]er)(?: on)?|(?:turn on |put on )?(?:the )?(?<p>bass boost)(?: on)?", out var eq))
        {
            var p = eq.Groups["p"].Value switch { "classical" or "classic" => "CLASSIC", "vocals" or "vocal" => "VOCAL", "bass boost" or "bass" => "BASS", var x => x.ToUpperInvariant() };
            return new("eq", p, p == "FLAT" ? "The equaliser is flat." : $"The equaliser is on {p.ToLowerInvariant()}.");
        }

        // how loud
        if (Is(s, @"mute(?: " + This + @")?|(?:turn|put) the (?:volume|sound) off|silence|(?:volume|sound) off", out _)) return new("volume", "0", "");
        if (Is(s, @"unmute(?: " + This + @")?|(?:turn|put) the (?:volume|sound) (?:back )?on|(?:volume|sound) (?:back )?on", out _)) return new("volume", "back", "The sound is back.");
        if (Is(s, @"(?:(?:set|put|turn|go) )?(?:" + This + " )?(?:(?:up|down) )?(?:to |on |at )?(?:the )?(?:full|max|maximum) (?:volume|blast)|(?:(?:set|put|turn) )?(?:the )?volume (?:up )?(?:to |on |at )?(?:full|max|maximum|the top)|full blast", out _)) return new("volume", "100", "All the way up.");
        if (Is(s, $@"(?:(?:set|put|turn|change|make) )?(?:the )?(?:volume|sound) (?:up |down )?(?:to |at |on )?(?<v>{N})(?: percent)?|(?:set|put|turn) {This} (?:up |down )?to (?<v>{N}) percent(?: volume)?|(?<v>{N}) percent volume", out var vo)
            && Num(vo.Groups["v"].Value) is >= 0 and <= 100 and var pc) return new("volume", ((int)pc).ToString(CultureInfo.InvariantCulture), $"Volume {(int)pc}.");
        // "turn it up to 80"; a small number is out of ten ("turn it up to eleven")
        if (Is(s, $@"turn {This} up to (?<v>{N}|eleven)", out var ut) && (ut.Groups["v"].Value == "eleven" ? 11 : Num(ut.Groups["v"].Value)) is >= 1 and <= 100 and var lv)
        { var to1 = (int)(lv <= 11 ? Math.Min(100, lv * 10) : lv); return new("volume", to1.ToString(CultureInfo.InvariantCulture), $"Volume {to1}."); }
        if (Is(s, @"(?:even|level) out the volume|(?:turn |switch )?(?:on )?(?:volume level(?:l?ing)?|even volume|normali[sz]e(?: the)? volume|volume normali[sz]ation)(?: on| off)?|(?:turn|switch) off (?:volume level(?:l?ing)?|even volume|volume normali[sz]ation)", out _))
            return OnOff(s) == "off" ? new("level", "off", "Songs play at their own volume again.") : new("level", "on", "Every song plays about as loud as the next.");

        // moving about in the song and the queue
        if (Is(s, $@"(?:start|play|restart) (?:(?:{This}|the song) )?(?:again |over )?from the (?:start|beginning|top)|(?:start|play) {This} (?:again|over)(?: again)?|restart(?: {This})?|start over|go back to the (?:start|beginning)(?: of (?:{This}))?|play (?:this|that)(?: (?:song|track|one))? again", out _)) return new("seek", "0", "From the top.");
        if (Is(s, $@"(?:skip|go|jump|seek|move|start|play|fast forward) (?:{This} )?(?:to|at|from) (?:the )?(?:{Time}|(?<c>\d+:\d\d(?::\d\d)?))(?: mark| in)?", out var at)
            && Secs(at.Groups["c"].Success ? at.Groups["c"].Value : at.Groups["t"].Value) is >= 0 and var to) return new("seek", to.ToString(CultureInfo.InvariantCulture), $"From {to / 60}:{to % 60:00}.");
        if (Is(s, $@"(?:go|skip|jump|move|rewind)(?: {This})?(?: back(?:wards)?)(?: by)? {Time}|rewind(?: by)? {Time}|back {Time}", out var bk) && Secs(bk.Groups["t"].Value) is > 0 and var b1) return new("skip", "-" + b1, $"Back {Spoken(b1)}.");
        if (Is(s, $@"(?:go|skip|jump|move|fast)(?: {This})? (?:forwards?|ahead|on)(?: by)? {Time}|(?:skip|jump|forward)(?: by)? {Time}", out var fw) && Secs(fw.Groups["t"].Value) is > 0 and var f1) return new("skip", f1.ToString(CultureInfo.InvariantCulture), $"On {Spoken(f1)}.");
        if (Is(s, $@"rewind(?: {This})?(?: a (?:bit|little))?|(?:go|skip) back a (?:bit|little)", out _)) return new("skip", "-15", "Back 15 seconds.");
        if (Is(s, $@"fast forward(?: {This})?(?: a (?:bit|little))?|(?:go|skip) forward a (?:bit|little)", out _)) return new("skip", "30", "On 30 seconds.");
        if (Is(s, @"(?:(?:play|go (?:back )?to|put on|skip to) )?(?:(?:the|that) )?(?:previous|last) (?:song|track|one|tune)(?: again)?|previous|go back(?:(?: a| one)(?: song| track)?)?|go back to the (?:song|one) before|(?:play )?the (?:song|one) before(?: this(?: one)?)?", out _) && !s.StartsWith("last ", StringComparison.Ordinal)) return new("previous", "", "");
        if (Is(s, @"whats (?:(?:coming )?(?:up )?next|coming up|up next|on next|playing next|after this)|what (?:song )?(?:is|comes|plays) (?:(?:coming )?(?:up )?next|after this)|what (?:song )?is (?:coming up|up next)", out _)) return new("whatsnext", "", "");
        if (Is(s, @"(?:clear|empty|wipe|get rid of|delete) (?:the |my )?(?:queue|up next|whats (?:next|coming up))", out _)) return new("clearqueue", "", "The queue is clear. This song plays on.");
        if (Is(s, @"(?:turn|switch|put) (?:the )?auto ?play (?:on|off)|(?:turn|switch) (?:on|off) (?:the )?auto ?play|auto ?play (?:on|off)|(?:stop|disable|enable|no) (?:the )?auto ?play|(?:stop after|dont play anything after) (?:the|my) queue", out _))
            return OnOff(s) == "off" ? new("autoplay", "off", "Autoplay is off: the music stops when the queue does.") : new("autoplay", "on", "Autoplay is on.");

        // this song
        if (Is(s, $@"(?:rate|give|mark)(?: {This})?(?: (?:as|at|with))? (?<v>[0-5]|one|two|three|four|five|no|zero)(?: ?stars?)?(?: out of (?:5|five))?|(?<v>[0-5]|one|two|three|four|five) stars?(?: for {This})?", out var ra))
        {
            var st = ra.Groups["v"].Value is "no" or "zero" ? 0 : (int)Num(ra.Groups["v"].Value);
            return new("rate", st.ToString(CultureInfo.InvariantCulture), st == 0 ? "Its stars are gone." : st == 1 ? "One star." : $"{st} stars.");
        }
        if (Is(s, $@"(?:download|save) {This} (?:offline|to (?:my|this) (?:phone|device)|for offline)|download {This}|make {This} (?:available )?offline|save offline", out _)) return new("offline", "song", "");
        if (Is(s, @"(?:download|save) (?:my |the )?(?<p>.+?)(?: playlist)? (?:offline|to (?:my|this) (?:phone|device)|for offline)|download (?:my |the )?(?<p>.+?) playlist", out var of)) return new("offline", of.Groups["p"].Value, "");
        if (Is(s, @"(?:save|keep|add|favou?rite|like) (?:this|the) (?:radio )?station(?: to my stations)?", out _)) return new("savestation", "", "");

        // the DJ's own words on the screen
        if (Is(s, @"(?:turn|switch|put) (?:the |your )?(?:captions|subtitles) (?:on|off)|(?:turn|switch) (?:on|off) (?:the |your )?(?:captions|subtitles)|(?:captions|subtitles) (?:on|off)|(?:show|hide) (?:the |your )?(?:captions|subtitles)|(?:show|hide) (?:me )?what you(?:re| are) saying", out _))
            return OnOff(s) == "off" ? new("captions", "off", "No more words on the screen.") : new("captions", "on", "My words show on the screen.");

        // together, and somewhere else
        if (Is(s, @"(?:start|make|open|begin|host|create) (?:a |the )?(?:new )?jam(?: session)?|jam with (?:my )?(?:friends|someone)", out _)) return new("jam", "start", "Starting a Jam.");
        if (Is(s, @"(?:leave|end|stop|quit|close) (?:the |this |my )?jam(?: session)?", out _)) return new("jam", "leave", "You’ve left the Jam.");
        if (Is(s, @"(?:play|continue|carry on|bring|move|put|listen to)(?: " + This + @")?(?: back)?(?: (?:on|to|over))? (?:here|this (?:device|computer|pc|phone|laptop|tablet|browser))(?: instead)?", out _) && s != "play this here") return new("device", "here", "Playing here.");
        if (Is(s, @"(?:(?:play|continue|carry on|put)(?: " + This + @")? (?:on|through)|(?:move|send|transfer|switch|cast|push)(?: " + This + @")? (?:over )?(?:to|on to|onto|on)) (?:the |my )?(?<d>.+? ?(?:speakers?|phone|tv|telly|laptop|computer|pc|tablet|ipad|iphone|fold|echo|alexa|device|chromecast|desktop|browser|headphones|car|kitchen|bedroom|living room|lounge|office))(?: instead)?", out var dv)
            && Regex.Match(dv.Groups["d"].Value, "^.{2,40}$").Success) return new("device", dv.Groups["d"].Value, "");

        // pages, and the parts of Now Playing
        const string Show = @"(?:(?:show|open|bring up|pull up|give|put on|see|display|view|let me see|take me to|go to|go into|get)(?: me)?(?: to)? )";
        if (Is(s, Show + @"?(?:the |its )?(?:lyrics|words)(?: (?:to|for|of) " + This + ")?(?: up| on)?", out _)) return new("open", "lyrics", "Here are the words.");
        if (Is(s, Show + @"(?:the |a |some )?(?:visuali[sz]ers?|visuals|graphs?)(?: up| on)?|visuali[sz]ers?(?: on)?", out _)) return new("open", "visualisers", "Here are the visualisers.");
        if (Is(s, Show + @"(?:the |my )?(?:queue|up next|whats (?:in the queue|coming up))|(?:show|see)(?: me)? whats (?:in the queue|next|coming up|up next)", out _)) return new("open", "queue", "Here’s what’s coming up.");
        if (Is(s, Show + @"(?:the |some )?(?:info|information|details|facts)(?: (?:about|on|for) " + This + ")?|(?:tell me|what are) (?:the )?details", out _)) return new("open", "info", "Here are its details.");
        if (Is(s, Show + @"(?:now playing|the player|the song playing|full ?screen)|full ?screen", out _)) return new("open", "player", "Here’s the player.");
        if (Is(s, Show + @"(?:the |its |this )?(?:eq|equali[sz]er|sound settings)", out _)) return new("open", "eq", "Here’s the equaliser.");
        if (Is(s, Show + @"(?:this|the|its|their|his|her)(?: songs)? (?:artist|singer|band)(?:s page| page)?", out _)) return new("open", "artist", "Here’s the artist.");
        if (Is(s, Show + @"(?:this|the|its)(?: songs)? album(?:s page| page)?|(?:show|open)(?: me)? the album (?:this|its) (?:is )?(?:on|from)", out _)) return new("open", "album", "Here’s the album.");
        if (Is(s, $@"share {This}|share|send {This} to (?:someone|a friend|somebody)", out _)) return new("open", "share", "Here’s a link to send.");
        if (Is(s, $@"(?:make|create|do|build)(?: me)? (?:a |an |another )?(?:new )?(?:(?:extended|longer|shorter|short|slowed|sped up|instrumental|acoustic|club|different|nightcore|slower|faster|karaoke|bass boosted|radio|8d) )?(?:version|remix|mix|edit|cut)(?: (?:of|from|out of) {This})|remix {This}|{Show}(?:the )?(?:remix(?:er| studio)?|make a version)", out _)) return new("open", "remix", "Pick what you’d like and I’ll make it.");
        if (Is(s, @"(?:(?:open|start|turn on|switch on|switch to|go into|go to|put on) )?(?:the )?car (?:mode|screen)(?: on)?", out _)) return new("open", "car", "Car mode.");
        if (Is(s, @"(?:(?:open|show|start|turn on|switch to|pop out)(?: me)? )(?:the |a )?(?:mini ?player|pop ?out(?: player)?|small player)|pop (?:it|this) out", out _)) return new("open", "mini", "");
        if (Is(s, Show + @"(?:the |my )?(?<p>settings|home(?: ?page| screen)?|library|playlists|albums|artists|songs|genres|devices|downloads|recently played|history|search|radio(?: stations)?|live stations|stations|dab(?: radio| stations)?|charts|account|liked songs|favou?rites|favs|jam|import(?:s)?|headphones|dj settings)(?: page| screen| tab)?", out var pg)
            && !Regex.IsMatch(s, @"^(?:put on|give|get)\b"))
        {
            var p = pg.Groups["p"].Value switch
            {
                "home page" or "homepage" or "home screen" or "home" => "home", "recently played" or "history" => "recent", "liked songs" or "favourites" or "favorites" or "favs" => "liked",
                "radio" or "radio stations" or "dab" or "dab radio" or "dab stations" => "radio", "live stations" or "stations" => "stations", "imports" => "import", "dj settings" => "dj", var x => x,
            };
            return new("open", p, p switch { "home" => "Here’s Home.", "liked" => "Here are your liked songs.", "recent" => "Here’s what you’ve played lately.", "radio" => "Here’s the radio.", "stations" => "Here are the live stations.",
                "dj" => "Here are my settings.", "library" or "account" => $"Here’s your {p}.", "jam" => "Here’s the Jam page.", "search" => "Here’s search.", "headphones" => "Here are the headphone settings.", "import" => "Here’s importing.", _ => $"Here are your {p}." });
        }
        return null;
    }

    /// <summary>The bands after "more bass" or "less treble" ([ask] is "bass+", "treble-", "mids+" or a preset's name), 4 dB at a time, within the sliders' 12.</summary>
    public static int[] Bands(string ask, IReadOnlyList<int>? now)
    {
        var b = now is { Count: 5 } ? now.ToArray() : [0, 0, 0, 0, 0];
        if (ask.Length == 0 || ask[^1] is not ('+' or '-')) return SceneEq.Presets.FirstOrDefault(p => p.Name.Equals(ask, StringComparison.OrdinalIgnoreCase))?.Bands.ToArray() ?? b;
        var d = ask[^1] == '+' ? 4 : -4;
        void Add(int i, int by) => b[i] = Math.Clamp(b[i] + by, -12, 12);
        switch (ask[..^1]) { case "bass": Add(0, d); Add(1, d / 2); break; case "treble": Add(4, d); Add(3, d / 2); break; default: Add(2, d); Add(3, d / 2); break; }
        return b;
    }

    /// <summary>A device by the words said for it: its own name, or part of it ("my phone", "the living room speaker").</summary>
    public static T? Device<T>(IEnumerable<T> all, Func<T, string> name, string said) where T : class
    {
        static string[] W(string x) => Regex.Split(x.ToLowerInvariant(), @"[^\p{L}\p{N}]+").Where(w => w.Length > 0 && w is not ("the" or "my" or "a" or "s")).Select(w => w switch
        {
            "pc" or "computer" or "desktop" or "laptop" or "edge" or "chrome" or "firefox" or "browser" or "web" or "windows" => "pc", "telly" => "tv", "speakers" => "speaker",
            "galaxy" or "fold" or "fold7" or "pixel" or "iphone" or "mobile" or "android" => "phone", _ => w,
        }).ToArray();
        var want = W(said); if (want.Length == 0) return null;
        return all.Select(d => (d, n: W(name(d)))).Select(x => (x.d, hit: want.Count(w => x.n.Contains(w)) / (double)want.Length)).Where(x => x.hit >= 0.5).OrderByDescending(x => x.hit).Select(x => x.d).FirstOrDefault();
    }
}
