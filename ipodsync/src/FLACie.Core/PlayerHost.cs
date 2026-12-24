namespace FLACie.Core;

/// <summary>What Connect and Jams need from a player (the web player today, the Windows player later).</summary>
public interface IPlayerHost
{
    Track? Current { get; }
    IReadOnlyList<Track> Queue { get; }
    bool Playing { get; }
    long PositionMs { get; }
    /// <summary>0 off, 1 all, 2 one.</summary>
    int Repeat { get; }
    /// <summary>True once the current song has buffered enough to start at once.</summary>
    Task<bool> IsBufferedAsync();
    /// <summary>The page this player is on has lost its line (a closed tab, a phone asleep): another page open on the account may answer for it.</summary>
    bool Away => false;
    Task PlayFromAsync(IReadOnlyList<Track> tracks, int index, long positionMs, bool paused);
    Task PauseAsync();
    Task ResumeAsync();
    Task ToggleAsync();
    Task NextAsync();
    Task PrevAsync();
    /// <summary>Seeks without telling a Jam about it.</summary>
    Task SeekRawAsync(long ms);
    /// <summary>Where the sound is at this moment, asked of what plays it, and how long that took to find out besides the way there and back (both in ms);
    /// below 0 when no sound is moving just now (it is buffering), null when it can't be asked. <see cref="PositionMs"/> is the last report, up to half a second old.</summary>
    Task<(long PositionMs, long WaitedMs)?> PlaceNowAsync() => Task.FromResult<(long, long)?>(null);
    void AddNext(Track t);
    void AddLast(Track t);
    /// <summary>Several of these edits as one.</summary>
    void Together(Action edits) => edits();
    /// <summary>While in a Jam the player hands its buttons to the group instead of acting on them.</summary>
    IPlayInterceptor? Interceptor { get; set; }
    /// <summary>Set by a Jam: called when a song ends instead of moving on.</summary>
    Action? OnAutoAdvance { get; set; }
    event Action? Changed;
}

/// <summary>Each method returns true when it took the action (the player then does nothing itself).</summary>
public interface IPlayInterceptor
{
    /// <summary>True for a group others listen in: the lock screen's and the headset's play, pause and seek go to it too (3h2).</summary>
    bool Shared => false;
    bool Toggle();
    bool Seek(long ms);
    bool Next();
    bool Prev();
    bool SkipTo(int index);
    bool Play(IReadOnlyList<Track> list, int index);
    bool Enqueue(Track t, bool next);
}
