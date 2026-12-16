using System.Text.Json.Nodes;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>/api/hub: the project's notes for /hub.html, for a server admin only. They're read from the public repo, at most once a minute however many
/// look; nothing about this server or who is asking is sent. When GitHub can't be reached the last ones read are given again.</summary>
public static class HubApi
{
    const string Raw = "https://raw.githubusercontent.com/asch-bh08/FLACie/ui/living-sleeve/docs/", Commits = "https://api.github.com/repos/asch-bh08/FLACie/commits?sha=ui/living-sleeve&per_page=15";
    static readonly SemaphoreSlim Gate = new(1, 1);
    static JsonObject? last; static DateTime at;

    public static void Map(WebApplication app) =>
        app.MapGet("/api/hub", async (HttpContext ctx, SessionStore store, IConfiguration conf, IHttpClientFactory hf) =>
            !AdminAccess.Is(store.For(ctx.User), conf) ? Results.StatusCode(403) : await ReadAsync(hf) is { } o ? Results.Text(o.ToJsonString(), "application/json") : Results.StatusCode(502)).RequireAuthorization();

    static async Task<JsonObject?> ReadAsync(IHttpClientFactory hf)
    {
        await Gate.WaitAsync();
        try
        {
            if (last is not null && DateTime.UtcNow - at < TimeSpan.FromMinutes(1)) return last;
            using var c = hf.CreateClient("catalog");
            async Task<string> Get(string url) { try { return await c.GetStringAsync(url); } catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return ""; } }
            var got = await Task.WhenAll(Get(Raw + "waves/WORK-ORDER.md"), Get(Raw + "HANDOVER-RULES-AND-QUEUE.md"), Get(Raw + "waves/CHECK.md"), Get(Raw + "waves/NOW.md"), Get(Commits));
            if (got[0].Length == 0 || got[1].Length == 0) return last;
            JsonNode? J<T>(T x) => System.Text.Json.JsonSerializer.SerializeToNode(x, System.Text.Json.JsonSerializerOptions.Web);
            var log = new JsonArray();
            try
            {
                foreach (var n in JsonNode.Parse(got[4].Length > 0 ? got[4] : "[]")!.AsArray())
                    log.Add(new JsonObject { ["sha"] = n!["sha"]!.ToString()[..8], ["said"] = n["commit"]!["message"]!.ToString().Split('\n')[0], ["when"] = n["commit"]!["committer"]!["date"]!.ToString() });
            }
            catch (Exception e) when (e is System.Text.Json.JsonException or NullReferenceException or InvalidOperationException) { }
            last = new JsonObject { ["work"] = J(HubPage.WorkOrder(got[0])), ["queue"] = J(HubPage.Queue(got[1])), ["checks"] = J(HubPage.Checks(got[2])), ["now"] = J(HubPage.Now(got[3])), ["log"] = log, ["read"] = DateTime.UtcNow.ToString("O") };
            at = DateTime.UtcNow;
            return last;
        }
        finally { Gate.Release(); }
    }
}
