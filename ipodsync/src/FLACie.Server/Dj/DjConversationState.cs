using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using FLACie.Core;

namespace FLACie.Server.Dj;

/// <summary>
/// F12: the question the DJ is waiting on, per account, for <see cref="Life"/>: "are you sure?" before a removal ([OnYes] is done only after a yes),
/// or "want a different name?" after a playlist was made ([Rename]: the playlist's name; the next words are the new name).
/// </summary>
public sealed partial class DjConversationState(Func<DateTime> now)
{
    public static readonly TimeSpan Life = TimeSpan.FromMinutes(1);

    /// <summary>[Choices]: the options the DJ offered, in the order it said them ("Pop, Running or Gym?"), each with its answer; [Other]: the answer to a
    /// reply that names none of them (null: not an answer to the question).</summary>
    public sealed record Pending(DateTime At, DjAskAnswer? OnYes = null, string? Rename = null, IReadOnlyList<(string Name, DjAskAnswer Answer)>? Choices = null,
        Func<string, DjAskAnswer?>? Other = null, Action? Do = null, string? YesWord = null,
        Func<DjAskAnswer>? Then = null);
    readonly ConcurrentDictionary<string, Pending> pending = new();

    public void Confirm(string account, DjAskAnswer onYes) => pending[account] = new(now(), onYes);
    /// <summary>A yes/no question whose yes does something here ("Did you mean Dad?" sends the invite); [yesWord] said back ("dad") is a yes too.</summary>
    public void Confirm(string account, DjAskAnswer onYes, Action @do, string? yesWord = null) => pending[account] = new(now(), onYes, Do: @do, YesWord: yesWord);
    /// <summary>A yes/no question whose answer to a yes is only known once it was done.</summary>
    public void ConfirmThen(string account, Func<DjAskAnswer> then) => pending[account] = new(now(), DjAskAnswer.Said(""), Then: then);
    /// <summary>A question is waiting for its answer.</summary>
    public bool Waiting(string account) => pending.TryGetValue(account, out var p) && now() - p.At <= Life;
    public void OfferRename(string account, string playlist) => pending[account] = new(now(), Rename: playlist);
    /// <summary>A question with choices (owner, 25 Nov: "…").</summary>
    public void Choose(string account, IReadOnlyList<(string Name, DjAskAnswer Answer)> choices, Func<string, DjAskAnswer?>? other = null) =>
        pending[account] = new(now(), Choices: choices, Other: other);

    [GeneratedRegex(@"^(?:(?:um|uh|er|ok|okay|yeah|yes|no)[, ]+)?(?:the )?(first|1st|second|2nd|third|3rd|last|other)(?: one| option| playlist)?\b",RegexOptions.IgnoreCase)] private static partial Regex Ordinal();
    [GeneratedRegex(@"^(?:that one|that|this one|the one you said|go with that|yes|yeah|yep|yup|sure|ok|okay|please|go on|go ahead|do it)\b",RegexOptions.IgnoreCase)] private static partial Regex TakeFirst();

    static DjAskAnswer? Chosen(Pending p, string t)
    {
        var c = p.Choices!;
        if (No().IsMatch(t) && !Ordinal().IsMatch(t)) return DjAskAnswer.Said("Okay, I'll leave it.", "Confirm");
        if (Ordinal().Match(t) is { Success: true } m)
        {
            var i = m.Groups[1].Value.ToLowerInvariant() switch { "first" or "1st" => 0, "second" or "2nd" or "other" => 1, "third" or "3rd" => 2, _ => c.Count - 1 };
            return i < c.Count ? c[i].Answer : null;
        }
        // a choice named ("pop", "my running one")
        static string N(string s) => " " + Matching.NormTitle(s) + " ";
        // (the longest name said: "pop punk" is Pop Punk, not Pop, whichever was offered first)
        if (c.Where(x => N(t).Contains(N(x.Name), StringComparison.Ordinal)).OrderByDescending(x => x.Name.Length).FirstOrDefault() is { Name: not null } named) return named.Answer;
        if (TakeFirst().IsMatch(t) && c.Count > 0) return c[0].Answer;
        if (p.Other?.Invoke(t) is { } other) return other;
        return null;
    }

    [GeneratedRegex(@"^(?:yes|yeah|yep|yup|sure|ok|okay|go on|go ahead|do it|please|definitely|absolutely|correct|right)\b", RegexOptions.IgnoreCase)] private static partial Regex Yes();
    [GeneratedRegex(@"^(?:no|nope|nah|dont|don't|leave it|cancel|keep it|never mind|not really|it's fine|its fine|fine)\b", RegexOptions.IgnoreCase)] private static partial Regex No();
    [GeneratedRegex(@"^(?:(?:yes|yeah|ok|okay)[, ]+)?(?:call it|name it|rename it(?: to)?|make it|change it to)\s+(.+?)[.!]?$", RegexOptions.IgnoreCase)] private static partial Regex NewName();

    /// <summary>The conversation is over: a question still waiting is forgotten, so a later "yes" deletes nothing (4i7). Always true.</summary>
    public bool Drop(string account) { pending.TryRemove(account, out _); return true; }

    /// <summary>The answer to [text] when a question is waiting on it; null when none is (or it's over a minute old), and the request is read as usual.</summary>
    public DjAskAnswer? Answer(string account, string text)
    {
        if (!pending.TryRemove(account, out var p) || now() - p.At > Life) return null;
        var t = text.Trim();
        if (p.Choices is not null) return Chosen(p, t);
        if (p.OnYes is { } yes)
        {
            if (Yes().IsMatch(t) || p.YesWord is { } w && Matching.NormTitle(t) == Matching.NormTitle(w)) { p.Do?.Invoke(); return p.Then?.Invoke() ?? yes; }
            if (No().IsMatch(t)) return DjAskAnswer.Said("Okay, I'll leave it.", "Confirm");
            return null;
        }
        if (p.Rename is not { } old) return null;
        if (NewName().Match(t) is { Success: true } m) return Renamed(old, m.Groups[1].Value.Trim());
        if (No().IsMatch(t)) return DjAskAnswer.Said($"{old} it is.", "Rename");
        if (Yes().IsMatch(t)) { OfferRename(account, old); return new(DjAskDo.None, "What should I call it?", Intent: "Clarify") { Steps = [DjAskStep.Question("What should I call it?")] }; }
        return null;
    }

    static DjAskAnswer Renamed(string old, string name) =>
        new(DjAskDo.None, $"Done, it's called {name} now.", Intent: "Rename") { Steps = [new(DjAskDo.RenamePlaylist, Title: name, Playlist: old)] };
}
