using System.Text.Json.Nodes;

namespace FLACie.Core;

/// <summary>What the file behind a song really is: format, quality and where it lives. Any field the source can't tell is zero/empty.</summary>
public sealed record MediaInfo(string Container, string Codec, int BitrateKbps, int SampleRateHz, int BitDepth, int Channels, long SizeBytes, long DurationMs, string Path, string Source, string Origin = "", string OriginSource = "", DateTime? OriginAt = null, SongTags? Tags = null)
{
    /// <summary>Containers and codecs a browser cannot decode; Jellyfin converts them for playback.</summary>
    public static readonly HashSet<string> NotPlayableInBrowsers = ["wma", "asf", "ape", "wv", "tta", "aif", "aiff", "aifc", "dsf", "dff", "mpc"];
    /// <summary>Is this file converted on the way? Always for what no browser plays, and for what this one said it cannot ([cant]: "opus.ogg.webm", from its
    /// "flacie.cant" cookie; 3q8, Safari). Only those three can be asked for: anything else in the cookie is ignored.</summary>
    public static bool Converts(string path, string? cant)
    {
        var e = FromExtension(path);
        if (NotPlayableInBrowsers.Contains(e)) return true;
        var kind = e == "oga" ? "ogg" : e;
        return kind is "opus" or "ogg" or "webm" && !string.IsNullOrEmpty(cant) && cant.Split('.').Contains(kind);
    }
    public static readonly HashSet<string> LosslessCodecs = ["flac", "alac", "wav", "pcm", "aiff", "ape", "wavpack", "wv", "dsd", "tta", "pcm_s16le", "pcm_s24le", "pcm_s32le"];
    public bool Lossless => LosslessCodecs.Contains(Codec.ToLowerInvariant()) || LosslessCodecs.Contains(Container.ToLowerInvariant());
    /// <summary>Hi-Res: lossless at more than CD quality (more than 16 bits, or above 44.1 kHz).</summary>
    public bool HiRes => IsHiRes(Lossless, BitDepth, SampleRateHz);
    /// <summary>The one Hi-Res rule, used by every surface: lossless AND (more than 16 bits OR more than 44.1 kHz). Only the file's real facts count: never a bit rate, an extension, a file name or a hint.</summary>
    public static bool IsHiRes(bool lossless, int bitDepth, int sampleRateHz) => lossless && (bitDepth > 16 || sampleRateHz > 44_100);
    /// <summary>The real facts are known (a source reported a rate, depth or bit rate).</summary>
    public bool Known => SampleRateHz > 0 || BitDepth > 0 || BitrateKbps > 0;

    /// <summary>"FLAC", "MP3" ... for a badge.</summary>
    /// <summary>The format's plain name, as people know it: a raw codec ("pcm_s16le", "wmav2", "dsd_lsbf") never shows (owner, 12 Dec: "…").</summary>
    public string Format => PlainFormat(Codec, Container);

    public static string PlainFormat(string codec, string container)
    {
        var c = (codec ?? "").ToLowerInvariant(); var k = (container ?? "").ToLowerInvariant();
        if (c.StartsWith("pcm", StringComparison.Ordinal)) return k is "aiff" or "aif" || c.EndsWith("be", StringComparison.Ordinal) ? "AIFF" : "WAV";
        if (c.StartsWith("wma", StringComparison.Ordinal)) return "WMA";
        if (c.StartsWith("dsd", StringComparison.Ordinal)) return "DSD";
        var f = (c.Length > 0 ? c : k).ToUpperInvariant();
        return f switch { "MPEG" or "MPEGAUDIO" or "MP3FLOAT" => "MP3", "VORBIS" => "OGG", _ => f.Replace('_', ' ') };
    }

    /// <summary>"Hi-Res Lossless", "Lossless", "High quality" ... in one phrase.</summary>
    public string Tier => Lossless ? (HiRes ? "Hi-Res Lossless" : "Lossless") : BitrateKbps >= 256 ? "High quality" : BitrateKbps > 0 ? "Standard quality" : "";

    /// <summary>"24-bit / 96 kHz" or "44.1 kHz".</summary>
    public string Sampling => SampleRateHz == 0 ? "" : (BitDepth > 0 ? $"{BitDepth}-bit / " : "") + (SampleRateHz % 1000 == 0 ? $"{SampleRateHz / 1000}" : $"{SampleRateHz / 1000.0:0.#}") + " kHz";

    public string ChannelsName => Channels switch { 0 => "", 1 => "Mono", 2 => "Stereo", 6 => "5.1", 8 => "7.1", var c => c + " channels" };

    public static string FromExtension(string path)
    {
        var q = path.IndexOf('?'); if (q >= 0) path = path[..q];
        var e = System.IO.Path.GetExtension(path).TrimStart('.').ToLowerInvariant();
        return e;
    }
}

public sealed partial class JellyfinClient
{
    /// <summary>The audio stream's real format from Jellyfin (codec, bit rate, sample rate, bit depth, channels, size, original path).</summary>
    public async Task<MediaInfo?> MediaInfoAsync(JellyfinAccount a, string id, CancellationToken ct = default)
    {
        try { return await GetAsync(a, $"/Users/{a.UserId}/Items/{id}", ct) is JsonObject o ? ParseMediaInfo(o, withTags: true) : null; }
        catch (Exception) { return null; }
    }

    /// <summary>The facts one Jellyfin item record carries (null when it has no media source). Shared by the single-song read and the bulk read.</summary>
    public static MediaInfo? ParseMediaInfo(JsonObject o, bool withTags = false)
    {
        if (withTags) return ParseMediaInfo(o) is { } m ? m with { Tags = ParseTags(o) } : null;
        if (o["MediaSources"] is not JsonArray { Count: > 0 } ms || ms[0] is not JsonObject src) return null;
        var s = (src["MediaStreams"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(x => x["Type"]?.GetValue<string>() == "Audio");
        int I(JsonNode? n) => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : 0;
        long L(JsonNode? n) => n is JsonValue v && v.TryGetValue<long>(out var i) ? i : 0;
        var bits = s is null ? 0 : I(s["BitDepth"]) is > 0 and var bd ? bd : 0;
        return new MediaInfo(src["Container"]?.GetValue<string>() ?? "", s?["Codec"]?.GetValue<string>() ?? "", (int)((s is null ? 0 : L(s["BitRate"])) is > 0 and var br ? br / 1000 : L(src["Bitrate"]) / 1000),
            s is null ? 0 : I(s["SampleRate"]), bits, s is null ? 0 : I(s["Channels"]), L(src["Size"]), L(src["RunTimeTicks"]) is > 0 and var rt ? rt / 10_000 : L(o["RunTimeTicks"]) / 10_000,
            src["Path"]?.GetValue<string>() ?? "", "Jellyfin");
    }

    /// <summary>The song's tags from its own record (the single-song read: a library page leaves these out): when it came out, who wrote, sang and
    /// produced it, the label and the MusicBrainz ids. Null when the record has none of them.</summary>
    public static SongTags? ParseTags(JsonObject o)
    {
        string[] People(string type) => (o["People"] as JsonArray)?.OfType<JsonObject>().Where(p => p["Type"]?.GetValue<string>() == type)
            .Select(p => p["Name"]?.GetValue<string>() ?? "").Where(n => n.Length > 0).Distinct().ToArray() ?? [];
        string[] Names(string key) => (o[key] as JsonArray)?.Select(n => n is JsonObject x ? x["Name"]?.GetValue<string>() : n?.GetValue<string>()).OfType<string>().Where(n => n.Length > 0).Distinct().ToArray() ?? [];
        var released = "";
        if (o["PremiereDate"]?.GetValue<string>() is { Length: > 0 } pd && DateTime.TryParse(pd, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var d))
            released = d.Month == 1 && d.Day == 1 ? d.Year.ToString() : d.ToString("d MMM yyyy", System.Globalization.CultureInfo.InvariantCulture);   // 1 Jan: a tag with the year only
        var ids = o["ProviderIds"] as JsonObject;
        var t = new SongTags(released, People("Composer"), People("Lyricist"), People("Producer"), Names("Studios"), Names("Artists"),
            ids?["MusicBrainzTrack"]?.GetValue<string>() ?? "", ids?["MusicBrainzAlbum"]?.GetValue<string>() ?? "");
        return t.Released.Length == 0 && t.Composers.Length == 0 && t.Lyricists.Length == 0 && t.Producers.Length == 0 && t.Labels.Length == 0 && t.Artists.Length < 2 && t.MusicBrainzTrack.Length == 0 ? null : t;
    }

    /// <summary>One page of the library with each song's streams, for the format index: a page is hundreds of songs in one request (the
    /// alternative is one request per song). Returns each item id with its facts (null when Jellyfin has none) and the library's total.</summary>
    public async Task<(List<(string Id, MediaInfo? Info)> Items, int Total)> MediaInfoPageAsync(JellyfinAccount a, int start, int limit, CancellationToken ct = default)
    {
        var page = await GetAsync(a, $"/Users/{a.UserId}/Items?IncludeItemTypes=Audio&Recursive=true&SortBy=SortName&Fields=MediaSources,MediaStreams&EnableUserData=false&EnableImages=false&StartIndex={start}&Limit={limit}", ct, BigAnswerMs);
        return (ParseMediaInfoPage(page), page?["TotalRecordCount"]?.GetValue<int>() ?? 0);
    }

    public static List<(string Id, MediaInfo? Info)> ParseMediaInfoPage(JsonNode? page) =>
        (page?["Items"] as JsonArray ?? []).OfType<JsonObject>().Where(o => o["Id"] is JsonValue).Select(o => (o["Id"]!.GetValue<string>(), ParseMediaInfo(o))).ToList();
}

/// <summary>What a song's own tags say beyond the file (Song info, 10 Dec). Arrays compare by their items, so two reads of one record are equal.</summary>
public sealed record SongTags(string Released, string[] Composers, string[] Lyricists, string[] Producers, string[] Labels, string[] Artists, string MusicBrainzTrack, string MusicBrainzAlbum)
{
    public bool Equals(SongTags? o) => o is not null && Released == o.Released && Composers.SequenceEqual(o.Composers) && Lyricists.SequenceEqual(o.Lyricists)
        && Producers.SequenceEqual(o.Producers) && Labels.SequenceEqual(o.Labels) && Artists.SequenceEqual(o.Artists) && MusicBrainzTrack == o.MusicBrainzTrack && MusicBrainzAlbum == o.MusicBrainzAlbum;
    public override int GetHashCode() => HashCode.Combine(Released, MusicBrainzTrack, Composers.Length, Artists.Length);
}
