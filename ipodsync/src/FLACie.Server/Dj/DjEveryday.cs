using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>
/// (26 Dec, 4i7) Small everyday asks that mean one thing whoever says them, answered at once and without the model: about the song playing ("what album is this"),
/// a change of mind ("no, the killers"), "not him", "play his best song", two songs skipped, a playlist renamed or not named, a hello. The phone's own rules
/// for when the server is away (OfflineAsk.kt) know the same.
/// </summary>
public sealed partial class DjAskEngine
{
    public const string Hello = "Hello. What shall I play?";
    public const string CanDo = "Ask me for a song, an artist, a playlist or a mood. Or say skip, louder, or add this to a playlist.";

    [GeneratedRegex(@"^(?:hello|hi|hiya|hey|yo|good (?:morning|afternoon|evening)|(?:are )?you there)?(?: ?(?:dj|there))?$")] private static partial Regex HelloRx();
    [GeneratedRegex(@"^(?:help|what (?:can|do) you do|what (?:else )?can i (?:say|ask)(?: you)?(?: for)?|how does this work)$")] private static partial Regex HelpRx();
    [GeneratedRegex(@"^(?:what|which) album (?:is|s) (?:this|that|it)(?: song| one| track)?(?: (?:on|from|off))?$|^whats (?:this|the) album(?: called)?$|^what is (?:this|the) album(?: called)?$")] private static partial Regex AlbumOfRx();
    [GeneratedRegex(@"^(?:what|which) year (?:is|was|did) (?:this|that|it)(?: song| one| track)?(?: (?:from|made|released|come out|out))?$|^when (?:did|was|is) (?:this|that|it)(?: song| one| track)? (?:come out|from|made|released)$|^how old is (?:this|that|it)(?: song| one| track)?$")] private static partial Regex YearOfRx();
    [GeneratedRegex(@"^how long is (?:this|that|it)(?: song| one| track)?$")] private static partial Regex LengthOfRx();
    [GeneratedRegex(@"^(?:what|who) was (?:that|the last|the previous)(?: (?:song|one|track))?(?: called)?$|^what did (?:i|you|we) just (?:play|hear|listen to)$")] private static partial Regex WasRx();
    [GeneratedRegex(@"^(?:skip|next)(?: the next)? (two|three|four|five|six|seven|eight|nine|ten|[2-9]|10) (?:songs|tracks|tunes|ones)$")] private static partial Regex SkipManyRx();
    [GeneratedRegex(@"^rename (?:my |the )?(?:playlist )?(.+?)(?: playlist)? (?:to|as) (.+)$")] private static partial Regex RenameRx();
    [GeneratedRegex(@"^(?:play|put on|shuffle|open) (?:a|my|one of my|any|some) playlists?$")] private static partial Regex SomePlaylistRx();
    [GeneratedRegex(@"^(?:play|put on|turn on) (?:the |some |a )?radio(?: station)?(?: on)?$")] private static partial Regex SomeRadioRx();
    [GeneratedRegex(@"^(?:shut up|be quiet|stop talking|shush|hush) and (?:just )?play(?: (?:the |some )?(?:music|songs?))?$")] private static partial Regex HushAndPlayRx();
    [GeneratedRegex(@"^(?:(?:no|nah|nope|actually|sorry|wait|i meant|i said) )+(?:the )?(.+)$")] private static partial Regex ChangedMindRx();
    [GeneratedRegex(@"^(?:(?:no|nah|nope) )*(?:not (?:him|her|them|this artist|that artist|this band|that band)|(?:anyone|anything|someone) but (?:him|her|them))(?: again| please)?$|^no more (?:of )?(?:him|her|them)$")] private static partial Regex NotThemRx();
    [GeneratedRegex(@"^(?:play |put on )?(?:his|her|their) (best|top|biggest|latest|newest) (song|songs|album|hits|one|stuff)$")] private static partial Regex TheirBestRx();
    [GeneratedRegex(@"^(?:play |give me |put on )?(?:some )?more$")] private static partial Regex JustMoreRx();
    [GeneratedRegex(@"^((?:play|put on) .+) (louder|quieter)$")] private static partial Regex PlayLouderRx();
    [GeneratedRegex(@"^(?:play |put on |put |start )?(.+?) (?:on repeat|on (?:a )?loop|over and over(?: again)?)$")] private static partial Regex OnRepeatRx();

    /// <summary>Other words for an ask it knows ("cheer me up" is something happy); the phone's twin is OfflineEveryday.sameAs.</summary>
    static readonly (Regex Said, string Ask)[] SameAs =
    [
        (new(@"^(?:i need (?:some )?energy|wake me up|pump me up|get me going)$", RegexOptions.Compiled), "play something energetic"),
        (new(@"^(?:cheer me up|make me happy|i need cheering up)$", RegexOptions.Compiled), "play something happy"),
        (new(@"^(?:calm me down|help me (?:sleep|relax|unwind|chill(?: out)?|calm down|wind down)|i (?:cant|can't) sleep|i need to (?:relax|unwind|chill))$", RegexOptions.Compiled), "play something chill"),
        (new(@"^(?:help me (?:focus|study|concentrate|work)|i need to (?:focus|study|concentrate|work))$", RegexOptions.Compiled), "play something for focus"),
        (new(@"^(?:(?:i want to|i wanna|lets|let's|let us) (?:dance|party)|(?:lets|let's) get the party started)$", RegexOptions.Compiled), "play party music"),
        (new(@"^play the (?:full|whole|entire) album$", RegexOptions.Compiled), "play this album"),
        (new(@"^(?:turn (?:it|this|the music|the song) off|turn off(?: the music| the song)?|shut it off|switch (?:it|the music) off|stop playing(?: music)?)$", RegexOptions.Compiled), "pause"),
        (new(@"^(?:turn (?:it|the volume|the music) all the way up|(?:full|max|maximum) volume)$", RegexOptions.Compiled), "volume 100"),
        (new(@"^half volume$", RegexOptions.Compiled), "volume 50"),
        (new(@"^(?:(?:skip|next)(?: (?:skip|next))+|boring|(?:im|i'm|i am) (?:sick|tired|bored) of (?:this|it)(?: (?:song|one|track))?|change (?:the|this) (?:song|track|tune|music)|change it)$", RegexOptions.Compiled), "next"),
        (new(@"^play (?:some )?new (?:music|songs|tunes|stuff)$", RegexOptions.Compiled), "play something new"),
        (new(@"^(?:play )?(?:a |any )?random(?: (?:song|track|tune|music|one|songs))?$|^play (?:a |any )?random (?:song|track|tune|music|one|songs)$|^you (?:choose|decide)$", RegexOptions.Compiled), "surprise me"),
        (new(@"^play more like (?:this|that) (?:artist|band|singer)$", RegexOptions.Compiled), "play more like this"),
        (new(@"^stop talking (?:between|over|in between)(?: the| my)? (?:songs|music|tracks)$|^(?:turn|switch) (?:off the dj|the dj off)$", RegexOptions.Compiled), "dj off"),
        (new(@"^(?:find|find me|search for|look for|look up) (?!.*\b(?:playlist|lyrics|settings)\b)(.+)$", RegexOptions.Compiled), "play $1"),
        (new(@"^(play .+?) from the (?:start|beginning|top)$", RegexOptions.Compiled), "$1"),
        (new(@"^shuffle (?:all (?:of )?)?(?:my )?(?:whole |entire )?(?:music|songs|tunes|collection|library)$", RegexOptions.Compiled), "shuffle everything"),
        (new(@"^((?:play|put on) .+?) (?:and then|then|and) (?:turn (?:it|the volume|the music) up|make it louder|volume up|louder)$", RegexOptions.Compiled), "$1 louder"),
        (new(@"^((?:play|put on) .+?) (?:and then|then|and) (?:turn (?:it|the volume|the music) down|make it quieter|volume down|quieter)$", RegexOptions.Compiled), "$1 quieter"),
        (new(@"^(play .+?) but (?:quietly|quieter|quiet)$", RegexOptions.Compiled), "$1 quieter"),
        (new(@"^(play .+?) but (?:louder|loud|loudly)$", RegexOptions.Compiled), "$1 louder"),
    ];
    [GeneratedRegex(@"^(?:what|which) (?:genre|kind of music|style|type of music) is (?:this|that|it)(?: song| one| track)?$")] private static partial Regex GenreOfRx();
    [GeneratedRegex(@"^(?:do i have|have i got|have you got|do you have|is|are)(?: any| anything by| any songs by| some)? (.+?)(?: (?:in|on) (?:my|the) (?:library|phone|music))?$")] private static partial Regex HaveRx();
    [GeneratedRegex(@"^(?:set |start |put on )?(?:a |the )?sleep timer$")] private static partial Regex SleepWhenRx();

    [GeneratedRegex(@"^(?:play|put on) (.+?),? or (?:play |maybe |some )?(.+)$")] private static partial Regex EitherRx();
    [GeneratedRegex(@",? (?:and )?(?:then|after that|followed by)(?: play| put on)? ")] private static partial Regex ThenCutRx();
    [GeneratedRegex(@"^queue(?: up)? (.+)$")] private static partial Regex QueueRx();

    static string Key(string x) { var n = Matching.NormTitle(x); return n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n; }
    /// <summary>The artist of theirs called exactly this, as the library spells it.</summary>
    static string? ArtistCalled(IDjAskUser u, string name) => Key(name) is { Length: > 0 } k ? u.Songs.FirstOrDefault(t => Key(Matching.PrimaryArtist(t.Artist)) == k)?.Artist : null;

    async Task<DjAskAnswer?> EverydayAsync(IDjAskUser u, string said, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? hour)
    {
        said = Regex.Replace(said, @"(?<=\S)(?: please| thanks| thank you| mate| then)+$", "");
        if (said.Length > 120) return null;
        var cur = current is { Length: > 0 } ? u.Find(current) : null;
        static DjAskAnswer Fact(string say) => DjAskAnswer.Said(say, "Answer");
        if (HelloRx().IsMatch(said)) return said.Length == 0 ? null : Fact(Hello);
        if (HelpRx().IsMatch(said)) return Fact(CanDo);

        foreach (var (rx, ask) in SameAs)
            if (rx.Match(said) is { Success: true } same && !(said.StartsWith("play ", StringComparison.Ordinal) && SaidTitle(u, said[5..]).Count > 0) && rx.Replace(said, ask) is var other0 && other0 != said)
                return await AnswerAsync(u, other0, current, recent, ct, hour);
        if (SleepWhenRx().IsMatch(said)) return DjAskAnswer.Said("For how long? Say stop in 30 minutes.", "Clarify");
        if (GenreOfRx().IsMatch(said)) return Fact(cur is null ? "Nothing's playing right now." : cur.Genre.Trim() is { Length: > 0 } ge ? $"It's {ge}." : "Its genre isn't written down.");
        // "have I got sweater weather": yes, only when it is there by name; anything else is left to the rest
        if (u.Ready && HaveRx().Match(said) is { Success: true } hv)
        {
            var asked = hv.Groups[1].Value;
            if (ArtistCalled(u, asked) is { } mine) { var n = Free(u).Count(t => Key(t.Artist) == Key(mine)); return Fact(n == 1 ? $"Yes, 1 song by {mine}." : $"Yes, {n} songs by {mine}."); }
            if (SaidTitle(u, asked) is [var one, ..]) return Fact($"Yes, {T(one.Title)}, by {one.Artist}.");
            if (!said.StartsWith("is ", StringComparison.Ordinal) && !said.StartsWith("are ", StringComparison.Ordinal)) return Fact($"I can't see {Capital(asked)} in your library.");
        }

        // from the song's own tags, never guessed
        var album = AlbumOfRx().IsMatch(said); var year = YearOfRx().IsMatch(said);
        if (album || year || LengthOfRx().IsMatch(said))
        {
            if (cur is null) return Fact("Nothing's playing right now.");
            if (album) return Fact(cur.Album.Trim() is { Length: > 0 } al ? $"It's from {T(al)}." : "Its album isn't written down.");
            if (year) return Fact(cur.Year is >= 1900 and <= 2100 ? $"It's from {cur.Year}." : "Its year isn't written down.");
            var secs = (int)(cur.DurationMs / 1000);
            return Fact(secs <= 0 ? "Its length isn't written down." : secs < 60 ? $"{secs} seconds." : $"{secs / 60} {(secs < 120 ? "minute" : "minutes")}{(secs % 60 == 0 ? "" : $" {secs % 60}")}.");
        }
        if (WasRx().IsMatch(said))
            return recent.LastOrDefault(p => p != current) is { } before && u.Find(before) is { } was ? Fact($"That was {T(was.Title)}, by {was.Artist}.") : Fact("I don't know what was on before this.");
        if (SkipManyRx().Match(said) is { Success: true } sk)
        {
            var n = int.TryParse(sk.Groups[1].Value, out var d) ? d : Array.IndexOf(["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"], sk.Groups[1].Value) + 2;
            return new(DjAskDo.Next, "", Intent: nameof(AskIntent.Next)) { Steps = [.. Enumerable.Repeat(new DjAskStep(DjAskDo.Next), n)] };
        }
        if (HushAndPlayRx().IsMatch(said)) return new(DjAskDo.Resume, "", Intent: nameof(AskIntent.Resume)) { Steps = [new(DjAskDo.DjOff), new(DjAskDo.Resume)] };
        if (RenameRx().Match(said) is { Success: true } rn && LoosePlaylist(u, rn.Groups[1].Value) is { } old)
        {
            var name = string.Join(' ', rn.Groups[2].Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(Capital));
            if (u.Playlists.Any(p => p.Id != old.Id && p.Name.Equals(name, StringComparison.OrdinalIgnoreCase))) return Fact($"You already have a playlist called {name}.");
            return new(DjAskDo.None, $"Done, it's called {name} now.", Intent: "Rename") { Steps = [new(DjAskDo.RenamePlaylist, Title: name, Playlist: old.Name)] };
        }
        if (SomePlaylistRx().IsMatch(said) && u.Playlists.Where(p => p.Entries.Count > 0).ToList() is { Count: > 0 } lists)
        {
            if (lists.Count == 1) return Playlist(u, lists[0].Name);
            Talk.Choose(u.Account, lists.Take(50).Select(p => (p.Name, Playlist(u, p.Name))).ToList());
            var q = $"Which one? {string.Join(", ", lists.Take(3).Select(p => p.Name))}{(lists.Count > 3 ? $", or another of your {lists.Count}" : "")}?";
            return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
        }
        if (SomeRadioRx().IsMatch(said)) return DjAskAnswer.Said("Which station? Say play and its name.", "Clarify");

        var talked = Contexts.For(u.Account).Subject(now());
        // "no, the killers" after something else: them instead. Out of the blue, or about who was just asked for, "no adele" still keeps them out (DjAskRules.Without)
        if (ChangedMindRx().Match(said) is { Success: true } cm && cm.Groups[1].Value is var instead && (talked is not null || !said.StartsWith("no ", StringComparison.Ordinal))
            && (ArtistCalled(u, instead) is { } other ? talked is null || Key(other) != Key(talked) : u.Playlists.Any(p => Key(p.Name) == Key(instead)) && !DjAskRules.IsMoody(instead)))
            return await AnswerAsync(u, "play " + instead, current, recent, ct, hour);
        if ((talked ?? cur?.Artist) is { Length: > 0 } them)
        {
            if (talked is not null && Regex.IsMatch(said, @"^(?:play|put on|give me) .+ (?:by|from|of) (?:him|her|them)$") && !Regex.IsMatch(said, @"\b(?:more|else|another)\b"))
                return await AnswerAsync(u, said[..said.LastIndexOf(' ')] + " " + them, current, recent, ct, hour);
            if (NotThemRx().IsMatch(said) && AllBut(u, them, cur, recent) is { } others) return others;
            if (TheirBestRx().Match(said) is { Success: true } tb) return await AnswerAsync(u, $"play the {tb.Groups[1].Value} {tb.Groups[2].Value} by {them}", current, recent, ct, hour);
            if (JustMoreRx().IsMatch(said)) return await AnswerAsync(u, talked is null ? "more like this" : "play more by them", current, recent, ct, hour);
        }
        // "adele or kendrick": one of the two, not a song by that name
        if (EitherRx().Match(said) is { Success: true } or && !OnlyAName(u, said[(said.IndexOf(' ') + 1)..]) && (OnlyAName(u, or.Groups[1].Value) || OnlyAName(u, or.Groups[2].Value)))
        {
            string[] two = [or.Groups[1].Value, or.Groups[2].Value]; if (Random.Shared.Next(2) == 1) Array.Reverse(two);
            foreach (var one in two) if (await AnswerAsync(u, "play " + one, current, recent, ct, hour) is { Do: DjAskDo.Play } got) return got;
        }
        // three or more in a row by name ("maps then breathe then humble"): each in its turn; the rules know two
        // and "queue humble then n95": both after this song (the second was lost: 26 Dec, 4i7)
        var queued = QueueRx().Match(said) is { Success: true } qu ? qu.Groups[1].Value : null;
        if ((queued ?? (said.StartsWith("play ", StringComparison.Ordinal) ? said[5..] : null)) is { } listed && ThenCutRx().Split(listed) is { Length: <= 10 } row
            && row.Length >= (queued is null ? 3 : 2) && row.All(x => OnlyAName(u, x)) && !OnlyAName(u, listed))
        {
            var paths = new List<string>(); var names = new List<string>();
            foreach (var one in row)
            {
                if (await AnswerAsync(u, "play " + one, current, recent, ct, hour) is not { Do: DjAskDo.Play, Paths: { Count: > 0 } ps }) { names.Clear(); break; }
                var song = SaidTitle(u, one).Count > 0; paths.AddRange(song ? ps.Take(1) : ps); names.Add(song ? u.Find(ps[0])?.Title ?? Capital(one) : Capital(one));
            }
            if (names.Count == row.Length) return new(queued is null ? DjAskDo.Play : DjAskDo.UpNext, $"{string.Join(", then ", names)}{(queued is null ? "" : ", up next")}.", paths.Distinct().ToList(), names[0], Intent: nameof(AskIntent.Play));
        }
        if (PlayLouderRx().Match(said) is { Success: true } pl && (OnlyAName(u, Regex.Replace(pl.Groups[1].Value, "^(?:play|put on) ", "")) || DjAskRules.IsMoody(pl.Groups[1].Value)))
            return Both(await AnswerAsync(u, pl.Groups[1].Value, current, recent, ct, hour), new(pl.Groups[2].Value == "louder" ? DjAskDo.VolumeUp : DjAskDo.VolumeDown, ""));
        return null;
    }

    /// <summary>"Play sweater weather on repeat": the song (or the list) and then repeat; null when the words before it are not something to play.</summary>
    async Task<DjAskAnswer?> OnRepeatAsync(string said, Func<string, Task<DjAskAnswer>> ask)
    {
        if (OnRepeatRx().Match(said) is not { Success: true } m || Regex.IsMatch(m.Groups[1].Value, @"^(?:it|this|that|them|these|those|this (?:song|one|track)|the (?:song|queue|list)|turn .*)$")) return null;
        var a = await ask("play " + m.Groups[1].Value);
        if (a.Do != DjAskDo.Play || a.Paths is not { Count: > 0 } ps) return a;
        return a with { Say = a.Say.TrimEnd('.') + ", on repeat.", Steps = [.. a.AllSteps, new(DjAskDo.Repeat, Title: ps.Count == 1 ? "one" : "all")] };
    }
}
