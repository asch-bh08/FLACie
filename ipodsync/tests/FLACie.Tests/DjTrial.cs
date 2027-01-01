using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using FLACie.Core;
using FLACie.Server.Dj;

namespace FLACie.Tests;

/// <summary>A model of the trial: Cloudflare's price for it, where that was read and when, and what has to be sent along to keep it from thinking aloud (which would use up the words of its answer).</summary>
sealed record TrialModel(DjTextModel Price, string Source, string Read, bool ThinkingOff = false)
{
    public string Id => Price.Id;
    public string Short => Id[(Id.LastIndexOf('/') + 1)..];
}

static class TrialModels
{
    const string Prices = "https://developers.cloudflare.com/workers-ai/platform/pricing/", On = "2027-01-01";
    /// <summary>Cloudflare's price of 1,000 neurons above the free 10,000 a day, in dollars (same page, same day).</summary>
    public const double DollarsPer1000Neurons = 0.011;

    /// <summary>The list, in one place. All of them may be used on the free plan (none is on the page's list of models that need paid billing). The first <see cref="Usual"/> are
    /// tried when nothing else is said, the cheapest first, so that a day's allowance that runs out cuts off the dearest. Neurons per million tokens in and out.</summary>
    public static readonly IReadOnlyList<TrialModel> All =
    [
        new(new("@cf/ibm-granite/granite-4.0-h-micro", 1_542, 10_158), Prices, On),           // $0.017 in, $0.112 out per million tokens
        new(new("@cf/google/gemma-4-26b-a4b-it", 9_091, 27_273), Prices, On, ThinkingOff: true),   // $0.100, $0.300; enable_thinking: developers.cloudflare.com/workers-ai/get-started/workers-wrangler/
        new(new("@cf/meta/llama-3.3-70b-instruct-fp8-fast", 26_668, 204_805), Prices, On),    // $0.293, $2.253; the one the DJ writes its lines with (DjModels.Primary)
        new(new("@cf/meta/llama-4-scout-17b-16e-instruct", 24_545, 77_273), Prices, On),      // $0.270, $0.850
        new(new("@cf/mistralai/mistral-small-3.1-24b-instruct", 31_876, 50_488), Prices, On), // $0.351, $0.555
    ];
    public const int Usual = 3;
}

/// <summary>What came of one call to a model.</summary>
enum TrialCall { Read, Unreadable, Late, Refused }

/// <summary>The outcome of one model in one way.</summary>
sealed class TrialRow(TrialModel model, DjToolsMode mode)
{
    public TrialModel Model => model; public DjToolsMode Mode => mode;
    /// <summary>Requests (of the fixed list) tried; those the player got right; and of those, the ones where the model failed somewhere and FLACie's own rules saved it.</summary>
    public int Tried, Right, Saved;
    /// <summary>Things said that the model was asked about. A request of the list may be two or three of them; a plain command never gets there.</summary>
    public int Asked;
    /// <summary>Things said whose every call came back with its token count: the averages and the cost are over these.</summary>
    public int Counted;
    public long In, Out;
    public int Unreadable, Late, Refused;
    public List<double> Seconds = [];
    public List<string> Wrong = [];
    public string? Stopped;
    public double NeuronsPer1000 => Counted == 0 ? 0 : model.Price.Cost(In, Out) * 1000 / Counted;
    public double DollarsPer1000 => NeuronsPer1000 * TrialModels.DollarsPer1000Neurons / 1000;
}

/// <summary>One Workers AI model as the DJ's: the server's own request and reading of the answer, without its second model and its daily count, and with a note of every call.</summary>
sealed class TrialClient(HttpClient http, string baseUrl, string account, string token, TrialModel model, DjToolsMode mode, TrialBudget budget) : IDjAskModel
{
    public sealed record Note(TrialCall Call, int? In = null, int? Out = null);
    /// <summary>So many refusals one after the other: it will not get better today.</summary>
    public const int MostRefused = 5;
    readonly List<Task<Note>> calls = []; int refused;
    public string? Stopped { get; private set; }

    /// <summary>The calls since the last time, all of them finished: the engine stops waiting for a late one before it has ended here.</summary>
    public async Task<Note[]> TakeAsync() { Task<Note>[] l; lock (calls) { l = [.. calls]; calls.Clear(); } return await Task.WhenAll(l); }

    public Task<string?> AskAsync(string system, string user, CancellationToken ct) => SendAsync(system, user, CloudflareAskModel.AnswerTokens, 0.8, false, ct);
    public Task<string?> DecideAsync(string system, string user, int maxTokens, CancellationToken ct) => SendAsync(system, user, maxTokens, 0, true, ct);

    async Task<string?> SendAsync(string system, string user, int maxTokens, double temperature, bool decide, CancellationToken ct)
    {
        if (Stopped is not null) return null;
        var most = CloudflareVoice.EstimateTextNeurons(system, user, maxTokens, model.Price);
        if (!budget.Take(most)) { Stopped = $"the most this run may use ({budget.Most:0} neurons) is reached"; return null; }
        var done = new TaskCompletionSource<Note>(TaskCreationOptions.RunContinuationsAsynchronously); lock (calls) calls.Add(done.Task);
        var note = new Note(TrialCall.Refused); string? text = null;
        try
        {
            var body = CloudflareVoice.TextBody(system, user, maxTokens, temperature);
            if (model.ThinkingOff) body["chat_template_kwargs"] = new JsonObject { ["enable_thinking"] = false };
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/client/v4/accounts/{account}/ai/run/{model.Id}") { Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json") };
            req.Headers.TryAddWithoutValidation("Authorization", "Bearer " + token);
            using var res = await http.SendAsync(req, ct); var said = await res.Content.ReadAsStringAsync(ct);
            if (!res.IsSuccessStatusCode)
            {
                budget.Back(most);
                if (res.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) Stopped = $"Cloudflare refused the token ({(int)res.StatusCode}; it needs Workers AI access)";
                else if (++refused >= MostRefused) Stopped = $"{MostRefused} refusals in a row (the last: {(int)res.StatusCode})";
                return null;
            }
            refused = 0; note = new(TrialCall.Unreadable);
            JsonNode? r; try { r = JsonNode.Parse(said)?["result"]; } catch (JsonException) { return null; }
            text = CloudflareVoice.TextOf(r);
            var used = r?["usage"] is JsonObject u && u["prompt_tokens"] is JsonValue a && a.TryGetValue<int>(out var pin) && u["completion_tokens"] is JsonValue b && b.TryGetValue<int>(out var pout) ? (pin, pout) : ((int In, int Out)?)null;
            if (used is { } n) { budget.Back(most); budget.Add(model.Price.Cost(n.In, n.Out)); }
            note = new(text is not null && (!decide || Readable(text)) ? TrialCall.Read : TrialCall.Unreadable, used?.In, used?.Out);
            return text;
        }
        catch (OperationCanceledException) { note = new(TrialCall.Late); return null; }   // it may still be charged: the estimate stays in the count
        catch (HttpRequestException e) { budget.Back(most); if (++refused >= MostRefused) Stopped = $"it can't be reached ({e.HttpRequestError})"; return null; }
        finally { done.SetResult(note); }
    }

    /// <summary>"Nothing to do" ({"do":[]}) is an answer too; words around nothing are not.</summary>
    bool Readable(string text)
    {
        if (mode == DjToolsMode.Script) return DjScript.Parse(text) is not null;
        if (!DjDecision.Read(text).Empty) return true;
        try { return text.IndexOf('{') is >= 0 and var a && text.LastIndexOf('}') is var b && b > a && JsonNode.Parse(text[a..(b + 1)]) is JsonObject o && (o.Count == 0 || o["do"] is JsonArray { Count: 0 }); } catch (JsonException) { return false; }
    }
}

/// <summary>The most neurons one run may use: no call is made that could go over it.</summary>
sealed class TrialBudget(double most)
{
    public double Most => most; public double Used { get; private set; }
    public bool Take(double n) { lock (this) { if (Used + n > most) return false; Used += n; return true; } }
    public void Back(double n) { lock (this) Used -= n; }
    public void Add(double n) { lock (this) Used += n; }
}

/// <summary>
/// The trial of item 4q8: some models on the same 40 requests (dj/trial.json), each in two ways (a call per tool, or one small script), judged by what the player really did
/// (the player, library and judge of <see cref="DjSpokenRequestsTests"/>). Started by hand only: docs/DJ-TRIAL.md.
/// </summary>
public static class DjTrial
{
    public const int Done = 0, BadArguments = 2, NoKeys = 3, NotFinished = 4;
    const string Cloudflare = "https://api.cloudflare.com";
    static readonly DjToolsMode[] Ways = [DjToolsMode.Tools, DjToolsMode.Script];

    /// <summary>The fixed list, each with the replies a good model could give ("m": the fake server's) beside what was said.</summary>
    internal static List<JsonObject> Requests()
    {
        var files = new Dictionary<string, List<JsonObject>>();
        return DjSpokenRequestsTests.Cases("trial.json").Select(t =>
        {
            var file = (string)t["from"]!; if (!files.TryGetValue(file, out var all)) files[file] = all = DjSpokenRequestsTests.Cases(file);
            var c = all.Single(x => (string)x["id"]! == (string)t["id"]!).DeepClone().AsObject();
            c["id"] = file[..^5] + ":" + (string)c["id"]!;
            if (t["m"] is JsonArray m) for (var i = 0; i < m.Count; i++) c["turns"]![i]!["m"] = m[i]!.DeepClone();
            return c;
        }).ToList();
    }

    public static async Task<int> MainAsync(string[] args, TextWriter to, Func<string, string?> env)
    {
        var models = TrialModels.All.Take(TrialModels.Usual).ToList(); var most = CloudflareVoice.FreeNeurons; var fake = false;
        for (var i = 0; i < args.Length; i++)
        {
            if (args[i] == "--fake") fake = true;
            else if (args[i] == "--most" && i + 1 < args.Length && double.TryParse(args[i + 1], NumberStyles.Float, CultureInfo.InvariantCulture, out var n) && n > 0) { most = n; i++; }
            else if (args[i] == "--models" && i + 1 < args.Length && args[i + 1].Split(',').Select(w => TrialModels.All.FirstOrDefault(m => m.Short == w.Trim() || m.Id == w.Trim())).ToList() is var picked && !picked.Contains(null)) { models = picked.OfType<TrialModel>().Distinct().ToList(); i++; }
            else { to.WriteLine($"Use: [--models a,b] [--most neurons] [--fake]\nModels: {string.Join(", ", TrialModels.All.Select(m => m.Short))}"); return BadArguments; }
        }
        if (fake)
        {
            to.WriteLine("A FAKE model server on this PC, no real model: the numbers say nothing about the models, only that the trial works.\n");
            await using var server = await DjTrialFake.StartAsync(models);
            return await RunAsync(models, server.Url, "fake", "fake", double.MaxValue, to);
        }
        var account = env(CloudflareVoice.AccountVariable)?.Trim() ?? ""; var token = env(CloudflareVoice.TokenVariable)?.Trim() ?? "";
        var missing = new[] { account.Length == 0 ? CloudflareVoice.AccountVariable + " (the Cloudflare account id)" : null, token.Length == 0 ? CloudflareVoice.TokenVariable + " (an API token with Workers AI access)" : null }.OfType<string>().ToList();
        if (missing.Count > 0) { to.WriteLine("No trial: not set in the environment: " + string.Join(" and ", missing) + ". Nothing was sent. With --fake it runs against a stand-in on this PC."); return NoKeys; }
        if (!account.All(char.IsAsciiLetterOrDigit)) { to.WriteLine($"No trial: {CloudflareVoice.AccountVariable} is not an account id (letters and digits only). Nothing was sent."); return NoKeys; }
        return await RunAsync(models, Cloudflare, account, token, most, to);
    }

    internal static async Task<int> RunAsync(IReadOnlyList<TrialModel> models, string baseUrl, string account, string token, double most, TextWriter to, List<TrialRow>? rows = null)
    {
        rows ??= [];
        var requests = Requests(); var budget = new TrialBudget(most); using var http = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        to.WriteLine($"{requests.Count} requests, {models.Count} models, two ways. About {models.Sum(m => Ways.Sum(w => Guess(m, w, requests))):0} neurons; {CloudflareVoice.FreeNeurons:0} a day are free" + (most < double.MaxValue ? $", and this run stops before {most:0}." : "."));
        foreach (var c in requests.Take(3)) await DjSpokenRequestsTests.TrialAsync(c, null);   // the first ones also compile everything
        foreach (var model in models)
            foreach (var mode in Ways)
            {
                var row = new TrialRow(model, mode); rows.Add(row);
                await TryAsync(row, requests, new TrialClient(http, baseUrl, account, token, model, mode, budget));
                to.WriteLine($"  {model.Short}, {Way(mode)}: {row.Right} of {row.Tried}" + (row.Stopped is { } why ? "; stopped: " + why : ""));
            }
        to.WriteLine(); to.WriteLine(Table(rows, requests.Count));
        foreach (var r in rows.Where(r => r.Wrong.Count > 0)) to.WriteLine($"\nNot right, {r.Model.Short}, {Way(r.Mode)}:\n" + string.Join("\n", r.Wrong.Select(w => "  " + w)));
        return rows.All(r => r.Stopped is null) ? Done : NotFinished;
    }

    static double Guess(TrialModel m, DjToolsMode mode, List<JsonObject> requests) =>
        m.Price.Cost((DjToolPrompt.System(mode, new DjScene(null, null, true, false)).Length + 600) / 4.0, 40) * requests.Sum(c => c["turns"]!.AsArray().Count(t => t!["m"] is not null));

    static async Task TryAsync(TrialRow row, List<JsonObject> requests, TrialClient client)
    {
        foreach (var c in requests)
        {
            var failed = false;
            var why = await DjSpokenRequestsTests.TrialAsync(c, new(client, row.Mode, async (_, took) =>
            {
                var calls = await client.TakeAsync(); if (calls.Length == 0) return;
                row.Asked++; failed |= calls.Any(x => x.Call != TrialCall.Read);
                row.Unreadable += calls.Count(x => x.Call == TrialCall.Unreadable); row.Late += calls.Count(x => x.Call == TrialCall.Late); row.Refused += calls.Count(x => x.Call == TrialCall.Refused);
                // a refusal comes at once: that is not the time an answer takes. A late one is: so long was waited for it
                if (calls.All(x => x.Call != TrialCall.Refused)) row.Seconds.Add(took.TotalSeconds);
                if (calls.All(x => x.In is not null)) { row.Counted++; row.In += calls.Sum(x => (long)x.In!); row.Out += calls.Sum(x => (long)x.Out!); }
            }));
            if (client.Stopped is { } stop) { row.Stopped = stop; return; }   // what it was in the middle of does not count
            row.Tried++;
            if (why is not null) row.Wrong.Add($"{c["id"]} {why}"); else { row.Right++; if (failed) row.Saved++; }
        }
    }

    /// <summary>The value that [share] of them do not go over (the nearest one there is).</summary>
    internal static double Share(IEnumerable<double> values, double share) { var l = values.Order().ToList(); return l.Count == 0 ? 0 : l[Math.Clamp((int)Math.Ceiling(l.Count * share) - 1, 0, l.Count - 1)]; }

    internal static string Way(DjToolsMode mode) => mode == DjToolsMode.Script ? "script" : "tools";

    internal static string Table(IReadOnlyList<TrialRow> rows, int of)
    {
        static string N(double v, string f) => v.ToString(f, CultureInfo.InvariantCulture);
        string[] head = ["model", "way", "right", "by rules", "asked", "median s", "95th s", "tokens in", "tokens out", "neurons/1000", "$/1000", "late", "unreadable", "refused"];
        var lines = rows.Select(r => new[]
        {
            r.Model.Short, Way(r.Mode), $"{r.Right}/{r.Tried}" + (r.Tried < of ? "!" : ""), $"{r.Saved}", $"{r.Asked}", r.Seconds.Count == 0 ? "-" : N(Share(r.Seconds, 0.5), "0.00"), r.Seconds.Count == 0 ? "-" : N(Share(r.Seconds, 0.95), "0.00"),
            r.Counted == 0 ? "-" : N((double)r.In / r.Counted, "0"), r.Counted == 0 ? "-" : N((double)r.Out / r.Counted, "0"), r.Counted == 0 ? "-" : N(r.NeuronsPer1000, "0"), r.Counted == 0 ? "-" : N(r.DollarsPer1000, "0.000"), $"{r.Late}", $"{r.Unreadable}", $"{r.Refused}",
        }).Prepend(head).ToList();
        var wide = head.Select((_, i) => lines.Max(l => l[i].Length)).ToArray();
        var s = string.Join("\n", lines.Select(l => "| " + string.Join(" | ", l.Select((x, i) => i < 2 ? x.PadRight(wide[i]) : x.PadLeft(wide[i]))) + " |").ToList() is var t ? t.Take(1).Append("|" + string.Join("|", wide.Select((w, i) => i < 2 ? new string('-', w + 2) : new string('-', w + 1) + ":")) + "|").Concat(t.Skip(1)) : []);
        return s + "\n\nright: what the player did, by the same judge as the tests; by rules: of those, the model failed and FLACie's own rules got it right; ! = not all of the list was tried."
            + "\nasked: things said that went to the model. Times, tokens and cost are per one of those (late, unreadable, refused: calls). Without a token count (late, refused) it is not in the tokens and the cost."
            + "\n$: what it costs beyond the free neurons. Prices: " + string.Join("; ", rows.Select(r => r.Model).Distinct().GroupBy(m => (m.Source, m.Read)).Select(g => $"{g.Key.Source}, read {g.Key.Read}")) + ".";
    }
}
