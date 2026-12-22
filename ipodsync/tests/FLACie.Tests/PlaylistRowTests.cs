using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>A playlist's rows against its own entries (3v2, 22 Dec): a song in it twice is two rows, and one this library lacks has no row.</summary>
public class PlaylistRowTests
{
    static Track T(string title) => new("/m/" + title + ".flac", title, "Artist", "Album", "Artist", 1, 1, 1000, 2020, null, 0, TrackSource.Local, null, null, "", 0);

    static (UserSession, Playlist, IReadOnlyList<Track>) Make(params string[] titles)
    {
        var s = new UserSession("local", null, null);
        s.AddDownloaded(titles.Where(t => t != "Gone").Distinct().Select(T).ToList());
        var p = s.CreatePlaylist("Mix");
        foreach (var t in titles) s.InsertIntoPlaylist(p.Id, 99, new PlaylistEntry("/m/" + t + ".flac", t, "Artist"));
        return (s, s.Playlists[0], s.Resolve(s.Playlists[0].Entries));
    }

    [Fact]
    public void The_second_copy_of_a_song_is_its_own_entry()
    {
        var (s, p, rows) = Make("One", "Two", "One", "Three");
        Assert.Equal([0, 1, 2, 3], Enumerable.Range(0, rows.Count).Select(i => s.EntryOfRow(p, rows, i)));
        s.MoveInPlaylist(p.Id, s.EntryOfRow(p, rows, 2), s.EntryOfRow(p, rows, 3));
        Assert.Equal(["One", "Two", "Three", "One"], s.Playlists[0].Entries.Select(e => e.Title));
    }

    [Fact]
    public void A_song_not_in_this_library_is_stepped_over()
    {
        var (s, p, rows) = Make("Gone", "One", "Gone", "Two");
        Assert.Equal([1, 3], Enumerable.Range(0, rows.Count).Select(i => s.EntryOfRow(p, rows, i)));
        Assert.Equal(-1, s.EntryOfRow(p, rows, 2));
        Assert.Equal(-1, s.EntryOfRow(p, rows, -1));
    }
}
