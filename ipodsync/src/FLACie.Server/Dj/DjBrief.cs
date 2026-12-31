using System.Globalization;
using System.Text;
using FLACie.Core;

namespace FLACie.Server.Dj;

// What goes to the model with every request (4q8): what is on, what is coming, what was on, the page looked at, the talk so far, their taste, the time and what they
// turned down. Only this listener's own, short, and every name in it is data: one line, no brackets or quotes (DjData), so a song's title is never an instruction.
public sealed partial class DjAskEngine
{
    /// <summary>The longest it gets; the lines that matter most come first and what does not fit is left out.</summary>
    public const int BriefMost = 2200;

    public string Brief(IDjAskUser u, string text, Track? cur, IReadOnlyList<string> recent, DjScene scene, int? hour)
    {
        var at = now(); var ctx = Contexts.For(u.Account); var sb = new StringBuilder();
        void Line(string name, string? what, int most = 420)
        {
            if (string.IsNullOrWhiteSpace(what)) return;
            if (what.Length > most) what = what[..most].TrimEnd() + "…";
            if (sb.Length + name.Length + what.Length + 3 <= BriefMost) sb.Append(name).Append(": ").Append(what).Append('\n');
        }
        static string Song(Track t) => $"{DjData.Of(T(t.Title))} by {DjData.Of(t.Artist, 40)}";
        static string Join(string sep, IEnumerable<string> xs) => string.Join(sep, xs.Where(x => x.Length > 0));

        Line("NOW", cur is null ? "nothing is playing" : Song(cur) + (cur.Album.Length > 0 ? $", album {DjData.Of(cur.Album)}" : "") + (cur.Year is >= 1900 and <= 2100 ? $", {cur.Year}" : "") + (cur.Genre.Length > 0 ? $", {DjData.Of(cur.Genre, 30)}" : "") + (scene.Paused ? " (paused)" : ""));
        if (scene.UpNext is { } next) Line("NEXT", next.Count == 0 ? "nothing" : Join("; ", next.Take(8).Select(u.Find).OfType<Track>().Select(Song)) + (next.Count > 8 ? $"; and {next.Count - 8} more" : ""), 640);
        Line("BEFORE", Join("; ", recent.Where(p => p != cur?.Path).Reverse().Distinct().Take(4).Select(u.Find).OfType<Track>().Select(Song)), 320);
        Line("TALK", Join(" / ", ctx.Conversation(at).TakeLast(4).Select(t => $"they said: {DjData.Of(t.Asked, 120)} - you: {DjData.Of(t.Answered, 120)}")), 800);
        Line("TOOK BACK", DjData.Of(ctx.Undone(at), 120));
        Line("PAGE", PageWords(u, scene.Page), 120);
        Line("TURNED DOWN", Join("; ", TurnedDown(u, ctx, at).Select(x => DjData.Of(x))), 320);
        foreach (var a in ArtistsIn(u, text).Take(2))
        {
            var key = Matching.PrimaryArtist(a);
            Line("HAS", $"{u.Songs.Count(t => Matching.PrimaryArtist(t.Artist) == key).ToString(CultureInfo.InvariantCulture)} songs by {DjData.Of(a, 40)}", 80);
        }
        Line("PLAYLISTS", Join(", ", u.Playlists.OrderByDescending(p => text.Contains(p.Name, StringComparison.OrdinalIgnoreCase)).ThenByDescending(p => p.Modified).Select(p => DjData.Of(p.Name, 40)).Take(20)));
        try { Line("LIKES", Join(", ", u.MostPlayed(60).Concat(u.Favourites.Take(40)).Select(t => t.Artist).Where(a => a.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).Select(a => DjData.Of(a, 40)))); } catch (Exception) { }
        Line("TIME", hour is { } h ? $"{h:00}:00, " + (h switch { >= 5 and <= 11 => "morning", >= 12 and <= 17 => "afternoon", >= 18 and <= 22 => "evening", _ => "night" }) : null);
        Line("ON", ctx.Surface switch { DjSurface.Auto => "the car", DjSurface.Phone => "the phone", DjSurface.Web => "the web player", _ => null });
        return sb.ToString();
    }

    /// <summary>What this listener did not want lately: said to the DJ in this session, or a thumbs down in the last week.</summary>
    static IReadOnlyList<string> TurnedDown(IDjAskUser u, DjContext ctx, DateTime at)
    {
        var since = new DateTimeOffset(DateTime.SpecifyKind(at, DateTimeKind.Utc)).AddDays(-7).ToUnixTimeMilliseconds();
        IEnumerable<string> down = [];
        try { down = u.Listens.Where(e => e.Kind == ListenKind.ThumbDown && e.At >= since).TakeLast(5).Reverse().Select(e => $"{e.Title} by {e.Artist}"); } catch (Exception) { }
        return ctx.Unwanted(at).Reverse().Concat(down).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList();
    }

    /// <summary>The page as words: the playlist, album or artist looked at by name, any other page by its path.</summary>
    static string? PageWords(IDjAskUser u, string? page)
    {
        if (page is not { Length: > 1 }) return page is null ? null : "home";
        var parts = page.Trim('/').Split('/', 2); string id;
        try { id = parts.Length > 1 ? Uri.UnescapeDataString(parts[1]) : ""; } catch (Exception) { return null; }
        return parts[0] switch
        {
            "playlist" => (u.Playlists.FirstOrDefault(p => p.Id == id) ?? u.Playlists.FirstOrDefault(p => p.Name.Equals(id, StringComparison.OrdinalIgnoreCase))) is { } pl ? $"the playlist {DjData.Of(pl.Name)}" : "a playlist",
            "album" => u.Songs.FirstOrDefault(t => t.AlbumKey == id) is { } t ? $"the album {DjData.Of(t.Album)} by {DjData.Of(t.Artist, 40)}" : "an album",
            "artist" => $"the artist {DjData.Of(id)}",
            "genre" when id.Length > 0 => $"the genre {DjData.Of(id, 40)}",
            var other => DjData.Of(other, 30),
        };
    }
}
