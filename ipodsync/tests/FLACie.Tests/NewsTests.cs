using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3s5 (22 Dec): what the server says when something finished in the background.</summary>
public class NewsTests
{
    [Fact] public void A_download_is_named() => Assert.Equal("Downloaded “Harbour 19”", DownloadManager.DoneWords("Harbour 19"));
    [Fact] public void A_very_long_name_is_left_out() => Assert.Equal("Your download is ready", DownloadManager.DoneWords(new string('x', 61)));
    [Fact] public void An_import_says_what_it_got() => Assert.Equal("Imported “Road trip”: 41 of 42 songs", ImportManager.DoneWords("Road trip", 41, 42));
    [Fact] public void A_whole_import_is_one_number() => Assert.Equal("Imported “Road trip”: 1 song", ImportManager.DoneWords("Road trip", 1, 1));
    [Fact] public void An_import_with_a_long_name_is_short_too() => Assert.Equal("Your import is ready: 10000 songs", ImportManager.DoneWords(new string('x', 70), 10000, 10000));
    [Fact] public void Both_are_short_enough_for_the_chip() => Assert.True(DownloadManager.DoneWords(new string('x', 60)).Length <= 80);
}
