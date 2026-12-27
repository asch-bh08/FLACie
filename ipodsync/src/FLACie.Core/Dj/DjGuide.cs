using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>
/// One answer of the DJ helper: the line it says, the page it goes to, the button it lights (a <c>data-help</c> name on the web, a helpSpot on the
/// phone), the label by that button, and what "Do it" does (null: nothing to do, only to show). Page and Spot are the same names on the web and the phone.
/// </summary>
public sealed record DjGuideStep(string Line, string Page, string Spot, string Label, string? Act);

/// <summary>
/// The DJ helper (owner, 18 Dec, 2g5: "…"; 2g8: "…"). Asked how to do something,
/// it finds the page and the button. "Do it" only ever does small things that are easy to undo (open a page, a sleep timer, listen): anything that
/// deletes, clears or spends keeps its own yes in the app.
/// </summary>
public static class DjGuide
{
    /// <summary>What it says when it has nothing to show.</summary>
    public const string Unknown = "I can show you where things are: try “make a playlist”, “share a playlist”, “sleep timer” or “what song is this”.";

    sealed record Entry(Regex Ask, DjGuideStep Step);

    static Entry E(string ask, string line, string page, string spot, string label, string? act = "open") =>
        new(new Regex(ask, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant), new DjGuideStep(line, page, spot, label, act));

    // first match wins, so the narrower asks come before the wider ones ("shared with me" before "share")
    static readonly Entry[] Entries =
    [
        E(@"\bshared? (?:with|to) me\b|\bshared with you\b|\bothers?'? playlists\b|\bpeople shared\b|\bsomeone shared\b",
          "Playlists other people share with you are under “Shared with you” on Playlists.", "playlists", "shared-with-you", "Shared with you"),
        E(@"\b(?:make|create|new|start|add) (?:a |an |my )?(?:new )?playlist\b|\bplaylist (?:make|create)\b|\b(?:add|put|save)\b.*\b(?:to|in|into|on)\b.*\bplaylists?\b",
          "Name it in New playlist and press Create, then tick songs in any list to add them.", "playlists", "new-playlist", "New playlist", null),
        E(@"\bshare\b.*\bplaylist|\bplaylist\b.*\bshare\b|\bsend (?:a |my )?playlist\b",
          "Open one of your playlists, then press Share by Shuffle and Radio.", "playlists", "playlists", "Open one of these"),
        E(@"\bshare\b.*\b(?:song|track|tune|this|it)\b|\bsend (?:a |this |my )?(?:song|track|tune)\b",
          "Share is in Now Playing's More: it makes a link to the song.", "nowplaying", "more", "More: Share"),
        E(@"\bequali[sz]er\b|\beq\b|\bbass\b|\btreble\b",
          "The equaliser is in Now Playing's More, under Player options.", "nowplaying", "more", "More: Equaliser"),
        E(@"\b(?:lyrics?|words|lines)\b.*\b(?:timings?|timed|sync(?:ed|hed)?|synchroni[sz]ed|early|late|earlier|later|behind|ahead|too (?:slow|fast|soon)|wrong time|(?:are|is|bit|slightly) off|line up)\b|\b(?:timings?|sync|synchroni[sz]e|adjust|nudge|delay|move)\b.*\b(?:lyrics?|words)\b",
          "Lyrics timing is in Now Playing's More, under Player options, for a song whose words follow the music. Each press moves them a tenth of a second.", "nowplaying", "more", "More: Lyrics timing"),
        E(@"\bspeed\b|\b(?:play|make) (?:it |this |songs? |music )?(?:faster|slower)\b|\bslow (?:it |this )?down\b",
          "Speed is in Now Playing's More, under Player options.", "nowplaying", "more", "More: Speed"),
        E(@"\bsleep\b|\btimer\b|\bstop (?:playing |the music )?(?:after|in)\b",
          "The sleep timer is in Now Playing's More, under Player options. Do it sets 30 minutes.", "nowplaying", "more", "More: Sleep timer", "sleep 30"),
        E(@"\blyrics?\b|\bwords\b|\bsing along\b",
          "Lyrics are the first button over the cover in Now Playing.", "nowplaying", "lyrics", "Lyrics"),
        E(@"\bwhat(?:'s| is) (?:this|that) (?:song|track|tune)\b|\bwhat song is (?:this|playing)\b|\brecogni[sz]e\b|\bshazam\b|\bname (?:this|that) (?:song|tune)\b|\bidentify\b",
          "Press Listen and hold the phone up to the music: Do it starts listening.", "home", "listen", "Listen", "listen"),
        E(@"\bliked\b|\bfavou?rites?\b|\bhearted\b|\bsongs i (?:like|love)\b",
          "Your liked songs are on Library, under Liked songs.", "library", "favorites", "Liked songs"),
        E(@"\bradio\b|\bstations?\b",
          "DAB radio is real stations, on air now. Live stations play your library, the same second for everyone. Mixes are only yours and never end.", "radio", "radio", "Radio"),
        E(@"\bcar\b|\bdriving\b|\bdrive\b",
          "Car mode makes the song and the buttons big.", "car", "car", "Car mode"),
        E(@"\bjam\b|\btogether\b|\bwith (?:a |my )?friends?\b|\blisten along\b",
          "A jam plays the same songs for everyone in it.", "jam", "jam", "Jam"),
        E(@"\bimport\b|\bupload\b|\badd (?:my |some |new )?(?:music|songs|files)\b",
          "Import brings in songs and playlists from files or other apps.", "import", "import", "Import music"),
        E(@"\bheadphones?\b|\baudio test\b|\btest (?:my |the )?(?:sound|speakers?|earbuds?)\b",
          "The audio test checks your headphones, left and right.", "headphones", "headphones", "Audio test"),
        E(@"\bspeakers?\b|\bdevices?\b|\bcast\b|\bchromecast\b|\bsonos\b|\bplay (?:it |this |music )?on (?!repeat|shuffle|loop|my own)(?:my |the |another )?\w+",
          "Devices plays your music on another phone, speaker or computer.", "devices", "devices", "Devices"),
        E(@"\btheme\b|\bcolou?rs?\b|\bdark mode\b|\blight mode\b|\bsettings?\b|\bthe look\b",
          "Settings has the look, the sound and the DJ.", "settings", "settings", "Settings"),
        E(@"\bsearch\b|\bfind (?:a |an |the |me )?(?:song|track|album|artist)\b|\blook (?:for|up)\b",
          "Type here: songs, albums, artists, playlists and stations all come up.", "search", "search", "Type here", null),
    ];

    /// <summary>Every answer it knows, for tests and the phone's copy.</summary>
    public static IEnumerable<DjGuideStep> All => Entries.Select(e => e.Step);

    /// <summary>The answer to an ask, or null when it has nothing to show (then say <see cref="Unknown"/>).</summary>
    public static DjGuideStep? Find(string? ask)
    {
        if (string.IsNullOrWhiteSpace(ask)) return null;
        var a = Regex.Replace(ask.Trim().ToLowerInvariant().Replace('’', '\''), @"\s+", " ");
        return Entries.FirstOrDefault(e => e.Ask.IsMatch(a))?.Step;
    }
}
