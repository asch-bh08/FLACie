using System.Text.Json.Nodes;
using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Song info's tags from Jellyfin's record of one song (owner, 10 Dec: "the info page needs real info").</summary>
public class SongTagsTests
{
    static JsonObject Item(string extra) => JsonNode.Parse("""
        { "Id": "x", "MediaSources": [ { "Container": "flac", "Size": 100, "Path": "/m/a.flac", "MediaStreams": [ { "Type": "Audio", "Codec": "flac", "SampleRate": 44100, "BitDepth": 16, "Channels": 2 } ] } ]
        """ + extra + "}")!.AsObject();

    [Fact]
    public void The_people_the_label_the_release_date_and_the_ids_are_read()
    {
        var o = Item("""
            , "PremiereDate": "2011-08-26T00:00:00.0000000Z", "ProductionYear": 2011,
            "People": [ { "Name": "Sia", "Type": "Composer" }, { "Name": "David Guetta", "Type": "Composer" }, { "Name": "Sia", "Type": "Lyricist" }, { "Name": "Afrojack", "Type": "Producer" }, { "Name": "Someone", "Type": "Actor" } ],
            "Studios": [ { "Name": "Parlophone" } ], "Artists": [ "David Guetta", "Sia" ], "Tags": [ "dance" ],
            "ProviderIds": { "MusicBrainzTrack": "abc", "MusicBrainzAlbum": "def" }
            """);
        var t = JellyfinClient.ParseTags(o)!;
        Assert.Equal("26 Aug 2011", t.Released);
        Assert.Equal(["Sia", "David Guetta"], t.Composers);
        Assert.Equal(["Sia"], t.Lyricists);
        Assert.Equal(["Afrojack"], t.Producers);
        Assert.Equal(["Parlophone"], t.Labels);
        Assert.Equal(["David Guetta", "Sia"], t.Artists);
        Assert.Equal("abc", t.MusicBrainzTrack);
        // and the single-song read carries them with the file's facts
        Assert.Equal(t, JellyfinClient.ParseMediaInfo(o, withTags: true)!.Tags);
    }

    [Fact]
    public void A_date_with_only_a_year_says_the_year_and_nothing_is_made_up()
    {
        var t = JellyfinClient.ParseTags(Item(""", "PremiereDate": "1997-01-01T00:00:00.0000000Z", "ProductionYear": 1997"""))!;
        Assert.Equal("1997", t.Released);
        Assert.Empty(t.Composers); Assert.Empty(t.Labels);
        Assert.Null(JellyfinClient.ParseTags(Item("")));
        // the bulk read never carries tags (the format index keeps the audio facts only)
        Assert.Null(JellyfinClient.ParseMediaInfo(Item(""", "Studios": [ { "Name": "X" } ]"""))!.Tags);
    }
}
