using System.Net;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>Which of the optional helpers (docs/SELF-HOSTING.md, Extras) are really there. Each is a container of its own that a server may leave out, and its
/// address alone says nothing: the example compose file names them all and starts only the chosen ones. They are looked for at the start and every half minute, so
/// a button for one that is not there is not shown, nothing waits for it, and one switched on later appears by itself. One that was there counts as gone after
/// three looks in a row without an answer: a busy moment hides nothing. FLACIE_HELPER_WATCH=off trusts the addresses instead.</summary>
public sealed class HelperWatch(IHttpClientFactory hf, IConfiguration conf, ILogger<HelperWatch> log) : BackgroundService
{
    public const int Misses = 3;
    static readonly TimeSpan Every = TimeSpan.FromSeconds(30), Patience = TimeSpan.FromSeconds(3);
    readonly bool trust = conf["FLACIE_HELPER_WATCH"] == "off";

    sealed class Seen { public volatile bool Up; public int Missed; }
    readonly Seen hum = new(), remix = new(), voice = new(), lyrics = new();

    public bool Hum => trust || hum.Up;
    public bool Remix => trust || remix.Up;
    /// <summary>FLACie's own DJ voice (tools/kokoro).</summary>
    public bool Voice => trust || voice.Up;
    /// <summary>It has been heard from, not only trusted to be there.</summary>
    public bool VoiceSeen => voice.Up;
    /// <summary>Whisper. Its name is looked up and it is not asked anything: it may be a big thing that is only started when it is needed.</summary>
    public bool Lyrics => trust || lyrics.Up;
    /// <summary>The DJ's own voice has just been found.</summary>
    public event Action? VoiceFound;

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (trust) return;
        try
        {
            while (true)
            {
                await LookAsync(stop);
                await Task.Delay(Every, stop);
            }
        }
        catch (OperationCanceledException) { }
    }

    /// <summary>One look at all four.</summary>
    public async Task LookAsync(CancellationToken stop = default)
    {
        await Task.WhenAll(
            Look(hum, "hum to search", HumService.Address(conf), a => Answers(a + "/health", stop)),
            Look(remix, "making versions", RemixService.Address(conf), a => Answers(a + "/health", stop)),
            Look(voice, "the DJ's own voice", Dj.CloudflareVoice.KokoroAddress(conf), a => Answers(a + "/healthz", stop)),
            Look(lyrics, "lyrics timing", LyricsSyncService.Address(conf), a => Known(a, stop)));
    }

    async Task Look(Seen s, string name, string? address, Func<string, Task<bool>> there)
    {
        if (address is null) return;
        var was = s.Up;
        if (await there(address.TrimEnd('/'))) { s.Missed = 0; s.Up = true; }
        else if (++s.Missed >= Misses) s.Up = false;
        if (s.Up == was) return;
        log.LogInformation("Extras: {Name} is {State}", name, s.Up ? "on" : "off (its helper no longer answers)");
        if (s == voice && s.Up) VoiceFound?.Invoke();
    }

    async Task<bool> Answers(string url, CancellationToken stop)
    {
        using var soon = CancellationTokenSource.CreateLinkedTokenSource(stop); soon.CancelAfter(Patience);
        try { using var http = hf.CreateClient("helpers"); using var res = await http.GetAsync(url, soon.Token); return res.IsSuccessStatusCode; }
        catch (Exception) when (!stop.IsCancellationRequested) { return false; }
    }

    static async Task<bool> Known(string address, CancellationToken stop)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var u)) return false;
        using var soon = CancellationTokenSource.CreateLinkedTokenSource(stop); soon.CancelAfter(Patience);
        try { return (await Dns.GetHostAddressesAsync(u.DnsSafeHost, soon.Token)).Length > 0; }
        catch (Exception) when (!stop.IsCancellationRequested) { return false; }
    }

    /// <summary>GET /api/extras: what this server has, for the apps (a button for what is missing is left out) and for whoever set it up.</summary>
    public static void Map(WebApplication app) => app.MapGet("/api/extras", async (HttpContext ctx, SessionStore store, JellyfinClient jf, HumService hum, RemixService remix, Dj.CloudflareVoice dj, HelperWatch watch) =>
        await ApiEndpoints.CallerAsync(ctx, store, jf) is not { } s ? Results.Unauthorized()
            : Results.Json(new { hum = hum.Ready(s), remix = remix.Ready(s), djVoice = dj.Ready, lyricsTiming = LyricsSyncService.Address(app.Configuration) is not null && watch.Lyrics }));
}
