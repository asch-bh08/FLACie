using System.Text.RegularExpressions;

namespace FLACie.Core;

/// <summary>The hub (owner, 16 Dec, queue 1r7): who is working, the work order, the queue and what the owner has to check, read from the project's own
/// notes (docs/waves and the queue), so whichever account pushes last is what it shows.</summary>
public static partial class HubPage
{
    /// <summary>[State]: done, part (begun, something left) or todo. [Size]: the planned share of a week, in per cent.</summary>
    public sealed record Work(int No, string Title, string State, string Note, double Size);
    public sealed record Ask(string Id, string State, string When, string Words, string Meaning);
    public sealed record Check(string Id, string Where, string Title, string Look);
    public sealed record Worker(string Who, string Doing, string Area, string Since);

    [GeneratedRegex(@"\*\*(.+?)\*\*")] private static partial Regex Bold();
    [GeneratedRegex(@"\d+(?:\.\d+)?(?=%)")] private static partial Regex Percent();
    [GeneratedRegex(@"^- \[([ x~?])\] \*\*(\w+)(.*)$")] private static partial Regex AskLine();
    [GeneratedRegex(@"\(owner, ([^):,]*(?:, ?)?~?[\d:]*)")] private static partial Regex When();
    [GeneratedRegex("\"(.+?)\"[.,;]?\\s+So: ", RegexOptions.None)] private static partial Regex Quoted();
    [GeneratedRegex(@"^- \[ \] \*\*(.+?)\*\* (\w+) \| (.+?) \| (.+)$")] private static partial Regex CheckLine();

    static IEnumerable<string> Lines(string md) => md.Replace("\r", "").Split('\n');

    public static List<Work> WorkOrder(string md)
    {
        var res = new List<Work>();
        foreach (var l in Lines(md))
        {
            var c = l.Split('|').Select(x => x.Trim()).ToArray();
            if (c.Length < 6 || !int.TryParse(c[1], out var no)) continue;
            var notes = string.Join(" ", Bold().Matches(string.Join(" ", c.Skip(3))).Select(m => m.Groups[1].Value)).Trim();
            var begun = Regex.IsMatch(notes, @"\b(?:DONE|LIVE|RELEASED|CODED)\b");
            var state = !begun ? "todo" : Regex.IsMatch(notes, @"\bleft:", RegexOptions.IgnoreCase) ? "part" : "done";
            var size = Percent().Match(c[^2]) is { Success: true } p ? double.Parse(p.Value, System.Globalization.CultureInfo.InvariantCulture) : 0;
            res.Add(new(no, Regex.Replace(c[2].Replace("**", ""), @"\s*\([^()]*\)\s*$", ""), state, notes, size));
        }
        return res;
    }

    public static List<Ask> Queue(string md)
    {
        var res = new List<Ask>();
        foreach (var l in Lines(md))
        {
            if (AskLine().Match(l) is not { Success: true } m) continue;
            var rest = m.Groups[3].Value;
            var words = Quoted().Match(rest) is { Success: true } q ? q.Groups[1].Value : "";
            var i = rest.IndexOf("So: ", StringComparison.Ordinal);
            var meaning = i >= 0 ? rest[(i + 4)..] : Regex.Replace(rest, @"^[^:]*\*\*:?\s*", "");
            res.Add(new(m.Groups[2].Value, m.Groups[1].Value switch { "x" => "done", "~" => "part", "?" => "check", _ => "open" },
                When().Match(rest) is { Success: true } w ? w.Groups[1].Value.Trim(' ', ',') : "", words, meaning.Replace("**", "").Trim()));
        }
        return res;
    }

    public static List<Check> Checks(string md) =>
        Lines(md).Select(l => CheckLine().Match(l)).Where(m => m.Success).Select(m => new Check(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value, m.Groups[4].Value)).ToList();

    public static List<Worker> Now(string md) =>
        Lines(md).Where(l => l.Length > 0 && l[0] is not ('#' or '-')).Select(l => l.Split(" | ")).Where(c => c.Length >= 4).Select(c => new Worker(c[0].Trim(), c[1].Trim(), c[2].Trim(), Regex.Replace(c[3].Trim(), "^since ", ""))).ToList();
}
