using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 5 Nov: the phone polls a playlists stamp and refetches only when it changed, so a web edit reaches it within seconds.</summary>
public class PlaylistsRevisionTests
{
    static Track T(string title) => new("/m/" + title + ".flac", title, "Artist", "Album", "Artist", 1, 1, 1000, 2020, null, 0, TrackSource.Local, null, null, "", 0);

    [Fact]
    public void The_stamp_is_steady_until_a_playlist_changes()
    {
        var s = new UserSession("local", null, null);
        var p = s.CreatePlaylist("pop");
        var a = s.PlaylistsRevision;
        Assert.Equal(a, s.PlaylistsRevision);
        s.AddToPlaylist(p.Id, T("Lovegame"));
        var b = s.PlaylistsRevision;
        Assert.NotEqual(a, b);
        s.RemoveFromPlaylist(p.Id, 0);
        Assert.NotEqual(b, s.PlaylistsRevision);
    }

    [Fact]
    public void A_deleted_playlist_changes_it_too()
    {
        var s = new UserSession("local", null, null);
        var p = s.CreatePlaylist("pop");
        var a = s.PlaylistsRevision;
        s.DeletePlaylist(p.Id);
        Assert.NotEqual(a, s.PlaylistsRevision);
    }

    [Fact]
    public async Task Playlists_are_read_and_changed_by_several_at_once()
    {
        var s = new UserSession("local", null, null); var id = s.CreatePlaylist("Import").Id; var stop = false;
        Track T(int n) => new($"/m/{n}.flac", $"Song {n}", $"Artist {n}", "A", "A", n, 1, 200_000, 2000, null, 0, TrackSource.Nas);
        var readers = Enumerable.Range(0, 2).Select(_ => Task.Run(() => { while (!Volatile.Read(ref stop)) _ = s.Playlists.Sum(p => p.Entries.Count); })).ToArray();
        await Task.WhenAll(Task.Run(() => { for (var i = 0; i < 300; i++) s.AddToPlaylist(id, T(i)); }),
            Task.Run(() => { for (var i = 0; i < 300; i++) { var x = s.CreatePlaylist("P" + i).Id; s.AddToPlaylist(x, T(i)); s.RemoveFromPlaylist(x, 0); s.DeletePlaylist(x); } }));
        Volatile.Write(ref stop, true); await Task.WhenAll(readers);
        Assert.Equal(300, Assert.Single(s.Playlists).Entries.Count);
    }
}
