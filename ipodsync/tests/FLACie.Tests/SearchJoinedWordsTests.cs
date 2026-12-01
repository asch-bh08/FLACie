using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Item 16 (owner, 30 Nov): "bubble gum" found no "Bubblegum Bitch"; two words are also tried joined, after the plain results.</summary>
public sealed class SearchJoinedWordsTests
{
    static Track T(string title, string artist) => new("/m/" + title, title, artist, "Album", artist, 1, 1, 200_000, 2012, null, 1, TrackSource.Cloud);

    [Fact]
    public void Two_words_also_find_the_word_they_make_together()
    {
        var lib = new Library([T("Bubblegum Bitch", "MARINA"), T("Gum Drop", "Someone"), T("Bubble Pop", "Other")]);
        var songs = lib.Search("bubble gum").Songs.Select(t => t.Title).ToList();
        Assert.Contains("Bubblegum Bitch", songs);
    }

    [Fact]
    public void The_plain_results_still_come_first()
    {
        var lib = new Library([T("Bubblegum Bitch", "MARINA"), T("Bubble Gum Song", "Band")]);
        var songs = lib.Search("bubble gum").Songs.Select(t => t.Title).ToList();
        Assert.Equal("Bubble Gum Song", songs[0]);
    }
}
