using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using FLACie.Core;
using FLACie.Server.Alexa;

namespace FLACie.Server.Dj;

public enum DjArgKind { Text, Number, Choice, YesNo }

/// <summary>One argument of a tool. [Choices]: the only values a Choice takes; [Min] and [Max]: a Number's bounds.</summary>
public sealed record DjToolArg(string Name, DjArgKind Kind, string About, bool Needed = false, string[]? Choices = null, double Min = 0, double Max = 100)
{
    public const int MaxText = 120;
}

/// <summary>What a tool did. [Ok] false: nothing was done, and [Said] is why. [Said] is the only thing the DJ says about it. [Answer]: the steps the player
/// carries out; [Found]: the songs a look-up gave.</summary>
public sealed record DjToolResult(bool Ok, string Said, DjAskAnswer? Answer = null, IReadOnlyList<Track>? Found = null)
{
    /// <summary>It only looked something up: for the model, said to the listener only when nothing came after it.</summary>
    public bool Look { get; init; }
    /// <summary>What was wrong with the call itself (for the model, never said).</summary>
    public string? Wrong { get; init; }
    public static DjToolResult Mistake(string what) => new(false, "") { Wrong = what };
    public static DjToolResult No(string why) => new(false, why);
    public static DjToolResult Fact(string say) => new(true, say, DjAskAnswer.Said(say, "Answer"));
}

/// <summary>One of the app's features as a tool. [Hands]: only for a player that can do it (<see cref="DjScene.Hands"/>); [Looks]: it only looks something up,
/// so the model is asked again with what it found; [Asks]: it always asks the listener first, so only one of them fits in an answer.</summary>
public sealed record DjTool(string Name, string About, DjToolArg[] Args, Func<DjAskEngine, DjToolRun, DjArgs, Task<DjToolResult>> Do, bool Hands = false, bool Looks = false, bool Asks = false);

/// <summary>A tool's arguments, checked against what it takes: nothing else gets through.</summary>
public sealed class DjArgs
{
    readonly Dictionary<string, object> values = new(StringComparer.Ordinal);
    public string? Text(string name) => values.GetValueOrDefault(name) as string;
    public double? Number(string name) => values.TryGetValue(name, out var v) && v is double d ? d : null;
    public bool? Yes(string name) => values.TryGetValue(name, out var v) && v is bool b ? b : null;

    /// <summary>[given] (text, numbers, yes or no) as [tool] takes them, or what is wrong with them.</summary>
    public static (DjArgs? Args, string? Wrong) Read(DjTool tool, IReadOnlyDictionary<string, object?> given)
    {
        var a = new DjArgs();
        foreach (var arg in tool.Args)
        {
            given.TryGetValue(arg.Name, out var v);
            if (v is string { } s0) v = Clean(s0);
            if (v is null or "") { if (arg.Needed) return (null, $"{tool.Name} needs {arg.Name}"); continue; }
            switch (arg.Kind)
            {
                case DjArgKind.Text:
                    var t = v is double n0 ? n0.ToString("0.##", CultureInfo.InvariantCulture) : v as string;
                    if (t is null || t.Length > DjToolArg.MaxText) return (null, $"{arg.Name} is not a short text");
                    a.values[arg.Name] = t; break;
                case DjArgKind.Number:
                    double? d = v is double n ? n : v is string ns && double.TryParse(ns, NumberStyles.Float, CultureInfo.InvariantCulture, out var p) ? p : null;
                    if (d is not { } num || !double.IsFinite(num) || num < arg.Min || num > arg.Max) return (null, $"{arg.Name} is a number from {arg.Min} to {arg.Max}");
                    a.values[arg.Name] = num; break;
                case DjArgKind.YesNo:
                    bool? b = v is bool x ? x : (v as string)?.ToLowerInvariant() switch { "yes" or "true" or "on" => true, "no" or "false" or "off" => false, _ => null };
                    if (b is not { } yes) return (null, $"{arg.Name} is yes or no");
                    a.values[arg.Name] = yes; break;
                default:
                    var c = v is bool cb ? (cb ? "on" : "off") : Regex.Replace((v is double cd ? cd.ToString("0.##", CultureInfo.InvariantCulture) : v as string ?? "").ToLowerInvariant(), @"[\s\-]+", "_");
                    if (!arg.Choices!.Contains(c)) return (null, $"{arg.Name} is one of {string.Join(", ", arg.Choices!)}");
                    a.values[arg.Name] = c; break;
            }
        }
        return (a, null);
    }

    static string Clean(string s) => Regex.Replace(new string(s.Select(c => char.IsControl(c) ? ' ' : c).ToArray()), @"\s+", " ").Trim();

    /// <summary>A JSON object's plain values (a list or an object in it is not an argument).</summary>
    public static Dictionary<string, object?> Of(JsonObject o)
    {
        var d = new Dictionary<string, object?>(StringComparer.Ordinal);
        foreach (var (k, v) in o)
            if (v is JsonValue j) d[k] = j.TryGetValue<bool>(out var b) ? b : j.TryGetValue<double>(out var n) ? n : j.TryGetValue<string>(out var s) ? s : null;
        return d;
    }
}

/// <summary>One request being carried out: whose it is, and the player as it will be after the tools so far ("play X and like it" likes X). Everything a tool
/// does is done for [U], the listener who asked, and nobody else.</summary>
public sealed class DjToolRun(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, DjScene? scene, int? hour, CancellationToken ct)
{
    public const int MostTools = 12;
    public IDjAskUser U => u;
    public string Text => text;
    public IReadOnlyList<string> Recent => recent;
    public DjScene Scene { get; } = scene ?? DjScene.Empty;
    public int? Hour => hour;
    public CancellationToken Ct => ct;
    public Track? Cur { get; private set; } = current is { Length: > 0 } ? u.Find(current) : null;
    /// <summary>The player picks the first song itself (a shuffle): which song "this" is cannot be known yet.</summary>
    public bool Unsure { get; private set; }
    public List<Track> UpNext { get; private set; } = (scene?.UpNext ?? []).Select(u.Find).OfType<Track>().ToList();
    public List<(string Tool, DjToolResult Result)> Done { get; } = [];
    /// <summary>A song was looked for outside the library: once a request, however many songs it names.</summary>
    public bool Fetched { get; set; }
    public bool Asked { get; private set; }
    /// <summary>More was asked than one answer carries out; said once.</summary>
    public bool Full { get; set; }

    /// <summary>The playlists this request made or added to, with what is in them now: the player has them, the library not yet.</summary>
    public Dictionary<string, List<string>> Lists { get; } = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, Track> named = new(StringComparer.OrdinalIgnoreCase);
    readonly HashSet<DjToolResult> handled = new(ReferenceEqualityComparer.Instance);
    /// <summary>A song as a look-up names it; given back to a tool it is that very song.</summary>
    public static string NameOf(Track t) => $"{DjData.Of(Phonetic.CleanTitle(t.Title).Trim())} by {DjData.Of(t.Artist)}";
    public Track? Named(string? what) => what is null ? null : named.GetValueOrDefault(what);
    /// <summary>This failure was dealt with by what came after it, so it is not said.</summary>
    public void Handle(DjToolResult r) => handled.Add(r);

    public void Add(string tool, DjToolResult r)
    {
        Done.Add((tool, r));
        foreach (var t in r.Found ?? []) named.TryAdd(NameOf(t), t);
        if (!r.Ok || r.Answer is not { } a) return;
        if (a.Wait is not null) Fetched = true;
        foreach (var s in a.AllSteps)
            switch (s.Do)
            {
                case DjAskDo.Ask: Asked = true; break;
                case DjAskDo.CreatePlaylist when s.Playlist is { } made: Lists[made] = [.. s.Paths ?? []]; break;
                case DjAskDo.AddToPlaylist when s.Playlist is { } to:
                    if (!Lists.TryGetValue(to, out var had)) Lists[to] = had = u.Playlists.FirstOrDefault(p => p.Name.Equals(to, StringComparison.OrdinalIgnoreCase))?.Entries.Select(e => e.Path).ToList() ?? [];
                    had.AddRange((s.Paths ?? []).Except(had).ToList()); break;
                case DjAskDo.Play when s.Paths is { Count: > 0 } ps:
                    Unsure = s.Shuffle && ps.Count > 1; Cur = Unsure ? null : u.Find(ps[0]); UpNext = ps.Skip(Unsure ? 0 : 1).Take(DjScene.Most).Select(u.Find).OfType<Track>().ToList(); break;
                case DjAskDo.UpNext when s.Paths is { } ns: var more = ns.Select(u.Find).OfType<Track>().ToList(); UpNext = s.Replace ? more : [.. more, .. UpNext]; break;
                case DjAskDo.Next: Cur = UpNext.FirstOrDefault(); if (UpNext.Count > 0) UpNext.RemoveAt(0); break;
                case DjAskDo.Control when s.Title == "clearqueue": UpNext = []; break;
                case DjAskDo.Control when s.Title == DjQueueWords.Remove: if (UpNext.FindIndex(t => t.Path == s.Playlist) is >= 0 and var i) UpNext.RemoveAt(i); break;
                case DjAskDo.Control when s.Title == DjQueueWords.Move && DjQueueWords.ReadMove(s.Playlist ?? "") is { } mv && UpNext.FindIndex(t => t.Path == mv.Path) is >= 0 and var at:
                    var song = UpNext[at]; UpNext.RemoveAt(at);
                    UpNext.Insert(mv.Place switch { "top" => 0, "up" => Math.Max(0, at - 1), "down" => Math.Min(UpNext.Count, at + 1), _ => UpNext.Count }, song); break;
            }
    }

    /// <summary>All that was done as one answer: the steps in the order asked, a question last, and only the tools' own words. Null when nothing was done or said.</summary>
    public DjAskAnswer? Answer()
    {
        var parts = Done.Where(d => d.Result.Answer is not null || d.Result.Said.Length > 0).ToList();
        if (parts.Any(d => !d.Result.Look && !handled.Contains(d.Result))) parts.RemoveAll(d => d.Result.Look || handled.Contains(d.Result));
        if (parts.Count == 0) return null;
        bool Asks((string, DjToolResult Result) d) => d.Result.Answer?.AllSteps.Any(s => s.Do == DjAskDo.Ask) == true;
        var all = parts.Where(d => !Asks(d)).Concat(parts.Where(Asks)).Select(d => d.Result.Answer ?? DjAskAnswer.Said(d.Result.Said)).ToList();
        if (all.Count == 1) return all[0];
        var lead = all.FirstOrDefault(a => a.Do is not (DjAskDo.None or DjAskDo.Control)) ?? all.FirstOrDefault(a => a.AllSteps.Count > 0) ?? all[0];
        return lead with
        {
            Say = string.Join(" ", all.Select(a => a.Say).Where(s => s.Length > 0).Distinct()), Steps = [.. all.SelectMany(a => a.AllSteps)],
            Wait = all.Select(a => a.Wait).FirstOrDefault(w => w is not null), Intent = all.Any(a => a.Intent == "Clarify") ? "Clarify" : lead.Intent,
        };
    }
}

// The app's features as tools (4q8): one place, each a name, a short description and typed arguments, carried out by the code that did it already.
public sealed partial class DjAskEngine
{
    /// <summary>Set while a tool works: what it calls never asks the text model again.</summary>
    static readonly AsyncLocal<bool> tooling = new();

    static DjToolArg Txt(string name, string about, bool needed = false) => new(name, DjArgKind.Text, about, needed);
    static DjToolArg Num(string name, string about, double min, double max, bool needed = false) => new(name, DjArgKind.Number, about, needed, null, min, max);
    static DjToolArg One(string name, string about, bool needed, params string[] of) => new(name, DjArgKind.Choice, about, needed, of);
    static DjToolArg Yes(string name, string about, bool needed = false) => new(name, DjArgKind.YesNo, about, needed);

    static readonly string[] MusicKinds = ["song", "artist", "album", "playlist", "mood", "best_of", "liked", "loved", "most_played", "unheard", "library", "situation"];
    public static readonly string[] Pages = ["home", "library", "playlists", "albums", "artists", "songs", "genres", "devices", "downloads", "recent", "liked", "radio", "stations", "settings", "dj", "jam",
        "search", "charts", "account", "import", "headphones", "lyrics", "visualisers", "queue", "info", "player", "eq", "artist", "album", "genre", "share", "remix", "mini", "car", "playlist"];

    public static readonly IReadOnlyList<DjTool> Tools =
    [
        new("play", "Play music. kind: song, artist, album, playlist (theirs), mood (a genre, decade or feeling), best_of (their favourites of an artist, genre or decade), liked, loved, most_played, unheard, library, situation (car, night, morning, workout, chill)",
            [Txt("what", "name or words; 'this' is the song playing"), Txt("by", "the artist, when a song or album is named"), One("kind", "", false, MusicKinds), One("when", "now, or next in the queue, or last in it", false, "now", "next", "last"),
             Yes("shuffle", "only when they ask"), Num("count", "how many songs, when said", 1, 100), Txt("first", "a song to start a playlist with"), Txt("except", "a song to leave out")], (e, r, a) => e.PlayToolAsync(r, a)),
        new("more", "Change what comes next: like_this (how: slower or faster), different, other_version of this song (how: live, original, remix, acoustic, or the artist), anything_but (how: the artist or genre they do not want)",
            [One("kind", "", true, "like_this", "different", "other_version", "anything_but"), Txt("how", "")], (e, r, a) => e.MoreToolAsync(r, a)),
        new("playback", "Pause, go on, skip, go back, shuffle, repeat",
            [One("do", "", true, "pause", "resume", "next", "previous", "restart", "shuffle_on", "shuffle_off", "shuffle_again", "repeat_all", "repeat_one", "repeat_off"), Num("times", "songs to skip", 1, 10)], (e, r, a) => e.PlaybackTool(r, a)),
        new("volume", "Louder, quieter, mute, or to a level", [One("change", "", false, "up", "down", "mute", "unmute"), Num("to", "0 to 100", 0, 100)], (e, r, a) => e.VolumeTool(r, a)),
        new("sound", "The equaliser and the speed. preset, or band with way, or speed (1 is normal), or fade",
            [One("preset", "", false, "flat", "rock", "pop", "jazz", "classic", "vocal", "bass"), One("band", "", false, "bass", "mids", "treble"), One("way", "", false, "more", "less"), Num("speed", "", 0.5, 3), Num("fade", "seconds songs blend into each other, 0 is off", 0, 12)], (e, r, a) => e.SoundTool(r, a)),
        new("jump", "Move within the song: to a second, by seconds (minus is back), or to words of its lyrics", [Num("to", "seconds from the start", 0, 86400), Num("by", "seconds", -3600, 3600), Txt("words", "words that are sung")], (e, r, a) => e.JumpToolAsync(r, a)),
        new("queue_next", "Say what comes next", [], (e, r, a) => Done(e.Controlled(r.U, new("whatsnext", "", "")))),
        new("queue_list", "Say what is coming up, how many songs and how long it lasts; has: is this song or artist coming up?", [Txt("has", "")], (e, r, a) => Done(QueueList(r, a.Text("has")))),
        new("queue_jump", "Go straight to a song that is coming up", [Txt("what", "the song or artist", true)], (e, r, a) => Done(QueueJump(r, a.Text("what")!)), Hands: true),
        new("queue_clear", "Empty the queue; this song plays on", [], (e, r, a) => Done(e.Controlled(r.U, new("clearqueue", "", "The queue is clear. This song plays on.")))),
        new("queue_remove", "Take a song, or an artist's songs, out of the queue", [Txt("what", "the song or artist coming up", true)], (e, r, a) => e.QueueRemoveTool(r, a), Hands: true),
        new("queue_move", "Move a song that is coming up", [Txt("what", "the song", true), One("place", "", true, DjQueueWords.Places)], (e, r, a) => e.QueueMoveTool(r, a), Hands: true),
        new("playlist_add", "Add a song (or with kind, many) to a playlist; a new name makes the playlist", [Txt("what", "the song, 'this', or 'queue'"), One("kind", "only for many songs", false, MusicKinds), Txt("playlist", "its name; leave out when not said"),
            One("then", "also play it", false, "now", "next", "shuffle")], (e, r, a) => e.PlaylistAddToolAsync(r, a)),
        new("playlist_remove", "Take a song out of a playlist (asks first)", [Txt("what", "the song, or 'this'"), Txt("playlist", "")], (e, r, a) => Done(e.RemoveFrom(r.U, new(AskIntent.RemoveFromPlaylist, IsThis(a.Text("what")) ? null : a.Text("what"), Playlist: a.Text("playlist")), r.Cur)), Asks: true),
        new("playlist_make", "Make a playlist. of: what goes in it, like for play; 'queue' for what is playing and coming up", [Txt("name", ""), Txt("of", ""), One("kind", "", false, MusicKinds), Num("count", "", 1, 200), Yes("play", "also play it")], (e, r, a) => e.PlaylistMakeToolAsync(r, a)),
        new("playlist_info", "Say what is in a playlist, or which playlists a song is in", [Txt("playlist", "its name, or * to name them all"), Txt("song", "the song, or 'this'")], (e, r, a) => Done(e.PlaylistInfo(r, a))),
        new("playlist_rename", "Rename a playlist", [Txt("playlist", "", true), Txt("name", "the new name", true)], (e, r, a) => e.PlaylistRenameTool(r, a)),
        new("playlist_delete", "Delete a playlist (asks first)", [Txt("playlist", "", true)], (e, r, a) => Done(e.DeleteList(r.U, a.Text("playlist")!)), Asks: true),
        new("station", "Tune in to a station: live (one of FLACie's own), mix (endless radio about an artist, game or style), dab (a real broadcaster)", [Txt("name", "", true), One("kind", "", false, "live", "mix", "dab")], (e, r, a) => e.StationToolAsync(r, a)),
        new("station_make", "Put a live station of their songs on air", [Txt("of", "which songs", true), Txt("name", "")], (e, r, a) => e.StationMakeToolAsync(r, a)),
        new("station_remove", "Take their live station down (asks first)", [Txt("name", "", true)], (e, r, a) => e.StationRemoveTool(r, a), Asks: true),
        new("station_save", "Save the DAB station playing", [], (e, r, a) => Done(e.Controlled(r.U, new("savestation", "", "")))),
        new("open", "Show a page or a part of the player", [One("page", "", true, Pages), Txt("name", "of the playlist, artist, album or genre; for page search the words")], (e, r, a) => e.OpenTool(r, a)),
        new("like", "Put a song in their liked songs, or take it out", [Txt("what", "the song; leave out for this one"), Yes("on", "no takes it out")], (e, r, a) => e.LikeTool(r, a)),
        new("rate", "Give this song stars", [Num("stars", "", 0, 5, true)], (e, r, a) => r.Cur is null ? Done(Nothing(r)) : Done(e.Controlled(r.U, new("rate", Whole(a.Number("stars")!.Value), a.Number("stars") is 0 ? "Its stars are gone." : a.Number("stars") is 1 ? "One star." : $"{Whole(a.Number("stars")!.Value)} stars.")))),
        new("dislike", "They do not like this song: play it less and move on", [], (e, r, a) => e.DislikeToolAsync(r)),
        new("never_pick", "Never choose this song for them again, or with on=no allow it again", [Txt("what", "leave out for this one"), Yes("on", "")], (e, r, a) => Done(e.NeverAgain(r, a))),
        new("song_get", "Fetch a song into their library without playing it", [Txt("what", "", true), Txt("by", "the artist")], (e, r, a) => e.GetToolAsync(r, a)),
        new("device", "Play on another device, or bring the music here", [Txt("name", "the device, or 'here'", true)], (e, r, a) => a.Text("name")!.Length is < 2 or > 40 ? Done(DjToolResult.No("I don't know that device.")) : Done(e.Controlled(r.U, new("device", a.Text("name")!.ToLowerInvariant(), "")))),
        new("jam", "Start or leave a Jam (listening together)", [One("do", "", true, "start", "leave")], (e, r, a) => Done(e.Controlled(r.U, a.Text("do") == "start" ? new("jam", "start", "Starting a Jam.") : new("jam", "leave", "You’ve left the Jam.")))),
        new("invite", "Invite people on this server to the Jam or station (asks first)", [Txt("who", "", true)], (e, r, a) => Done(e.Invited(r.U, a.Text("who")!.ToLowerInvariant(), askFirst: true)), Asks: true),
        new("sleep", "The sleep timer: in minutes, or at the end of the song or album, or off", [Num("minutes", "", 1, 1440), One("at", "", false, "end_of_song", "end_of_album", "off")], (e, r, a) => e.SleepTool(r, a)),
        new("setting", "Turn a setting on or off: dj (your talking), captions, autoplay, even_volume, private_session, no_shuffle, spread_artists (never the same artist twice running), liked_first (when shuffling)",
            [One("what", "", true, "dj", "captions", "autoplay", "even_volume", "private_session", "no_shuffle", "spread_artists", "liked_first"), Yes("on", "", true)], (e, r, a) => e.SettingToolAsync(r, a)),
        new("offline", "Keep this song or a playlist on the phone", [Txt("what", "'this' or a playlist", true)], (e, r, a) => Done(e.Controlled(r.U, new("offline", IsThis(a.Text("what")) ? "song" : a.Text("what")!, "")))),
        new("song_facts", "Answer a question about a song from its tags: name, artist, album, year, length, genre, why (you picked it); before: the song that was on before this one",
            [One("about", "", true, "name", "artist", "album", "year", "length", "genre", "why", "before"), Txt("song", "leave out for this one")], (e, r, a) => e.FactTool(r, a)),
        new("my_music", "Answer about their collection: how_many songs (of an artist), have (is it in their library), songs (which ones by an artist), most_played (what: song, artist or album; time: today, this week, this month, this year)",
            [One("about", "", true, "how_many", "have", "songs", "most_played"), Txt("of", "the artist or song"), One("what", "", false, "song", "artist", "album"), One("time", "", false, "today", "this_week", "last_week", "this_month", "last_month", "this_year")], (e, r, a) => e.MyMusicToolAsync(r, a)),
        new("find", "Look for songs when you are not sure what is there; you get a list and are asked again", [Txt("query", "", true), One("where", "", false, "library", "online")], (e, r, a) => e.FindToolAsync(r, a), Looks: true),
        new("undo", "Put back the last thing you did", [], (e, r, a) => Done(e.TakeBack(r.U, true)!), Hands: true),
        new("forget", "Forget something in TURNED DOWN (they want it again), or with nothing named all that was said", [Txt("what", "")], (e, r, a) => Done(e.Forget(r, a.Text("what")))),
        new("cannot", "Say which part of the request no tool here can do", [Txt("part", "in a few words", true)], (e, r, a) => Done(DjToolResult.No($"I can't do this part: {DjData.Of(a.Text("part"))}."))),
    ];
    static readonly Dictionary<string, DjTool> toolByName = Tools.ToDictionary(t => t.Name, StringComparer.Ordinal);

    /// <summary>The tools this listener's player can be given.</summary>
    public static IEnumerable<DjTool> ToolsFor(DjScene scene) => Tools.Where(t => scene.Hands || !t.Hands);

    /// <summary>Carries one tool out for the listener of [r]. A name that is not a tool, wrong arguments or a failure do nothing and say so in the result.</summary>
    public async Task<DjToolResult> UseAsync(DjToolRun r, string name, IReadOnlyDictionary<string, object?> args)
    {
        DjToolResult done;
        if (r.Done.Count >= DjToolRun.MostTools)
        {
            done = DjToolResult.No(r.Full ? "" : "That was a lot at once, so ask me again for the rest.");
            if (!r.Full) { r.Full = true; r.Add(name, done); }
            return done;
        }
        if (!toolByName.TryGetValue(name, out var tool) || tool.Hands && !r.Scene.Hands) done = DjToolResult.Mistake("there is no such tool");
        else if (tool.Asks && r.Asked) done = DjToolResult.No("One thing at a time: ask me for the other after this.");
        else if (DjArgs.Read(tool, args) is var (a, wrong) && a is null) done = DjToolResult.Mistake(wrong ?? "wrong arguments");
        else
        {
            tooling.Value = true; if (r.Fetched) gathering.Value = true;
            try { done = await tool.Do(this, r, a!); if (tool.Looks) done = done with { Look = true }; }
            catch (OperationCanceledException) when (r.Ct.IsCancellationRequested) { throw; }
            catch (Exception) { done = DjToolResult.No("Sorry, that didn't work."); }
        }
        r.Add(name, done);
        return done;
    }

    static Task<DjToolResult> Done(DjToolResult r) => Task.FromResult(r);
    static Task<DjToolResult> Done(DjAskAnswer a) => Task.FromResult(Result(a));
    /// <summary>An answer with no steps, nothing on its way and no fact in it did nothing: its words are the reason.</summary>
    static DjToolResult Result(DjAskAnswer a) => new(a.AllSteps.Count > 0 || a.Wait is not null || a.Intent == "Answer", a.Say, a);
    static string Whole(double n) => ((int)Math.Round(n)).ToString(CultureInfo.InvariantCulture);
    static bool IsThis(string? s) => s is null || Regex.IsMatch(s.Trim(), @"^(?:this|it|that|current|(?:this|the|that|current) (?:song|one|track)(?: playing)?|now playing|playing now)$", RegexOptions.IgnoreCase);
    static DjToolResult Nothing(DjToolRun r) => DjToolResult.No(r.Unsure ? "Ask me again once it's playing." : "Nothing's playing right now.");
    Track? SongOf(DjToolRun r, string? what) => IsThis(what) ? r.Cur : r.Named(what) ?? r.UpNext.FirstOrDefault(t => Matching.NormTitle(t.Title) == Matching.NormTitle(what!)) ?? SaidTitle(r.U, what!).FirstOrDefault() ?? SongFor(r.U, what!);

    /// <summary>The songs some words mean, as the answer that would play them.</summary>
    async Task<DjAskAnswer> MusicAsync(DjToolRun r, string? kind, string? what, string? by)
    {
        var u = r.U; var w = (what ?? "").Trim(); var cur = r.Cur;
        if (kind is null or "song" && (r.Named(w) ?? (by is null ? null : r.Named($"{w} by {by}"))) is { } found) return new(DjAskDo.Play, $"Here's {T(found.Title)}, by {found.Artist}.", [found.Path], T(found.Title));
        if (kind is null && w.Length == 0 && by is null) return AnythingGood(u, "", cur, r.Recent);
        if (Regex.IsMatch(w, "^(?:this|the|that|its) album$", RegexOptions.IgnoreCase) || kind == "album" && (w.Length == 0 && by is null || IsThis(w.Length == 0 ? null : w) && by is null))
        {
            if (cur is null) return DjAskAnswer.Said(Nothing(r).Said);
            var of = u.Songs.Where(t => Playable(t) && t.AlbumKey == cur.AlbumKey).OrderBy(t => t.Disc).ThenBy(t => t.TrackNo).Select(t => t.Path).ToList();
            return new(DjAskDo.Play, $"Here's {cur.Album}.", of, cur.Album);
        }
        if (kind == "artist" && w.Length == 0) w = by ?? cur?.Artist ?? "";
        if (kind == "artist" && Regex.IsMatch(w, "^(?:this|the|that) (?:artist|band|singer)$|^(?:them|him|her|this|it)$", RegexOptions.IgnoreCase)) w = Contexts.For(u.Account).Subject(now()) ?? cur?.Artist ?? "";
        if (kind is null or "song" && w.Length > 0 && IsThis(w) && by is null) return cur is null ? DjAskAnswer.Said(Nothing(r).Said) : new(DjAskDo.Play, $"{T(cur.Title)}, by {cur.Artist}.", [cur.Path], T(cur.Title));
        if (w.Length == 0 && by is not null) { w = by; by = null; kind ??= "artist"; }
        if (w.Length == 0 && kind is "song" or "artist" or "album" or "playlist" or "mood" or "best_of") return AnythingGood(u, "", cur, r.Recent);
        var full = by is { Length: > 0 } && kind is null or "song" or "album" && by is not null && !w.Contains(by, StringComparison.OrdinalIgnoreCase) ? $"{w} by {by}" : w;
        switch (kind)
        {
            case "liked": return await RunAsync(u, new(AskIntent.Favourites), cur, r.Recent, r.Ct);
            case "loved": return await RunAsync(u, new(AskIntent.Loved), cur, r.Recent, r.Ct);
            case "most_played": return await RunAsync(u, new(AskIntent.MostPlayed), cur, r.Recent, r.Ct, r.Text);
            case "unheard": return await RunAsync(u, new(AskIntent.Unheard), cur, r.Recent, r.Ct);
            case "library": return await RunAsync(u, new(AskIntent.ShuffleLibrary), cur, r.Recent, r.Ct);
            case "playlist" when r.Lists.TryGetValue(w, out var fresh) && fresh.Count > 0: return new(DjAskDo.Play, $"Here's {Capital(w)}.", [.. fresh], r.Lists.Keys.First(n => n.Equals(w, StringComparison.OrdinalIgnoreCase)));
            case "playlist": return Playlist(u, w);
            case "best_of": return await FavouritesOfAsync(u, w, r.Ct);
            case "mood": return Mood(u, w, cur, r.Recent);
            case "situation": var sit = SituationTaste.Known.FirstOrDefault(k => w.Contains(k, StringComparison.OrdinalIgnoreCase)) ?? "none"; return Situation(u, new(AskIntent.Situation, sit, sit == "none" ? PhraseKeys.Of(w) : null), w, cur, r.Recent);
            case "artist" when ArtistCalled(u, w) is { } name:
                var theirs = u.Songs.Where(t => Playable(t) && Key(Matching.PrimaryArtist(t.Artist)) == Key(Matching.PrimaryArtist(name))).Select(t => t.Path).Take(300).ToList();
                if (theirs.Count > 0) return new(DjAskDo.Play, $"Here's some {name}.", theirs, name, Shuffle: true);
                break;
            case "album" when u.Songs.Where(t => Playable(t) && Key(t.Album) == Key(w) && ArtistFits(by, t)).ToList() is { Count: > 0 } al:
                var key = al.GroupBy(t => t.AlbumKey).OrderByDescending(g => g.Count()).First();
                return new(DjAskDo.Play, $"Here's {key.First().Album}.", key.OrderBy(t => t.Disc).ThenBy(t => t.TrackNo).Select(t => t.Path).ToList(), key.First().Album);
        }
        // no kind said: the same reading "play ..." has always had
        if (kind is null && DjAskRules.Parse("play " + full) is { Intent: AskIntent.Mood or AskIntent.Situation or AskIntent.Favourites or AskIntent.Loved or AskIntent.MostPlayed or AskIntent.Unheard or AskIntent.Playlist or AskIntent.ShuffleLibrary or AskIntent.FavouritesOf } read)
            return await RunAsync(u, read, cur, r.Recent, r.Ct, full);
        if (kind is null) return await RunAsync(u, new(AskIntent.Play, full), cur, r.Recent, r.Ct, "play " + full);
        return await PlayAsync(u, full, cur, r.Recent, r.Ct);
    }

    async Task<DjToolResult> PlayToolAsync(DjToolRun r, DjArgs a)
    {
        var kind = a.Text("kind"); var what = a.Text("what"); var when = a.Text("when") ?? "now"; var shuffle = a.Yes("shuffle") == true;
        DjAskAnswer got;
        if (kind == "playlist" && a.Text("first") is { } first && what is not null)
            got = Regex.IsMatch(first, @"^(?:my )?(?:liked|favou?rites?|favs?|faves?)(?: songs| ones)?$", RegexOptions.IgnoreCase) ? FavsFirst(r.U, what, shuffle ? "shuffle" : "") : PlayFrom(r.U, first, what, shuffle ? "shuffle" : "");
        else
        {
            got = await MusicAsync(r, kind, what, a.Text("by"));
            if (shuffle && got.Do == DjAskDo.Play && got.Paths is { Count: > 1 } ps) got = got with { Shuffle = true, Paths = ps.OrderBy(_ => Random.Shared.Next()).ToList() };
        }
        // what kind of request it was, under the same names with and without the tools
        var meant = (kind switch { "mood" => AskIntent.Mood, "situation" => AskIntent.Situation, "liked" => AskIntent.Favourites, "loved" => AskIntent.Loved, "most_played" => AskIntent.MostPlayed, "unheard" => AskIntent.Unheard, "library" => AskIntent.ShuffleLibrary, "playlist" => AskIntent.Playlist, "best_of" => AskIntent.FavouritesOf, null when what is not null => DjAskRules.Parse("play " + what)?.Intent ?? AskIntent.Play, _ => AskIntent.Play }).ToString();
        if (got.Do != DjAskDo.Play || got.Paths is not { Count: > 0 }) return Result(got with { Intent = got.Intent ?? meant });
        got = Ruled(r.U, ShuffleBook.For(r.U.Account), got, shuffle) with { Intent = meant };
        if (a.Text("except") is { } without && got.Paths!.Where(p => r.U.Find(p) is not { } t || Key(DjPick.Plain(t.Title)) != Key(without)).ToList() is { Count: > 0 } kept) got = got with { Paths = kept };
        if (a.Number("count") is { } n) got = got with { Paths = (got.Shuffle ? got.Paths!.OrderBy(_ => Random.Shared.Next()) : got.Paths!.AsEnumerable()).Take((int)n).ToList() };
        if (when == "now" || r.Cur is null && !r.Unsure) { NoteList(r.U, got); return Result(got); }
        var few = (got.Shuffle ? got.Paths!.OrderBy(_ => Random.Shared.Next()) : got.Paths!.AsEnumerable()).Take(25).ToList(); var one = r.U.Find(few[0]);
        var last = when == "last" && r.Scene.Hands && few.Count <= 25;
        var place = last ? "at the end of the queue" : "next";
        List<DjAskStep> steps = [new(DjAskDo.UpNext, few, got.Title)];
        if (last) steps.AddRange(few.Select(p => new DjAskStep(DjAskDo.Control, [p], DjQueueWords.Move, Playlist: "last " + p)));
        return Result(new(DjAskDo.UpNext, few.Count == 1 && one is not null ? $"{T(one.Title)} by {one.Artist} is {place}." : $"{few.Count} songs are {place}: {got.Title}.", few, got.Title, Intent: "Control") { Steps = steps });
    }

    async Task<DjToolResult> MoreToolAsync(DjToolRun r, DjArgs a)
    {
        var how = a.Text("how");
        if (r.Cur is null && a.Text("kind") != "anything_but") return Nothing(r);
        switch (a.Text("kind"))
        {
            case "like_this": return Result(await RunAsync(r.U, new(AskIntent.MoreLike, how), r.Cur, r.Recent, r.Ct));
            case "different":
                Contexts.For(r.U.Account).TurnedDown($"{T(r.Cur!.Title)} by {r.Cur.Artist}", now());
                // nor anything they said no to a moment ago: "not in the mood for jazz", then "something else"
                var no0 = Contexts.For(r.U.Account).Unwanted(now()).Select(Key).ToHashSet();
                bool Fine(string path) => r.U.Find(path) is not { } t || !no0.Contains(Key(t.Genre)) && !no0.Contains(Key(Matching.PrimaryArtist(t.Artist)));
                var other = await RunAsync(r.U, new(AskIntent.LessLike), r.Cur, r.Recent, r.Ct);
                return Result(other.Paths?.Where(Fine).ToList() is { Count: > 0 } left ? other with { Paths = left } : other);
            case "other_version": return Result(await RunAsync(r.U, new(AskIntent.OtherOne, how?.ToLowerInvariant()), r.Cur, r.Recent, r.Ct));
            default:
                if (how is null) return DjToolResult.No("Who or what shall I leave out?");
                var no = DjAskRules.Normalise(how);
                if (AllBut(r.U, no, r.Cur, r.Recent) is not { } others) return DjToolResult.No($"I can't find {how} in your library.");
                Contexts.For(r.U.Account).TurnedDown(how, now());
                return Result(others);
        }
    }

    Task<DjToolResult> PlaybackTool(DjToolRun r, DjArgs a)
    {
        DjAskAnswer S(string say, params DjAskStep[] steps) => new(steps[0].Do, say, Title: steps[0].Title, Shuffle: steps[0].Shuffle, Replace: steps[0].Replace, Intent: "Control") { Steps = steps };
        return Done(a.Text("do") switch
        {
            "pause" => S("", new DjAskStep(DjAskDo.Pause)), "resume" => S("", new DjAskStep(DjAskDo.Resume)),
            "next" => S("", Enumerable.Repeat(new DjAskStep(DjAskDo.Next), (int)(a.Number("times") ?? 1)).ToArray()),
            "previous" => Controlled(r.U, new("previous", "", "")), "restart" => Controlled(r.U, new("seek", "0", "")),
            "shuffle_on" => S("Shuffle's on.", new DjAskStep(DjAskDo.Shuffle, Shuffle: true)), "shuffle_off" => S("Shuffle's off.", new DjAskStep(DjAskDo.Shuffle)),
            "shuffle_again" => S("Shuffled what's coming up.", new DjAskStep(DjAskDo.Reshuffle)),
            "repeat_one" => S("This one's on repeat.", new DjAskStep(DjAskDo.Repeat, Title: "one")), "repeat_off" => S("Repeat's off.", new DjAskStep(DjAskDo.Repeat, Title: "off")),
            _ => S("On repeat.", new DjAskStep(DjAskDo.Repeat, Title: "all")),
        });
    }

    Task<DjToolResult> VolumeTool(DjToolRun r, DjArgs a) => a.Number("to") is { } to ? Done(Controlled(r.U, new("volume", Whole(to), $"Volume {Whole(to)}."))) : a.Text("change") switch
    {
        "up" => Done(new DjAskAnswer(DjAskDo.VolumeUp, "")), "down" => Done(new DjAskAnswer(DjAskDo.VolumeDown, "")),
        "mute" => Done(Controlled(r.U, new("volume", "0", ""))), "unmute" => Done(Controlled(r.U, new("volume", "back", "The sound is back."))),
        _ => Done(DjToolResult.No("How loud?")),
    };

    Task<DjToolResult> SoundTool(DjToolRun r, DjArgs a)
    {
        if (a.Text("preset") is { } p) return Done(Controlled(r.U, new("eq", p.ToUpperInvariant(), p == "flat" ? "The equaliser is flat." : $"The equaliser is on {p}.")));
        if (a.Text("band") is { } b) { var less = a.Text("way") == "less"; return Done(Controlled(r.U, new("eq", b + (less ? "-" : "+"), $"{(less ? "Less" : "More")} {(b == "mids" ? "voices" : b)}."))); }
        if (a.Number("fade") is { } f)
        {
            if (!r.Scene.Hands) return Done(DjToolResult.No("I can't change the fade from here. It's in Settings."));
            var secs = FadeBetween.Choices.MinBy(c => Math.Abs(c - f));
            return Done(Controlled(r.U, new("fade", Whole(secs), secs == 0 ? "Songs don't fade into each other any more." : $"Songs fade into each other over {secs} seconds.")));
        }
        if (a.Number("speed") is { } v) return Done(Controlled(r.U, new("speed", v.ToString("0.##", CultureInfo.InvariantCulture), v == 1 ? "Back to normal speed." : $"Playing at {v.ToString("0.##", CultureInfo.InvariantCulture)} times the speed.")));
        return Done(DjToolResult.No("What should I change about the sound?"));
    }

    async Task<DjToolResult> JumpToolAsync(DjToolRun r, DjArgs a)
    {
        if (r.Cur is not { } cur) return Nothing(r);
        if (a.Text("words") is { } words)
        {
            Lyrics? l = null;
            try { l = await r.U.LyricsAsync(cur, r.Ct).WaitAsync(Left(), r.Ct); } catch (Exception) when (!r.Ct.IsCancellationRequested) { }
            if (l is not { Synced: true }) return DjToolResult.No($"I haven't got timed lyrics for {T(cur.Title)}.");
            static HashSet<string> W(string s) => Regex.Split(s.ToLowerInvariant().Replace("’", "'").Replace("'", ""), @"[^\p{L}\p{N}]+").Where(x => x.Length > 0).ToHashSet();
            var said = W(words);
            var best = l.Lines.Select(x => (x, hit: said.Count == 0 ? 0 : W(x.Text) is var line ? said.Count(line.Contains) / (double)said.Count : 0)).OrderByDescending(x => x.hit).FirstOrDefault();
            if (best.hit < 0.6) return DjToolResult.No("I can't find those words in this song.");
            return Result(Controlled(r.U, new("seek", (best.x.TimeMs / 1000).ToString(CultureInfo.InvariantCulture), "Here's that bit.")));
        }
        if (a.Number("to") is { } to) { var s = (int)to; return Result(Controlled(r.U, new("seek", Whole(to), $"From {s / 60}:{s % 60:00}."))); }
        if (a.Number("by") is { } by && by != 0) return Result(Controlled(r.U, new("skip", Whole(by), by < 0 ? $"Back {Whole(-by)} seconds." : $"On {Whole(by)} seconds.")));
        return DjToolResult.No("Where in the song?");
    }

    /// <summary>The songs coming up that some words mean: by title, else all by that artist.</summary>
    static List<Track> Coming(DjToolRun r, string what)
    {
        var k = Key(Regex.Replace(what, @"\s+(?:songs?|ones?|tracks?)$", "", RegexOptions.IgnoreCase));
        if (k.Length == 0) return [];
        if (Regex.IsMatch(k, @"^(?:next|next one|next song)$")) return r.UpNext.Take(1).ToList();
        if (Regex.IsMatch(k, @"^(?:last|last one|last song)$")) return r.UpNext.TakeLast(1).ToList();
        var by = k.LastIndexOf(" by ", StringComparison.Ordinal);
        if (by > 0) return r.UpNext.Where(t => Key(DjPick.Plain(t.Title)) == k[..by] && ArtistFits(k[(by + 4)..], t)).ToList();
        if (r.UpNext.Where(t => Key(DjPick.Plain(t.Title)) == k || Key(t.Title) == k).ToList() is { Count: > 0 } exact) return exact;
        if (r.UpNext.Where(t => Key(Matching.PrimaryArtist(t.Artist)) == k).ToList() is { Count: > 0 } theirs) return theirs;
        return k.Length < 4 ? [] : r.UpNext.Where(t => Key(t.Title).Contains(k, StringComparison.Ordinal)).Take(1).ToList();
    }

    Task<DjToolResult> QueueRemoveTool(DjToolRun r, DjArgs a)
    {
        var gone = Coming(r, a.Text("what")!).Take(50).ToList();
        if (gone.Count == 0) return Done(DjToolResult.No($"{Capital(a.Text("what")!)} isn't coming up."));
        return Done(new DjAskAnswer(DjAskDo.Control, gone.Count == 1 ? $"{T(gone[0].Title)} is out of the queue." : $"{gone.Count} songs are out of the queue.", Intent: "Control")
            { Steps = gone.Select(t => new DjAskStep(DjAskDo.Control, [t.Path], DjQueueWords.Remove, Playlist: t.Path)).ToList() });
    }

    Task<DjToolResult> QueueMoveTool(DjToolRun r, DjArgs a)
    {
        var songs = Coming(r, a.Text("what")!).Take(25).ToList(); var place = a.Text("place")!;
        if (songs.Count == 0) return Done(DjToolResult.No($"{Capital(a.Text("what")!)} isn't coming up."));
        if (place == "top") songs.Reverse();   // the first of them ends up on top
        var where = place switch { "top" => "next", "last" => "last", "up" => "one earlier", _ => "one later" };
        return Done(new DjAskAnswer(DjAskDo.Control, songs.Count == 1 ? $"{T(songs[0].Title)} is {where}." : $"{songs.Count} songs are {where}.", Intent: "Control")
            { Steps = songs.Select(t => new DjAskStep(DjAskDo.Control, [t.Path], DjQueueWords.Move, Playlist: place + " " + t.Path)).ToList() });
    }

    static string Lasting(IEnumerable<Track> songs) => songs.Sum(t => t.DurationMs) is var ms && ms >= 5_400_000 ? $"{Math.Round(ms / 3_600_000.0, 1).ToString("0.#", CultureInfo.InvariantCulture)} hours" : $"{Math.Max(1, (int)Math.Round(ms / 60_000.0))} minutes";
    static string Count(int n) => n == 1 ? "1 song" : $"{n} songs";
    static string Names(IReadOnlyList<Track> songs, int most = 5) => string.Join("; ", songs.Take(most).Select(t => $"{T(t.Title)} by {t.Artist}")) + (songs.Count > most ? $"; and {songs.Count - most} more" : "");

    static DjToolResult QueueList(DjToolRun r, string? has = null)
    {
        if (r.Unsure) return Nothing(r);
        if (has is not null && r.Scene.UpNext is not null)
            return Coming(r, has).FirstOrDefault() is not { } t ? DjToolResult.Fact($"No, {has} isn't coming up.")
                : DjToolResult.Fact($"Yes, {T(t.Title)} by {t.Artist} is {(r.UpNext.ToList().FindIndex(x => x.Path == t.Path) is > 0 and var i ? $"coming up, number {i + 1} in the queue" : "next")}.");
        if (r.UpNext.Count == 0) return r.Scene.UpNext is null ? DjToolResult.No("I can't see the queue from here.") : DjToolResult.Fact("Nothing's lined up after this.");
        return DjToolResult.Fact($"{(r.UpNext.Count >= DjScene.Most ? "More than " : "")}{Count(r.UpNext.Count)} coming up, about {Lasting(r.UpNext)}: {Names(r.UpNext)}.");
    }

    static DjToolResult QueueJump(DjToolRun r, string what)
    {
        if (Coming(r, what).FirstOrDefault() is not { } t) return DjToolResult.No($"{Capital(what)} isn't coming up.");
        List<DjAskStep> steps = r.UpNext[0].Path == t.Path ? [] : [new(DjAskDo.Control, [t.Path], DjQueueWords.Move, Playlist: "top " + t.Path)];
        return Result(new(DjAskDo.Next, $"Here's {T(t.Title)}, by {t.Artist}.", Intent: "Control") { Steps = [.. steps, new(DjAskDo.Next)] });
    }

    DjToolResult PlaylistInfo(DjToolRun r, DjArgs a)
    {
        if (a.Text("playlist") is "*")
            return DjToolResult.Fact(r.U.Playlists.Count == 0 ? "You have no playlists yet." : $"You have {r.U.Playlists.Count} {(r.U.Playlists.Count == 1 ? "playlist" : "playlists")}: {string.Join(", ", r.U.Playlists.Take(8).Select(p => p.Name))}{(r.U.Playlists.Count > 8 ? $" and {r.U.Playlists.Count - 8} more" : "")}.");
        if (a.Text("playlist") is { } name)
        {
            if (LoosePlaylist(r.U, name) is not { } pl) return DjToolResult.No($"I can't find a playlist called {name}.");
            var songs = pl.Entries.Select(x => r.U.Find(x.Path)).OfType<Track>().ToList();
            return DjToolResult.Fact(songs.Count == 0 ? $"{pl.Name} is empty." : $"{pl.Name} has {Count(pl.Entries.Count)}, about {Lasting(songs)}: {Names(songs)}.");
        }
        if (IsThis(a.Text("song")) && r.Cur is null) return Nothing(r);
        if (SongOf(r, a.Text("song")) is not { } t) return DjToolResult.No($"I can't find {a.Text("song")} in your library.");
        var key = Matching.MatchKey(t); var lists = r.U.Playlists.Where(p => p.Entries.Any(x => x.Path == t.Path || Matching.MatchKey(x.Title, x.Artist) == key)).Select(p => p.Name).ToList();
        return DjToolResult.Fact(lists.Count == 0 ? $"{T(t.Title)} isn't in any of your playlists." : $"{T(t.Title)} is in {string.Join(", ", lists.Take(6))}{(lists.Count > 6 ? $" and {lists.Count - 6} more" : "")}.");
    }

    DjToolResult NeverAgain(DjToolRun r, DjArgs a)
    {
        if (IsThis(a.Text("what")) && r.Cur is null) return Nothing(r);
        if (SongOf(r, a.Text("what")) is not { } t) return DjToolResult.No($"I can't find {a.Text("what")} in your library.");
        var u = r.U; var ctx = Contexts.For(u.Account); var name = $"{T(t.Title)} by {t.Artist}";
        // a heart after a "never" allows it again; one it did not have is taken away with it
        void Allow() { u.NoteListen(ListenKind.Heart, t); if (u.Favourites.All(f => f.Path != t.Path)) u.NoteListen(ListenKind.Unheart, t); ctx.Wanted(name); }
        if (a.Yes("on") == false) { Allow(); return DjToolResult.Fact($"{T(t.Title)} can be picked again."); }
        u.NoteListen(ListenKind.ThumbDown, t); ctx.TurnedDown(name, now());
        CanTakeBack(() => { Allow(); return $"{T(t.Title)} can be picked again."; });
        var say = $"{T(t.Title)} won't be picked for you again.";
        return t.Path == r.Cur?.Path ? Result(new(DjAskDo.Next, say, Intent: "Control")) : DjToolResult.Fact(say);
    }

    DjToolResult Forget(DjToolRun r, string? what)
    {
        var ctx = Contexts.For(r.U.Account);
        if (what is null) { ctx.Forget(); return DjToolResult.Fact("Okay, that's forgotten."); }
        var k = Key(what);
        var hit = ctx.Unwanted(now()).Where(x => k.Length > 2 && (Key(x).Contains(k, StringComparison.Ordinal) || k.Contains(Key(x), StringComparison.Ordinal))).ToList();
        foreach (var x in hit) ctx.Wanted(x);
        return hit.Count > 0 ? DjToolResult.Fact($"Okay, {what} is fine again.") : DjToolResult.No($"I wasn't keeping {what} away.");
    }

    async Task<DjToolResult> GetToolAsync(DjToolRun r, DjArgs a)
    {
        var what = a.Text("what")!; var by = a.Text("by"); var full = by is null ? what : $"{what} by {by}";
        if (r.U.Songs.FirstOrDefault(t => Playable(t) && Key(DjPick.Plain(t.Title)) == Key(what) && ArtistFits(by, t)) is { } have) return DjToolResult.Fact($"You have {T(have.Title)}, by {have.Artist}, already.");
        if (r.Fetched) return DjToolResult.No("One new song at a time: ask me for the other after this.");
        var (got, slow) = await SearchAsync(r.U, full, r.Ct);
        if (got is null) return DjToolResult.No(slow ? TooSlow : $"I can't find {full} anywhere.");
        r.Fetched = true;
        return DjToolResult.Fact(got.InLibrary ? $"You have {got.Title}, by {got.Artist}, already." : $"{got.Title}, by {got.Artist}, is on its way to your library.");
    }

    static List<string> Queued(DjToolRun r) => (r.Cur is null ? [] : new[] { r.Cur }).Concat(r.UpNext).Where(Playable).Select(t => t.Path).Distinct().ToList();
    static bool IsQueue(string? s) => s is not null && Regex.IsMatch(s, @"^(?:the |this |my )?(?:whole )?(?:queue|up next)$", RegexOptions.IgnoreCase);

    async Task<DjToolResult> PlaylistAddToolAsync(DjToolRun r, DjArgs a)
    {
        var what = a.Text("what"); var list = a.Text("playlist"); var then = a.Text("then");
        if (IsThis(what) && r.Cur is null) return Nothing(r);
        if (IsQueue(what) || a.Text("kind") is not (null or "song"))
        {
            if (list is null || DjAskRules.NoName(list)) return DjToolResult.No("Which playlist should I add them to?");
            var paths = IsQueue(what) ? Queued(r) : (await MusicAsync(r, a.Text("kind"), what, null)).Paths?.Take(200).ToList() ?? [];
            if (paths.Count == 0) return DjToolResult.No($"I couldn't find songs for {what ?? "that"}.");
            var name = PlaylistFor(r.U, list)?.Name ?? Capital(list);
            return Result(new(DjAskDo.None, $"Added {paths.Count} {(paths.Count == 1 ? "song" : "songs")} to {name}.", Intent: "AddToPlaylist") { Steps = [DjAskStep.AddTo(name, paths)] });
        }
        // a song named that was found or played a moment ago is that very one
        var parse = new AskParse(AskIntent.AddToPlaylist, IsThis(what) || r.Cur is { } c && Matching.NormTitle(c.Title) == Matching.NormTitle(what!) ? null : what, Playlist: list, AndPlay: then == "next", Then: then switch { "now" => "play", "shuffle" => "shuffle", _ => null });
        return Result(await AddToAsync(r.U, parse, r.Cur, r.Ct));
    }

    async Task<DjToolResult> PlaylistMakeToolAsync(DjToolRun r, DjArgs a)
    {
        var name = a.Text("name"); var of = a.Text("of"); var kind = a.Text("kind");
        if (name is not null && BareName(name)) name = null;
        if (of is null && kind is null && name is null) return Result(AskWhatGoesIn(r.U));
        List<string> songs; string? title = null;
        if (of is not null && Regex.IsMatch(of, "^(?:nothing|empty|none)$", RegexOptions.IgnoreCase)) songs = [];
        else if (IsQueue(of)) songs = Queued(r);
        else if (of is not null && IsThis(of)) { if (r.Cur is null) return Nothing(r); songs = [r.Cur.Path]; }
        else if (of is null && kind is null) return Result(await MakePlaylistAsync(r.U, name!, r.Cur, r.Recent, r.Ct, r.Text));
        else
        {
            gathering.Value = true;   // made of what is there: nothing is fetched for it
            var got = await MusicAsync(r, kind, of, null); songs = got.Paths?.Take((int)(a.Number("count") ?? 200)).ToList() ?? []; title = got.Title;
            if (songs.Count == 0) return DjToolResult.No($"I couldn't find songs for {of ?? kind}.");
        }
        var made = FreeName(r.U, name is not null ? Regex.IsMatch(name, @"\p{Lu}") ? name : string.Join(' ', name.Split(' ').Select(Capital)) : title ?? "New playlist");
        var play = a.Yes("play") == true && songs.Count > 0;
        var say = songs.Count == 0 ? $"{made} is ready, empty for now." : $"I've made {made} with {(songs.Count == 1 ? "1 song" : songs.Count + " songs")}{(play ? ", and it's playing" : "")}.";
        return Result(new(play ? DjAskDo.Play : DjAskDo.None, say, play ? songs : null, play ? made : null, Intent: "CreatePlaylist") { Steps = play ? [DjAskStep.Create(made, songs), new(DjAskDo.Play, songs, made)] : [DjAskStep.Create(made, songs)] });
    }

    Task<DjToolResult> PlaylistRenameTool(DjToolRun r, DjArgs a)
    {
        var name = a.Text("name")!;
        if (LoosePlaylist(r.U, a.Text("playlist")!) is not { } old) return Done(DjToolResult.No($"I can't find a playlist called {a.Text("playlist")}."));
        if (name.Length > 80) return Done(DjToolResult.No("That name is too long."));
        if (r.U.Playlists.Any(p => p.Id != old.Id && p.Name.Equals(name, StringComparison.OrdinalIgnoreCase))) return Done(DjToolResult.No($"You already have a playlist called {name}."));
        return Done(new DjAskAnswer(DjAskDo.None, $"Done, it's called {name} now.", Intent: "Rename") { Steps = [new(DjAskDo.RenamePlaylist, Title: name, Playlist: old.Name)] });
    }

    /// <summary>"Delete my gym playlist": asked first, done on a yes.</summary>
    DjAskAnswer DeleteList(IDjAskUser u, string name)
    {
        if (LoosePlaylist(u, name) is not { } gone) return DjAskAnswer.Said($"I can't find a playlist called {name}.", "Control");
        var q = $"Delete {gone.Name}, with its {gone.Entries.Count} songs? The songs stay in your library. Say yes to delete it.";
        Talk.Confirm(u.Account, new(DjAskDo.Control, $"{gone.Name} is gone.", Intent: "Control") { Steps = [new(DjAskDo.Control, Title: "deleteplaylist", Playlist: gone.Name)] });
        return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
    }

    async Task<DjToolResult> StationToolAsync(DjToolRun r, DjArgs a)
    {
        var name = a.Text("name")!;
        StationKind? kind = a.Text("kind") switch { "live" => StationKind.Live, "mix" => StationKind.Mix, "dab" => StationKind.Dab, _ => null };
        return await StationAsync(r.U, new(false, kind, name.ToLowerInvariant()), r.Cur?.Path, r.Recent, r.Ct, r.Hour) is { } st ? Result(st) : DjToolResult.No($"I can't find a station called {name}.");
    }

    async Task<DjToolResult> StationMakeToolAsync(DjToolRun r, DjArgs a) =>
        await StationAsync(r.U, new(true, StationKind.Live, a.Text("of")!.ToLowerInvariant(), a.Text("name")), r.Cur?.Path, r.Recent, r.Ct, r.Hour) is { } st ? Result(st) : DjToolResult.No("I can't make that station.");

    Task<DjToolResult> StationRemoveTool(DjToolRun r, DjArgs a)
    {
        var name = a.Text("name")!; var u = r.U;
        Talk.ConfirmThen(u.Account, () => u.RemoveStation(name) ? Said($"{Cap(name)} is off air. It’s gone.") : Said($"You haven’t made a station called {name}."));
        return Done(Asking($"Take {Cap(name)} off air? Everyone listening to it stops. Say yes to do it."));
    }

    Task<DjToolResult> OpenTool(DjToolRun r, DjArgs a)
    {
        var page = a.Text("page")!;
        if (page == "playlist")
        {
            if (a.Text("name") is not { } n) page = "playlists";
            else if (LoosePlaylist(r.U, n) is not { } pl) return Done(DjToolResult.No($"I can't find a playlist called {n}."));
            else if (r.Scene.Hands) return Done(Controlled(r.U, new("open", "playlist/" + Uri.EscapeDataString(pl.Id), $"Here's {pl.Name}.")) is var shown ? shown with { Steps = [shown.Steps![0] with { Say = pl.Name }] } : shown);
            else page = "playlists";
        }
        // one they named, not the one of the song playing. A song of it goes along, so a phone finds its own copy of the album
        if (page is "artist" or "album" or "genre" or "search" && a.Text("name") is { } called)
        {
            if (!r.Scene.Hands) return Done(DjToolResult.No($"I can't open that one from here. Search for {called}."));
            DjAskAnswer Page(string arg, string say, Track? of = null) => new(DjAskDo.Control, say, Intent: "Control") { Steps = [new(DjAskDo.Control, of is null ? null : [of.Path], "open", Playlist: page + "/" + Uri.EscapeDataString(arg))] };
            if (page == "search") return Done(Page(called, $"Here's what I find for {called}."));
            var k = Key(called);
            if (page == "genre") return Done(r.U.Songs.FirstOrDefault(t => k.Length > 0 && Key(t.Genre) == k) is { } g ? Result(Page(g.Genre, $"Here's {g.Genre}.", g)) : DjToolResult.No($"I can't find {called} in your library."));
            var song = page == "album" ? r.U.Songs.FirstOrDefault(t => k.Length > 0 && Key(t.Album) == k) : ArtistCalled(r.U, called) is { } who ? r.U.Songs.FirstOrDefault(t => Key(Matching.PrimaryArtist(t.Artist)) == Key(who)) : null;
            if (song is null) return Done(DjToolResult.No($"I can't find {called} in your library."));
            return Done(page == "album" ? Page(song.AlbumKey, $"Here's {song.Album}.", song) : Page(song.PageArtist, $"Here's {song.PageArtist}.", song));
        }
        if (page == "genre") page = "genres";
        var say = DjControls.Read("show me the " + page switch { "recent" => "recently played", "liked" => "liked songs", "dj" => "dj settings", "info" => "info", _ => page }) is { What: "open" } c && c.Arg == page ? c.Say : $"Here’s {page}.";
        return Done(Controlled(r.U, new("open", page, say)));
    }

    Task<DjToolResult> LikeTool(DjToolRun r, DjArgs a)
    {
        if (IsThis(a.Text("what")) && r.Cur is null) return Done(Nothing(r));
        if (SongOf(r, a.Text("what")) is not { } t) return Done(DjToolResult.No($"I can't find {a.Text("what")} in your library."));
        var on = a.Yes("on") != false;
        return Done(new DjAskAnswer(on ? DjAskDo.Favourite : DjAskDo.Unfavourite, on ? $"{T(t.Title)} is in your liked songs." : $"{T(t.Title)} is out of your liked songs.", [t.Path], Intent: "Control"));
    }

    async Task<DjToolResult> DislikeToolAsync(DjToolRun r)
    {
        if (r.Cur is not { } cur) return Nothing(r);
        var a = await RunAsync(r.U, new(AskIntent.ThumbsDown), cur, r.Recent, r.Ct);
        if (a.Do == DjAskDo.Next) Contexts.For(r.U.Account).TurnedDown($"{T(cur.Title)} by {cur.Artist}", now());
        return Result(a);
    }

    Task<DjToolResult> SleepTool(DjToolRun r, DjArgs a) => a.Text("at") switch
    {
        "off" => Done(Controlled(r.U, new("sleep", "off", "The sleep timer is off."))),
        "end_of_song" => Done(Controlled(r.U, new("sleep", "song", "I’ll stop after this song."))),
        "end_of_album" => Done(Controlled(r.U, new("sleep", "album", "I’ll stop at the end of the album."))),
        _ => a.Number("minutes") is { } m ? Done(Controlled(r.U, new("sleep", Whole(m), DjControls.Read($"stop in {Whole(m)} minutes")?.Say ?? $"I’ll stop in {Whole(m)} minutes."))) : Done(DjAskAnswer.Said("For how long? Say stop in 30 minutes.", "Clarify")),
    };

    async Task<DjToolResult> SettingToolAsync(DjToolRun r, DjArgs a)
    {
        var on = a.Yes("on") == true; var arg = on ? "on" : "off";
        ShuffleRules rules = ShuffleBook.For(r.U.Account);
        DjToolResult Rule(ShuffleRules changed, string say, bool? shuffle = null)
        {
            ShuffleBook.Set(r.U.Account, changed);
            return Result(shuffle is { } s ? new(DjAskDo.Shuffle, say, Shuffle: s, Intent: "ShuffleRule") : DjAskAnswer.Said(say, "Answer"));
        }
        switch (a.Text("what"))
        {
            case "dj": return Result(await RunAsync(r.U, new(on ? AskIntent.DjOn : AskIntent.DjOff), r.Cur, r.Recent, r.Ct));
            case "captions": return Result(Controlled(r.U, new("captions", arg, on ? "My words show on the screen." : "No more words on the screen.")));
            case "autoplay": return Result(Controlled(r.U, new("autoplay", arg, on ? "Autoplay is on." : "Autoplay is off: the music stops when the queue does.")));
            case "even_volume": return Result(Controlled(r.U, new("level", arg, on ? "Every song plays about as loud as the next." : "Songs play at their own volume again.")));
            case "private_session": return Result(Controlled(r.U, DjControls.Read("private session " + arg)!));
            case "no_shuffle": return Rule(rules with { NoShuffle = on }, on ? "Shuffle's off, and I'll keep it off until you say shuffle." : "Shuffle's on.", !on);
            case "spread_artists": return Rule(rules with { SpreadArtists = on }, on ? "Got it: never the same artist twice in a row when I shuffle." : "Okay, the same artist can come back to back again.");
            default: return Rule(rules with { FavouritesFirst = on, NoShuffle = !on && rules.NoShuffle }, on ? "Shuffling with your liked songs first, from now on." : "Okay, liked songs go anywhere in the shuffle again.", on ? true : null);
        }
    }

    Task<DjToolResult> FactTool(DjToolRun r, DjArgs a)
    {
        var about = a.Text("about")!;
        if (about == "before")
            return Done(r.Recent.LastOrDefault(p => p != r.Cur?.Path) is { } b && r.U.Find(b) is { } was ? DjToolResult.Fact($"That was {T(was.Title)}, by {was.Artist}.") : DjToolResult.No("I don't know what was on before this."));
        if (IsThis(a.Text("song")) && r.Cur is null) return Done(Nothing(r));
        if (SongOf(r, a.Text("song")) is not { } t) return Done(DjToolResult.No($"I can't find {a.Text("song")} in your library."));
        var it = t.Path == r.Cur?.Path ? "It's" : $"{T(t.Title)} is"; var secs = (int)(t.DurationMs / 1000);
        return Done(about switch
        {
            "name" or "artist" => DjToolResult.Fact(t.Path == r.Cur?.Path ? $"This is {T(t.Title)}, by {t.Artist}." : $"{T(t.Title)} is by {t.Artist}."),
            "album" => t.Album.Trim().Length > 0 ? DjToolResult.Fact($"{it} from {T(t.Album)}.") : DjToolResult.No("Its album isn't written down."),
            "year" => t.Year is >= 1900 and <= 2100 ? DjToolResult.Fact($"{it} from {t.Year}.") : DjToolResult.No("Its year isn't written down."),
            "genre" => t.Genre.Trim().Length > 0 ? DjToolResult.Fact($"{it} {t.Genre.Trim()}.") : DjToolResult.No("Its genre isn't written down."),
            "length" => secs > 0 ? DjToolResult.Fact($"{it} {secs / 60}:{secs % 60:00} long.") : DjToolResult.No("Its length isn't written down."),
            _ => Contexts.For(r.U.Account).WhyOf(t.Path) is { Length: > 0 } why ? DjToolResult.Fact("I picked it: " + string.Join(", ", DjWhy.Parts(why)) + ".") : DjToolResult.Fact("You chose this one, not me."),
        });
    }

    async Task<DjToolResult> MyMusicToolAsync(DjToolRun r, DjArgs a)
    {
        if (a.Text("about") == "songs")
        {
            if (a.Text("of") is not { } by) return DjToolResult.No("By whom?");
            var theirs = r.U.Songs.Where(t => Key(Matching.PrimaryArtist(t.Artist)) == Key(ArtistCalled(r.U, by) ?? by)).DistinctBy(t => Key(DjPick.Plain(t.Title))).OrderByDescending(t => r.U.JellyfinPlays(t)).ToList();
            if (theirs.Count == 0) return DjToolResult.No($"I can't see {by} in your library.");
            var some = theirs.Take(5).Select(t => DjPick.Plain(t.Title)).ToList(); var list = some.Count == 1 ? some[0] : string.Join(", ", some.SkipLast(1)) + " and " + some[^1];
            return DjToolResult.Fact(theirs.Count > some.Count ? $"{theirs.Count} by {theirs[0].Artist}, {list} among them." : $"By {theirs[0].Artist} you have {list}.");
        }
        var of = a.Text("of") is { } o ? DjAskRules.Normalise(o) : null;
        var ask = a.Text("about") switch
        {
            "how_many" => of is null ? "how many songs do i have" : $"how many songs by {of}",
            "most_played" => $"which {a.Text("what") ?? "song"} did i play most {(a.Text("time") ?? "this_month").Replace('_', ' ')}",
            _ => null,
        };
        if (ask is not null) return await MixedAsync(r.U, ask, r.Cur?.Path, r.Recent, r.Ct, r.Hour) is { } m ? Result(m) : DjToolResult.No(of is null ? "I can't tell." : $"I can't see {a.Text("of")} in your library.");
        if (of is null) return DjToolResult.No("Have you got what?");
        return await EverydayAsync(r.U, "do i have " + of, r.Cur?.Path, r.Recent, r.Ct, r.Hour) is { } h ? Result(h) : DjToolResult.No($"I can't see {a.Text("of")} in your library.");
    }

    async Task<DjToolResult> FindToolAsync(DjToolRun r, DjArgs a)
    {
        var q = a.Text("query")!;
        if (a.Text("where") == "online")
        {
            IReadOnlyList<(string Artist, string Title)> hits;
            try { hits = await r.U.SearchOnlineAsync(q, r.Ct).WaitAsync(Left(), r.Ct); } catch (Exception) when (!r.Ct.IsCancellationRequested) { return DjToolResult.No(TooSlow); }
            return hits.Count == 0 ? DjToolResult.No("Can't find that one anywhere, sorry.")
                : new(true, "Online: " + string.Join("; ", hits.Take(5).Select(h => $"{DjData.Of(h.Title)} by {DjData.Of(h.Artist)}")));
        }
        var words = Matching.NormTitle(q).Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => w is not ("the" or "a" or "by" or "song" or "songs")).ToList();
        var found = r.U.Songs.Where(Playable).Select(t => (t, n: words.Count(w => (" " + Matching.NormTitle(t.Title) + " " + Matching.NormTitle(t.Artist) + " " + Matching.NormTitle(t.Album) + " ").Contains(" " + w + " ", StringComparison.Ordinal))))
            .Where(x => x.n > 0 && x.n * 2 >= words.Count).OrderByDescending(x => x.n).ThenByDescending(x => r.U.JellyfinPlays(x.t)).Take(8).Select(x => x.t).ToList();
        if (found.Count == 0 && HeardAs(r.U, q) is { } heard) found = r.U.Songs.Where(t => Playable(t) && (Key(t.Artist) == Key(heard) || Key(DjPick.Plain(t.Title)) == Key(heard))).Take(8).ToList();
        return found.Count == 0 ? DjToolResult.No($"I can't find {q} in your library.")
            : new(true, "In the library: " + string.Join("; ", found.Select(DjToolRun.NameOf)), Found: found);
    }
}

/// <summary>Words that came from songs, playlists, stations or the web, made fit to stand in a prompt as data: one line, no brackets, quotes or code marks, and short.</summary>
public static partial class DjData
{
    [GeneratedRegex(@"[\p{C}\s]+")] private static partial Regex Gaps();
    public static string Of(string? s, int most = 60)
    {
        if (string.IsNullOrEmpty(s)) return "";
        s = Gaps().Replace(s, " ").Replace("{", "(").Replace("}", ")").Replace("[", "(").Replace("]", ")").Replace("<", "").Replace(">", "").Replace("`", "'").Replace("\"", "'").Replace("|", "/").Trim();
        return s.Length <= most ? s : s[..most].TrimEnd() + "…";
    }
}
