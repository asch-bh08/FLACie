using System.Diagnostics;

namespace FLACie.Server;

/// <summary>
/// Tap-to-ear's mid-song swap on the web (the phone's LosslessSwap.kt, same numbers): the stream and the lossless file are decoded here with ffmpeg
/// (a browser can't decode a piece out of the middle of a FLAC) and lined up by cross-correlation; a weak match means no swap.
/// </summary>
public static class LosslessAlign
{
    public const int Rate = 4_000;
    public const double MinScore = 0.85;   // measured 9 Dec: the same song 0.95-1.00 (YouTube AAC against the FLAC), its instrumental 0.74

    public sealed record Match(int LagSamples, double Score);

    public static Match? BestLag(float[] needle, float[] hay)
    {
        if (needle.Length == 0 || hay.Length < needle.Length) return null;
        var maxLag = hay.Length - needle.Length;
        var block = Math.Max(1, Rate / 100);
        var en = Envelope(needle, block); var eh = Envelope(hay, block);
        int coarse = 0; var coarseScore = -2.0;
        if (en.Length >= 4 && eh.Length >= en.Length)
            for (var l = 0; l <= eh.Length - en.Length; l++) { var s = Pearson(en, eh, l); if (s > coarseScore) { coarseScore = s; coarse = l; } }
        int from = Math.Clamp((coarse - 2) * block, 0, maxLag), to = Math.Clamp((coarse + 2) * block, 0, maxLag);
        int best = from; var bestScore = -2.0;
        for (var l = from; l <= to; l++) { var s = Pearson(needle, hay, l); if (s > bestScore) { bestScore = s; best = l; } }
        return new(best, bestScore);
    }

    public static float[] Envelope(float[] a, int block)
    {
        var e = new float[a.Length / block];
        for (var b = 0; b < e.Length; b++) { float sum = 0; for (var i = b * block; i < (b + 1) * block; i++) sum += Math.Abs(a[i]); e[b] = sum / block; }
        return e;
    }

    public static double Pearson(float[] a, float[] b, int off)
    {
        var n = a.Length; double sa = 0, sb = 0;
        for (var i = 0; i < n; i++) { sa += a[i]; sb += b[off + i]; }
        double ma = sa / n, mb = sb / n, num = 0, da = 0, db = 0;
        for (var i = 0; i < n; i++) { var x = a[i] - ma; var y = b[off + i] - mb; num += x * y; da += x * x; db += y * y; }
        return da <= 0 || db <= 0 ? 0 : num / Math.Sqrt(da * db);
    }

    public static double Rms(float[] a, int from, int n)
    {
        double s = 0; var end = Math.Min(a.Length, from + n);
        for (var i = from; i < end; i++) s += a[i] * a[i];
        return Math.Sqrt(s / Math.Max(1, n));
    }

    public static double MatchGain(double stream, double file) => stream <= 0 || file <= 0 ? 1 : Math.Clamp(stream / file, 0.71, 1.41);

    /// <summary>Ms to add to the stream's position for the same moment in the file, and the loudness match; null for no swap.</summary>
    public static (long OffsetMs, double Gain)? Offset(float[] stream, long streamAtMs, float[] file, long fileAtMs)
    {
        if (BestLag(stream, file) is not { } m || m.Score < MinScore) return null;
        return (fileAtMs + m.LagSamples * 1000L / Rate - streamAtMs, MatchGain(Rms(stream, 0, stream.Length), Rms(file, m.LagSamples, stream.Length)));
    }

    /// <summary>[durMs] of mono audio at <see cref="Rate"/> from [startMs] of [url] (ffmpeg seeks exactly), or null.</summary>
    public static async Task<float[]?> Decode(string url, string? header, long startMs, long durMs, CancellationToken ct)
    {
        var psi = new ProcessStartInfo(AudioLevels.Ffmpeg) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in new[] { "-nostdin", "-v", "error" }) psi.ArgumentList.Add(a);
        if (header is { Length: > 0 }) { psi.ArgumentList.Add("-headers"); psi.ArgumentList.Add(header + "\r\n"); }
        foreach (var a in new[] { "-ss", (startMs / 1000.0).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture), "-t", (durMs / 1000.0).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture),
                     "-i", url, "-ac", "1", "-ar", Rate.ToString(), "-f", "s16le", "-" }) psi.ArgumentList.Add(a);
        using var p = Process.Start(psi);
        if (p is null) return null;
        try
        {
            using var ms = new MemoryStream();
            var err = p.StandardError.ReadToEndAsync(ct);
            await p.StandardOutput.BaseStream.CopyToAsync(ms, ct);
            await p.WaitForExitAsync(ct); await err;
            var bytes = ms.GetBuffer(); var n = (int)ms.Length / 2;
            if (n < Rate) return null;
            var f = new float[n];
            for (var i = 0; i < n; i++) f[i] = BitConverter.ToInt16(bytes, i * 2) / 32768f;
            return f;
        }
        catch (OperationCanceledException) { try { p.Kill(true); } catch (Exception) { } return null; }
    }
}
