using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>
/// The player's controls (<see cref="DjControls"/>) on their own or mixed into anything else: "play my liked songs, set the volume to 40 and stop in an
/// hour" is three things, done in the order said (owner, 16 Dec, 1r2; reopened 17 Dec). The controls are lifted out of the sentence; what is left is asked
/// as if it had been said alone, so every other rule, the chains and the text model work with them as they are.
/// </summary>
public sealed partial class DjAskEngine
{
    [GeneratedRegex(@"\s*[,;]\s*(?:(?:and|then|but|also|plus)\s+)*|\s+(?:and\s+)?(?:then|after that|afterwards)\s+(?:(?:and|also)\s+)*|\s+and\s+(?:also\s+)?", RegexOptions.IgnoreCase)] private static partial Regex MixCutRx();
    [GeneratedRegex(@"^(?:delete|remove|get rid of|bin|scrap)\s+(?:my |the )?(?:playlist\s+(?:called\s+)?(.+)|(.+?)\s+playlist)$")] private static partial Regex DeleteListRx();
    [GeneratedRegex(@"^(?:play|put|put on|queue(?: up)?|stick)\s+(?:on )?(.+?)\s+(?:next|after this(?: song| one| track)?|up next)$|^(?:add|put|stick)\s+(.+?)\s+(?:to|in|into|on)\s+(?:the |my )?(?:queue|up next)$|^(?:queue(?: up)?|line up)\s+(?:some |a bit of )?(.+)$")] private static partial Regex NextUpRx();
    [GeneratedRegex(@"^(?:i )?(?:(?:really )?(?:like|love) (?:this|it)|(?:save|heart|favou?rite) (?:this|it|that))(?: (?:song|track|one|tune))?$")] private static partial Regex LikeRx();
    [GeneratedRegex(@"^how many (?:songs|tracks|tunes)(?: (?:have i got|do i have|are there|have we got))?(?: (?:by|from|of) (.+?))?(?: (?:have i got|do i have|are there|in my library))?$")] private static partial Regex HowManySongsRx();
    [GeneratedRegex(@"^(?:what|which|who)(?: (song|songs|artist|artists|album|albums))? (?:did|have|do) i (?:play|played|listen to|listened to) (?:the )?most(?: (today|yesterday|this week|last week|this month|last month|this year|lately|recently))?$|^whats my (?:most played|top|favou?rite) (song|artist|album)(?: (today|this week|last week|this month|last month|this year|lately))?$")] private static partial Regex PlayedMostRx();

    /// <summary>When the words for a stretch of time began and ended, on the listener's own clock.</summary>
    static (DateTime From, DateTime Until) Span(string when, DateTime now)
    {
        var day = now.Date; var week = day.AddDays(-(((int)day.DayOfWeek + 6) % 7)); var month = new DateTime(day.Year, day.Month, 1);
        return when switch
        {
            "today" => (day, DateTime.MaxValue), "yesterday" => (day.AddDays(-1), day), "this week" => (day.AddDays(-7), DateTime.MaxValue),
            // said loosely: the seven days before the last seven count as last week as well as Monday to Sunday does
            "last week" => (new[] { week.AddDays(-7), day.AddDays(-13) }.Min(), new[] { week, day.AddDays(-6) }.Max()),
            "this month" => (new[] { month, day.AddDays(-30) }.Min(), DateTime.MaxValue), "last month" => (month.AddMonths(-1), month),
            "this year" => (new DateTime(day.Year, 1, 1), DateTime.MaxValue), _ => (day.AddDays(-14), DateTime.MaxValue),
        };
    }

    static IEnumerable<ListenEvent> PlaysIn(IDjAskUser u, string when, DateTime now)
    {
        var (from, until) = Span(when, now);
        return u.Listens.Where(e => e.Kind == ListenKind.Play && DateTimeOffset.FromUnixTimeMilliseconds(e.At).UtcDateTime is var at && at >= from && at < until);
    }

    static DjAskAnswer Both(DjAskAnswer a, DjAskAnswer b)
    {
        var say = string.Join(" ", new[] { a.Say, b.Say }.Where(x => x.Length > 0));
        var lead = a.Do != DjAskDo.None && a.Do != DjAskDo.Control ? a : b;
        return lead with { Say = say, Steps = [.. a.AllSteps, .. b.AllSteps], Wait = a.Wait ?? b.Wait };
    }

    DjAskAnswer Controlled(IDjAskUser u, DjControl c)
    {
        var say = c.Say; var step = c.Step;
        if (c.What == "offline" && c.Arg != "song")
        {
            if (LoosePlaylist(u, c.Arg) is not { } list) return DjAskAnswer.Said($"I can't find a playlist called {c.Arg}.", "Control");
            step = step with { Playlist = list.Name };
        }
        return new(DjAskDo.Control, say, Intent: "Control") { Steps = [step] };
    }

    /// <summary>The whole answer when the ask holds a control, or is one of the small asks about the queue and the library; null to read it as usual.</summary>
    async Task<DjAskAnswer?> MixedAsync(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? hour)
    {
        if (string.IsNullOrWhiteSpace(text) || text.Length > 600) return null;
        if (DjControls.Read(text) is { } whole) return Controlled(u, whole);
        var plain = DjControls.Plain(text);
        var cur = current is { Length: > 0 } ? u.Find(current) : null;

        if (DeleteListRx().Match(plain) is { Success: true } del && StationAsks.Read(text) is null)
        {
            var name = del.Groups[1].Success ? del.Groups[1].Value : del.Groups[2].Value;
            if (Regex.IsMatch(name, @"\b(?:from|this|it|that)\b")) return null;   // a song out of a playlist
            if (LoosePlaylist(u, name) is not { } gone) return DjAskAnswer.Said($"I can't find a playlist called {name}.", "Control");
            var q = $"Delete {gone.Name}, with its {gone.Entries.Count} songs? The songs stay in your library. Say yes to delete it.";
            Talk.Confirm(u.Account, new(DjAskDo.Control, $"{gone.Name} is gone.", Intent: "Control") { Steps = [new(DjAskDo.Control, Title: "deleteplaylist", Playlist: gone.Name)] });
            return new(DjAskDo.None, q, Intent: "Clarify") { Steps = [DjAskStep.Question(q)] };
        }
        if (LikeRx().IsMatch(plain) && cur is not null) return new(DjAskDo.Favourite, $"{cur.Title} is in your liked songs.", [cur.Path], Intent: "Control");
        if (NextUpRx().Match(plain) is { Success: true } nu && nu.Groups.Values.Skip(1).First(g => g.Success).Value is var what
            && !Regex.IsMatch(what, @"^(?:the|this|it|that|this (?:song|one)|something|anything|them|these|those|my .+)$") && !what.Contains(" and "))
        {
            var a = await AnswerAsync(u, "play " + what, current, recent, ct, hour);
            if (a.Do == DjAskDo.Play && a.Paths is { Count: > 0 } ps)
            {
                var first = u.Find(ps[0]); var few = ps.Take(25).ToList();
                return new(DjAskDo.UpNext, few.Count == 1 && first is not null ? $"{first.Title} by {first.Artist} is next." : $"{few.Count} songs are next: {a.Title}.", few, a.Title, Intent: "Control");
            }
            return a;
        }
        if (HowManySongsRx().Match(plain) is { Success: true } hm)
        {
            if (!hm.Groups[1].Success || Regex.IsMatch(hm.Groups[1].Value, @"^(?:all|total)$")) return DjAskAnswer.Said($"You’ve got {u.Songs.Count:N0} songs.", "Answer");
            static string K(string x) { var n = Matching.NormTitle(x); return n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n; }
            var who = K(hm.Groups[1].Value); var theirs = u.Songs.Where(t => K(t.Artist) == who || K(t.AlbumArtist) == who).ToList();
            if (theirs.Count > 0) return DjAskAnswer.Said($"You’ve got {theirs.Count} {(theirs.Count == 1 ? "song" : "songs")} by {theirs[0].Artist}.", "Answer");
        }
        if (PlayedMostRx().Match(plain) is { Success: true } pm)
        {
            var kind = pm.Groups[1].Success ? pm.Groups[1].Value : pm.Groups[3].Success ? pm.Groups[3].Value : plain.StartsWith("who") ? "artist" : "song";
            var when = pm.Groups[2].Success ? pm.Groups[2].Value : pm.Groups[4].Success ? pm.Groups[4].Value : "this month";
            string? Key(ListenEvent e) => kind.StartsWith("art") ? e.Artist : kind.StartsWith("alb") ? u.Find(e.Path)?.Album : $"{e.Title} by {e.Artist}";
            var top = PlaysIn(u, when, now()).Select(Key).OfType<string>().Where(x => x.Length > 0).GroupBy(x => x).OrderByDescending(g => g.Count()).Take(3).ToList();
            if (top.Count == 0) return DjAskAnswer.Said($"I haven’t seen you play anything {when}.", "Answer");
            var rest = top.Count > 1 ? $" Then {string.Join(", and ", top.Skip(1).Select(g => g.Key))}." : "";
            return DjAskAnswer.Said($"{char.ToUpperInvariant(when[0]) + when[1..]} it’s {top[0].Key}, {(top[0].Count() == 1 ? "once" : top[0].Count() + " times")}.{rest}", "Answer");
        }

        // a station made and then more: "... and call it Throwback then add this song to my rally playlist"
        var cuts = MixCutRx().Matches(text); if (cuts.Count is 0 or > 11) return null;
        var parts = new List<(string Words, string Glue)>(); var from = 0;
        foreach (Match m in cuts) { parts.Add((text[from..m.Index], m.Value)); from = m.Index + m.Length; }
        parts.Add((text[from..], ""));
        if (StationAsks.Read(parts[0].Words) is { Make: true } st)
        {
            var i = 1; var first = parts[0].Words;
            // "80s and 90s": the words after "and" still say what is on it
            while (i < parts.Count && parts[i - 1].Glue.Trim().Equals("and", StringComparison.OrdinalIgnoreCase) && !Regex.IsMatch(parts[i].Words, "^(?:" + Verbs + "|join|tune|set|show|mute|rate|share)\\b", RegexOptions.IgnoreCase)) { first += " and " + parts[i].Words; i++; }
            if (i < parts.Count)
            {
                st = StationAsks.Read(first) ?? st;
                if (Regex.Match(parts[i].Words.Trim(), @"^(?:call|name) (?:it|that|the station) (.+)$", RegexOptions.IgnoreCase) is { Success: true } nm)
                { var n = nm.Groups[1].Value.Trim(); st = st with { Name = Regex.IsMatch(n, @"^(?:whatever|something|anything|what ever|yourself|you choose|you pick)\b", RegexOptions.IgnoreCase) ? null : n }; i++; }
                // made is joined; "…" also keeps it out of their history (owner, 17 Dec, 2c4)
                var privately = false;
                while (i < parts.Count && Regex.Match(parts[i].Words.Trim(), @"^(?:(?:start|go|now) )?(?:play|playing|join|joining|start|tune in to|put on) (?:it|that|the station)(?: now)?( (?:in (?:a )?private(?: session| mode)?|privately))?[.!]?$", RegexOptions.IgnoreCase) is { Success: true } pmx)
                { privately |= pmx.Groups[1].Success; i++; }
                if (await StationAsync(u, st, current, recent, ct, hour) is { } made)
                {
                    if (privately && DjControls.Read("private session on") is { } priv) made = Both(Controlled(u, priv), made);
                    return i >= parts.Count ? made : Both(made, await AnswerAsync(u, string.Concat(parts.Skip(i).Select(x => x.Words + x.Glue)), current, recent, ct, hour));
                }
            }
            return null;
        }

        var found = parts.Select(x => DjControls.Read(x.Words)).ToList();
        if (found.All(x => x is null)) return null;
        // controls said before the music is asked for come first, the others after it
        DjAskAnswer? answer = null; var left = new System.Text.StringBuilder(); var later = new List<DjControl>();
        for (var i = 0; i < parts.Count; i++)
        {
            if (found[i] is not { } c) { if (left.Length > 0 && left[^1] != ' ') left.Append(", "); left.Append(parts[i].Words.Trim()); if (i + 1 < parts.Count && found[i + 1] is null) left.Append(parts[i].Glue.Contains(',') ? ", " : " " + parts[i].Glue.Trim() + " "); }
            else if (left.Length == 0) answer = answer is null ? Controlled(u, c) : Both(answer, Controlled(u, c));
            else later.Add(c);
        }
        if (left.Length > 0)
        {
            var main = await AnswerAsync(u, left.ToString().Trim(), current, recent, ct, hour);
            if (main.AllSteps.Count == 0 && main.Wait is null && main.Say == DidntCatch) return null;   // the rest made no sense: the whole is read once more, uncut
            answer = answer is null ? main : Both(answer, main);
        }
        foreach (var c in later) answer = Both(answer!, Controlled(u, c));
        return answer;
    }
}
