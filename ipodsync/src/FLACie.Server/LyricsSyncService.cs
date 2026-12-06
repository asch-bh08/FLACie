using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// Lines every song's synced lyrics up with its own recording (owner, 6 Dec: "fix it for every song, I don't think Spotify has this problem"). The first
/// time a song's lyrics are shown, and only when its lyric sources disagree (LRCLIB has it timed more than one way: owner, 6 Dec, "only ~2 of hundreds
/// are off"), about 90 seconds of it from where the singing starts go once to Whisper on frank (FLACIE_WHISPER_URL, the "whisper" container; never
/// Cloudflare, so the DJ's allowance is untouched). The words it hears and when (<see cref="LyricsSync"/>) say how far off the lyrics are, and that
/// offset is kept per song next to the lyrics' cache, for every account and the phone app (GET /api/lyrics-sync). One song at a time; a song that
/// could not be done (Whisper down, no answer) is tried again the next day. Gold Dust: LRCLIB's compilation timing 1.08 s late, the single's 0.07 s.
/// </summary>
public sealed class LyricsSyncService(JellyfinClient jf, IHttpClientFactory hf, DataPaths paths, IConfiguration conf, ILogger<LyricsSyncService> log) : ILyricsTiming
{
    /// <summary>What was worked out for one song: the offset to add to its lyrics (ms), how many lines agreed out of how many, the first line's time of
    /// the lyrics it was worked out on (so other copies of the lyrics can be lined up to it), and when.</summary>
    public sealed record Answer(long OffsetMs, int Agreeing, int Lines, long BaseFirstMs, DateTime At, bool Tried = false, List<long>? BaseLines = null);

    readonly string dir = Path.Combine(paths.Root, "lyrics");
    /// <summary>The Whisper service (onerahmet/openai-whisper-asr-webservice, its /asr), or null: no lyrics are lined up then.</summary>
    readonly string? whisper = (conf["FLACIE_WHISPER_URL"] ?? Environment.GetEnvironmentVariable("FLACIE_WHISPER_URL")) is { Length: > 0 } u ? u.TrimEnd('/') : null;
    readonly ConcurrentDictionary<string, byte> queued = new();
    readonly SemaphoreSlim one = new(1, 1);

    /// <summary>A song's lyrics timing was worked out: its key (<see cref="Key"/>).</summary>
    public event Action<string>? Done;

    public static string Key(Track t) => Convert.ToHexString(System.Security.Cryptography.MD5.HashData(System.Text.Encoding.UTF8.GetBytes(Matching.MatchKey(t))));
    string File(Track t) => Path.Combine(dir, Key(t) + ".sync");

    /// <summary>The song's answer, if worked out (a tried-and-failed one counts as none).</summary>
    public Answer? Known(Track t)
    {
        try { return System.IO.File.Exists(File(t)) && JsonSerializer.Deserialize<Answer>(System.IO.File.ReadAllText(File(t))) is { Tried: false } a ? a : null; }
        catch (Exception) { return null; }
    }

    /// <summary>
    /// The offset to show [l] with (ms; 0 until worked out, or when it can't be trusted), starting the work when it hasn't been done. [l] may be another
    /// copy of the lyrics than the one worked out on (the phone finds its own): its lines are lined up to that one first.
    /// </summary>
    public long OffsetFor(UserSession s, Track t, Lyrics l)
    {
        if (!l.Synced || l.Lines.Count(x => x.TimeMs >= 0 && x.Text.Length > 0) < 6) return 0;
        if (Known(t) is { } a) return a.OffsetMs == 0 ? 0 : a.OffsetMs + BaseShift(a, l);
        // only a song whose sources disagree is checked (the rest are right as they are)
        if (whisper is not null && l.Alts is { Count: > 0 }) Request(s, t, l);
        return 0;
    }

    /// <summary>How much later [l]'s lines are than the ones the answer was worked out on (0 for the same copy).</summary>
    static long BaseShift(Answer a, Lyrics l)
    {
        var first = l.Lines.FirstOrDefault(x => x.TimeMs >= 0 && x.Text.Length > 0)?.TimeMs ?? 0;
        return a.BaseFirstMs - first;
    }

    /// <summary>Starts working the song's timing out, once, in the background.</summary>
    public void Request(UserSession s, Track t, Lyrics l)
    {
        var key = Key(t);
        try { if (System.IO.File.Exists(File(t)) && JsonSerializer.Deserialize<Answer>(System.IO.File.ReadAllText(File(t))) is { } old && (!old.Tried || old.At.Date == DateTime.UtcNow.Date)) return; } catch (Exception) { }
        if (!queued.TryAdd(key, 0)) return;
        _ = Task.Run(async () =>
        {
            await one.WaitAsync();
            try { await Work(s, t, l); }
            catch (Exception e) { log.LogInformation("Lyrics timing for {Title}: {Kind}", t.Title, e.GetType().Name); }
            finally { one.Release(); queued.TryRemove(key, out _); }
        });
    }

    async Task Work(UserSession s, Track t, Lyrics l)
    {
        Directory.CreateDirectory(dir);
        var lines = l.Lines.Where(x => x.TimeMs >= 0 && x.Text.Length > 0).ToList();
        var first = lines[0].TimeMs;
        // from a few seconds before the first sung line (it may be early or late by up to 15 s), about 90 s of song
        var from = Math.Max(0, first - LyricsSync.MaxOffsetMs) / 1000.0;
        const double Seconds = 90;
        void Save(Answer a) { try { System.IO.File.WriteAllText(File(t), JsonSerializer.Serialize(a)); } catch (IOException) { } }
        if (await MediaEndpoints.ReadWhole(s, t, jf, hf, CancellationToken.None) is not { } bytes || await Mp3Clip(bytes, from, Seconds) is not { } mp3)
        { Save(new(0, 0, 0, first, DateTime.UtcNow, Tried: true)); return; }
        if (await Hear(mp3) is not { } heard)
        { Save(new(0, 0, 0, first, DateTime.UtcNow, Tried: true)); return; }
        var atSong = heard.Select(h => new LyricsSync.Heard(h.Word, h.AtMs + (long)(from * 1000))).ToList();
        var r = LyricsSync.Offset(lines, atSong);
        var use = LyricsSync.Use(r);
        log.LogInformation("Lyrics timing for {Artist} - {Title}: {Offset} ms ({Agree} of {Lines} lines agree, {Words} words heard){Used}",
            t.Artist, t.Title, r.OffsetMs, r.Agreeing, r.Lines, heard.Count, use == 0 ? ", not moved" : "");
        Save(new(use, r.Agreeing, r.Lines, first, DateTime.UtcNow, BaseLines: lines.Take(40).Select(x => x.TimeMs).ToList()));
        Done?.Invoke(Key(t));
    }

    /// <summary>The words Whisper hears in [mp3] and when each starts (ms into the clip), or null (Whisper down, no answer in 5 minutes).</summary>
    async Task<List<LyricsSync.Heard>?> Hear(byte[] mp3)
    {
        try
        {
            using var form = new MultipartFormDataContent();
            var file = new ByteArrayContent(mp3); file.Headers.ContentType = new("audio/mpeg");
            form.Add(file, "audio_file", "clip.mp3");
            using var http = hf.CreateClient("whisper");
            http.Timeout = TimeSpan.FromMinutes(5);
            using var res = await http.PostAsync(whisper + "/asr?task=transcribe&language=en&output=json&word_timestamps=true&encode=true", form);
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
