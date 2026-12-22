using System.Collections.Concurrent;
using System.Text;
using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>What ffprobe read of a file through the file mover. <see cref="Gone"/>: the file mover says there is no such file.</summary>
public sealed record ProbeFacts(string Codec, int SampleRate, int BitDepth, long Size, long DurationMs, bool Gone = false);

/// <summary>What the Soulseek fetch of an upgrade filed: the playable track, its path under the file mover's root, and the size the peer said it is
/// (the bytes on disk must match it before the old file is retired).</summary>
/// <param name="BetterLossy">No lossless copy anywhere: a 320 kbps one, better than the streamed copy it replaces (owner, 9 Dec: "…").</param>
/// <param name="Peer">The Soulseek peer it came from, and <paramref name="RemoteFile"/> its file there: remembered when the copy turns out a fake.</param>
public sealed record UpgradeCopy(Track Track, string File, long ExpectedBytes, bool BetterLossy = false, string? Peer = null, string? RemoteFile = null);

/// <summary>The fake-lossless check of a file (the helper's spectrum.py, through the file mover's /probe): an MP3 written out as FLAC keeps the MP3's
/// low-pass, a cliff in the spectrum at about 16 kHz (128 kbps) or 19-20 kHz (320 kbps). <see cref="CutoffHz"/> is where the cliff is.</summary>
public sealed record SpectrumVerdict(bool Fake, int CutoffHz, double CliffDb);

/// <summary>The parts of the file mover that smart downloads need beyond filing: whether it can retire a file (an older one can't), retiring one into
/// <c>.flacie-replaced/</c>, and reading a file's real facts. The upgrade worker's tests use a fake.</summary>
public interface IFileMover
{
    Task<bool> CanRetireAsync(CancellationToken ct = default);
    Task<bool> RetireAsync(string path, CancellationToken ct = default);
    /// <summary>Null when the file mover could not be asked or could not read the file; <see cref="ProbeFacts.Gone"/> when the file is not there.</summary>
    Task<ProbeFacts?> ProbeAsync(string path, CancellationToken ct = default);
    /// <summary>F23.4: empties the holding folder of files moved there over [days] ago; false when it could not.</summary>
    Task<bool> PurgeHeldAsync(int days, CancellationToken ct = default) => Task.FromResult(false);
    /// <summary>Whether this file mover can carry an old file's tags onto its new copy (an older one can't: then no upgrade runs).</summary>
    Task<bool> CanCarryTagsAsync(CancellationToken ct = default) => Task.FromResult(false);
    /// <summary>The old file's artist, title, album, album artist, date, track, disc and cover onto [to], its audio untouched (10 Dec: the library
    /// fixer's corrections to a lossy file must survive its upgrade). False when it could not.</summary>
    Task<bool> CarryTagsAsync(string from, string to, CancellationToken ct = default) => Task.FromResult(false);
    /// <summary>The fake-lossless check of a file; null when it could not be done (an older helper, an unreadable file): no verdict is not a fake.</summary>
    Task<SpectrumVerdict?> SpectrumAsync(string path, CancellationToken ct = default) => Task.FromResult<SpectrumVerdict?>(null);
    /// <summary>Why the last tag carry or retire failed, in the helper's own words (13 Dec: 46 upgrades failed and nothing said why); null after a success.</summary>
    string? LastError => null;
    /// <summary>The last retire got no answer (a timeout, a dropped connection): it may have been done all the same.</summary>
    bool Unanswered => false;
}

/// <summary>The real file mover (ipodsync/tools/filemove/server.py), at the address and key in the person's download services.</summary>
public sealed class FileMoverClient(HttpClient http, string url, string key) : IFileMover
{
    string Base => url.TrimEnd('/');

    // what each file mover answered to GET /health, kept ten minutes: asked before every quick download and every upgrade
    static readonly ConcurrentDictionary<string, (long At, HashSet<string> Routes)> Health = new();

    HttpRequestMessage Req(HttpMethod m, string path, JsonObject? body = null)
    {
        var r = new HttpRequestMessage(m, Base + path);
        r.Headers.TryAddWithoutValidation("X-Api-Key", key);
        if (body is not null) r.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        return r;
    }

    /// <summary>True when this file mover lists "retire" in GET /health. A file mover from before smart downloads has no /health at all (404), so it
    /// answers false and nothing that needs a file moved aside runs: no upgrades, and no racing of sources whose copies can't be stopped.</summary>
    public Task<bool> CanRetireAsync(CancellationToken ct = default) => HasRouteAsync("retire", ct);

    public Task<bool> CanCarryTagsAsync(CancellationToken ct = default) => HasRouteAsync("carry-tags", ct);

    async Task<bool> HasRouteAsync(string route, CancellationToken ct)
    {
        if (Base.Length == 0) return false;
        var now = Environment.TickCount64;
        if (Health.TryGetValue(Base, out var h) && now - h.At < 600_000) return h.Routes.Contains(route);
        var have = new HashSet<string>();
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct); limit.CancelAfter(TimeSpan.FromSeconds(10));
            using var req = Req(HttpMethod.Get, "/health");
            using var res = await http.SendAsync(req, limit.Token);
            if (res.IsSuccessStatusCode && JsonNode.Parse(await res.Content.ReadAsStringAsync(limit.Token))?["routes"] is JsonArray routes)
                foreach (var r in routes) if (r is JsonValue v && v.TryGetValue<string>(out var s)) have.Add(s);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { return false; }   // unreachable just now: asked again next time, nothing remembered
        Health[Base] = (now, have);
        return have.Contains(route);
    }

    public async Task<bool> CarryTagsAsync(string from, string to, CancellationToken ct = default)
    {
        try
        {
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct); limit.CancelAfter(TimeSpan.FromMinutes(5));
            using var req = Req(HttpMethod.Post, "/carry-tags", new JsonObject { ["from"] = from, ["to"] = to });
            using var res = await http.SendAsync(req, limit.Token);
            return await Kept(res, limit.Token);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception e) { LastError = e is OperationCanceledException ? "no answer in 5 minutes" : e.Message; return false; }
    }

    public async Task<bool> RetireAsync(string path, CancellationToken ct = default)
    {
        try
        {
            Unanswered = false;
            using var req = Req(HttpMethod.Post, "/retire", new JsonObject { ["path"] = path });
            using var res = await http.SendAsync(req, ct);
            return await Kept(res, ct);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception e) { LastError = e.Message; Unanswered = true; return false; }
    }

    public string? LastError { get; private set; }
    public bool Unanswered { get; private set; }

    // a refusal keeps the helper's reason ({"error": ...}) with its status; a success clears it
    async Task<bool> Kept(HttpResponseMessage res, CancellationToken ct)
    {
        if (res.IsSuccessStatusCode) { LastError = null; return true; }
        string? said = null;
        try { said = JsonNode.Parse(await res.Content.ReadAsStringAsync(ct))?["error"]?.GetValue<string>(); } catch (Exception) { }
        LastError = $"HTTP {(int)res.StatusCode}" + (string.IsNullOrWhiteSpace(said) ? "" : $": {said}");
        return false;
    }

    public async Task<bool> PurgeHeldAsync(int days, CancellationToken ct = default)
    {
        try
        {
            using var req = Req(HttpMethod.Post, "/purge", new JsonObject { ["days"] = days });
            using var res = await http.SendAsync(req, ct);
            return res.IsSuccessStatusCode;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { return false; }
    }

    public async Task<ProbeFacts?> ProbeAsync(string path, CancellationToken ct = default)
    {
        try
        {
            using var req = Req(HttpMethod.Post, "/probe", new JsonObject { ["path"] = path });
            using var res = await http.SendAsync(req, ct);
            if ((int)res.StatusCode == 404) return new ProbeFacts("", 0, 0, 0, 0, Gone: true);
            if (!res.IsSuccessStatusCode || JsonNode.Parse(await res.Content.ReadAsStringAsync(ct)) is not JsonObject j) return null;
            int I(string k) => j[k] is JsonValue v && v.TryGetValue<int>(out var i) ? i : 0;
            long L(string k) => j[k] is JsonValue v && v.TryGetValue<long>(out var i) ? i : 0;
            return new ProbeFacts(j["codec"]?.GetValue<string>() ?? "", I("sampleRate"), I("bitDepth"), L("size"), L("durationMs"));
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { return null; }
    }

    public async Task<SpectrumVerdict?> SpectrumAsync(string path, CancellationToken ct = default)
    {
        try
        {
            // the helper's /probe does it when asked ("spectrum": true); the file mover passes the body on as it is
            using var req = Req(HttpMethod.Post, "/probe", new JsonObject { ["path"] = path, ["spectrum"] = true });
            using var res = await http.SendAsync(req, ct);
            if (!res.IsSuccessStatusCode || JsonNode.Parse(await res.Content.ReadAsStringAsync(ct)) is not JsonObject j || j["spectrum"] is not JsonObject sp) return null;
            if (sp["cutoffHz"] is null) return null;   // too short to tell, or the check failed
            return new SpectrumVerdict(sp["fake"]?.GetValue<bool>() == true, sp["cutoffHz"]!.GetValue<int>(), sp["cliffDb"]?.GetValue<double>() ?? 0);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch (Exception) { return null; }
    }
}
