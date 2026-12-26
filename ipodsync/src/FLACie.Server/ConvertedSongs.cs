using System.Collections.Concurrent;

namespace FLACie.Server;

/// <summary>
/// Songs Jellyfin converts on the way (WMA, APE ...; Opus and Ogg for Safari). As they came they had no length and no seeking, and Safari may refuse a song it cannot
/// ask for in parts. So the conversion is written to a file here while it plays: from then on, and at once for a song read ahead, it is an ordinary MP3 (3q8, 22 Dec).
/// Whole FLAC files are kept here too while they play (4n1): most have no table of where each second lies, so for one jump the browser asks for the file in up to a dozen
/// places in turn, and Jellyfin took its time over each: seconds of silence. From the copy they are answered at once.
/// One conversion a song however many ask; it stops when nobody has wanted it for a while. The files are temporary: gone at a restart, the least used first.
/// </summary>
public sealed class ConvertedSongs : IDisposable
{
    readonly ConcurrentDictionary<string, Job> jobs = new();
    const string Prefix = "flacie-converted-", InUse = "in-use";
    readonly string dir;
    readonly FileStream? mark;
    long clock;
    /// <summary>What the finished files may take together, and how long a conversion nobody waits for goes on.</summary>
    public long MaxBytes { get; init; } = 600L << 20;
    public TimeSpan Unwanted { get; init; } = TimeSpan.FromSeconds(10);
    /// <summary>How long Jellyfin may send nothing in the middle of a conversion before it is given up, so the next try starts a new one.</summary>
    public TimeSpan Stalled { get; init; } = TimeSpan.FromSeconds(30);

    public ConvertedSongs(string? root = null)
    {
        root ??= System.IO.Path.GetTempPath();
        ClearLeft(root);
        dir = System.IO.Path.Combine(root, Prefix + Guid.NewGuid().ToString("n"));
        if (OperatingSystem.IsWindows()) Directory.CreateDirectory(dir); else Directory.CreateDirectory(dir, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        // held open as long as this server runs, however it ends: that tells its folder from one left behind
        try { mark = new FileStream(System.IO.Path.Combine(dir, InUse), FileMode.CreateNew, FileAccess.Write, FileShare.None); } catch (IOException) { }
    }

    /// <summary>A server that was killed or crashed left its folder of converted songs (up to <see cref="MaxBytes"/>). A folder without a mark is from before there was one, or being made just now.</summary>
    static void ClearLeft(string root)
    {
        try
        {
            foreach (var old in Directory.GetDirectories(root, Prefix + "*"))
                try
                {
                    var held = System.IO.Path.Combine(old, InUse);
                    if (File.Exists(held)) new FileStream(held, FileMode.Open, FileAccess.ReadWrite, FileShare.None).Dispose();   // throws while its server runs
                    else if (DateTime.UtcNow - Directory.GetLastWriteTimeUtc(old) < TimeSpan.FromHours(1)) continue;
                    Directory.Delete(old, true);
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    public sealed class Job(string path)
    {
        internal readonly CancellationTokenSource Stop = new(TimeSpan.FromMinutes(15));
        internal readonly TaskCompletionSource<bool> OpenedSource = new(TaskCreationOptions.RunContinuationsAsynchronously), DoneSource = new(TaskCreationOptions.RunContinuationsAsynchronously);
        internal int Wanted; internal long Used, Written, Began = Environment.TickCount64;
        /// <summary>How long the file is, where Jellyfin said so (a file sent as it is; a conversion has no length yet), and what it is.</summary>
        public long Total { get; internal set; }
        public string ContentType { get; internal set; } = "application/octet-stream";
        /// <summary>True once the copy holds [from] and a little more, waiting for it while it is about to (at its speed so far, within [most]). Until its first bytes
        /// came it says no at once: Jellyfin is then asked for the part itself.</summary>
        public async Task<bool> HoldsAsync(long from, TimeSpan most, CancellationToken ct)
        {
            var until = Environment.TickCount64 + (long)most.TotalMilliseconds;
            while (true)
            {
                if (Done.IsCompleted) return Complete && Total > 0 && from < Total;
                long have = Interlocked.Read(ref Written), t = Environment.TickCount64;
                if (have == 0 || Total <= 0 || from >= Total) return false;
                var need = Math.Min(Total, from + (256 << 10)) - have;
                if (need <= 0) return true;
                if (t + need * Math.Max(1, t - Began) / have > until) return false;
                await Task.Delay(20, ct);
            }
        }
        internal volatile bool Gone;
        public string Path => path;
        /// <summary>True once Jellyfin sends the song; false when it did not.</summary>
        public Task<bool> Opened => OpenedSource.Task;
        /// <summary>True once the whole song is in the file; false when it broke off.</summary>
        public Task<bool> Done => DoneSource.Task;
        public bool Complete => Done.IsCompletedSuccessfully && Done.Result;
        public FileStream OpenRead() => new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 81920, true);
    }

    /// <summary>The song's conversion: the one there is, or a new one. Dispose what comes back when done with it.</summary>
    public Lease Want(string key, long durationMs, Func<CancellationToken, Task<HttpResponseMessage>> open)
    {
        lock (jobs)
        {
            if (!jobs.TryGetValue(key, out var job) || job.Gone)
            {
                jobs[key] = job = new Job(System.IO.Path.Combine(dir, Guid.NewGuid().ToString("n") + ".mp3"));
                var mine = job; _ = Task.Run(() => RunAsync(key, mine, durationMs, open));
            }
            job.Wanted++; job.Used = ++clock;
            return new Lease(this, key, job);
        }
    }

    public sealed class Lease(ConvertedSongs owner, string key, Job job) : IDisposable
    {
        int over;
        public Job Job => job;
        public void Dispose() { if (Interlocked.Exchange(ref over, 1) == 0) owner.LetGo(key, job); }
    }

    /// <summary>A play has begun and the file is [total] long: a copy of another length is of a file that was changed since, and goes.</summary>
    public void Changed(string key, long total) { lock (jobs) if (jobs.TryGetValue(key, out var job) && job.Total > 0 && job.Total != total) { Drop(key, job); job.Stop.Cancel(); if (job.Wanted == 0) Delete(job); } }

    void LetGo(string key, Job job)
    {
        lock (jobs) { if (--job.Wanted > 0) return; if (job.Done.IsCompleted) { if (job.Gone) Delete(job); return; } }
        _ = Task.Delay(Unwanted).ContinueWith(_ => { lock (jobs) { if (job.Wanted > 0 || job.Done.IsCompleted) return; Drop(key, job); } job.Stop.Cancel(); }, TaskScheduler.Default);
    }

    void Drop(string key, Job job) { job.Gone = true; if (jobs.TryGetValue(key, out var now) && now == job) jobs.TryRemove(key, out _); }

    async Task RunAsync(string key, Job job, long durationMs, Func<CancellationToken, Task<HttpResponseMessage>> open)
    {
        var whole = false;
        try
        {
            var ct = job.Stop.Token;
            using var res = await open(ct);
            if ((int)res.StatusCode != 200) return;
            job.ContentType = res.Content.Headers.ContentType?.ToString() ?? job.ContentType; job.Total = res.Content.Headers.ContentLength ?? 0; job.Began = Environment.TickCount64;
            if (job.Total > MaxBytes / 2) return;   // (an hour's mix in Hi-Res: it would push every other song out)
            await using var body = await res.Content.ReadAsStreamAsync(ct);
            await using var file = new FileStream(job.Path, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete, 1, true);
            var buf = new byte[81920]; byte[]? first = null; int n;
            // Jellyfin can go quiet with the connection still open; everyone asking for the song shares this conversion, so trying again found the same dead one
            using var quiet = CancellationTokenSource.CreateLinkedTokenSource(ct);
            while (true)
            {
                quiet.CancelAfter(Stalled);
                if ((n = await body.ReadAsync(buf, quiet.Token)) <= 0) break;
                quiet.CancelAfter(Timeout.InfiniteTimeSpan);
                first ??= buf.AsSpan(0, Math.Min(n, 4096)).ToArray();
                await file.WriteAsync(buf.AsMemory(0, n), ct);
                Interlocked.Add(ref job.Written, n);
                job.OpenedSource.TrySetResult(true);
            }
            whole = first is not null && (job.Total <= 0 || job.Written == job.Total) && IsWhole(first, job.Written, durationMs);
        }
        catch (Exception) { }
        finally
        {
            lock (jobs) { if (!whole) Drop(key, job); job.DoneSource.TrySetResult(whole); }
            job.OpenedSource.TrySetResult(false);
            if (whole) Trim(); else Delete(job);
        }
    }

    /// <summary>A conversion that died half way ends like a whole one; its length tells. Unknown length or bit rate: taken as whole.</summary>
    public static bool IsWhole(ReadOnlySpan<byte> start, long bytes, long durationMs)
    {
        var kbps = Mp3Kbps(start);
        return bytes > 0 && (durationMs <= 0 || kbps <= 0 || bytes * 8 / kbps >= durationMs * 95 / 100);
    }

    /// <summary>The bit rate in an MP3's first frame (after its ID3 tag); 0 when it is not there.</summary>
    static int Mp3Kbps(ReadOnlySpan<byte> b)
    {
        var at = b.Length > 10 && b[0] == 'I' && b[1] == 'D' && b[2] == '3' ? 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]) : 0;
        if (at + 4 > b.Length || b[at] != 0xFF || (b[at + 1] & 0xE6) != 0xE2) return 0;   // (layer III only)
        ReadOnlySpan<int> v1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0], v2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
        return ((b[at + 1] & 0x18) == 0x18 ? v1 : v2)[b[at + 2] >> 4];
    }

    /// <summary>Sends the song as it is being converted, from its start. False when the conversion broke off.</summary>
    public static Task<bool> FollowAsync(Job job, Stream to, CancellationToken ct) => FollowAsync(job, to, 0, long.MaxValue, ct);

    /// <summary>The same for a part of it: from byte [from] up to and including [last].</summary>
    public static async Task<bool> FollowAsync(Job job, Stream to, long from, long last, CancellationToken ct)
    {
        await using var file = job.OpenRead();
        file.Position = from;
        var buf = new byte[81920]; long sent = from;
        while (true)
        {
            var over = job.Done.IsCompleted;   // (looked at before reading: what was written before the end is still sent)
            int n;
            while (sent <= last && sent < Interlocked.Read(ref job.Written) && (n = await file.ReadAsync(buf.AsMemory(0, (int)Math.Min(buf.Length - 1, last - sent) + 1), ct)) > 0) { await to.WriteAsync(buf.AsMemory(0, n), ct); sent += n; }
            if (sent > last) return true;
            if (over) return job.Complete;
            await to.FlushAsync(ct);
            await Task.WhenAny(job.Done, Task.Delay(50, ct)); ct.ThrowIfCancellationRequested();
        }
    }

    void Trim()
    {
        lock (jobs)
        {
            var kept = jobs.Where(j => j.Value.Complete).OrderByDescending(j => j.Value.Used).ToList(); long sum = 0;
            foreach (var (key, job) in kept) { sum += job.Written; if (sum > MaxBytes && job.Wanted == 0) { Drop(key, job); Delete(job); } }
        }
    }

    static void Delete(Job job) { try { File.Delete(job.Path); } catch (Exception) { } }

    public void Dispose() { foreach (var j in jobs.Values) j.Stop.Cancel(); mark?.Dispose(); try { Directory.Delete(dir, true); } catch (Exception) { } }
}
