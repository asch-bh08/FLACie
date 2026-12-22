using FLACie.Server;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

// What the pages need from every song is worked out once for a library, not on every visit (3y7, 22 Dec), and says the same as going through every song
public class OncePerLibraryTests
{
    static Library Make(int n)
    {
        string[] genres = ["House", "Tech House", "jazz", "", "Other", "Rock", "rock ", "Lo-Fi", "Rare"];
        return new Library(Enumerable.Range(0, n).Select(i => new Track($"p{i}", $"Song {i}", $"Artist {i % 40}", $"Album {i % 90}", $"Artist {i % 40}", i % 12 + 1, 1,
            180_000 + i, 1980 + i % 45, null, i, TrackSource.Jellyfin, Genre: i == 0 ? "Rare" : genres[i % (genres.Length - 1)])).ToList());
    }

    [Fact]
    public void The_filter_choices_are_those_of_the_library_and_kept()
    {
        var lib = Make(500); var c = ExploreState.Choices(lib);
        Assert.Same(c, ExploreState.Choices(lib));
        Assert.Equal(["House", "jazz", "Lo-Fi", "Rock", "Tech House"], c.Genres.OrderBy(x => x, StringComparer.OrdinalIgnoreCase));   // "rock " with its space is Rock; Rare has one song; Other is no genre
        Assert.Equal("Rock", c.TopGenres[0], ignoreCase: true);
        Assert.Equal(c.Decades.OrderByDescending(x => x), c.Decades); Assert.Equal(5, c.Decades.Count);
        Assert.NotSame(c, ExploreState.Choices(Make(500)));   // a changed library is a new one
    }

    [Fact]
    public void The_biggest_genres_and_artists_are_counted_once()
    {
        var lib = Make(500);
        Assert.Equal(lib.Songs.Where(t => t.Genre.Length > 0).GroupBy(t => t.Genre, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Select(g => g.Key), lib.TopGenres);
        Assert.Equal(lib.Songs.GroupBy(t => t.Artist, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Select(g => g.Key), lib.TopArtists);
        Assert.Same(lib.TopGenres, lib.TopGenres); Assert.Same(lib.TopArtists, lib.TopArtists);
    }

    [Fact]
    public void What_search_shows_with_nothing_typed_is_worked_out_once()
    {
        var lib = Make(500);
        Assert.Equal(lib.Songs.OrderByDescending(t => t.AddedMs).Take(60), lib.NewestSongs); Assert.Same(lib.NewestSongs, lib.NewestSongs);
        Assert.Equal(lib.Artists.OrderByDescending(g => g.Tracks.Count).Take(24), lib.BiggestArtists); Assert.Same(lib.BiggestArtists, lib.BiggestArtists);
        Assert.Equal(lib.Songs.SelectMany(t => GenreParts.Of(t.Genre)).GroupBy(g => g, StringComparer.OrdinalIgnoreCase).OrderByDescending(g => g.Count()).Select(g => g.Key), lib.GenreNames);
        Assert.Equal(lib.Albums.OrderByDescending(g => g.Tracks.Max(t => t.AddedMs)).Take(5), lib.RecentAlbums(5));
    }

    [Fact]
    public void A_moods_songs_are_the_ones_whose_genre_fits()
    {
        var lib = Make(500); var now = new DateTime(2026, 12, 22, 9, 0, 0, DateTimeKind.Utc);
        foreach (var m in HomeBuilder.Moods)
        {
            bool Fits(Track t) => t.Genre.Length > 0 && m.Genres.Any(g => t.Genre.Contains(g, StringComparison.OrdinalIgnoreCase));
            Assert.Equal(lib.Songs.Count(Fits) >= 6, HomeBuilder.MoodsAvailable(lib).Contains(m.Name));
            var got = HomeBuilder.MoodTracks(lib, m.Name, now); Assert.All(got, t => Assert.True(Fits(t)));
            Assert.Equal(got.Select(t => t.Path), HomeBuilder.MoodTracks(lib, m.Name, now).Select(t => t.Path));   // the same day, the same songs
        }
    }
}
