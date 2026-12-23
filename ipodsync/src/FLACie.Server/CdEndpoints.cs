using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// An audio CD's files, ready to burn (4e6, 23 Dec): every song as 44.1 kHz 16 bit stereo WAV and as loud as the others, the cue sheet that a burning program
/// opens (order, gaps, the names for the car's display) and how to burn it. Sent as it is made, song by song, so nothing of the 800 MB stays on the server.
/// </summary>
public static class CdEndpoints
{
    /// <summary>One disc at a time for the whole server: it is ffmpeg's work, and music that plays goes first.</summary>
    static readonly SemaphoreSlim one = new(1, 1);
    static readonly TimeSpan SongLimit = TimeSpan.FromMinutes(5);

    /// <summary>Jellyfin's gain brings a song to a quiet reference (-18 LUFS); discs from a shop are louder, so the whole disc is lifted by this, with a limiter
    /// for the few peaks it would cut.</summary>
    public const double LiftDb = 5;

    /// <summary>What ffmpeg does to a song: its own gain, then 44.1 kHz with dither for the 16 bits. A song whose loudness nobody measured is left as it is.</summary>
    public static string Filter(double? gainDb) =>
        // (two channels by hand: ffmpeg's own way makes an old one-channel song 3 dB softer than the rest)
        "aformat=sample_fmts=fltp,pan=stereo|FL=FL+FC+0.7*BL+0.7*SL|FR=FR+FC+0.7*BR+0.7*SR," + (gainDb is { } g ? $"volume={Math.Clamp(g + LiftDb, -24, 18).ToString("0.##", CultureInfo.InvariantCulture)}dB,aresample=44100,alimiter=limit=0.96:level=false," : "")
        + "aresample=44100:dither_method=triangular,aformat=sample_fmts=s16";

    /// <summary>[from] as a CD's WAV in [to]; false when it can't be read (or there is no ffmpeg).</summary>
    public static async Task<bool> WavAsync(string from, string to, double? gainDb, CancellationToken ct)
    {
        try
        {
            var psi = new ProcessStartInfo(AudioLevels.Ffmpeg) { RedirectStandardError = true, UseShellExecute = false };
            foreach (var a in new[] { "-v", "error", "-nostdin", "-y", "-i", from, "-vn", "-map_metadata", "-1", "-af", Filter(gainDb), "-c:a", "pcm_s16le", "-fflags", "+bitexact", "-f", "wav", to }) psi.ArgumentList.Add(a);
            using var p = Process.Start(psi); if (p is null) return false;
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct); limit.CancelAfter(SongLimit);
            var err = p.StandardError.ReadToEndAsync(CancellationToken.None);
            try { await p.WaitForExitAsync(limit.Token); }
            catch (OperationCanceledException) { try { p.Kill(true); } catch (Exception) { } if (ct.IsCancellationRequested) throw; return false; }
            _ = await err;
            return p.ExitCode == 0 && new FileInfo(to).Length > 44;
        }
        catch (System.ComponentModel.Win32Exception) { return false; }
    }

    public static void Map(WebApplication app)
    {
        // which songs: ?from=1980&to=1999&discs=2, or ?playlist=<id> ("liked" too); &without=<path> for each one left out. Each disc comes with the link to its files
        app.MapGet("/api/cd/plan", async (HttpContext ctx, int? from, int? to, int? discs, string? playlist, SessionStore store, JellyfinClient jf, CdMaker maker) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            var without = ctx.Request.Query["without"].OfType<string>().Take(500).ToHashSet();
            if (await maker.PlanAsync(s, new(from ?? 0, to ?? 9999, discs ?? 1, playlist, without), ctx.RequestAborted) is not { } m) return Results.NotFound();
            return Results.Ok(new
            {
                name = m.Name, left = m.Left, fitsMs = CdPlan.DiscMs,
                discs = m.Discs.Select((d, i) => new { ms = d.Ms, link = maker.Link(s, m, i), songs = d.Songs.Select(t => new { path = t.Path, title = t.Title, artist = t.Artist, album = t.Album, durationMs = t.DurationMs, year = m.Year(t) }) }),
            });
        }).RateLimited("stream");

        // a disc's songs were handed over as a link (SaveLinks, as a page's Save does); its name is the disc's
        app.MapGet("/api/cd/{token}", async (HttpContext ctx, string token, SessionStore store, JellyfinClient jf, IHttpClientFactory hf, SaveLinks links) =>
        {
            if (await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s) return Results.Unauthorized();
            if (links.Find(token, s.Id) is not { } link) return Results.NotFound();
            if (CdPlan.Split(link.Paths.Select(s.FindByPath).OfType<Track>()) is not [var disc, ..]) return Results.NotFound();
            if (!await one.WaitAsync(TimeSpan.FromSeconds(5), ctx.RequestAborted)) return Results.Text("Another CD is being made. Try again in a few minutes.", statusCode: 503);
            var dir = Directory.CreateTempSubdirectory("flacie-cd-").FullName;
            try
            {
                ctx.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpBodyControlFeature>()!.AllowSynchronousIO = true;   // ZipArchive writes as it goes
                ctx.Response.ContentType = "application/zip"; ctx.Response.Headers.ContentDisposition = SaveLinks.Attachment(link.Name);
                using var zip = new ZipArchive(ctx.Response.Body, ZipArchiveMode.Create, leaveOpen: true);
                async Task Words(string name, string text) { await using var w = new StreamWriter(zip.CreateEntry(name).Open()); await w.WriteAsync(text); }
                var on = new List<Track>(); var missed = new List<string>();
                foreach (var t in disc.Songs)
                {
                    string src = Path.Combine(dir, "song"), wav = Path.Combine(dir, "song.wav");
                    try
                    {
                        if (!await ReadAsync(s, t, jf, hf, src, ctx.RequestAborted) || !await WavAsync(src, wav, t.GainDb, ctx.RequestAborted)) { missed.Add($"{t.Artist} - {t.Title}"); continue; }
                        on.Add(t);
                        await using var to = zip.CreateEntry(CdPlan.FileName(on.Count, t), CompressionLevel.NoCompression).Open();
                        await using var from = File.OpenRead(wav); await from.CopyToAsync(to, ctx.RequestAborted);
                    }
                    catch (Exception e) when (e is HttpRequestException or IOException && !ctx.RequestAborted.IsCancellationRequested) { missed.Add($"{t.Artist} - {t.Title}"); }
                    finally { File.Delete(src); File.Delete(wav); }
                }
                // last: only now is it known which songs are really on it, so the cue sheet never names a file that is not there
                var cue = FileNames.Clean(link.Name) + ".cue"; var made = new CdPlan.Disc(on);
                await Words(cue, CdPlan.Cue(link.Name, made)); await Words("How to burn this.txt", CdPlan.HowTo(cue, made));
                if (missed.Count > 0) await Words("Not on the disc.txt", "These songs could not be read just now, so they are not on this disc:\r\n" + string.Join("\r\n", missed));
            }
            catch (OperationCanceledException) { }
            finally { one.Release(); try { Directory.Delete(dir, true); } catch (IOException) { } }
            return Results.Empty;
        }).RateLimited("stream");
    }

    static async Task<bool> ReadAsync(UserSession s, Track t, JellyfinClient jf, IHttpClientFactory hf, string to, CancellationToken ct)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct); limit.CancelAfter(SongLimit);
        try
        {
            using var _ = JellyfinGate.Use(GatePriority.Prefetch);   // (Background would wait for as long as anyone listens)
            await using var file = File.Create(to);
            if (SaveLinks.RequestFor(s, t, jf) is { } ask)
            {
                using (ask) using (var res = await hf.CreateClient("media").SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, limit.Token))
                {
                    if (!res.IsSuccessStatusCode) return false;
                    await res.Content.CopyToAsync(file, limit.Token); return true;
                }
            }
            if (t.Source != TrackSource.Nas || s.Nas is not { } nas) return false;
            var rel = NasClient.RelPath(nas, t.Path); await NasClient.CopyRangeAsync(nas, rel, 0, await Task.Run(() => NasClient.Size(nas, rel), limit.Token), file, limit.Token);
            return true;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return false; }
    }
}
