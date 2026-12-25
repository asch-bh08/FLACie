using System.Net.Http.Json;
namespace BrowserPages;
public sealed record Song(string Id, string Title, string Artist, string Album, int Ms, string Format, int Year, string Added);
public sealed class Songs(HttpClient http)
{
    public List<Song> All { get; private set; } = [];
    public async Task Load() { if (All.Count == 0) All = await http.GetFromJsonAsync<List<Song>>("library.json") ?? []; }
}
