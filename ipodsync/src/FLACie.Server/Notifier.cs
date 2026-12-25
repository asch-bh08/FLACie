using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using FLACie.Core;
using Microsoft.AspNetCore.DataProtection;

namespace FLACie.Server;

/// <summary>What the server tells the admin about, and where (an ntfy server and topic). Kept in the server's data folder; the access token is stored encrypted.</summary>
public sealed class NotifyConfig
{
    public string Url { get; set; } = "";
    public string Topic { get; set; } = "";
    public string Token { get; set; } = "";       // protected; empty when none
    public bool Enabled { get; set; }
    public bool Imports { get; set; } = true;     // a playlist import finished
    public bool Charts { get; set; } = true;      // the daily charts run
    public bool LowSpace { get; set; } = true;    // downloads stopped for lack of space
    public bool SignIns { get; set; } = true;     // someone signed in
    public bool Started { get; set; } = true;     // the server started
    public bool Plays { get; set; } = true;       // someone plays music that Jellyfin does not already announce (NAS, direct fallback)
    public bool Downloads { get; set; } = true;   // a user's downloads finished (batched into one message)
    public bool JellyfinPlays { get; set; } = true;   // also announce plays that go through Jellyfin from FLACie Web (the Jellyfin watcher must ignore the device "FLACie Web", or every song is announced twice)
    /// <summary>People whose plays are never announced (their user name, any case); everything else about them still is (owner, 7 Nov: "…").</summary>
    public List<string> QuietPlays { get; set; } = [];
}

/// <summary>Sends notifications to an ntfy server (https://ntfy.sh/ or your own). Nothing is sent unless an admin has set it up and turned it on.</summary>
public sealed class Notifier
{
    readonly KeptFile<NotifyConfig> kept; readonly IHttpClientFactory hf; readonly IDataProtector protector; readonly ILogger<Notifier> log; readonly ActivityLog activity;
    readonly object gate = new();
    NotifyConfig cfg = new();
    public string LastResult { get; private set; } = "";
    public DateTime? LastAt { get; private set; }

    public Notifier(DataPaths paths, IHttpClientFactory hf, IDataProtectionProvider dp, IConfiguration conf, ILogger<Notifier> log, ActivityLog activity)
    {
        kept = new(Path.Combine(paths.Root, "notify.json")); this.hf = hf; protector = dp.CreateProtector("FLACie.Notify"); this.log = log; this.activity = activity;
        cfg = kept.Load() ?? new();
        // first start: take the address from the environment, so a Docker setup can hand it over
        if (cfg.Url.Length == 0 && conf["FLACIE_NTFY_URL"] is { Length: > 0 } u)
        {
            cfg.Url = u; cfg.Topic = conf["FLACIE_NTFY_TOPIC"] ?? ""; cfg.Enabled = cfg.Topic.Length > 0;
            if (conf["FLACIE_NTFY_TOKEN"] is { Length: > 0 } t) cfg.Token = Protect(t);
        }
        // the topic the owner reads: FLACIE_NTFY_TOPIC wins over an empty topic and over the old "FLACie" default (kept out of the source: a topic name is half a secret)
        if (conf["FLACIE_NTFY_TOPIC"] is { Length: > 0 } et && (cfg.Topic.Length == 0 || cfg.Topic == "FLACie")) cfg.Topic = et;
    }

    // a token goes into an Authorization header: a line break in a pasted token would start another header line, so control characters are dropped
    string Protect(string s) { try { return protector.Protect(new string(s.Where(c => !char.IsControl(c)).ToArray()).Trim()); } catch (Exception) { return ""; } }
    string Unprotect(string s) { try { return s.Length == 0 ? "" : protector.Unprotect(s); } catch (Exception) { return ""; } }

    // (a file that could not be read at the start shows its settings as soon as it can: saving the form then does not write defaults over them, 4k3)
    public NotifyConfig Current { get { lock (gate) { if (kept.Late() is { } late) cfg = late; return JsonSerializer.Deserialize<NotifyConfig>(JsonSerializer.Serialize(cfg))!; } } }
    public bool HasToken => Current.Token.Length > 0;

    /// <summary>Saves the settings. A null [newToken] keeps the saved one; an empty one removes it.</summary>
    public void Save(NotifyConfig c, string? newToken)
    {
        lock (gate)
        {
            if (kept.Late() is { } late) cfg = late;   // the token above all
            var token = newToken is null ? cfg.Token : newToken.Length == 0 ? "" : Protect(newToken.Trim());
            cfg = JsonSerializer.Deserialize<NotifyConfig>(JsonSerializer.Serialize(c))!;
            cfg.Url = cfg.Url.Trim().TrimEnd('/'); cfg.Topic = cfg.Topic.Trim().Trim('/'); cfg.Token = token;
            if (!kept.Save(() => cfg)) log.LogWarning("Saving notification settings failed");
        }
    }

    /// <summary>[user]'s plays are not announced (see <see cref="NotifyConfig.QuietPlays"/>).</summary>
    public bool PlaysQuietFor(string? user) => user is { Length: > 0 } u && Current.QuietPlays.Any(q => string.Equals(q.Trim(), u.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>Sends if this kind of notification is switched on. Never throws.</summary>
    public Task NotifyAsync(string kind, string title, string message, int priority = 3, string? tags = null)
    {
        var c = Current;
        var on = kind switch { "imports" => c.Imports, "charts" => c.Charts, "space" => c.LowSpace, "signin" => c.SignIns, "started" => c.Started, "plays" => c.Plays, "downloads" => c.Downloads, _ => true };
        return c.Enabled && on ? Task.Run(() => SendAsync(title, message, priority, tags)) : Task.CompletedTask;
    }

    /// <summary>Sends one message now, whatever the toggles say (the test button). Returns whether the server accepted it and what it said.</summary>
    public async Task<(bool Ok, string Message)> SendAsync(string title, string message, int priority = 3, string? tags = null)
    {
        var c = Current;
        if (c.Url.Length == 0 || c.Topic.Length == 0) return (false, "Add the ntfy address and a topic first.");
        // every message from FLACie is recognisable on a phone that also gets alerts from other tools
        if (!title.StartsWith(PlayTracker.TitlePrefix, StringComparison.Ordinal)) title = PlayTracker.TitlePrefix + title;
        try
        {
            var body = new JsonObject { ["topic"] = c.Topic, ["title"] = title, ["message"] = message, ["priority"] = Math.Clamp(priority, 1, 5) };
            if (!string.IsNullOrWhiteSpace(tags)) body["tags"] = new JsonArray(tags.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(t => (JsonNode)t!).ToArray());
            var json = body.ToJsonString(); var tok = Unprotect(c.Token);
            HttpRequestMessage Make()
            {
                var req = new HttpRequestMessage(HttpMethod.Post, c.Url) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
                if (tok.Length > 0) req.Headers.TryAddWithoutValidation("Authorization", "Bearer " + tok);
                return req;
            }
            using var http = hf.CreateClient("catalog");
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            // sent again only when it certainly did not arrive (refused connection, 429, 503: HttpRetry); after a 500 or a timeout it may have, and a
            // notification twice is worse than once. All within the same ten seconds.
            using var res = await HttpRetry.SendAsync(http, Make, RetryPolicy.Default, cts.Token);
            var ok = res.IsSuccessStatusCode;
            var msg = ok ? "Sent"
                : res.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden ? "ntfy rejected the token (needs write access to this topic)"
                : $"ntfy answered {(int)res.StatusCode} {res.ReasonPhrase}";
            LastResult = msg; LastAt = DateTime.UtcNow;
            if (!ok) activity.Add("alert", "", "Notification not sent: " + msg);
            return (ok, msg);
        }
        catch (Exception e)
        {
            var msg = e is TaskCanceledException ? "ntfy didn't answer in time" : e.Message;
            LastResult = msg; LastAt = DateTime.UtcNow;
            log.LogWarning("ntfy send failed: {Message}", msg);
            activity.Add("alert", "", "Notification not sent: " + msg);
            return (false, msg);
        }
    }
}
