using System.Text.Json.Nodes;
using FLACie.Server.Dj;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>The trial of the models (DjTrial.cs, docs/DJ-TRIAL.md) itself, against a fake Workers AI on this PC. No real model and no network.</summary>
public class DjTrialTests(ITestOutputHelper output)
{
    static readonly List<TrialModel> Three = TrialModels.All.Take(3).ToList();

    [Fact]
    public async Task The_table_says_what_the_fake_models_did()
    {
        const string key = "not-to-be-printed";
        await using var fake = await DjTrialFake.StartAsync(Three); var to = new StringWriter(); var rows = new List<TrialRow>();
        var code = await DjTrial.RunAsync(Three, fake.Url, "acc", key, 1e9, to, rows); var said = to.ToString(); output.WriteLine(said);
        Assert.Empty(fake.Unknown); Assert.Equal(DjTrial.Done, code); Assert.Equal(6, rows.Count);
        Assert.DoesNotContain(key, said); Assert.All(fake.Keys, k => Assert.Equal("Bearer " + key, k));
        foreach (var r in rows)
        {
            var did = fake.Log.Where(x => x.Model == r.Model.Id && x.Script == (r.Mode == DjToolsMode.Script)).ToList(); var counted = did.Where(x => x.In > 0).ToList(); var second = r.Model == Three[1];
            Assert.Equal(40, r.Tried); Assert.Equal(did.Select(x => x.Said).Distinct().Count(), r.Asked); Assert.InRange(r.Asked, 37, 60);
            Assert.Equal((counted.Sum(x => (long)x.In), counted.Sum(x => (long)x.Out)), (r.In, r.Out)); Assert.Equal(counted.Select(x => x.Said).Distinct().Count(), r.Counted);
            Assert.Equal(second ? (1, 1, 1) : (0, 0, 0), (r.Late, r.Unreadable, r.Refused));
            var perK = (counted.Sum(x => x.In) * r.Model.Price.InNeurons + counted.Sum(x => x.Out) * r.Model.Price.OutNeurons) / 1e6 * 1000 / r.Counted;
            Assert.Equal(perK, r.NeuronsPer1000, 6); Assert.Equal(perK * 0.011 / 1000, r.DollarsPer1000, 9);
            var wrong = r.Wrong.Select(w => w.Split(' ')[0]).ToList();
            if (!second) { Assert.True(r.Right == 40 && r.Saved == 0, string.Join("\n", r.Wrong)); }
            else { Assert.Contains("requests:m4", wrong); Assert.Equal(40, r.Right + wrong.Count); Assert.Equal(3, r.Saved + wrong.Count - 1); Assert.True(r.Seconds.Max() > 4, "the slow one was waited for"); }
            if (r.Model == Three[2]) Assert.True(DjTrial.Share(r.Seconds, 0.5) >= DjTrialFake.Pause.TotalSeconds * 0.95);
            // and the same numbers are in the line that is printed
            var line = said.Split('\n').Single(l => l.StartsWith("| " + r.Model.Short) && l.Contains($"| {DjTrial.Way(r.Mode),-6} |")).Split('|', StringSplitOptions.TrimEntries);
            Assert.Equal([$"{r.Right}/40", $"{r.Saved}", $"{r.Asked}"], line[3..6]);
            Assert.Equal([((double)r.In / r.Counted).ToString("0"), ((double)r.Out / r.Counted).ToString("0"), perK.ToString("0")], line[8..11]);
            Assert.Equal(second ? ["1", "1", "1"] : ["0", "0", "0"], line[12..15]);
        }
        // only the model that thinks aloud is told not to
        Assert.Equal(fake.Log.Count(x => x.Model == Three[1].Id), fake.Bodies.Count(b => b["chat_template_kwargs"]?["enable_thinking"]?.GetValue<bool>() == false));
    }

    [Theory]
    [InlineData(429, 1e9, TrialClient.MostRefused, "refusals in a row")] [InlineData(401, 1e9, 1, "refused the token")] [InlineData(429, 1, 0, "the most this run may use")]
    public async Task It_stops_when_going_on_is_no_use(int status, double most, int calls, string why)
    {
        await using var fake = await DjTrialFake.StartAsync(Three); fake.Always = status; var to = new StringWriter(); var rows = new List<TrialRow>();
        Assert.Equal(DjTrial.NotFinished, await DjTrial.RunAsync([Three[0]], fake.Url, "acc", "k", most, to, rows));
        Assert.Equal(calls * 2, fake.Log.Count); Assert.All(rows, r => Assert.Contains(why, r.Stopped)); Assert.Contains("!", to.ToString());
    }

    [Theory]
    [InlineData(null, null, true, true)] [InlineData("acc", null, false, true)] [InlineData(null, "tok-1", true, false)]
    public async Task Without_keys_it_says_what_is_missing(string? account, string? token, bool saysAccount, bool saysToken)
    {
        var to = new StringWriter();
        Assert.Equal(DjTrial.NoKeys, await DjTrial.MainAsync([], to, k => k == "FLACIE_CLOUDFLARE_ACCOUNT" ? account : k == "FLACIE_CLOUDFLARE_TOKEN" ? token : null));
        Assert.Equal((saysAccount, saysToken), (to.ToString().Contains("FLACIE_CLOUDFLARE_ACCOUNT"), to.ToString().Contains("FLACIE_CLOUDFLARE_TOKEN")));
        Assert.DoesNotContain("tok-1", to.ToString());
        Assert.Equal(DjTrial.BadArguments, await DjTrial.MainAsync(["--models", "nobody"], to, _ => null));
    }

    [Fact]
    public void The_list_is_forty_evenly_from_the_groups()
    {
        var l = DjTrial.Requests(); Assert.Equal(40, l.Select(c => (string)c["id"]!).Distinct().Count());
        static string Kind(JsonNode c) => (string)c["group"]! switch { "follow" => "follow-ups", "correction" => "corrections", "page" => "page and queue", "question" => "questions", var g => g };
        var groups = l.GroupBy(Kind).ToList(); Assert.Equal(11, groups.Count); Assert.All(groups, g => Assert.InRange(g.Count(), 3, 4));
    }

    [Fact]
    public void Half_and_most_of_the_times() { Assert.Equal((10, 19), (DjTrial.Share(Enumerable.Range(1, 20).Select(x => (double)x), 0.5), DjTrial.Share(Enumerable.Range(1, 20).Select(x => (double)x), 0.95))); Assert.Equal(0, DjTrial.Share([], 0.5)); }
}
