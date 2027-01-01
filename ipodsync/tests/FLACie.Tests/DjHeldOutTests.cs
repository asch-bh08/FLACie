using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Xunit;

namespace FLACie.Tests;

/// <summary>
/// 4q8: the hidden set (dj/heldout.json). It is a measurement, not a gate: the score never fails the build, and it is not to be read while the DJ is worked on,
/// nor an entry changed because the DJ gets it wrong. It fails only for an entry that cannot be read or names something the test library does not have.
/// </summary>
public partial class DjSpokenRequestsTests
{
    [Fact]
    public async Task The_held_out_requests_are_measured()
    {
        var cases = Cases("heldout.json");
        var broken = cases.SelectMany(c => HeldOutFaults(c).Select(f => $"{c["id"]}: {f}")).ToList();
        broken.AddRange(cases.GroupBy(c => (string?)c["id"]).Where(g => g.Count() > 1).Select(g => $"{g.Key}: id used twice"));
        Assert.True(broken.Count == 0, string.Join("\n", broken));

        var misses = new List<(string Group, string Why)>();
        foreach (var c in cases)
        {
            string? why;
            // the live way (the reader, no model), as the web sends it and then as the phone does; a crash is a miss like any other
            try { why = await RunAsync(c, How.Reader); if (why is null && await RunAsync(c, How.Reader, phone: true) is { } onPhone) why = "on the phone: " + onPhone; }
            catch (Exception x) { why = "threw " + x.GetType().Name + ": " + x.Message; }
            if (why is not null) misses.Add(((string)c["group"]!, $"{c["id"]} [{c["group"]}] {why}"));
        }
        var score = $"right at first sight: {cases.Count - misses.Count} of {cases.Count}\nmissed per kind: "
            + string.Join(", ", misses.GroupBy(m => m.Group).Select(g => $"{g.Key} {g.Count()}/{cases.Count(c => (string)c["group"]! == g.Key)}"));
        var file = Path.Combine(AppContext.BaseDirectory, "dj-heldout-misses.txt");
        await File.WriteAllTextAsync(file, score + "\n" + string.Join("\n", misses.Select(m => m.Why)) + "\n");
        output.WriteLine(score + "\nthe misses are in " + file);
    }

    /// <summary>Why an entry cannot be judged, if it cannot.</summary>
    static List<string> HeldOutFaults(JsonObject c)
    {
        var bad = new List<string>();
        try
        {
            var u = Lib(); var songs = u.Library.Select(t => t.Title).ToHashSet(); var artists = u.Library.Select(t => t.Artist).ToHashSet(); var genres = u.Library.Select(t => t.Genre).ToHashSet();
            var turns = c["turns"]!.AsArray().Select(x => x!.AsObject()).ToList();
            var wants = turns.SelectMany(t => t["want"]!.AsArray().Select(x => (string)x!)).ToList();
            // a list the case itself makes
            var lists = u.Lists.Select(l => l.Name).Concat(wants.Where(w => w.StartsWith("haslist=")).Select(w => w[8..])).ToHashSet(StringComparer.OrdinalIgnoreCase);
            void Need(bool ok, string what) { if (!ok) bad.Add("unknown " + what); }
            if ((string)c["id"]! is "" || (string)c["group"]! is "" || turns.Count == 0 || turns.Any(t => (string)t["say"]! is "")) bad.Add("empty id, group, turns or words");
            if (c["now"] is { } now) Need(songs.Contains((string)now!), "song " + now);
            foreach (var x in (c["next"]?.AsArray() ?? []).Concat(c["before"]?.AsArray() ?? [])) Need(songs.Contains((string)x!), "song " + x);
            if ((string?)c["page"] is { } page)
            {
                var at = page.Split(':', 2);
                Need(at.Length == 2 && at[0] switch { "album" => u.Library.Any(t => t.Album == at[1]), "playlist" => u.Lists.Any(l => l.Name == at[1]), "artist" => artists.Contains(at[1]), _ => false }, "page " + page);
            }
            _ = (int?)c["hour"]; _ = (string?)c["unwanted"];
            foreach (var want in wants)
            {
                var eq = want.IndexOf('='); var key = eq < 0 ? want : want[..eq]; var arg = eq < 0 ? "" : want[(eq + 1)..];
                if (key is "playing" or "paused" or "next!" or "vol>" or "vol<" or "reshuffled" or "unshuffled" or "same" or "ask" or "nofetch" or "nowait" || want == "new") { Need(eq < 0, "want " + want); continue; }
                Need(arg != "", "want " + want);
                if (key.StartsWith("list:")) { Need(lists.Contains(key[5..]), "playlist " + key[5..]); Need(arg.Length > 1 && arg[0] is '+' or '-' && songs.Contains(arg[1..]), "song in " + want); }
                else if (key is "new" or "now" or "next" or "coming" or "gone" or "liked" or "unliked" or "never") Need(arg.Split('|').All(songs.Contains), "song in " + want);
                else if (key is "by" or "notby") Need(artists.Contains(arg), "artist in " + want);
                else if (key is "genre" or "notgenre" or "wanted") Need(arg.Split('|').All(g => genres.Contains(g, StringComparer.OrdinalIgnoreCase)), "genre in " + want);
                else if (key is "from") Need(lists.Contains(arg) || artists.Contains(arg) || u.Library.Any(t => t.Album == arg), "source in " + want);
                else if (key is "vol" or "stations") Need(double.TryParse(arg, System.Globalization.CultureInfo.InvariantCulture, out _), "number in " + want);
                else if (key is "says" or "silent" or "fetched") _ = new Regex(arg);
                else Need(key is "did" or "didnt" or "open" or "haslist" or "nolist" or "dj" or "rule" or "norule", "want " + want);
            }
        }
        catch (Exception x) { bad.Add("cannot be read: " + x.Message); }
        return bad;
    }
}
