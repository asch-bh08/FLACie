using FLACie.Core;

namespace FLACie.Server;

/// <summary>Reads a music link pasted into search (<see cref="LinkSongs"/>, <see cref="PlaylistLinkReader"/>): only the address LinkSongs names for it
/// is fetched, with a 6 s limit, and nothing is sent but that address.</summary>
public sealed class LinkReader(IHttpClientFactory http, PlaylistLinkReader lists) : ILinkReader
{
    public async Task<LinkSongs.Found?> SongAsync(LinkSongs.Ask ask, CancellationToken ct = default)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(6000);
            var body = await http.CreateClient("playlistlinks").GetStringAsync(ask.FetchUrl, cts.Token);
            return LinkSongs.Read(ask, body) is { } song ? LinkSongs.WithoutBars(song.ArtUrl) is { } p ? song with { ArtUrl = await ThereAsync(p.Sharp, cts.Token) ? p.Sharp : p.Always } : song : null;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or InvalidOperationException) { return null; }
    }

    /// <summary>Whether a picture is there, asked without reading it. No answer within a second is a no: the song never waits for its picture.</summary>
    async Task<bool> ThereAsync(string picture, CancellationToken ct)
    {
        try
        {
            using var soon = CancellationTokenSource.CreateLinkedTokenSource(ct); soon.CancelAfter(1000);
            using var res = await http.CreateClient("playlistlinks").SendAsync(new HttpRequestMessage(HttpMethod.Head, picture), soon.Token);
            return res.IsSuccessStatusCode;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { return false; }
    }

    public async Task<(string? Name, IReadOnlyList<LinkSongs.ProfileList> Lists, string? LeadsTo)> OtherAsync(LinkSongs.Other o, CancellationToken ct = default)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(8000);
            if (o.Is == LinkSongs.What.Short) return (null, [], await lists.LeadsToAsync(o.FetchUrl, ct));
            var body = await http.CreateClient("playlistlinks").GetStringAsync(o.FetchUrl, cts.Token);
            return o.How == LinkSongs.Kind.DeezerProfile ? (null, LinkSongs.ProfileLists(body), null) : (LinkSongs.NameOf(o, body), [], null);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or InvalidOperationException or UriFormatException) { return (null, [], null); }
    }

    public async Task<ImportedPlaylist?> ListAsync(UserSession s, string url, CancellationToken ct = default)
    {
        try { return await lists.ReadAsync(url, ct, s.Services); }
        catch (Exception e) when (e is InvalidDataException or HttpRequestException or TaskCanceledException) { return null; }
    }
}
