namespace FLACie.Core;

/// <summary>
/// One spoken request at a time, answered once and in time (24 Dec, 4i7): the twin of the phone's DjAskGate.kt. Each request gets a ticket; its answer is
/// carried out only while it is the latest one and at most <see cref="StaleMs"/> old, and a song fetched for it plays at once only when it lands soon.
/// </summary>
public sealed class DjAskGate(Func<long>? clock = null)
{
    public enum Landed { PlayNow, UpNext, Drop }
    /// <summary>An answer older than this is never carried out.</summary>
    public const int StaleMs = 15_000;
    /// <summary>A fetched song that lands within this of the ask plays at once; later it goes up next.</summary>
    public const int LandedNowMs = 45_000;

    readonly Func<long> now = clock ?? (() => Environment.TickCount64);
    int seq; long startedAt;

    /// <summary>A new request: any earlier one still waiting is superseded.</summary>
    public int Begin() { startedAt = now(); return ++seq; }
    /// <summary>The person moved on (started something else, gave up waiting): what is still on its way is dropped.</summary>
    public void Cancel() => seq++;
    /// <summary>Whether the answer that has just come for [ticket] is to be carried out.</summary>
    public bool Answer(int ticket) => ticket == seq && now() - startedAt <= StaleMs;
    /// <summary>What to do with a song fetched for [ticket], now that it is here.</summary>
    public Landed OnLanded(int ticket) => ticket != seq ? Landed.Drop : now() - startedAt <= LandedNowMs ? Landed.PlayNow : Landed.UpNext;
}
