using System.Net;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Saved lyrics are plain text without an end mark: half a file reads as a whole song that ends early, and nothing ever looks again. So they are swapped in whole.</summary>
public class LyricsSaveWholeTests
{
    sealed class NotFound : HttpMessageHandler { protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r, CancellationToken ct) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound)); }

    [Fact]
    public async Task Saving_lyrics_again_never_empties_the_file_that_is_there()
    {
        var dir = Directory.CreateTempSubdirectory("flacie-lyr").FullName;
        try
        {
            var t = new Track("/m/a.flac", "Song", "Artist", "Album", "Artist", 1, 1, 200_000, 2000, null, 0, TrackSource.Jellyfin);
            var file = Path.Combine(dir, LyricsService.CacheKey(t) + ".lrc");
            var before = "LRCLIB\n[00:01.00]first line\n[00:05.00]last line\n";   // from before the timing check: saved again with it at the next look
            File.WriteAllText(file, before);
            // whoever has it open keeps the whole old file; written in place, it is emptied under them, and a stop just then leaves it so
            // (Windows lets nobody swap a file that is open; the server runs on Linux)
            using var old = OperatingSystem.IsWindows() ? null : new StreamReader(new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete));
            var l = await new LyricsService(new HttpClient(new NotFound()), null!, dir).GetAsync(t, null);
            Assert.Equal("last line", l!.Lines[^1].Text);
            Assert.StartsWith("LRCLIB\t3\t", File.ReadAllText(file));   // it was saved again
            if (old is not null) Assert.Equal(before, await old.ReadToEndAsync());
            Assert.Single(Directory.GetFiles(dir));
        }
        finally { Directory.Delete(dir, true); }
    }
}
