using FLACie.Core;
using Xunit;

namespace FLACie.Tests;

/// <summary>Song links from every service pasted into search (owner, 11 Dec): each link shape recognised, each answer read.</summary>
public class LinkSongsTests
{
    [Theory]
    [InlineData("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "Spotify", "https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC")]
    [InlineData("https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=abc", "Spotify", "https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC")]
    [InlineData("https://www.deezer.com/en/track/3135556", "Deezer", "https://api.deezer.com/track/3135556")]
    [InlineData("https://music.apple.com/gb/album/never-gonna-give-you-up/1558533900?i=1558534271", "Apple Music", "https://itunes.apple.com/lookup?id=1558534271&entity=song")]
    [InlineData("https://music.apple.com/us/song/never-gonna-give-you-up/1558534271", "Apple Music", "https://itunes.apple.com/lookup?id=1558534271&entity=song")]
    [InlineData("https://tidal.com/browse/track/77646169", "Tidal", "https://tidal.com/browse/track/77646169")]
    [InlineData("https://listen.tidal.com/track/77646169", "Tidal", "https://tidal.com/browse/track/77646169")]
    [InlineData("https://music.amazon.co.uk/albums/B08XYZ1234?trackAsin=B08ABC5678", "Amazon Music", "https://music.amazon.co.uk/tracks/B08ABC5678")]
    [InlineData("https://music.amazon.com/tracks/B08ABC5678", "Amazon Music", "https://music.amazon.com/tracks/B08ABC5678")]
    public void song_links_from_each_service_are_recognised(string url, string service, string fetch)
    {
        var a = LinkSongs.Recognise(url);
        Assert.NotNull(a);
        Assert.Equal(service, a!.Service);
        Assert.Equal(fetch, a.FetchUrl);
    }

    [Theory]
    [InlineData("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")]
    [InlineData("https://www.deezer.com/en/album/302127")]
    [InlineData("https://music.apple.com/gb/album/whenever/1558533900")]
    [InlineData("http://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")]
    [InlineData("https://open.spotify.com.evil.example/track/4uLU6hMCjMI75M1A2tKUQC")]
    [InlineData("never gonna give you up")]
    public void lists_plain_words_and_look_alikes_are_not_song_links(string text) => Assert.Null(LinkSongs.Recognise(text));

    [Fact]
    public void soundcloud_and_youtube_song_links_ask_their_oembed()
    {
        Assert.StartsWith("https://soundcloud.com/oembed?format=json&url=", LinkSongs.Recognise("https://soundcloud.com/artist/a-song")!.FetchUrl);
        Assert.StartsWith("https://www.youtube.com/oembed?format=json&url=", LinkSongs.Recognise("https://youtu.be/dQw4w9WgXcQ")!.FetchUrl);
    }

    [Fact]
    public void a_youtube_picture_has_one_without_black_bars()
    {
        Assert.Equal(("https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg", "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"), LinkSongs.WithoutBars("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"));
        foreach (var other in new[] { null, "https://i.scdn.co/image/a", "https://i.ytimg.com.evil.example/vi/x/hqdefault.jpg", "https://i.ytimg.com/vi/x/mqdefault.jpg" }) Assert.Null(LinkSongs.WithoutBars(other));
    }

    [Fact]
    public void deezer_apple_and_spotify_answers_are_read()
    {
        var dz = LinkSongs.Read(LinkSongs.Recognise("https://www.deezer.com/track/1")!, """{"title":"Never Gonna Give You Up","duration":213,"artist":{"name":"Rick Astley"},"album":{"cover_xl":"https://x/c.jpg"}}""");
        Assert.Equal(new LinkSongs.Found("Rick Astley", "Never Gonna Give You Up", 213_000, "https://x/c.jpg"), dz);
        var ap = LinkSongs.Read(LinkSongs.Recognise("https://music.apple.com/us/song/x/1")!, """{"results":[{"wrapperType":"track","trackName":"Song","artistName":"Artist","trackTimeMillis":200000,"artworkUrl100":"https://a/100x100bb.jpg"}]}""");
        Assert.Equal(new LinkSongs.Found("Artist", "Song", 200_000, "https://a/600x600bb.jpg"), ap);
        var sp = LinkSongs.Read(LinkSongs.Recognise("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")!,
            """<html><script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"state":{"data":{"entity":{"type":"track","name":"Song","duration":180000,"artists":[{"name":"Artist"}]}}}}}}</script></html>""");
        Assert.Equal(new LinkSongs.Found("Artist", "Song", 180_000, null), sp);
        // 1d2, 24 Dec: with its cover, the biggest of them
        var art = LinkSongs.Read(LinkSongs.Recognise("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")!,
            """<script id="__NEXT_DATA__" type="application/json">{"entity":{"name":"Song","artists":[{"name":"Artist"}],"visualIdentity":{"image":[{"url":"https://image-cdn-fa.spotifycdn.com/image/s","maxHeight":64},{"url":"https://image-cdn-fa.spotifycdn.com/image/b","maxHeight":640}]}}}</script>""");
        Assert.Equal("https://image-cdn-fa.spotifycdn.com/image/b", art!.ArtUrl);
        foreach (var u in new[] { art.ArtUrl!, "https://i.scdn.co/image/a", "https://i.ytimg.com/vi/x/hqdefault.jpg" }) Assert.Equal(u, Art.ExternalUrl(Art.ExternalKey(u)));
        foreach (var u in new[] { "https://i.scdn.co.evil.example/a", "http://i.scdn.co/a", "https://evilscdn.co/a" }) Assert.Null(Art.ExternalUrl(Art.ExternalKey(u)));
    }

    [Fact]
    public void soundcloud_and_page_answers_are_read()
    {
        var sc = LinkSongs.Read(LinkSongs.Recognise("https://soundcloud.com/a/b")!, """{"title":"Fancy (Hoodtrap Remix) by DJ Someone","author_name":"DJ Someone"}""");
        Assert.Equal("DJ Someone", sc!.Artist); Assert.Equal("Fancy (Hoodtrap Remix)", sc.Title);
        var tidal = LinkSongs.FromPage("""<meta property="og:title" content="Never Gonna Give You Up by Rick Astley"><meta property="og:image" content="https://t/i.jpg">""");
        Assert.Equal(new LinkSongs.Found("Rick Astley", "Never Gonna Give You Up", 0, "https://t/i.jpg"), tidal);
        Assert.Null(LinkSongs.FromPage("<html><title>Amazon Music</title></html>"));
    }

    [Fact]
    public void an_upload_that_cannot_be_looked_up_is_named_from_its_address()
    {
        Assert.Equal(new LinkSongs.Found("Someproducer", "Dreamer Remix", 0, null), LinkSongs.FromAddress(LinkSongs.Recognise("https://soundcloud.com/someproducer/dreamer-remix?si=abc")!));
        Assert.Null(LinkSongs.FromAddress(LinkSongs.Recognise("https://youtu.be/dQw4w9WgXcQ")!));
        Assert.Null(LinkSongs.FromAddress(LinkSongs.Recognise("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")!));
    }

    [Theory]
    [InlineData("https://open.spotify.com/artist/0OdUWJ0sBjDrqHygGUXeCF", "Spotify", LinkSongs.What.Artist)]
    [InlineData("https://open.spotify.com/user/spotify", "Spotify", LinkSongs.What.Profile)]
    [InlineData("https://www.deezer.com/en/artist/27", "Deezer", LinkSongs.What.Artist)]
    [InlineData("https://www.deezer.com/en/profile/12345", "Deezer", LinkSongs.What.Profile)]
    [InlineData("https://music.apple.com/gb/artist/rick-astley/669771", "Apple Music", LinkSongs.What.Artist)]
    [InlineData("https://tidal.com/browse/artist/3528326", "Tidal", LinkSongs.What.Artist)]
    [InlineData("https://music.amazon.co.uk/artists/B000QJPXCE/rick-astley", "Amazon Music", LinkSongs.What.Artist)]
    [InlineData("https://www.youtube.com/@RickAstleyYT", "YouTube", LinkSongs.What.Artist)]
    [InlineData("https://music.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw", "YouTube Music", LinkSongs.What.Artist)]
    [InlineData("https://soundcloud.com/rick-astley-official", "SoundCloud", LinkSongs.What.Artist)]
    [InlineData("https://rickastley.bandcamp.com/", "Bandcamp", LinkSongs.What.Artist)]
    [InlineData("https://spotify.link/AbCdEf123", "Spotify", LinkSongs.What.Short)]
    [InlineData("https://deezer.page.link/xYz123", "Deezer", LinkSongs.What.Short)]
    [InlineData("https://on.soundcloud.com/AbC12", "SoundCloud", LinkSongs.What.Short)]
    public void artist_profile_and_short_links_are_recognised(string url, string service, LinkSongs.What what)
    {
        var o = LinkSongs.RecogniseOther(url);
        Assert.NotNull(o);
        Assert.Equal(service, o!.Service);
        Assert.Equal(what, o.Is);
    }

    [Theory]
    [InlineData("https://soundcloud.com/discover")]
    [InlineData("https://soundcloud.com/artist/a-song")]
    [InlineData("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")]
    [InlineData("https://evil.example/@RickAstleyYT")]
    public void songs_and_site_pages_are_not_artists(string url) => Assert.Null(LinkSongs.RecogniseOther(url));

    [Fact]
    public void names_are_read_from_each_answer_and_a_short_link_only_leads_to_music_hosts()
    {
        Assert.Equal("Daft Punk", LinkSongs.NameOf(LinkSongs.RecogniseOther("https://www.deezer.com/artist/27")!, """{"id":27,"name":"Daft Punk"}"""));
        Assert.Equal("Rick Astley", LinkSongs.NameOf(LinkSongs.RecogniseOther("https://music.apple.com/gb/artist/rick-astley/669771")!, """{"results":[{"wrapperType":"artist","artistName":"Rick Astley"}]}"""));
        Assert.Equal("Rick Astley", LinkSongs.NameOf(LinkSongs.RecogniseOther("https://tidal.com/browse/artist/1")!, """<meta property="og:title" content="Rick Astley on TIDAL">"""));
        Assert.Equal("Rick Astley", LinkSongs.NameOf(LinkSongs.RecogniseOther("https://www.youtube.com/@RickAstleyYT")!, """<meta property="og:title" content="Rick Astley - YouTube">"""));
        Assert.True(LinkSongs.MusicHost("https://open.spotify.com/artist/x"));
        Assert.False(LinkSongs.MusicHost("https://evil.example/artist/x"));
        Assert.False(LinkSongs.MusicHost("http://open.spotify.com/artist/x"));
        var lists = LinkSongs.ProfileLists("""{"data":[{"id":1,"title":"Gym","nb_tracks":40},{"id":2,"title":"","nb_tracks":3}]}""");
        Assert.Equal([new LinkSongs.ProfileList("Gym", "https://www.deezer.com/playlist/1", 40)], lists);
    }

    // 1d2, 25 Dec: the search a song link becomes names its lead artist as the service writes it (the phone: LinkInWordsTest)
    [Theory]
    [InlineData("Nova Lane", "Paper Lanterns Nova Lane")]
    [InlineData("Sia feat. Sean Paul", "Paper Lanterns Sia")]
    [InlineData("A-ha; Someone Else", "Paper Lanterns A-ha")]
    [InlineData("", "Paper Lanterns")]
    public void a_song_link_is_searched_by_its_name_and_lead_artist(string artist, string words) =>
        Assert.Equal(words, LinkSongs.SearchFor(new LinkSongs.Found(artist, "Paper Lanterns", 0, null)));

    // 4l2: under a pasted link stand the results of a search for its name, as a person would type it (the phone: LinkInWordsTest)
    [Theory]
    [InlineData("Paper Lanterns (feat. Sean Paul)", "Paper Lanterns")]
    [InlineData("Paper Lanterns - Remastered 2011", "Paper Lanterns")]
    [InlineData("Paper Lanterns (Live)", "Paper Lanterns (Live)")]
    public void a_linked_song_is_searched_by_its_plain_name(string title, string words)
    {
        var f = new LinkSongs.Found("Nova Lane", title, 0, null);
        Assert.Equal(words, LinkSongs.TitleOf(f)); Assert.Equal(words + " Nova Lane", LinkSongs.SearchFor(f));
    }

    [Theory]
    [InlineData("Night Roads (Deluxe)", true, "Night Roads")]
    [InlineData("Night Roads - EP", true, "Night Roads")]
    [InlineData("1989", true, "1989")]
    [InlineData("Songs", true, "Songs")]
    [InlineData("Late Night Jazz", false, "Late Night Jazz")]
    [InlineData("My playlist #3", false, "")]
    [InlineData("Liked Songs", false, "")]
    [InlineData("YouTube playlist", false, "")]
    [InlineData("♥♥♥", false, "")]
    [InlineData("", true, "")]
    public void a_linked_album_is_searched_by_its_name_and_a_playlist_when_its_name_says_something(string name, bool album, string words) => Assert.Equal(words, LinkSongs.ListSearch(name, album));
}
