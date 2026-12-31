using System.Collections.Concurrent;
using FLACie.Core;

namespace FLACie.Server.Dj;

// "Undo that" for what the player does not hold (4q8): a shuffle rule, a station put on air, a song never to be picked. The player puts back the music, its lists and
// its settings itself; without this, "undo" after "no artist twice in a row" put back the music from before instead.
public sealed partial class DjAskEngine
{
    /// <summary>One request that changed something: its words, whether the player holds a part of it, and how the server's own part is put back (each gives what to say, or null).</summary>
    sealed record Deed(string Asked, bool Player, List<Func<string?>> Back);
    const int DeedsKept = 5;
    readonly ConcurrentDictionary<string, List<Deed>> deeds = new(StringComparer.Ordinal);

    sealed class Taking { public readonly List<Func<string?>> Back = []; public bool Undoing; }
    /// <summary>The request being answered: what it does on the server is noted here with the way back.</summary>
    static readonly AsyncLocal<Taking?> taking = new();
    static void CanTakeBack(Func<string?> how) => taking.Value?.Back.Add(how);

    /// <summary>The answer is something the player can put back: not a look, a question, or a thing on another device or page (the same list as PlayerState.KeepBefore).</summary>
    static bool ChangesPlayer(DjAskAnswer a) => a.AllSteps.Any(x => x.Do is not (DjAskDo.None or DjAskDo.Ask)
        && !(x.Do == DjAskDo.Control && x.Title is "whatsnext" or "open" or "device" or "jam" or "savestation" or "offline" or "share" or DjQueueWords.Undo));

    /// <summary>What the player has to say to the DJ, as <see cref="AnsweringAsync"/> answers it, with what it changed remembered for "undo that".</summary>
    public async Task<DjAskAnswer> AnswerAsync(IDjAskUser u, string text, string? current, IReadOnlyList<string> recent, CancellationToken ct = default, int? localHour = null, DjScene? scene = null)
    {
        // a part of a longer request being worked out
        if (taking.Value is not null) return await AnsweringAsync(u, text, current, recent, ct, localHour, scene);
        if (DjQueueWords.IsUndo(text) && TakeBack(u, scene?.Hands == true) is { } back) { Contexts.For(u.Account).Asked(text, "(put back)", now()); return back; }
        var mine = new Taking(); taking.Value = mine;
        var ctx = Contexts.For(u.Account); var rules = ShuffleBook.For(u.Account); var no = ctx.Unwanted(now());
        var a = await AnsweringAsync(u, text, current, recent, ct, localHour, scene);
        if (mine.Undoing) return a;
        var left = ShuffleBook.For(u.Account);
        if (left != rules) mine.Back.Add(() => { if (ShuffleBook.For(u.Account) != left) return null; ShuffleBook.Set(u.Account, rules); return "I shuffle the way I did before."; });
        foreach (var what in ctx.Unwanted(now()).Except(no)) mine.Back.Add(() => { ctx.Wanted(what); return null; });
        var player = ChangesPlayer(a);
        if (!player && mine.Back.Count == 0) return a;
        var list = deeds.GetOrAdd(u.Account, _ => []);
        lock (list) { list.Add(new(text, player, mine.Back)); if (list.Count > DeedsKept) list.RemoveAt(0); }
        ctx.TookBack(null, now());
        return a;
    }

    /// <summary>Puts back the last request that changed something. Null: it was the player's to put back, and this one can't ([hands] false).</summary>
    DjAskAnswer? TakeBack(IDjAskUser u, bool hands)
    {
        if (taking.Value is { } t) t.Undoing = true;
        Deed? last = null;
        if (deeds.TryGetValue(u.Account, out var list))
            lock (list)
            {
                last = list.LastOrDefault();
                if (last is { Player: true } && !hands) return null;
                if (last is not null) list.RemoveAt(list.Count - 1);
            }
        if (last is null && !hands) return null;
        if (last is not null) Contexts.For(u.Account).TookBack(last.Asked, now());
        var said = string.Join(" ", (last?.Back ?? []).AsEnumerable().Reverse().Select(f => f()).OfType<string>().Distinct());
        if (last is { Player: false }) return DjAskAnswer.Said(said.Length > 0 ? said : "Okay, taken back.", "Answer");
        return Controlled(u, new(DjQueueWords.Undo, "", said));
    }
}
