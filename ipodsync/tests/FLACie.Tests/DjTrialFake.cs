using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using FLACie.Server.Dj;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace FLACie.Tests;

/// <summary>
/// Workers AI on this PC, for the trial (DjTrial.cs): gives the written reply to each request, as tools or as a script, in the two shapes Cloudflare answers in.
/// The first model is always right; the second gives one wrong answer, one too slow, one that can't be read and one 429; every other takes <see cref="Pause"/>.
/// It writes down what it did, to lay beside the table.
/// </summary>
sealed class DjTrialFake : IAsyncDisposable
{
    public const string WrongOn = "ad this too my dinner list", SlowOn = "skip on to the miles davis one", GarbledOn = "can you order me a pizza", RefusedOn = "i need something with more energy";
    public static readonly TimeSpan Pause = TimeSpan.FromMilliseconds(120);
    public sealed record Did(string Model, bool Script, string Said, string What, int In, int Out);
    public readonly ConcurrentQueue<Did> Log = new(); public readonly ConcurrentQueue<string> Unknown = new(), Keys = new(); public readonly ConcurrentQueue<JsonObject> Bodies = new();
    /// <summary>Every call gets this status instead.</summary>
    public int? Always;
    readonly WebApplication app; readonly CancellationTokenSource gone = new(); readonly List<string> models; readonly Dictionary<string, JsonArray> replies;
    public string Url => app.Urls.First();

    DjTrialFake(IEnumerable<TrialModel> of)
    {
        models = of.Select(m => m.Id).ToList();
        replies = DjTrial.Requests().SelectMany(c => c["turns"]!.AsArray()).Where(t => t!["m"] is not null).GroupBy(t => (string)t!["say"]!).ToDictionary(g => g.Key, g => g.First()!["m"]!.AsArray());
        var b = WebApplication.CreateBuilder(); b.Logging.ClearProviders(); b.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        app = b.Build(); app.MapPost("/client/v4/accounts/{account}/ai/run/{**model}", AnswerAsync);
    }
    public static async Task<DjTrialFake> StartAsync(IEnumerable<TrialModel> of) { var f = new DjTrialFake(of); await f.app.StartAsync(); return f; }

    async Task AnswerAsync(HttpContext ctx, string model)
    {
        var body = (await JsonNode.ParseAsync(ctx.Request.Body))!.AsObject(); Bodies.Enqueue(body); Keys.Enqueue(ctx.Request.Headers.Authorization.ToString());
        var system = (string)body["messages"]![0]!["content"]!; var user = (string)body["messages"]![1]!["content"]!;
        var script = system.Contains("ONLY a small script"); var which = models.IndexOf(model);
        var said = user[(user.LastIndexOf("THE LISTENER SAID: ", StringComparison.Ordinal) + 19)..].Split('\n')[0].Trim().Trim('"');
        async Task Status(int code) { ctx.Response.StatusCode = code; await ctx.Response.WriteAsync("""{"success":false,"errors":[{"message":"no"}]}"""); }
        if (Always is { } always) { Log.Enqueue(new(model, script, said, "refused", 0, 0)); await Status(always); return; }
        if (which == 1 && said == RefusedOn) { Log.Enqueue(new(model, script, said, "refused", 0, 0)); await Status(429); return; }
        if (which == 1 && said == SlowOn)
        {
            Log.Enqueue(new(model, script, said, "late", 0, 0));
            try { using var end = CancellationTokenSource.CreateLinkedTokenSource(gone.Token, ctx.RequestAborted); await Task.Delay(TimeSpan.FromMinutes(1), end.Token); } catch (OperationCanceledException) { }
            return;
        }
        if (which > 1) await Task.Delay(Pause);
        if (!replies.TryGetValue(said, out var rounds)) { Unknown.Enqueue(said); await Status(500); return; }
        var round = user.Split("\nYOU SENT: ").Length - 1;
        var (what, reply) = which == 1 && said == WrongOn ? ("wrong", script ? "play(what=\"Hello\", kind=\"song\")" : """{"do":[{"tool":"play","what":"Hello","kind":"song"}]}""")
            : which == 1 && said == GarbledOn ? ("unreadable", "Sure! Let me think about what you would like.")
            : ("right", script ? Script(rounds) : round < rounds.Count ? rounds[round]!.ToJsonString() : "{}");
        var (pin, pout) = ((system.Length + user.Length) / 4, Math.Max(1, reply.Length / 4));
        Log.Enqueue(new(model, script, said, what, pin, pout));
        var result = new JsonObject { ["usage"] = new JsonObject { ["prompt_tokens"] = pin, ["completion_tokens"] = pout, ["total_tokens"] = pin + pout } };
        if (which == 1) result["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["role"] = "assistant", ["content"] = reply } }); else result["response"] = reply;
        ctx.Response.ContentType = "application/json"; await ctx.Response.WriteAsync(new JsonObject { ["result"] = result, ["success"] = true }.ToJsonString());
    }

    /// <summary>The same replies as one script.</summary>
    static string Script(JsonArray rounds)
    {
        static string Value(JsonNode v) => v.GetValueKind() switch { JsonValueKind.True => "\"yes\"", JsonValueKind.False => "\"no\"", JsonValueKind.Number => v.ToJsonString(), _ => "\"" + ((string)v!).Replace("\"", "\\\"") + "\"" };
        return string.Join("\n", rounds.Select(r => r!.AsObject()).SelectMany(r => r["do"] is JsonArray d
            ? d.Select(t => $"{t!["tool"]}({string.Join(", ", t.AsObject().Where(a => a.Key != "tool").Select(a => a.Key + "=" + Value(a.Value!)))})")
            : r.Select(a => $"{a.Key}({Value(a.Value!)})")));
    }

    public async ValueTask DisposeAsync() { gone.Cancel(); await app.DisposeAsync(); }
}
