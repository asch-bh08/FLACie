using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Lines every song's synced lyrics up with its own recording (owner, 6 Dec: "…"). The first
/// time a song's lyrics are shown, and only when its lyric sources disagree (LRCLIB has it timed more than one way: owner, 6 Dec, "…"), about 90 seconds of it from where the singing starts go once to Whisper on frank (FLACIE_WHISPER_URL, the "whisper" container; never
/// Cloudflare, so the DJ's allowance is untouched). The words it hears and when (<see cref="LyricsSync"/>) say how far off the lyrics are, and that
/// offset is kept per song next to the lyrics' cache, for every account and the phone app (GET /api/lyrics-sync). One song at a time; a song that
/// could not be done (Whisper down, no answer) is tried again the next day. Gold Dust: LRCLIB's compilation timing 1.08 s late, the single's 0.07 s.
/// </summary>
public sealed class LyricsSyncService(JellyfinClient jf, IHttpClientFactory hf, DataPaths paths, IConfiguration conf, ILogger<LyricsSyncService> log, LyricsService? lyrics = null, HelperWatch? watch = null) : ILyricsTiming
{
    /// <summary>What was worked out for one song: the offset to add to its lyrics (ms), how many lines agreed out of how many, the first line's time of
    /// the lyrics it was worked out on (so other copies of the lyrics can be lined up to it), and when.</summary>
    public sealed record Answer(long OffsetMs, int Agreeing, int Lines, long BaseFirstMs, DateTime At, bool Tried = false, List<long>? BaseLines = null, bool Wrong = false, int Rule = 0, bool Moved = false);

    readonly string dir = Path.Combine(paths.Root, "lyrics");
    /// <summary>The Whisper service (onerahmet/openai-whisper-asr-webservice, its /asr), or null: no lyrics are lined up then.</summary>
    string? whisper => watch is { Lyrics: false } ? null : whisperAt;
    readonly string? whisperAt = Address(conf);
    public static string? Address(IConfiguration conf) => (conf["FLACIE_WHISPER_URL"] ?? Environment.GetEnvironmentVariable("FLACIE_WHISPER_URL")) is { Length: > 0 } u && u != "off" ? u.TrimEnd('/') : null;
    /// <summary>The songs waiting or being worked on; true: by the pass over saved lyrics, which waits until nobody listens.</summary>
    readonly ConcurrentDictionary<string, bool> queued = new();
    /// <summary>Stands in for the listening itself (tests).</summary>
    public Func<Track, Task>? WorkInstead { get; init; }
    readonly SemaphoreSlim one = new(1, 1);
    /// <summary>Asking the web for word times has a turn of its own: a slow answer held the listening up, for every song skipped past (3z5, 23 Dec).</summary>
    readonly SemaphoreSlim web = new(2, 2);

    /// <summary>How long reading one song from Jellyfin may take. A read that stalled had no end, and held the one listening turn for every song after it (23 Dec, 3z5).</summary>
    public TimeSpan ReadLimit { get; init; } = TimeSpan.FromMinutes(3);
    async Task<byte[]?> ReadSong(UserSession s, Track t)
    {
        using var limit = new CancellationTokenSource(ReadLimit);
        try { return await MediaEndpoints.ReadWhole(s, t, jf, hf, limit.Token); }
        catch (OperationCanceledException) { log.LogInformation("Lyrics timing: {Title} could not be read in {Seconds} s", t.Title, ReadLimit.TotalSeconds); return null; }
    }

    /// <summary>A song's lyrics timing was worked out: its key (<see cref="Key"/>).</summary>
    public event Action<string>? Done;

    public static string Key(Track t) => Convert.ToHexString(System.Security.Cryptography.MD5.HashData(System.Text.Encoding.UTF8.GetBytes(Matching.MatchKey(t))));
    string File(Track t) => Path.Combine(dir, Key(t) + ".sync");

    /// <summary>The song's answer, if worked out (a tried-and-failed one counts as none).</summary>
    /// <remarks>Only by the second rule (lines in the stretch heard, 21 Dec 3l4): the first rule's "wrong" took right timings for wrong.</remarks>
    public bool Wrong(Track t) => Known(t) is { Wrong: true, Rule: >= 2 };

    public Answer? Known(Track t)
    {
        try { return System.IO.File.Exists(File(t)) && JsonSerializer.Deserialize<Answer>(System.IO.File.ReadAllText(File(t))) is { Tried: false } a ? a : null; }
        catch (Exception) { return null; }
    }

    /// <summary>
    /// The offset to show [l] with (ms; 0 until worked out, or when it can't be trusted), starting the work when it hasn't been done. [l] may be another
    /// copy of the lyrics than the one worked out on (the phone finds its own): its lines are lined up to that one first.
    /// </summary>
    public long OffsetFor(UserSession s, Track t, Lyrics l, bool played = false) => OffsetFor(s, t, l, played, sweep: false);
    /// <inheritdoc cref="Request"/>
    public long OffsetFor(UserSession s, Track t, Lyrics l, bool played, bool sweep)
    {
        if (!l.Synced || l.Lines.Count(x => x.TimeMs >= 0 && x.Text.Length > 0) < 6) return 0;
        // judged by an older rule (22 Dec: only 90 s were heard, and most songs left as they came when that was not enough): heard whole when it plays
        if (played && whisper is not null && Known(t) is { Rule: < Now }) Request(s, t, l, again: true);
        if (Known(t) is { Wrong: true, Rule: < 2 }) return 0;   // the first rule took right timings for wrong (3l4)
        if (Known(t) is { } a) return a.Wrong || a.OffsetMs == 0 ? 0 : a.OffsetMs + BaseShift(a, l);
        // a song playing is checked once whatever its sources say (owner, 20 Dec, 3k3: DJ BoBo's sources agreed and were both off); the daily sweep
        // only checks songs whose sources disagree, so the server isn't asked to listen to the whole library
        if (whisper is not null && (played || l.Alts is { Count: > 0 })) Request(s, t, l, sweep: sweep);
        return 0;
    }

    /// <summary>How much later [l]'s lines are than the ones the answer was worked out on (0 for the same copy).</summary>
    static long BaseShift(Answer a, Lyrics l)
    {
        var first = l.Lines.FirstOrDefault(x => x.TimeMs >= 0 && x.Text.Length > 0)?.TimeMs ?? 0;
        return a.BaseFirstMs - first;
    }

    /// <summary>Starts working the song's timing out, once, in the background.
    /// <paramref name="sweep"/>: nobody is hearing this song; it waits until nobody hears any, and a song that plays goes before it.</summary>
    public void Request(UserSession s, Track t, Lyrics l, bool again = false, bool sweep = false)
    {
        var key = Key(t);
        if (Settled(t, again)) return;
        // a song that plays while it waits its turn in the pass does not wait with it
        if (!queued.TryAdd(key, sweep) && (sweep || !queued.TryUpdate(key, false, true))) return;
        _ = Task.Run(async () =>
        {
            await TurnAsync(sweep);
            try { if (!Settled(t, again)) await (WorkInstead?.Invoke(t) ?? Work(s, t, l)); }
            catch (Exception e) { log.LogInformation("Lyrics timing for {Title}: {Kind}", t.Title, e.GetType().Name); }
            finally { one.Release(); queued.TryRemove(key, out _); }
        });
    }

    /// <summary>Nothing to do: the song has its answer, or could not be done earlier today.</summary>
    bool Settled(Track t, bool again)
    {
        try { return System.IO.File.Exists(File(t)) && JsonSerializer.Deserialize<Answer>(System.IO.File.ReadAllText(File(t))) is { } old && (!old.Tried || old.At.Date == DateTime.UtcNow.Date) && !(again && old.Rule < Now); }
        catch (Exception) { return false; }
    }

    /// <summary>Takes the one turn at Whisper; a sweep's song only while nobody is listening, and it gives the turn back when someone started meanwhile.</summary>
    async Task TurnAsync(bool sweep)
    {
        while (true)
        {
            if (sweep && PlaybackActivity.Current is { } a) await a.WaitIdleAsync(TimeSpan.FromSeconds(15), CancellationToken.None);
            await one.WaitAsync();
            if (!sweep || PlaybackActivity.Current?.Busy != true) return;
            one.Release();
        }
    }

    async Task Work(UserSession s, Track t, Lyrics l)
    {
        Directory.CreateDirectory(dir);
        var lines = l.Lines.Where(x => x.TimeMs >= 0 && x.Text.Length > 0).ToList();
        if (t.DurationMs > 0 && t.DurationMs <= MadeLongest.TotalMilliseconds) { await WorkWhole(s, t, l, lines); return; }
        var first = lines[0].TimeMs;
        // from a few seconds before the first sung line (it may be early or late by up to 15 s), about 90 s of song
        var from = Math.Max(0, first - LyricsSync.MaxOffsetMs) / 1000.0;
        const double Seconds = 90;
        void Save(Answer a) { try { SafeFile.Write(File(t), JsonSerializer.Serialize(a)); } catch (IOException) { } }
        if (await ReadSong(s, t) is not { } bytes || await Mp3Clip(bytes, from, Seconds) is not { } mp3)
        { if (Known(t) is null) Save(new(0, 0, 0, first, DateTime.UtcNow, Tried: true)); return; }   // an older answer is better than none
        if (await Hear(mp3, language: LyricsSync.Language(lines.Select(x => x.Text))) is not { } heard)
        { if (Known(t) is null) Save(new(0, 0, 0, first, DateTime.UtcNow, Tried: true)); return; }
        var atSong = heard.Select(h => new LyricsSync.Heard(h.Word, h.AtMs + (long)(from * 1000))).ToList();
        var r = LyricsSync.Offset(lines, atSong);
        var linesHeard = lines.Count(x => x.TimeMs >= from * 1000 && x.TimeMs <= (from + Seconds) * 1000);
        var use = LyricsSync.Use(r, linesHeard);
        log.LogInformation("Lyrics timing for {Artist} - {Title}: {Offset} ms ({Agree} of {Lines} lines agree, {Words} words heard){Used}",
            t.Artist, t.Title, r.OffsetMs, r.Agreeing, r.Lines, heard.Count, use == 0 ? ", not moved" : "");
        // hardly a line in time though plenty was heard: the lyrics are for another version, shown as plain words (3k3 / 3k6)
        // ...or nothing agreed over too little singing to say (3m7): treated the same, lined up over the whole song
        var wrong = LyricsSync.Mismatch(r, heard.Count, linesHeard) || LyricsSync.HearWhole(r, heard.Count, linesHeard);
        if (wrong) log.LogInformation("Lyrics timing for {Artist} - {Title}: the song doesn't follow these lines; lining them up by ear", t.Artist, t.Title);
        Save(new(wrong ? 0 : use, r.Agreeing, r.Lines, first, DateTime.UtcNow, BaseLines: lines.Take(40).Select(x => x.TimeMs).ToList(), Wrong: wrong, Rule: Now));
        Done?.Invoke(Key(t));
        // lyrics timed for another version: lined up line by line to the whole song (3l3), straight after, while the song is still read
        if (wrong && t.DurationMs > 0 && t.DurationMs <= MadeLongest.TotalMilliseconds) await FitWhole(t, l, bytes);
    }

    /// <summary>The rule the answers are worked out by now; older ones are worked out again (<see cref="Stale"/>).</summary>
    public const int Now = 5;
    /// <summary>The song's timing was judged by an older rule: the daily sweep hears it again, a few an hour.</summary>
    public bool Stale(Track t) => whisper is not null && Known(t) is { Rule: < Now };
    /// <summary>When the lines were moved to where they are sung (Unix ms), or 0: a nudge set by hand before that made up for the old timing, and goes (3z5).
    /// The phone keeps its own nudges, so it is told.</summary>
    public long MovedAt(Track t) => Known(t) is { Moved: true } a ? new DateTimeOffset(a.At.ToUniversalTime()).ToUnixTimeMilliseconds() : 0;
    /// <summary>Hears the song again now if its answer is old, and waits for it.</summary>
    public async Task HearAgain(UserSession s, Track t, Lyrics l)
    {
        if (!Stale(t) || !queued.TryAdd(Key(t), true)) return;
        await TurnAsync(sweep: true);
        try { if (Stale(t)) await (WorkInstead?.Invoke(t) ?? Work(s, t, l)); } finally { one.Release(); queued.TryRemove(Key(t), out _); }
    }

    /// <summary>The whole song heard once, and its lyrics lined up to it (<see cref="LyricsLineUp"/>, 3z5): one offset for all of it, or one for every
    /// stretch when the lyrics were timed for another edition. Not enough found: the lyrics stay as they came, unless they plainly can't be right.</summary>
    async Task WorkWhole(UserSession s, Track t, Lyrics l, List<LyricLine> lines)
    {
        var sw = Stopwatch.StartNew(); var first = lines[0].TimeMs; var language = LyricsSync.Language(lines.Select(x => x.Text));
        void Save(Answer a) { try { SafeFile.Write(File(t), JsonSerializer.Serialize(a)); } catch (IOException) { } }
        if (await ReadSong(s, t) is not { } bytes || await Mp3Clip(bytes, 0, MadeLongest.TotalSeconds) is not { } mp3
            || await Hear(mp3, TimeSpan.FromMinutes(10), language) is not { } heard)
        { if (Known(t) is null) Save(new(0, 0, 0, first, DateTime.UtcNow, Tried: true)); return; }   // an older answer is better than none
        var r = LyricsLineUp.Find(l.Lines, heard, t.DurationMs);
        var late = LyricsTiming.RunsPastEnd(lines, t.DurationMs);
        var offset = r.Sure && r.Stretches.Count == 1 && Math.Abs(r.Stretches[0].OffsetMs) >= 250 ? r.Stretches[0].OffsetMs : 0;
        var parts = r.Sure && r.Stretches.Count > 1;
        var wrong = parts || (!r.Sure && heard.Count >= 60 && (late || (language == "en" && r.Heard <= lines.Count / 10)));   // another language may just be heard badly: its lines stay timed
        log.LogInformation("Lyrics timing for {Artist} - {Title}: {Result}, {Heard} of {Lines} lines found, {Words} words heard, {Ms} ms", t.Artist, t.Title,
            parts ? "another edition, " + string.Join(" / ", r.Stretches.Select(x => $"{x.OffsetMs} ms from line {x.From + 1}")) : wrong ? "not these times" : !r.Sure ? "not sure, left alone" : $"{offset} ms",
            r.Heard, lines.Count, heard.Count, sw.ElapsedMilliseconds);
        try
        {
            if (wrong) SafeFile.Write(FitPath(t), JsonSerializer.Serialize(new MadeFile(parts ? r.Lines : [], DateTime.UtcNow)));
            else System.IO.File.Delete(FitPath(t));
        }
        catch (IOException) { }
        // moved by hand to make up for the old timing: that is put right now
        if (offset != 0 || parts) lyrics?.SetNudge(t, 0);
        Save(new(offset, r.Heard, lines.Count, first, DateTime.UtcNow, BaseLines: lines.Take(40).Select(x => x.TimeMs).ToList(), Wrong: wrong, Rule: Now, Moved: offset != 0 || parts));
        Done?.Invoke(Key(t));
    }

    // ---- lyrics lined up by ear, line by line (owner, 21 Dec, 3l3: "…") ----

    string FitPath(Track t) => Path.Combine(dir, Key(t) + ".fit");

    /// <summary>The song's lyrics lined up line by line to what Whisper heard in the whole song (<see cref="LyricsSync.Fit"/>), for a song whose
    /// lyrics are timed for another version (<see cref="Wrong"/>); null until done, or when they could not be lined up (plain words then). A song
    /// marked wrong before this existed is lined up on the first ask.</summary>
    public Lyrics? Fitted(UserSession s, Track t, Lyrics l)
    {
        try
        {
            if (System.IO.File.Exists(FitPath(t)) && JsonSerializer.Deserialize<MadeFile>(System.IO.File.ReadAllText(FitPath(t))) is { } m)
                // could not be lined up: the words heard in this very recording, timed to it, rather than plain words that drift (owner, 21 Dec, 3m7:
                // Heads Will Roll (A-Trak Remix) switched halfway to plain lines "…"); made once, in the background, if not yet
                // ...but when those sound like the song's own lyrics at their own times, Whisper only misheard the words: the real ones are shown (3l3)
                return m.Lines.Count > 0 ? new Lyrics(m.Lines, true, l.Source)
                    // not one line made out in the whole song (Bangarang on the live site, 31 Dec): that says nothing against them either
                    : Made(s, t) is not { } made ? HeardNothing(t) && !LyricsTiming.RunsPastEnd(l.Lines, t.DurationMs) ? new Lyrics([.. l.Lines], true, l.Source) : null
                    : LyricsSync.SoundsRight(l.Lines, made.Lines) ? new Lyrics([.. l.Lines], true, l.Source)
                    // never the misheard words themselves in place of lyrics that are known (4p6): the song's own words at the times heard, or plain ones
                    : LyricsSync.InOwnWords(l.Lines, made.Lines) is { } mine ? new Lyrics(mine, true, l.Source)
                    // hardly a word made out: that says nothing against the lyrics, they follow the song at their own times (4x2)
                    : LyricsSync.HardlyHeard(l.Lines, made.Lines) && !LyricsTiming.RunsPastEnd(l.Lines, t.DurationMs) ? new Lyrics([.. l.Lines], true, l.Source) : null;
        }
        catch (Exception) { }
        if (whisper is null || !Wrong(t) || t.DurationMs <= 0 || t.DurationMs > MadeLongest.TotalMilliseconds) return null;
        var key = "fit:" + Key(t);
        if (!queued.TryAdd(key, false)) return null;
        _ = Task.Run(async () =>
        {
            await one.WaitAsync();
            try { if (await ReadSong(s, t) is { } bytes) await FitWhole(t, l, bytes); }
            catch (Exception e) { log.LogInformation("Lyrics lined up by ear for {Title}: {Kind}", t.Title, e.GetType().Name); }
            finally { one.Release(); queued.TryRemove(key, out _); }
        });
        return null;
    }

    async Task FitWhole(Track t, Lyrics l, byte[] bytes)
    {
        var sw = Stopwatch.StartNew();
        if (await Mp3Clip(bytes, 0, MadeLongest.TotalSeconds) is not { } mp3 || await Hear(mp3, TimeSpan.FromMinutes(10), LyricsSync.Language(l.Lines.Select(x => x.Text))) is not { } heard) return;   // asked again next time
        var fit = LyricsSync.Fit(l.Lines.Where(x => x.TimeMs >= 0 && x.Text.Length > 0).ToList(), heard);
        try { SafeFile.Write(FitPath(t), JsonSerializer.Serialize(new MadeFile(fit ?? [], DateTime.UtcNow))); } catch (IOException) { }
        log.LogInformation("Lyrics lined up by ear for {Artist} - {Title}: {Result}, {Words} words heard, {Ms} ms", t.Artist, t.Title,
            fit is null ? "could not be lined up (plain words)" : $"{fit.Count} lines", heard.Count, sw.ElapsedMilliseconds);
        if (fit is not null) Done?.Invoke(Key(t));
    }

    // ---- the moment of every word (3t1: words fill with light, only when timed perfectly) ----

    sealed record WordsFile(List<LyricsWords.SungLine> Lines, DateTime At);
    string WordsPath(Track t) => Path.Combine(dir, Key(t) + ".words");
    /// <summary>A song without (right) word times is asked about again after this long: more songs get them all the time.</summary>
    public static readonly TimeSpan WordsRetry = TimeSpan.FromDays(60);
    const double WordsClip = 45;

    /// <summary>The lyrics with the moment of every word, in the song's own time, or null. The first ask looks for word times and, when there are any,
    /// listens to two stretches of the song, one early and one late: only times heard to be right in both are kept.</summary>
    public Lyrics? Worded(UserSession s, Track t, Lyrics l)
    {
        try
        {
            if (System.IO.File.Exists(WordsPath(t)) && JsonSerializer.Deserialize<WordsFile>(System.IO.File.ReadAllText(WordsPath(t))) is { } w)
            {
                if (w.Lines.Count > 0) return LyricsWords.Put(l, w.Lines);
                if (DateTime.UtcNow - w.At < WordsRetry) return null;
            }
        }
        catch (Exception) { }
        if (whisper is null || lyrics is null || !l.Synced || t.DurationMs <= 0 || t.DurationMs > MadeLongest.TotalMilliseconds) return null;
        var key = "words:" + Key(t);
        if (!queued.TryAdd(key, false)) return null;
        _ = Task.Run(async () =>
        {
            try { await FindWords(s, t, l); }
            catch (Exception e) { log.LogInformation("Lyrics word by word for {Title}: {Kind}", t.Title, e.GetType().Name); }
            finally { queued.TryRemove(key, out _); }
        });
        return null;
    }

    async Task FindWords(UserSession s, Track t, Lyrics l)
    {
        await web.WaitAsync();
        List<List<LyricsWords.SungLine>>? copies;
        try { copies = await lyrics!.WordTimesAsync(t); } finally { web.Release(); }
        if (copies is null) return;   // could not be asked: the next look asks again
        void Save(List<LyricsWords.SungLine> lines)
        {
            Directory.CreateDirectory(dir);
            try { SafeFile.Write(WordsPath(t), JsonSerializer.Serialize(new WordsFile(lines, DateTime.UtcNow))); } catch (IOException) { }
        }
        if (LyricsWords.Best(l, copies) is not { } sung) { Save([]); return; }
        await one.WaitAsync();
        try { await HearWords(s, t, l, sung, Save); } finally { one.Release(); }
    }

    /// <summary>Holds the word times against the song itself; the listening's one turn is held.</summary>
    async Task HearWords(UserSession s, Track t, Lyrics l, List<LyricsWords.SungLine> sung, Action<List<LyricsWords.SungLine>> Save)
    {
        if (await ReadSong(s, t) is not { } bytes) return;
        async Task<(bool Asked, LyricsWords.Fit? Fit)> Listen(double from)
        {
            if (await Mp3Clip(bytes, from, WordsClip) is not { } mp3 || await Hear(mp3, language: LyricsSync.Language(l.Lines.Select(x => x.Text))) is not { } heard) return (false, null);
            return (true, LyricsWords.Check(sung, [.. heard.Select(h => h with { AtMs = h.AtMs + (long)(from * 1000) })]));
        }
        // where the singing starts, and the last stretch that is sung from its first second
        var first = Math.Max(0, sung[0].At / 1000.0 - 3); var last = Math.Max(first, sung[^1].At / 1000.0 - WordsClip + 5);
        var early = await Listen(first);
        var late = early.Fit is null ? early : await Listen(last);
        if (!early.Asked || !late.Asked) return;   // Whisper down: asked again next time
        var off = LyricsWords.Offset(early.Fit, late.Fit);
        log.LogInformation("Lyrics word by word for {Artist} - {Title}: {Result}", t.Artist, t.Title,
            off is { } o ? $"{early.Fit!.Words + late.Fit!.Words} words heard in time, moved {o} ms" : "not surely in time, whole lines instead");
        Save(off is { } ms ? LyricsWords.Shift(sung, ms) : []);
        if (off is not null) Done?.Invoke(Key(t));
    }

    // ---- lyrics made by ear (owner, 9 Dec: remixes and little-known songs had "No lyrics") ----

    /// <summary>Longer than this is a mix or a set, not a song: not made (Whisper would take many minutes over it).</summary>
    public static readonly TimeSpan MadeLongest = TimeSpan.FromMinutes(10);
    /// <summary>A song Whisper heard no words in (an instrumental) is asked about again after this long.</summary>
    public static readonly TimeSpan MadeRetry = TimeSpan.FromDays(30);
    sealed record MadeFile(List<LyricLine> Lines, DateTime At);
    string MadePath(Track t) => Path.Combine(dir, Key(t) + ".made");

    /// <summary>The song's lyrics made by ear, or null; the first ask starts making them in the background, one song at a time, through the same
    /// memory-capped Whisper container as the timing check (1.5 GB, two cores: it can never take the server's memory).</summary>
    public Lyrics? Made(UserSession s, Track t)
    {
        try
        {
            if (System.IO.File.Exists(MadePath(t)) && JsonSerializer.Deserialize<MadeFile>(System.IO.File.ReadAllText(MadePath(t))) is { } m)
            {
                if (m.Lines.Count > 0) return new Lyrics(MadeLyrics.Clean(m.Lines), true, MadeLyrics.Source);
                if (DateTime.UtcNow - m.At < MadeRetry) return null;
            }
        }
        catch (Exception) { }
        if (whisper is null || t.DurationMs <= 0 || t.DurationMs > MadeLongest.TotalMilliseconds) return null;
        var key = "made:" + Key(t);
        if (!queued.TryAdd(key, false)) return null;
        _ = Task.Run(async () =>
        {
            await one.WaitAsync();
            try { await Make(s, t); }
            catch (Exception e) { log.LogInformation("Lyrics by ear for {Title}: {Kind}", t.Title, e.GetType().Name); }
            finally { one.Release(); queued.TryRemove(key, out _); }
        });
        return null;
    }

    /// <summary>The song was listened to and not one line could be made out (not the same as: not listened to yet).</summary>
    bool HeardNothing(Track t) => System.IO.File.Exists(MadePath(t)) && JsonSerializer.Deserialize<MadeFile>(System.IO.File.ReadAllText(MadePath(t))) is { Lines.Count: 0 };

    async Task Make(UserSession s, Track t)
    {
        Directory.CreateDirectory(dir);
        var sw = Stopwatch.StartNew();
        void Save(List<LyricLine> lines) { try { SafeFile.Write(MadePath(t), JsonSerializer.Serialize(new MadeFile(lines, DateTime.UtcNow))); } catch (IOException) { } }
        if (await ReadSong(s, t) is not { } bytes || await Mp3Clip(bytes, 0, MadeLongest.TotalSeconds) is not { } mp3) return;
        if (await Segments(mp3, vad: true) is not { } segs) return;   // Whisper down or slow: asked again on the next look
        // nothing heard with voice detection on: it can take singing over a loud beat for music and skip it all (Heads Will Roll (A-Trak Remix), 3m7)
        if (AskWithoutVad(segs) && await Segments(mp3, vad: false) is { } all) segs = all;
        var lines = MadeLyrics.Lines(segs);
        Save(lines);
        log.LogInformation("Lyrics by ear for {Artist} - {Title}: {Lines} lines from {Segments} heard, {Ms} ms", t.Artist, t.Title, lines.Count, segs.Count, sw.ElapsedMilliseconds);
        Done?.Invoke(Key(t));   // (also with not a word heard: an open player waits for this to give the words it has their places, 4x2)
    }

    /// <summary>Whisper's timed segments of the whole song, or null (down, no answer in 10 minutes).</summary>
    /// <summary>Whisper's question: with voice detection, long stretches of music are skipped; without it, every second is listened to.</summary>
    public static string AsrQuery(bool vad) => "/asr?task=transcribe&output=json&encode=true" + (vad ? "&vad_filter=true" : "");
    /// <summary>Whether to ask again with voice detection off: it heard nothing at all.</summary>
    public static bool AskWithoutVad(IReadOnlyList<MadeLyrics.Segment> heard) => heard.Count(g => g.Text.Trim().Length > 0) == 0;

    async Task<List<MadeLyrics.Segment>?> Segments(byte[] mp3, bool vad)
    {
        try
        {
            using var form = new MultipartFormDataContent();
            var file = new ByteArrayContent(mp3); file.Headers.ContentType = new("audio/mpeg");
            form.Add(file, "audio_file", "song.mp3");
            using var http = hf.CreateClient("whisper");
            http.Timeout = TimeSpan.FromMinutes(10);
            // the language is Whisper's own guess (a song can be in any), and voice activity detection skips the long stretches of music
            using var res = await http.PostAsync(whisper + AsrQuery(vad), form);
            if (!res.IsSuccessStatusCode) { log.LogInformation("Lyrics by ear: Whisper answered {Status}", (int)res.StatusCode); return null; }
            var o = System.Text.Json.Nodes.JsonNode.Parse(await res.Content.ReadAsStringAsync());
            return [.. (o?["segments"] as System.Text.Json.Nodes.JsonArray ?? []).OfType<System.Text.Json.Nodes.JsonObject>()
                .Where(g => g["start"] is not null && g["text"] is not null)
                .Select(g => new MadeLyrics.Segment(g["start"]!.GetValue<double>(), g["text"]!.GetValue<string>(), g["no_speech_prob"]?.GetValue<double>() ?? 0))];
        }
        catch (Exception e) { log.LogInformation("Lyrics by ear: Whisper failed ({Kind})", e.GetType().Name); return null; }
    }

    /// <summary>The words Whisper hears in [mp3] and when each starts (ms into the clip), or null (Whisper down, no answer in 5 minutes).</summary>
    /// <summary>[language]: what the song is sung in (<see cref="LyricsSync.Language"/>), or null: the listener works it out.</summary>
    async Task<List<LyricsSync.Heard>?> Hear(byte[] mp3, TimeSpan? wait = null, string? language = "en")
    {
        try
        {
            using var form = new MultipartFormDataContent();
            var file = new ByteArrayContent(mp3); file.Headers.ContentType = new("audio/mpeg");
            form.Add(file, "audio_file", "clip.mp3");
            using var http = hf.CreateClient("whisper");
            http.Timeout = wait ?? TimeSpan.FromMinutes(5);
            using var res = await http.PostAsync(whisper + "/asr?task=transcribe" + (language is null ? "" : "&language=" + language) + "&output=json&word_timestamps=true&encode=true", form);
            if (!res.IsSuccessStatusCode) { log.LogInformation("Lyrics timing: Whisper answered {Status}", (int)res.StatusCode); return null; }
            var o = System.Text.Json.Nodes.JsonNode.Parse(await res.Content.ReadAsStringAsync());
            // this server puts the words in a list of their own; others under each segment
            var words = o?["words"] as System.Text.Json.Nodes.JsonArray
                ?? new System.Text.Json.Nodes.JsonArray([.. (o?["segments"] as System.Text.Json.Nodes.JsonArray ?? []).OfType<System.Text.Json.Nodes.JsonObject>()
                    .SelectMany(sg => (sg["words"] as System.Text.Json.Nodes.JsonArray ?? []).Select(w => w?.DeepClone()))]);
            return [.. words.OfType<System.Text.Json.Nodes.JsonObject>()
                .Where(w => w["word"] is not null && w["start"] is not null)
                .Select(w => new LyricsSync.Heard(w["word"]!.GetValue<string>(), (long)(w["start"]!.GetValue<double>() * 1000)))];
        }
        catch (Exception e) { log.LogInformation("Lyrics timing: Whisper failed ({Kind})", e.GetType().Name); return null; }
    }

    /// <summary>[seconds] of the song from [from] s as a small mono MP3 for Whisper (16 kHz, 48 kb/s), or null (no ffmpeg, a file it can't read).</summary>
    static async Task<byte[]?> Mp3Clip(byte[] song, double from, double seconds)
    {
        var tmp = Path.Combine(Path.GetTempPath(), "flacie-lyrics-" + Guid.NewGuid().ToString("N"));
        try
        {
            await System.IO.File.WriteAllBytesAsync(tmp, song);
            var psi = new ProcessStartInfo(AudioLevels.Ffmpeg) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
            foreach (var a in new[] { "-v", "error", "-nostdin", "-ss", from.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture), "-t", seconds.ToString(System.Globalization.CultureInfo.InvariantCulture),
                "-i", tmp, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", "-f", "mp3", "pipe:1" }) psi.ArgumentList.Add(a);
            using var p = Process.Start(psi);
            if (p is null) return null;
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            using var outp = new MemoryStream();
            var err = p.StandardError.ReadToEndAsync(limit.Token);
            try { await p.StandardOutput.BaseStream.CopyToAsync(outp, limit.Token); await p.WaitForExitAsync(limit.Token); }
            catch (OperationCanceledException) { try { p.Kill(true); } catch (Exception) { } return null; }
            _ = await err;
            return p.ExitCode == 0 && outp.Length > 1000 ? outp.ToArray() : null;
        }
        catch (System.ComponentModel.Win32Exception) { return null; }
        finally { try { System.IO.File.Delete(tmp); } catch (IOException) { } }
    }
}
