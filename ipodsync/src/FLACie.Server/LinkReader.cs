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
            return LinkSongs.Read(ask, body);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or InvalidOperationException) { return null; }
    }

    // short links are followed one hop at a time, and only on to another short link or a music service's own host (LinkSongs.MusicHost)
    static readonly HttpClient hops = new(new SocketsHttpHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(6) };

    public async Task<(string? Name, IReadOnlyList<LinkSongs.ProfileList> Lists, string? LeadsTo)> OtherAsync(LinkSongs.Other o, CancellationToken ct = default)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(8000);
            if (o.Is == LinkSongs.What.Short)
            {
                var at = o.FetchUrl;
                for (var hop = 0; hop < 4; hop++)
                {
                    using var req = new HttpRequestMessage(HttpMethod.Get, at);
                    using var res = await hops.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, cts.Token);
                    if (res.Headers.Location is not { } loc) return (null, [], null);
                    at = new Uri(new Uri(at), loc).ToString();
                    if (LinkSongs.MusicHost(at)) return (null, [], at);
                    if (LinkSongs.RecogniseOther(at) is not { Is: LinkSongs.What.Short }) return (null, [], null);
                }
                return (null, [], null);
            }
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
