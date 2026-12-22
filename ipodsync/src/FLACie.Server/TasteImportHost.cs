using System.IO.Compression;
using System.Text;
using FLACie.Core;

namespace FLACie.Server;

/// <summary>
/// 1y7: one file (or the zip a service sends) of listening history into this account's history, for FLACie Web's Settings and the phone's
/// (POST /api/taste/import). It answers in words, the same in both.
/// </summary>
public static class TasteImportHost
{
    public const int Limit = 60 * 1024 * 1024;

    public const string NotKnown = "That isn't a listening history FLACie knows. Use Spotify's StreamingHistory or Streaming_History files, YouTube Music's " +
        "watch-history.json from Google Takeout, a Last.fm scrobbles CSV, or Apple Music's Play History Daily Tracks CSV.";

    public sealed record Outcome(string? Service, int Read, int Added, int Missing, string Says);

    /// <summary>The files inside: a zip's .json and .csv files, or the file itself. One at a time: ten years of Spotify is some 200 MB of text, which
    /// was all held at once.</summary>
    public static IEnumerable<(string Name, string Text)> Files(string name, byte[] bytes)
    {
        if (bytes.Length > 4 && bytes[0] == 'P' && bytes[1] == 'K')
        {
            using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
            foreach (var e in zip.Entries)
            {
                if (!(e.Name.EndsWith(".json", StringComparison.OrdinalIgnoreCase) || e.Name.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)) || e.Length > Limit) continue;
                using var r = new StreamReader(e.Open(), Encoding.UTF8);
                yield return (e.Name, r.ReadToEnd());
            }
            yield break;
        }
        yield return (name, Encoding.UTF8.GetString(bytes));
    }

    public static Outcome Run(ListenLogStore log, UserSession s, string name, byte[] bytes)
    {
        string? service = null; int read = 0, matched = 0, missing = 0, added = 0;
        foreach (var (n, text) in Files(name, bytes))
        {
            var r = TasteImport.Read(n, text);
            if (r.Service is null) continue;
            service ??= r.Service;
            var (events, m, miss) = TasteImport.ToHistory(r, s.Library.Find);
            read += r.Plays.Count; matched += m; missing += miss;
            // plays over a year old are folded into one total a day (ListenLogStore.Thin): a day already folded has had this file's plays counted
            var have = log.Read(s).Select(e => e.Id).Where(id => id.StartsWith("day:", StringComparison.Ordinal)).ToHashSet();
            var fresh = events.Where(e => !have.Contains("day:" + DateTimeOffset.FromUnixTimeMilliseconds(e.At).UtcDateTime.Date.ToString("yyyy-MM-dd") + ":" + e.Path)).ToList();
            if (fresh.Count > 0) added += log.Append(s, fresh);
        }
        return new(service, read, added, missing, Words(service, read, matched, added, missing));
    }

    public static string Words(string? service, int read, int matched, int added, int missing)
    {
        if (service is null) return NotKnown;
        if (read == 0) return $"That {service} file has no songs in it.";
        var again = matched > 0 && added == 0 ? " They were already in your history, so nothing changed." : "";
        return $"{service}: {read:N0} plays read. Songs you have: {matched:N0}, now in your history. Songs you don't have: {missing:N0}.{again}";
    }
}
