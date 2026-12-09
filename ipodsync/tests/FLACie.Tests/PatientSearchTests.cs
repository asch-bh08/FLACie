using System.Diagnostics;
using System.Net;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// owner, 9 Dec: "give up on a download short on tap downloads, not sweeps": a tap's search stops when nobody answers; an upgrade's waits its time
[Collection("Slskd statics")]
public class PatientSearchTests
{
    // a Soulseek server nobody on the network answers: the search is started, then never has a response
    sealed class Silent : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct)
        {
            var body = r.Method == HttpMethod.Get
                ? (r.RequestUri!.Query.Contains("includeResponses") ? "{\"responses\":[]}" : "{\"responseCount\":0,\"isComplete\":false,\"state\":\"InProgress\"}")
                : "{}";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) });
        }
    }

    // how long the search itself ran ("stopped N ms" of its timing line): searches are spaced 2 s apart, and that wait isn't the search's
    static async Task<long> Time(bool patient)
    {
        var sl = new SlskdClient(new HttpClient(new Silent()), "http://slskd.test", "k");
        string? line = null; var was = SlskdClient.Timing;
        SlskdClient.Timing = l => { if (l.Contains("nobody has this")) line = l; };
        try { await Task.Run(async () => { if (patient) SlskdClient.Patiently(); await sl.SearchAsync("nobody has this", timeoutMs: 1_500); }); }
        finally { SlskdClient.Timing = was; }
        return long.Parse(System.Text.RegularExpressions.Regex.Match(line!, @"stopped (\d+) ms").Groups[1].Value);
    }

    [Fact]
    public async Task A_tap_gives_up_when_nobody_answers_and_a_sweep_waits_its_time()
    {
        var was = SlskdClient.NoAnswerMs;
        SlskdClient.NoAnswerMs = 300;
        try
        {
            var tap = await Time(patient: false);
            var sweep = await Time(patient: true);
            Assert.True(tap < 1_200, $"tap {tap} ms");
            Assert.True(sweep >= 1_500, $"sweep {sweep} ms");
            Assert.False(SlskdClient.Patient);   // the sweep's mark stays with its own work
        }
        finally { SlskdClient.NoAnswerMs = was; }
    }
}
