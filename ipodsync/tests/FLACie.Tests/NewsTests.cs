using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>3s5 (22 Dec): what the server says when something finished in the background.</summary>
public class NewsTests
{
    [Fact] public void A_download_is_named() => Assert.Equal("Downloaded “Harbour 19”", DownloadManager.DoneWords("Harbour 19"));
    [Fact] public void A_very_long_name_is_left_out() => Assert.Equal("Your download is ready", DownloadManager.DoneWords(new string('x', 61)));
    [Fact] public void Both_are_short_enough_for_the_chip() => Assert.True(DownloadManager.DoneWords(new string('x', 60)).Length <= 80);
}
