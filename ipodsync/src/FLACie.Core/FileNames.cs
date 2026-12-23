using System.Security.Cryptography;
using System.Text;

namespace FLACie.Core;

/// <summary>Names for files and folders made from what a song is called (3s4). A disk takes 255 bytes for one name, and a title in Japanese or Greek needs two
/// or three bytes a letter: such a song came in whole and then could not be filed. A name that is too long is cut at a whole letter and gets a short mark
/// made from the full name, so two long titles that start the same stay two files.</summary>
public static class FileNames
{
    /// <summary>The room for a name without its extension: what is over is for ".flac", a "[320]" or a "(2)" set behind it.</summary>
    public const int Most = 220;
    const string Bad = "\\/:*?\"<>|";

    /// <summary>A name every disk takes: no signs with a meaning, no line ends, no dot or space at its end, not too long.</summary>
    public static string Clean(string s) => Fit(Plain(s));

    /// <summary>"Artist - Title" and what comes behind it (" [Hi-Res]"), which is never cut off.</summary>
    public static string Song(string artist, string title, string tail = "") => Fit($"{Plain(artist)} - {Plain(title)}", tail);

    static string Plain(string s) => string.Concat(s.Select(c => Bad.Contains(c) || char.IsControl(c) ? '_' : c)).Trim().TrimEnd('.', ' ');

    public static string Fit(string name, string tail = "")
    {
        var room = Most - Encoding.UTF8.GetByteCount(tail);
        if (Encoding.UTF8.GetByteCount(name) <= room) return name + tail;
        var mark = " ~" + Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(name)))[..6].ToLowerInvariant();
        var sb = new StringBuilder(); var used = mark.Length;
        foreach (var r in name.EnumerateRunes()) { if ((used += r.Utf8SequenceLength) > room) break; sb.Append(r.ToString()); }
        return sb.ToString().TrimEnd('.', ' ') + mark + tail;
    }
}
