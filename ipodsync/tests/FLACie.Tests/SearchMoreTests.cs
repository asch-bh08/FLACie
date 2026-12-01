using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 30 Nov ("bubble gum": "dry and thin ... where are the songs?"): around a search's hits, their artists, albums and more songs.</summary>
public class SearchMoreTests
{
    static int seq;
    static Track T(string title, string artist, string album)
    {
        var n = Interlocked.Increment(ref seq);
        return new Track($"jf:{n:x32}", title, artist, album, artist, 1, n % 12, 200_000, 2012, $"art{n}", n, TrackSource.Jellyfin, Genre: "Pop", JellyfinId: $"{n:x32}");
    }

    static Library Lib() => new([
        T("Bubblegum Bitch", "MARINA", "Electra Heart"), T("Primadonna", "MARINA", "Electra Heart"), T("Teen Idle", "MARINA", "Electra Heart"),
        T("Hollywood", "MARINA", "The Family Jewels"), T("Bubble Pop", "HyunA", "Bubble Pop!"), T("Chewing Gum", "Annie", "Anniemal"),
        T("Something Else", "Nobody", "Other"),
    ]);

    [Fact] public void ASongFoundBringsItsArtistItsAlbumAndMoreOfTheirSongs()
    {
        var lib = Lib();
        var hits = lib.Search("bubble gum").Songs;
        Assert.Equal("Bubblegum Bitch", Assert.Single(hits).Title);
        var more = SearchMore.Around(lib, hits, [], [], "bubble gum");
        Assert.Equal("MARINA", more.Artists[0].Name);
        Assert.Equal("Electra Heart", more.Albums[0].Name);
        var titles = more.Songs.Select(t => t.Title).ToList();
        Assert.Contains("Primadonna", titles);
        Assert.Contains("Hollywood", titles);
        // one of the words typed: "bubble" and "gum" each find a song
        Assert.Contains("Bubble Pop", titles);
        Assert.Contains("Chewing Gum", titles);
        Assert.DoesNotContain("Bubblegum Bitch", titles);          // never the hit again
        Assert.DoesNotContain("Something Else", titles);
        // the artist's songs before the one-word matches
        Assert.True(titles.IndexOf("Primadonna") < titles.IndexOf("Bubble Pop"));
    }

    [Fact] public void WhatIsShownAlreadyAndWhatTheFiltersHideAreLeftOut()
    {
        var lib = Lib();
        var hits = lib.Search("bubblegum").Songs;
        var marina = lib.Artists.Single(a => a.Name == "MARINA");
        var more = SearchMore.Around(lib, hits, [], [marina], "bubblegum", t => t.Album != "The Family Jewels");
        Assert.Empty(more.Artists);
        Assert.DoesNotContain(more.Songs, t => t.Title == "Hollywood");
        Assert.DoesNotContain(more.Songs, t => t.Title == "Bubble Pop");   // one word typed: no one-word matches
    }

    [Fact] public void ReadyGivesTheListsOnlyWhenBuiltForThisLibrary()
    {
        var s = new UserSession("local", null, null);
        s.AddDownloaded(Enumerable.Range(0, 20).Select(i => T($"Song {i}", $"Artist {i}", "LP")).ToList());
        var now = new DateTime(2026, 12, 1, 12, 0, 0, DateTimeKind.Utc);
        Assert.Null(MadePlaylists.Ready(s, now));
        var built = MadePlaylists.Cached(s, () => null, now);
        Assert.Same(built, MadePlaylists.Ready(s, now.AddMinutes(1)));
        Assert.Null(MadePlaylists.Ready(s, now.AddMinutes(11)));
    }
}
