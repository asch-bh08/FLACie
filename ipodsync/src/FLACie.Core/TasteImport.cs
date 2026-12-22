using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace FLACie.Core;

/// <summary>
/// 1y7 (owner, 17 Dec: "…"): bring your listening from Spotify, YouTube Music, Last.fm or Apple Music
/// into FLACie, so Home, the DJ and the radio know your taste from day one. It reads each service's own export file and says which it was;
/// plays of songs you have become your history (the same file twice adds nothing), the rest are only counted.
/// </summary>
public static class TasteImport
{
    /// <summary>One play read from an export: when (Unix ms), what, and how long it was heard (null when the service doesn't say).</summary>
    public sealed record Play(string Artist, string Title, long At, double? HeardSeconds)
    {
        /// <summary>Under 30 seconds is a skip, as Spotify and Last.fm count it.</summary>
        public bool Skipped => HeardSeconds is < 30;
    }

    /// <summary>What a file was: the service (null: not an export FLACie knows) and its plays.</summary>
    public sealed record Result(string? Service, IReadOnlyList<Play> Plays);

    /// <summary>The file's plays that say when they were (Last.fm's "listening now" row has no date: it went in the history as 1970).</summary>
    public static Result Read(string fileName, string text)
    {
        var r = ReadAll(fileName, text);
        return r with { Plays = r.Plays.Where(p => p.At > 86_400_000).ToList() };
    }

    static Result ReadAll(string fileName, string text)
    {
        var t = text.TrimStart('﻿', ' ', '\r', '\n', '\t');
        try
        {
            if (t.StartsWith('[')) return ReadJson(t);
            if (t.StartsWith('{')) return ReadJson("[" + t + "]");
        }
        catch (JsonException) { return new(null, []); }
        return ReadCsv(fileName, t);
    }

    static string? Str(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    static double? Num(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null;

    static long Ms(string? when, string? format = null)
    {
        if (string.IsNullOrWhiteSpace(when)) return 0;
        var styles = DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal;
        var ok = format is null ? DateTime.TryParse(when, CultureInfo.InvariantCulture, styles, out var d) : DateTime.TryParseExact(when, format, CultureInfo.InvariantCulture, styles, out d);
        return ok ? new DateTimeOffset(DateTime.SpecifyKind(d, DateTimeKind.Utc)).ToUnixTimeMilliseconds() : 0;
    }

    static Result ReadJson(string t)
    {
        using var doc = JsonDocument.Parse(t);
        var plays = new List<Play>(); string? service = null;
        foreach (var e in doc.RootElement.EnumerateArray())
        {
            if (e.ValueKind != JsonValueKind.Object) continue;
            if (Str(e, "trackName") is { } tn && Str(e, "artistName") is { } an)   // Spotify, account data
            { service = "Spotify"; plays.Add(new(an, tn, Ms(Str(e, "endTime")), Num(e, "msPlayed") / 1000)); }
            else if (e.TryGetProperty("ms_played", out _) || e.TryGetProperty("master_metadata_track_name", out _))   // Spotify, extended history
            {
                service = "Spotify";
                if (Str(e, "master_metadata_track_name") is { } x && Str(e, "master_metadata_album_artist_name") is { } y) plays.Add(new(y, x, Ms(Str(e, "ts")), Num(e, "ms_played") / 1000));
            }
            else if (Str(e, "header") is { } h && Str(e, "time") is not null)   // Google Takeout's watch history: YouTube Music only
            {
                if (h != "YouTube Music") { service ??= "YouTube Music"; continue; }
                service = "YouTube Music";
                var title = Str(e, "title") ?? ""; if (title.StartsWith("Watched ", StringComparison.Ordinal)) title = title[8..];
                var artist = e.TryGetProperty("subtitles", out var subs) && subs.ValueKind == JsonValueKind.Array && subs.GetArrayLength() > 0 ? Str(subs[0], "name") ?? "" : "";
                if (artist.EndsWith(" - Topic", StringComparison.Ordinal)) artist = artist[..^8];
                if (title.Length > 0 && artist.Length > 0) plays.Add(new(artist, title, Ms(Str(e, "time")), null));
            }
        }
        return new(service, plays);
    }

    /// <summary>CSV fields, with quotes ("14 Nov 2023, 22:13").</summary>
    static List<string> Fields(string line)
    {
        var res = new List<string>(); var sb = new StringBuilder(); var quoted = false;
        for (var i = 0; i < line.Length; i++)
        {
            var c = line[i];
            if (quoted) { if (c == '"') { if (i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; } else quoted = false; } else sb.Append(c); }
            else if (c == '"') quoted = true;
            else if (c == ',') { res.Add(sb.ToString()); sb.Clear(); }
            else sb.Append(c);
        }
        res.Add(sb.ToString());
        return res;
    }

    static Result ReadCsv(string fileName, string t)
    {
        var lines = t.Split('\n').Select(l => l.TrimEnd('\r')).Where(l => l.Length > 0).ToList();
        if (lines.Count == 0) return new(null, []);
        var head = Fields(lines[0]);
        int Col(string name) => head.FindIndex(h => h.Trim().Equals(name, StringComparison.OrdinalIgnoreCase));
        var plays = new List<Play>();
        if (Col("Track Description") is var desc and >= 0)   // Apple Music, "Play History Daily Tracks"
        {
            int date = Col("Date Played"), count = Col("Play Count"), dur = Col("Play Duration Milliseconds");
            foreach (var l in lines.Skip(1))
            {
                var f = Fields(l); if (f.Count <= desc) continue;
                var d = f[desc]; var cut = d.IndexOf(" - ", StringComparison.Ordinal); if (cut <= 0) continue;
                var n = count >= 0 && count < f.Count && int.TryParse(f[count], out var c) ? Math.Max(1, c) : 1;
                double? heard = dur >= 0 && dur < f.Count && double.TryParse(f[dur], CultureInfo.InvariantCulture, out var ms) ? ms / 1000 / n : null;
                var at = date >= 0 && date < f.Count ? Ms(f[date], "yyyyMMdd") : 0;
                for (var i = 0; i < n; i++) plays.Add(new(d[..cut], d[(cut + 3)..], at + i, heard));
            }
            return new("Apple Music", plays);
        }
        if (Col("artist") is var ar and >= 0 && Col("track") is var tr and >= 0)   // Last.fm, with a header
        {
            int uts = Col("uts"), utc = Col("utc_time");
            foreach (var l in lines.Skip(1))
            {
                var f = Fields(l); if (f.Count <= Math.Max(ar, tr) || f[ar].Length == 0 || f[tr].Length == 0) continue;
                var at = uts >= 0 && uts < f.Count && long.TryParse(f[uts], out var s) ? s * 1000 : utc >= 0 && utc < f.Count ? Ms(f[utc], "dd MMM yyyy, HH:mm") : 0;
                plays.Add(new(f[ar], f[tr], at, null));
            }
            return new("Last.fm", plays);
        }
        // Last.fm as the usual export sites give it: artist, album, track, date, no header
        if (fileName.Contains("last", StringComparison.OrdinalIgnoreCase) || fileName.Contains("scrobble", StringComparison.OrdinalIgnoreCase)
            || lines.All(l => Fields(l).Count == 4))
        {
            foreach (var l in lines)
            {
                var f = Fields(l); if (f.Count < 4 || f[0].Length == 0 || f[2].Length == 0) continue;
                plays.Add(new(f[0], f[2], Ms(f[3], "dd MMM yyyy HH:mm") is > 0 and var at ? at : Ms(f[3]), null));
            }
            if (plays.Any(p => p.At > 0)) return new("Last.fm", plays);
        }
        return new(null, []);
    }

    /// <summary>
    /// The plays of songs in the library as history, each with an id made from the play itself, so the same file again adds nothing.
    /// A song's length is the library's; a skip is a play with little heard, as the app logs one.
    /// </summary>
    public static (IReadOnlyList<ListenEvent> Events, int Matched, int Missing) ToHistory(Result r, Func<string, string, Track?> find)
    {
        var events = new List<ListenEvent>(); int matched = 0, missing = 0;
        var key = "import:" + (r.Service ?? "file").ToLowerInvariant().Replace(" ", "").Replace(".", "");
        foreach (var p in r.Plays)
        {
            if (find(p.Title, p.Artist) is not { } t) { missing++; continue; }
            matched++;
            var len = t.DurationMs / 1000.0;
            var heard = p.HeardSeconds is { } h ? Math.Min(h, len > 0 ? len : h) : len;
            var id = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes($"{key}|{p.Artist}|{p.Title}|{p.At}")))[..32].ToLowerInvariant();
            var hour = p.At > 0 ? DateTimeOffset.FromUnixTimeMilliseconds(p.At).ToLocalTime().Hour : (int?)null;
            events.Add(new(id, ListenKind.Play, p.At, t.Path, t.Title, t.Artist, heard, len, key, "import", hour));
        }
        return (events, matched, missing);
    }
}
