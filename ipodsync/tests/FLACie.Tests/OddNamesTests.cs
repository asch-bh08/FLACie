using System.Text;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Titles with no letter in them, and accents written as two characters (files named on a Mac).</summary>
public class OddNamesTests
{
    static Track Song(string title, string artist, string album = "Album", int no = 1, long ms = 200_000) =>
        new($"jf:{artist}:{album}:{title}", title, artist, album, artist, no, 1, ms, 2001, null, 0, TrackSource.Jellyfin);

    [Fact]
    public void Two_songs_named_with_signs_only_are_two_songs()
    {
        var a = Song("💔", "Ann", no: 1); var b = Song("🔥🔥", "Ann", no: 2, ms: 201_000); var c = Song("???", "Ann", no: 3, ms: 202_000);
        var lib = Library.Merge([a, b, c], []);
        Assert.Equal(3, lib.Songs.Count);
        Assert.Equal(b, lib.Resolve("gone", "🔥🔥", "Ann"));
        Assert.Null(lib.FindLoose("!!!", "Ann"));   // a sign the library does not have is not some other sign
        var s = new UserSession("local", null, null); var p = s.CreatePlaylist("Signs");
        Assert.Equal(UserSession.PlaylistAdd.Added, s.AddToPlaylist(p.Id, a));
        Assert.Equal(UserSession.PlaylistAdd.Added, s.AddToPlaylist(p.Id, b));
        Assert.NotEqual(Matching.SongKey("💔", "Ann"), Matching.SongKey("🔥🔥", "Ann"));
    }

    [Fact]
    public void An_accent_written_as_two_characters_is_the_same_song()
    {
        var one = Song("Déjà Vu", "Beyoncé", "B’Día"); var two = Song(one.Title.Normalize(NormalizationForm.FormD), one.Artist.Normalize(NormalizationForm.FormD), one.Album.Normalize(NormalizationForm.FormD));
        Assert.NotEqual(one.Title, two.Title);
        Assert.Equal(Matching.MatchKey(one), Matching.MatchKey(two));
        Assert.Equal(Matching.MergeKey(one), Matching.MergeKey(two));
        Assert.Single(Library.Merge([one, two], []).Songs);
        _ = Matching.MatchKey("half a sign \ud83d", "Ann");   // (a broken file name must not stop the library)
    }
}
