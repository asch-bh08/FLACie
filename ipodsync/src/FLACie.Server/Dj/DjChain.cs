using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>
/// Several things asked in one go (owner, 16 Dec, queue 1r2): "…". The sentence is cut where the next thing begins; each part either says which songs ("them" from then
/// on) or does something with them. Everything is understood before anything is done: a part that isn't is asked about, and nothing changes meanwhile.
/// A single plain ask is not a chain (<see cref="ChainAsync"/> answers null) and stays with the rules and the model.
/// </summary>
public sealed partial class DjAskEngine
{
    const string Favs = @"(?:favou?rites?|favs?|faves?|liked|hearted|like|likes|loved)(?: songs| list| ones)?";
    const string Them = @"(?:them|these|those|it|that|all|everything|the lot|all of (?:them|it|these|those)|them all|it all|these all|those all|the (?:queue|songs|list|mix|favs|favou?rites|new favs))";
    const string Verbs = @"(?:un)?fav\w*|unheart|unlike|favou?rite|heart|like them|love them|make|create|build|save|name|auto ?name|call|rename|play|playing|start|queue|shuffl\w+|reshuffl\w*|repeat\w*|loop\w*|add|put|remove|take|leave|stop|pause|skip|turn|keep";

    [GeneratedRegex(@"\s*\bunless i (?:say|tell you|ask).*?(?=,|\s+(?:and )?then\b|$)")] private static partial Regex UnlessRx();
    [GeneratedRegex(@"\s*,\s*(?:(?:and|then|but|also|plus)\s+)*|\s+(?:and\s+)?(?:then|after that|afterwards)\s+(?:(?:and|also)\s+)*|\s+(?:and|but)\s+(?:also\s+)?(?=(?:" + Verbs + @")\b)")] private static partial Regex CutRx();
    [GeneratedRegex(@"^(?:but )?(?:not(?: including| any(?: of)?)?|without|except(?: for)?|excluding|minus|apart from|leav(?:e|ing) out|take out|skip(?:ping)?|remove|no)\s+(.+?)(?:\s+(?:from|out of) (?:it|them|that|the queue))?$")] private static partial Regex LessRx();
    [GeneratedRegex(@"^(.+?)\s+(?:(?:but )?(?:not(?: including| any(?: of)?)?|without|except(?: for)?|excluding|minus|apart from|leaving out)|(?:but|with) no)\s+(.+)$")] private static partial Regex InlineLessRx();
    [GeneratedRegex(@"^(?:unfav\w*|unheart|unlike)(?:\s+(.+))?$|^(?:remove|take|delete)\s+(.+?)\s+(?:from|out of|off)\s+(?:my |the )?" + Favs + "$")] private static partial Regex UnfavRx();
    [GeneratedRegex(@"^(?:fav|fave|favou?rite|heart)(?:\s+(.+))?$|^(?:like|love)\s+(" + Them + @")$|^(?:add|put|save)\s+(.+?)\s+(?:to|in|into)\s+(?:my |the )?" + Favs + "$")] private static partial Regex FavRx();
    [GeneratedRegex(@"^(?:(?:auto ?|automatically )(?:name|title)\b.*|(?:name|title|call|rename)(?: (?:it|them|that|the playlist))?(?: (?:yourself|automatically|from .+|after .+|based on .+|something.*))?)$")] private static partial Regex AutoNameRx();
    [GeneratedRegex(@"^(?:name|call|title)\s+(?:it|them|that|the playlist)\s+(.+)$")] private static partial Regex NameRx();
    [GeneratedRegex(@"^(?:take|get|pull|remove|delete|drop|kick|chuck)\s+(?:this|this song|this one|this track|it|that|that one|that song)(?:\s+out)?(?:\s+(?:of|from)\s+(?:it|there|the playlist|this playlist|that playlist|the list))?$")] private static partial Regex TakeOutRx();
    [GeneratedRegex(@"^(?:re ?shuffle|shuffle (?:it |them |the (?:playlist|queue|list) )?again|re ?shuffle (?:it|them|the (?:playlist|queue|list)))$")] private static partial Regex ChainReshuffleRx();
    [GeneratedRegex(@"^(?:make|create|build|save|turn|start)(?: me)?(?: " + Them + @")?(?: (?:as|into|in|to))?(?: an?| the| another)?(?: new)? playlist\b(.*)$")] private static partial Regex CreateRx();
    [GeneratedRegex(@"^ (?:called|named)\s+(.+?)\s+(?:of|from|with|out of|using)\s+((?:my|them|these|those|the|songs|all|it)\b.*)$")] private static partial Regex NamedFromRx();
    [GeneratedRegex(@"^(?: (?:of|from|with|for|out of|using)\s+(.+?))?(?: (?:and )?(?:called|named|titled|call it|name it|title it)\s+(.+))?$")] private static partial Regex FromNamedRx();
    [GeneratedRegex(@"^(?:make|create|build|start|give|put together)(?: me)?(?: an?| the| my)?(?: new)? (?:queue|mix|list)(?: up)? (?:of|from|with|out of)\s+(.+)$")] private static partial Regex QueueOfRx();
    [GeneratedRegex(@"^(?:add|put|save)\s+(.+?)\s+(?:to|in|into|onto)\s+(.+)$")] private static partial Regex AddToRx();
    [GeneratedRegex(@"^(?:add|plus|with|include)(?: in)?\s+(.+)$")] private static partial Regex MoreRx();
    [GeneratedRegex(@"^(play|put on|queue(?: up)?|line up|shuffle|get|take|grab|start with|start|find|use|pick|give me)\s+(?:me )?(.+)$")] private static partial Regex SourceRx();
    [GeneratedRegex(@"^(?:(?:play|playing|put|keep|start|set|have|it|them|that|these|those|all|the|playlist|queue|lot|on|and|whole|thing|from|top|again|this|one|song|going|up|a)\s+)*(?:play|playing|shuffl\w+|repeat\w*|loop\w*)(?:\s+(?:play|playing|it|them|that|these|those|all|the|playlist|queue|lot|on|and|whole|thing|from|top|again|this|one|song|up|a|shuffl\w+|repeat\w*|loop\w*))*$")] private static partial Regex ModeRx();
    [GeneratedRegex(@"^(?:stop (?:repeating|looping)|(?:dont|do not|no) (?:repeat|loop)\w*|(?:turn )?(?:off )?repeat off|turn off repeat)(?: (?:it|this|them|the song))?$")] private static partial Regex RepeatOffRx();
    [GeneratedRegex(@"(?:\s+(?:and\s+)?(?:(?:all\s+)?shuffled|shuffling|on shuffle|on repeat|on a loop|on loop|repeating|looped|looping))+$")] private static partial Regex ModeTailRx();
    [GeneratedRegex(@"^(?:(half an?|an?|\d+|\w+)\s+(hours?|minutes?|mins?)(?:\s+worth)? of|(?:the |my )?(?:first |top |best )?(\d+|two|three|five|ten|fifteen|twenty|thirty|forty|fifty|a hundred)(?:\s+(?:songs|tracks))?(?:\s+(?:of|from|by))?)\s+(.+)$")] private static partial Regex HowManyRx();
    [GeneratedRegex(@"^(?:(?:songs|tracks|music|stuff|the ones|ones|everything|anything|what) )?(?:(?:that )?ive|(?:that )?i(?: have| was)?) (?:just )?(?:played|listened to|heard|been playing|been listening to|listening to|playing)(?: (today|yesterday|this week|last week|this month|last month|this year|recently|lately))?$|^(?:recently played|played recently|recent(?: songs)?|(?:listening )?history|last played)(?: songs| tracks)?$")] private static partial Regex HistoryRx();

    /// <summary>The songs the last chain was about, so "unfav" while one of them plays also takes it out of the playlist it went into, and "them" still means them.</summary>
    sealed record ChainSet(List<string> Paths, string Title, string? Playlist, DateTime At);
    readonly ConcurrentDictionary<string, ChainSet> lastSet = new();

    static string ChainWords(string text)
    {
        var s = DjAskRules.Uncensor(text).ToLowerInvariant().Replace("’", "'").Replace("'", "");
        s = Regex.Replace(s, @"[.;!?:]+(?=\s|$)", ",");
        s = Regex.Replace(s, @"[^\p{L}\p{N}&, ]+", " ");
        s = Regex.Replace(s, @"\b(?:palyist|playist|playlsit|plalist|playlst|paylist|playslist|plyalist|playlisy)\b", "playlist");   // typed fast (owner, 17 Dec: "…")
        s = Regex.Replace(s, @"\bque\b", "queue"); s = Regex.Replace(s, @"\bun (?=fav|heart|like)", "unfav "); s = Regex.Replace(s, @"\bunfav (?:fav\w*|heart|like)\b", "unfav");
        s = Regex.Replace(s, @"\s+", " ").Trim(' ', ',');
        s = Regex.Replace(s, @"^(?:(?:hey|ok|okay|yo) )?(?:(?:dj|flacie)\b,? ?)?(?:(?:please|can you|could you|would you|will you|i want you to|just) )*", "");
        return Regex.Replace(s, @"(?: please| for me| thanks| thank you)+$", "");
    }

    static int Number(string w) => int.TryParse(w, out var n) ? n : w switch { "a" or "an" or "one" => 1, "two" => 2, "three" => 3, "four" => 4, "five" => 5, "six" => 6, "ten" => 10, "fifteen" => 15, "twenty" => 20, "thirty" => 30, "forty" => 40, "fifty" => 50, "a hundred" => 100, _ => 0 };

    /// <summary>The answer to a chain, or null when [text] is one plain ask (or begins with something only the rules or the model can find).</summary>
    public async Task<DjAskAnswer?> ChainAsync(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 600) return null;
        var said = ChainWords(text);
        if (DjAskAi.LooksLikeQuestion(said)) return null;
        var parts = CutRx().Split(UnlessRx().Replace(said, "")).Select(p => Regex.Replace(p.Trim(), @"^(?:(?:and|then|also|but|plus|actually|oh|ok|okay|so|now|and now|no wait|wait) )+(?=\S)|(?: please| now| too| as well)+$", "").Trim()).Where(p => p.Length > 0).ToList();
        if (parts.Count is 0 or > 12) return null;
        var cur = current is { Length: > 0 } ? u.Find(current) : null;
        lastSet.TryGetValue(u.Account, out var kept);
        if (kept is not null && now() - kept.At > TimeSpan.FromHours(12)) kept = null;

        List<string>? them = null, playing = null; var title = ""; string? made = null, named = null, repeat = null, unknown = null; var autoName = false;
        bool play = false, queue = false, shuffle = false, create = false, changed = false, sourced = false;
        var edits = new List<DjAskStep>(); var controls = new List<DjAskStep>(); var did = new List<string>(); var leftOut = new List<string>(); var known = 0; var first = true;

        // the songs some words mean: (their paths, what to call them), or null when they aren't a list FLACie can be sure of
        async Task<(List<string> Paths, string Title)?> Songs(string w, bool loose = true)
        {
            w = Regex.Replace(w.Trim(), @"^(?:(?:some|just|only|of|from|in) )+(?=\S)", "");
            if (Regex.IsMatch(w, "^" + Them + "$")) return them is not null ? (them, title) : kept is not null ? (kept.Paths, kept.Title) : null;
            // "all my favs" (owner, 17 Dec, 2c4): "…": the hearted ones,
            // then the ones played most, to fifty
            if (Regex.IsMatch(w, @"^all (?:of )?(?:my |the )?" + Favs + "$"))
                return (u.Favourites.Concat(u.MostPlayed(100)).Concat(u.FrequentlyPlayed(100)).Where(Playable).Select(t => t.Path).Distinct().Take(Math.Max(50, u.Favourites.Count)).ToList(), "Your favourites");
            w = Regex.Replace(w, @"^all (?:of )?(?=\S)", "");
            if (Regex.IsMatch(w, @"^(?:this|this one|this song|this track|the song|the song playing|that one|that song)$")) return cur is null ? null : ([cur.Path], cur.Title);
            if (InlineLessRx().Match(w) is { Success: true } il && await Songs(il.Groups[1].Value) is { } most && await Songs(il.Groups[2].Value) is { } less)
            {
                leftOut.Add(less.Title); var gone = less.Paths.ToHashSet(StringComparer.Ordinal); changed = true;
                return (most.Paths.Where(p => !gone.Contains(p)).ToList(), most.Title);
            }
            if (HowManyRx().Match(w) is { Success: true } hm && await Songs(hm.Groups[4].Value) is { Paths.Count: > 0 } many)
            {
                if (hm.Groups[3].Success) { changed = true; return (many.Paths.Take(Math.Max(1, Number(hm.Groups[3].Value))).ToList(), many.Title); }
                var half = hm.Groups[1].Value.StartsWith("half", StringComparison.Ordinal);
                var ms = (half ? 0.5 : Number(hm.Groups[1].Value)) * (hm.Groups[2].Value.StartsWith('h') ? 3_600_000 : 60_000);
                if (ms > 0)
                {
                    var sum = 0L; changed = true;
                    return (many.Paths.TakeWhile(p => { var go = sum < ms; sum += Math.Max(60_000, u.Find(p)?.DurationMs ?? 0); return go; }).ToList(), many.Title);
                }
            }
            // "the rally playlist starting with my liked songs"
            if (Regex.Match(w, @"^(.+?) (?:starting|beginning) with (.+)$") is { Success: true } sw && await Songs(sw.Groups[1].Value) is { Paths.Count: > 0 } whole && await Songs(sw.Groups[2].Value) is { } lead1)
            { changed = true; var up = lead1.Paths.ToHashSet(StringComparer.Ordinal); return (whole.Paths.OrderByDescending(up.Contains).ToList(), whole.Title); }
            if (cur is not null && Regex.IsMatch(w, @"^(?:(?:the rest of |all of )?(?:this|the|its) (?:whole )?album|the album this is (?:on|from))$"))
            { changed = true; return (Of(u.Songs.Where(t => t.AlbumKey == cur.AlbumKey).OrderBy(t => t.DiscNo).ThenBy(t => t.TrackNo)), cur.Album); }
            if (cur is not null && Regex.IsMatch(w, @"^(?:more |more (?:songs|music|stuff) |everything |songs |anything )?(?:by |from |of )?(?:this|the same|that) (?:artist|singer|band)$"))
            { changed = true; return (Of(u.Songs.Where(t => t.Artist == cur.Artist || t.AlbumArtist == cur.AlbumArtist).OrderBy(_ => Random.Shared.Next())), cur.Artist); }
            List<string> Of(IEnumerable<Track> ts) => ts.Where(Playable).Select(t => t.Path).Distinct().Take(500).ToList();
            var bare = Regex.Replace(w, @"^(?:my|the|our) ", "");
            if (Regex.IsMatch(bare, "^" + Favs + "$")) return (Of(u.Favourites), "Liked songs");
            if (Regex.IsMatch(bare, @"^(?:frequently|often) (?:played|listened(?: to)?)(?: songs| tracks| music| ones)?$")) return (Of(u.FrequentlyPlayed(100)), "Frequently played");
            if (Regex.IsMatch(bare, @"^most (?:played|listened(?: to)?)(?: songs| tracks| music| ones)?$|^top (?:songs|tracks)$|^(?:songs )?(?:that )?i play (?:the )?most$")) return (Of(u.MostPlayed(100)), "Most played");
            if (Regex.IsMatch(bare, @"^(?:loved songs|songs i (?:like|love))$")) return (Of(Loved(u)), "Songs you love");
            if (Regex.IsMatch(bare, @"^(?:recently added|newest|latest|new)(?: songs| tracks| music| ones| downloads)?$|^(?:latest |recent |new )?downloads$")) return (Of(u.Songs.OrderByDescending(t => t.AddedMs).Take(50)), "Recently added");
            if (Regex.IsMatch(bare, @"^(?:never played|unplayed|unheard)(?: songs| tracks| ones)?$|^(?:songs|ones|music) ive never (?:played|heard)$|^(?:songs|ones|music) i havent (?:played|heard)(?: yet| before)?$"))
                return (Of(u.Songs.Where(t => !u.Heard(t)).OrderBy(_ => Random.Shared.Next()).Take(100)), "Something new to you");
            if (HistoryRx().Match(bare) is { Success: true } hi)
            {
                changed = true;   // only known here, so even on its own it is answered here
return (Of(PlaysIn(u, hi.Groups[1].Value, now()).OrderByDescending(e => e.At).Select(e => u.Find(e.Path)).OfType<Track>()), "Recently played");
            }
            var name = Regex.Replace(bare, @"(?: playlist| list)$", "");
            var pl = u.Playlists.FirstOrDefault(p => Matching.NormTitle(p.Name) == Matching.NormTitle(name)) ?? (bare.EndsWith("playlist", StringComparison.Ordinal) ? LoosePlaylist(u, name) : null);
            if (pl is not null) return (PathsOf(u, pl), pl.Name);
            var who = Regex.Replace(bare, @"^(?:(?:songs|music|tracks|stuff|anything|everything|things) )?(?:by |from )?", "");
            static string K(string x) { var n = Matching.NormTitle(x); return n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n; }
            if (who.Length > 0 && Of(u.Songs.Where(t => K(t.Artist) == K(who) || K(t.AlbumArtist) == K(who))) is { Count: > 0 } theirs) return (theirs, u.Find(theirs[0])!.Artist);
            if (Regex.Match(bare, @"^(?:the )?album (.+)$|^(.+) album$") is { Success: true } al && Of(u.Songs.Where(t => K(t.Album) == K(al.Groups[1].Success ? al.Groups[1].Value : al.Groups[2].Value))) is { Count: > 0 } record)
                return (record, u.Find(record[0])!.Album);
            // "my favourites and my most played", "Eminem and Corona"
            if (Regex.Split(w, @" (?:and|or|plus) ") is { Length: > 1 } several)
            {
                var all = new List<string>(); var names = new List<string>();
                foreach (var one in several) { if (await Songs(one, false) is not { } got) return null; all.AddRange(got.Paths); names.Add(got.Title); }
                return (all.Distinct().ToList(), string.Join(" and ", names));
            }
            if (loose && DjAskRules.IsMoody(bare) && await RunAsync(u, new(AskIntent.Mood, Regex.Replace(bare, @"\s+(?:songs|music|tunes|tracks)$", "")), cur, recent, ct) is { Do: DjAskDo.Play, Paths: { Count: > 0 } mood })
                return (mood.ToList(), Capital(bare));
            return null;
        }
        static string Many(int n) => n == 1 ? "1 song" : n + " songs";

        foreach (var p in parts)
        {
            var begins = first; first = false; known++;
            if (p != "play" && DjAskRules.Instant(p) is { Intent: AskIntent.Next or AskIntent.Pause or AskIntent.Resume or AskIntent.VolumeUp or AskIntent.VolumeDown or AskIntent.DjOn or AskIntent.DjOff } c)
            {
                controls.Add(new(c.Intent switch { AskIntent.Next => DjAskDo.Next, AskIntent.Pause => DjAskDo.Pause, AskIntent.Resume => DjAskDo.Resume, AskIntent.VolumeUp => DjAskDo.VolumeUp, AskIntent.VolumeDown => DjAskDo.VolumeDown, AskIntent.DjOn => DjAskDo.DjOn, _ => DjAskDo.DjOff }));
                continue;
            }
            // "like this and skip"
            if (cur is not null && parts.Count > 1 && LikeRx().IsMatch(p)) { edits.Add(new(DjAskDo.Favourite, [cur.Path])); did.Add($"{cur.Title} in your liked songs"); changed = true; continue; }
            if (RepeatOffRx().IsMatch(p)) { repeat = "off"; changed = true; continue; }
            if (UnfavRx().Match(p) is { Success: true } uf)
            {
                var what = uf.Groups[1].Success ? uf.Groups[1].Value : uf.Groups[2].Success ? uf.Groups[2].Value : "this";
                if (what is "it" or "that" && them is null && cur is not null) what = "this";
                if (await Songs(what) is { Paths.Count: > 0 } off)
                {
                    edits.Add(new(DjAskDo.Unfavourite, off.Paths)); changed = true;
                    did.Add($"{(off.Paths.Count == 1 ? off.Title : Many(off.Paths.Count))} out of your liked songs");
                    if (kept is { Playlist: { } kp } && off.Paths.Where(kept.Paths.Contains).ToList() is { Count: > 0 } also)
                    { edits.Add(DjAskStep.RemoveFrom(kp, also)); did.Add($"and out of {kp}"); lastSet[u.Account] = kept = kept with { Paths = kept.Paths.Except(also).ToList() }; }
                    continue;
                }
            }
            else if (CreateRx().Match(p) is { Success: true } cr)
            {
                var rest = cr.Groups[1].Value; string? src = null, called = null;
                if (NamedFromRx().Match(rest) is { Success: true } nf) { called = nf.Groups[1].Value; src = nf.Groups[2].Value; }
                else if (FromNamedRx().Match(rest) is { Success: true } fn) { src = fn.Groups[1].Success ? fn.Groups[1].Value : null; called = fn.Groups[2].Success ? fn.Groups[2].Value : null; }
                if (src is not null && them is not null && Regex.IsMatch(src, "^(?:(?:the new |the |my )?" + Favs + "|" + Them + ")$")) src = null;   // "from the favs" just made
                if (src is not null)
                {
                    if (parts.Count == 1 && DjAskRules.IsMoody(src)) return null;   // "a playlist of upbeat 80s songs": the DJ fills that one itself
                    if (await Songs(src) is { } got) { them = got.Paths; title = got.Title; sourced = true; }
                    else { if (begins) return null; unknown ??= p; known--; continue; }
                }
                if (them is null && kept is not null && parts.Count > 1) { them = kept.Paths; title = kept.Title; }
                if (them is null) return null;   // "make a playlist called gym": the rule for that fills it
                create = changed = true;
                if (called is { Length: > 0 } && !Regex.IsMatch(called, "^(?:whatever|something)")) named = called;
                continue;
            }
            // "take this song out" with no playlist said: out of the one the DJ last made or played them from (owner, 17 Dec, 2c4)
            else if (TakeOutRx().IsMatch(p))
            {
                var from = kept?.Playlist;
                if (cur is null || from is null) { if (begins && parts.Count == 1) return null; known--; unknown ??= p; continue; }
                edits.Add(DjAskStep.RemoveFrom(from, [cur.Path])); did.Add($"{cur.Title} is out of {from}"); changed = true;
                lastSet[u.Account] = kept = kept! with { Paths = kept.Paths.Where(x => x != cur.Path).ToList() };
                continue;
            }
            else if (ChainReshuffleRx().IsMatch(p)) { if (begins && parts.Count == 1) return null; controls.Add(new(DjAskDo.Reshuffle)); did.Add("reshuffled"); changed = true; continue; }
            else if (AutoNameRx().IsMatch(p)) { if (begins) return null; autoName = true; continue; }
            else if (NameRx().Match(p) is { Success: true } nm) { if (begins) return null; named = nm.Groups[1].Value; continue; }
            else if (FavRx().Match(p) is { Success: true } fv)
            {
                var g = fv.Groups.Values.Skip(1).FirstOrDefault(x => x.Success)?.Value;
                if (g is null && them is null) return null;   // "favourites" on its own plays them
                if (g is "it" or "that" && them is null && cur is not null) g = "this";
                if (await Songs(g ?? "them") is { Paths.Count: > 0 } on)
                {
                    if (them is null && on.Paths.Count > 1) { them = on.Paths; title = on.Title; }
                    edits.Add(new(DjAskDo.Favourite, on.Paths)); changed = true;
                    did.Add($"{(on.Paths.Count == 1 ? on.Title : "all " + on.Paths.Count)} in your liked songs");
                    continue;
                }
            }
            else if (ModeRx().IsMatch(p) && (!Regex.IsMatch(p, @"\bthis\b") || Regex.IsMatch(p, "repeat|loop")))
            {
                var one = Regex.IsMatch(p, @"\b(?:this|the song|one)\b"); var loop = Regex.IsMatch(p, "repeat|loop");
                if (loop) { repeat = one ? "one" : "all"; changed = true; }
                if (p.Contains("shuffl")) shuffle = true;
                if (Regex.IsMatch(p, @"\bplay")) play = true;
                // put on repeat without saying "play": a list just named is meant to be heard
                if (loop && !one && them is not null && !queue) play = true;
                if (begins && !one)
                {
                    if (kept is null || !Regex.IsMatch(p, @"\b(?:them|those|these)\b")) { if (!loop || parts.Count > 1) return null; }
                    else { them = kept.Paths; title = kept.Title; play |= shuffle; changed = true; }
                }
                continue;
            }
            else if (QueueOfRx().Match(p) is { Success: true } qo) { if (await Songs(qo.Groups[1].Value) is { } got) { them = got.Paths; title = got.Title; sourced = queue = true; continue; } }
            else if (AddToRx().Match(p) is { Success: true } ad && await Songs(ad.Groups[1].Value) is { Paths.Count: > 0 } adds)
            {
                var to = Regex.Replace(ad.Groups[2].Value, @"^(?:my|the) ", "");
                // to two places at once: "…" (owner, 17 Dec, 2c4)
                var places = Regex.Split(to, @" (?:and|&|plus|also) (?:(?:in|to|into|onto|on) )?(?:(?:my|the) )?(?:playlist )?").Select(x => Regex.Replace(x.Trim(), @"^(?:my|the) |(?: playlist)$", "")).Where(x => x.Length > 0).ToList();
                if (places.Count > 1 && places.All(x => Regex.IsMatch(x, "^" + Favs + "$") || LoosePlaylist(u, x) is not null))
                {
                    foreach (var x in places)
                        if (Regex.IsMatch(x, "^" + Favs + "$")) { edits.Add(new(DjAskDo.Favourite, adds.Paths)); did.Add($"{(adds.Paths.Count == 1 ? adds.Title : Many(adds.Paths.Count))} in your liked songs"); }
                        else { var pl2 = LoosePlaylist(u, x)!; edits.Add(DjAskStep.AddTo(pl2.Name, adds.Paths)); did.Add($"added to {pl2.Name}"); }
                    changed = true; continue;
                }
                if (Regex.IsMatch(to, "^" + Favs + "$")) { edits.Add(new(DjAskDo.Favourite, adds.Paths)); did.Add($"{(adds.Paths.Count == 1 ? adds.Title : Many(adds.Paths.Count))} in your liked songs"); changed = true; continue; }
                if (Regex.IsMatch(to, "^(?:queue|up next)$")) { if (begins && parts.Count == 1) return null; them ??= adds.Paths; title = title.Length > 0 ? title : adds.Title; queue = changed = true; continue; }
                if (begins && parts.Count == 1 && adds.Paths.Count == 1) return null;   // one song into a playlist: the rule for that also checks it isn't there already
                if (LoosePlaylist(u, to) is { } into)
                {
                    edits.Add(DjAskStep.AddTo(into.Name, adds.Paths)); did.Add($"{Many(adds.Paths.Count)} added to {into.Name}");
                    // "play the killers and add them to the gym mix" plays The Killers, not the whole gym mix (25 Dec, 4i7)
                    if (!play && !queue) { playing = PathsOf(u, into).Concat(adds.Paths).Distinct().ToList(); title = into.Name; }
                    them ??= adds.Paths; changed = true;
                    continue;
                }
            }
            else if (them is not null && LessRx().Match(p) is { Success: true } le && await Songs(le.Groups[1].Value) is { } less)
            { them = them.Except(less.Paths).ToList(); leftOut.Add(less.Title); changed = true; continue; }
            else if (them is not null && MoreRx().Match(p) is { Success: true } mo && await Songs(mo.Groups[1].Value) is { } more)
            { them = them.Concat(more.Paths).Distinct().ToList(); title += " and " + more.Title; changed = true; continue; }
            else if (SourceRx().Match(p) is { Success: true } so)
            {
                var what = so.Groups[2].Value; var tail = ModeTailRx().Match(" " + what);
                if (tail.Success)
                {
                    what = (" " + what)[..tail.Index].Trim();
                    if (tail.Value.Contains("shuf")) shuffle = true;
                    if (Regex.IsMatch(tail.Value, "repeat|loop")) { repeat = "all"; changed = true; }
                }
                if (await Songs(what) is { } got)
                {
                    them = got.Paths; title = got.Title; sourced = true; playing = null;
                    switch (so.Groups[1].Value)
                    {
                        case "shuffle": play = shuffle = true; break;
                        case "play" or "put on" or "start" or "start with" or "give me": play = true; break;
                        case "queue" or "queue up" or "line up": queue = true; break;
                    }
                    continue;
                }
            }
            else if (them is not null && await Songs(p) is { } bare)
            {
                // "without Eminem, Corona": one more of what came before
                if (leftOut.Count > 0) { them = them.Except(bare.Paths).ToList(); leftOut.Add(bare.Title); }
                else { them = them.Concat(bare.Paths).Distinct().ToList(); title += " and " + bare.Title; }
                changed = true; continue;
            }
            known--;
            if (begins) return null;   // a song, a question, something else: not a chain's beginning
            unknown ??= p;
        }
        if (unknown is not null)
        {
            if (known < 2) return null;
            var q = $"I got the rest, but what did you mean by “{unknown}”? Say it again another way and I'll do the lot.";
            return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
        }
        // a list and perhaps shuffle, or one button: a plain ask, which the rules already answer
        // two buttons in one breath ("turn it up and skip") are both done (25 Dec, 4i7)
        var buttons = controls.Count >= 2 && controls.Count == parts.Count;
        if (!changed && !buttons && (controls.Count == 0 || them is null)) return null;
        if (parts.Count == 1 && edits.Count == 0 && !create && repeat is null && leftOut is ["Liked songs"]) return null;
        if (them is { Count: 0 } && (sourced || create)) return DjAskAnswer.Said(leftOut.Count > 0 ? $"Without {string.Join(" and ", leftOut)} there's nothing left." : $"There's nothing in {title} yet.", "Chain");

        if (create && them is not null)
        {
            var name = named is { Length: > 0 } n && !autoName ? string.Join(' ', n.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(Capital)) : NameFor(u, them);
            // never over a playlist they already have
            made = name; for (var i = 2; u.Playlists.Any(x => x.Name.Equals(made, StringComparison.OrdinalIgnoreCase)); i++) made = $"{name} {i}";
            title = made; playing = null; edits.Add(DjAskStep.Create(made, them)); did.Add($"saved as {made}");
        }
        var music = new List<DjAskStep>(); var tune = playing ?? them;
        if (!play && !queue && sourced && shuffle) play = true;
        if (tune is { Count: > 0 })
        {
            if (play) music.Add(new(DjAskDo.Play, tune, title, shuffle));
            else if (queue) music.Add(new(DjAskDo.UpNext, shuffle ? tune.OrderBy(_ => Random.Shared.Next()).ToList() : tune));
        }
        if (repeat is not null) music.Add(new(DjAskDo.Repeat, Title: repeat));
        List<DjAskStep> steps = [.. edits, .. music, .. controls];
        if (steps.Count == 0) return null;
        if (them is { Count: > 1 }) lastSet[u.Account] = new(them, title, made ?? (kept is not null && them.SequenceEqual(kept.Paths) ? kept.Playlist : null), now());

        var say = new List<string>(); var lead = music.FirstOrDefault(s => s.Do is DjAskDo.Play or DjAskDo.UpNext);
        var without = leftOut.Count > 0 ? ", leaving out " + string.Join(" and ", leftOut.Distinct().Select(x => x == "Liked songs" ? "your liked songs" : x)) : "";
        if (lead is not null)
            say.Add($"{(lead.Do == DjAskDo.Play ? "Playing" : "Queued")} {Many(lead.Paths!.Count)}{without}{(lead.Do == DjAskDo.Play && shuffle ? ", shuffled" : "")}{(repeat is "all" ? ", on repeat" : "")}.");
        else if (repeat is not null) say.Add(repeat switch { "one" => "Repeating this song.", "off" => "Repeat is off.", _ => "On repeat." });
        if (did.Count > 0) { var d = string.Join(", ", did).Replace(", and ", " and ") + "."; say.Add(char.ToUpperInvariant(d[0]) + d[1..]); }
        return new(lead?.Do ?? (buttons ? controls[0].Do : DjAskDo.None), string.Join(" ", say), lead?.Paths, lead?.Title, lead?.Shuffle ?? false, Intent: "Chain") { Steps = steps };
    }

    /// <summary>A playlist's name from the songs in it: the artist most of it is by, else its decade and genre, else the two artists heard most.</summary>
    static string NameFor(IDjAskUser u, IReadOnlyList<string> paths)
    {
        var ts = paths.Select(u.Find).OfType<Track>().ToList();
        if (ts.Count == 0) return "New Playlist";
        var artists = ts.GroupBy(t => t.AlbumArtist.Length > 0 ? t.AlbumArtist : t.Artist).OrderByDescending(g => g.Count()).ToList();
        if (artists[0].Count() >= ts.Count * 0.6) return "Best of " + artists[0].Key;
        var decade = ts.Where(t => t.Year >= 1950).GroupBy(t => t.Year / 10 * 10).MaxBy(g => g.Count());
        var genre = ts.Where(t => t.Genre.Length > 0).GroupBy(t => t.Genre.Split([';', ',', '/'])[0].Trim(), StringComparer.OrdinalIgnoreCase).MaxBy(g => g.Count());
        var era = decade is not null && decade.Count() >= ts.Count * 0.6 ? (decade.Key >= 2000 ? decade.Key : decade.Key % 100) + "s" : "";
        var kind = genre is not null && genre.Count() >= ts.Count * 0.4 ? genre.Key : "";
        if (era.Length > 0 && kind.Length > 0) return $"{era} {kind} Mix";
        if (artists.Count == 2) return $"{artists[0].Key} and {artists[1].Key}";
        return kind.Length > 0 ? $"{kind} Mix" : era.Length > 0 ? $"{era} Mix" : $"{artists[0].Key}, {artists[1].Key} and More";
    }
}
