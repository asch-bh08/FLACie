using System.Buffers.Binary;
using System.Text;

namespace FLACie.Core;

/// <summary>
/// The few stations that send Ogg (Vorbis, Opus, FLAC), read page by page, so every radio fix works on them too (owner, 17 Dec, 2b1: "these fixes goes for
/// everyradio station"). Their sound can be begun at any page as long as the opening pages go in front of it, and they name their songs inside the
/// sound itself: each song opens with pages of its own that hold its title. Fed everything that comes in, in order.
/// </summary>
public sealed class OggPages
{
    public sealed record Song(long At, string Artist, string Title);
    const int MostHead = 512 * 1024, MostPages = 6000;
    readonly List<(long At, int Head)> pages = [];       // where each page of sound begins, and which opening goes with it (-1: it is an opening itself)
    readonly List<byte[]> heads = [];
    byte[] held = []; long heldAt;
    MemoryStream? opening; long openedAt; readonly MemoryStream words = new();

    /// <summary>Takes in [b], which follows on from what came before; the songs whose openings are whole by now.</summary>
    public List<Song> Feed(ReadOnlySpan<byte> b)
    {
        var got = new List<Song>(); var all = new byte[held.Length + b.Length]; held.CopyTo(all, 0); b.CopyTo(all.AsSpan(held.Length));
        var i = 0;
        while (true)
        {
            var at = all.AsSpan(i).IndexOf("OggS\0"u8);
            if (at < 0) { i = Math.Max(i, all.Length - 4); break; }   // (the mark may be cut in two)
            i += at;
            if (Length(all.AsSpan(i)) is not (> 0 and var len) || i + len > all.Length) break;
            Page(all.AsSpan(i, len), heldAt + i, got); i += len;
        }
        // (no page is longer than 65 KB: more than that waiting is not Ogg)
        if (all.Length - i > 70_000) i = all.Length;
        held = all[i..]; heldAt += i;
        return got;
    }

    void Page(ReadOnlySpan<byte> p, long at, List<Song> got)
    {
        var first = (p[5] & 2) != 0;
        if (first && opening is null) { opening = new(); openedAt = at; words.SetLength(0); }
        if (opening is not null && (first || BinaryPrimitives.ReadInt64LittleEndian(p[6..]) is 0 or -1) && opening.Length < MostHead)
        {
            opening.Write(p); words.Write(p[(27 + p[26])..]); pages.Add((at, -1));
        }
        else
        {
            if (opening is not null)
            {
                heads.Add(opening.ToArray()); opening = null;
                if (Named(words.ToArray()) is { Title.Length: > 0 } s) got.Add(new(openedAt, s.Artist, s.Title));
            }
            if (heads.Count > 0) pages.Add((at, heads.Count - 1));
        }
        if (pages.Count > MostPages) pages.RemoveRange(0, MostPages / 4);
    }

    /// <summary>Where sound can be begun at or after [at], and what goes in front of it; null when no page has come since.</summary>
    public (long At, byte[] Head)? From(long at)
    {
        var i = pages.FindIndex(x => x.At >= at); if (i < 0) return null;
        // (in the middle of an opening: on to the first page of sound, with the whole of it in front)
        if (pages[i].Head < 0 && i > 0 && pages[i - 1].Head < 0) i = pages.FindIndex(i, x => x.Head >= 0);
        return i < 0 ? null : (pages[i].At, pages[i].Head < 0 ? [] : heads[pages[i].Head]);
    }

    /// <summary>[b], the start of a station, with only about its last [keep] bytes of sound and the opening in front; as it is when that can't be done.</summary>
    public static (byte[] Sound, long Dropped) Near(byte[] b, int keep)
    {
        if (b.Length <= keep || !b.AsSpan().StartsWith("OggS"u8)) return (b, 0);
        var o = new OggPages(); o.Feed(b);
        // a page is up to a second long: the one before the place, so no less than [keep] is left
        var i = o.pages.FindLastIndex(x => x.Head >= 0 && x.At <= b.Length - keep);
        if (i < 0) return (b, 0);
        var (at, head) = (o.pages[i].At, o.heads[o.pages[i].Head]);
        return at <= head.Length ? (b, 0) : ([.. head, .. b[(int)at..]], at - head.Length);
    }

    static int Length(ReadOnlySpan<byte> p)
    {
        if (p.Length < 27 || p.Length < 27 + p[26]) return 0;
        var n = 27 + p[26]; foreach (var s in p.Slice(27, p[26])) n += s;
        return n;
    }

    // the words in an opening (Vorbis and Opus the same way, FLAC in a block of its own): a maker's name, then KEY=value each with its length
    static (string Artist, string Title)? Named(byte[] o)
    {
        var s = o.AsSpan(); int i;
        if ((i = s.IndexOf("\u0003vorbis"u8)) >= 0) i += 7;
        else if ((i = s.IndexOf("OpusTags"u8)) >= 0) i += 8;
        else if (s.IndexOf("fLaC"u8) is >= 0 and var f && f + 42 < s.Length && (s[f + 42] & 0x7F) == 4) i = f + 46;
        else return null;
        string artist = "", title = "";
        if (!Take(s, ref i, out _) || i + 4 > s.Length) return null;
        var n = BinaryPrimitives.ReadInt32LittleEndian(s[i..]); i += 4;
        for (var k = 0; k < Math.Min(n, 200) && Take(s, ref i, out var w); k++)
        {
            var t = Encoding.UTF8.GetString(w.Length > 2000 ? w[..2000] : w); var eq = t.IndexOf('='); if (eq < 0) continue;
            if (title == "" && t.AsSpan(0, eq).Equals("TITLE", StringComparison.OrdinalIgnoreCase)) title = t[(eq + 1)..].Trim();
            if (artist == "" && t.AsSpan(0, eq).Equals("ARTIST", StringComparison.OrdinalIgnoreCase)) artist = t[(eq + 1)..].Trim();
        }
        return (artist, title);
    }
    static bool Take(ReadOnlySpan<byte> s, ref int i, out ReadOnlySpan<byte> w)
    {
        w = default; if (i + 4 > s.Length) return false;
        var n = BinaryPrimitives.ReadInt32LittleEndian(s[i..]); i += 4;
        if (n < 0 || n > s.Length - i) return false;
        w = s.Slice(i, n); i += n; return true;
    }
}
