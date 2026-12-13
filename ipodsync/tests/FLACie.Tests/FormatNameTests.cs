using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Owner, 12 Dec ~23:15, on the bar's "PCM_S16LE 16-BIT / 44.1 KHZ" chip: "wtrf is thast labe". A format shows by its plain name everywhere.</summary>
public class FormatNameTests
{
    [Theory]
    [InlineData("wav", "pcm_s16le", "WAV")]
    [InlineData("wav", "pcm_s24le", "WAV")]
    [InlineData("wav", "pcm_f32le", "WAV")]
    [InlineData("aiff", "pcm_s16be", "AIFF")]
    [InlineData("flac", "flac", "FLAC")]
    [InlineData("m4a", "alac", "ALAC")]
    [InlineData("m4a", "aac", "AAC")]
    [InlineData("mp3", "mp3", "MP3")]
    [InlineData("mp3", "mpeg", "MP3")]
    [InlineData("ogg", "vorbis", "OGG")]
    [InlineData("webm", "opus", "OPUS")]
    [InlineData("asf", "wmav2", "WMA")]
    [InlineData("ape", "ape", "APE")]
    [InlineData("wv", "wavpack", "WAVPACK")]
    [InlineData("dsf", "dsd_lsbf", "DSD")]
    public void a_format_has_a_plain_name(string container, string codec, string shown) =>
        Assert.Equal(shown, new MediaInfo(container, codec, 0, 44100, 16, 2, 0, 0, "", "Jellyfin").Format);

    [Fact]
    public void no_raw_codec_name_ever_shows() =>
        Assert.DoesNotContain("_", new MediaInfo("", "pcm_s16le", 0, 44100, 16, 2, 0, 0, "", "Jellyfin").Format);
}
