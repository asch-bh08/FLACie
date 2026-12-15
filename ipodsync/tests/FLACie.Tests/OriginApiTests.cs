using FLACie.Core;
using FLACie.Server;
using Xunit;

namespace FLACie.Tests;

/// <summary>/api/origin: where a song's file came from, for the phone's Info panel ("Came from", as the web's; parity list, 15 Dec).</summary>
public class OriginApiTests
{
    static Track Song(string jf, string file, TrackSource src = TrackSource.Jellyfin) =>
        new($"http://jf/Audio/{jf}/stream", "One", "Ann", "Al", "Ann", 1, 1, 200_000, 2020, null, 0, src, file, jf);

    [Fact] public void A_downloaded_file_names_its_source_and_when()
    {
        var t = Song("abc", "/m/Ann/Al/One.flac");
        var rec = new DownloadRecord { Source = "soulseek", FinishedAt = new DateTime(2026, 12, 14, 10, 0, 0, DateTimeKind.Utc) };
        var a = OriginApi.Of([t], t.Path, f => f == "/m/Ann/Al/One.flac" ? rec : null);
        Assert.Equal("downloaded", a.Origin);
        Assert.Equal("Soulseek", a.Source);
        Assert.Equal(rec.FinishedAt, a.At);
    }

    [Fact] public void A_file_with_no_record_was_already_in_the_library_or_on_the_nas()
    {
        var t = Song("abc", "/m/x.flac"); var n = Song("def", "/nas/y.flac", TrackSource.Nas);
        Assert.Equal("library", OriginApi.Of([t, n], t.Path, _ => null).Origin);
        Assert.Equal("nas", OriginApi.Of([t, n], n.Path, _ => null).Origin);
    }

    [Fact] public void The_phone_s_address_for_the_same_song_matches_by_its_jellyfin_id()
    {
        var t = Song("abc123", "/m/Ann/Al/One.flac");
        var rec = new DownloadRecord { Source = "soulseek" };
        var a = OriginApi.Of([t], "https://other-host:8920/Audio/abc123/stream?static=true", f => f == "/m/Ann/Al/One.flac" ? rec : null);
        Assert.Equal("downloaded", a.Origin);
    }
}
