using FLACie.Core;
using FLACie.Server.Alexa;

namespace FLACie.Server.Dj;

// Stations asked of the DJ (owner, 17 Dec, 2b6 and 2b8): it makes live ones out of any songs it can play, and knows a live station, an endless mix and DAB radio apart.
public sealed partial class DjAskEngine
{
    // while the songs for a station are gathered nothing is downloaded: the station is made of what is there
    static readonly AsyncLocal<bool> gathering = new();
    /// <summary>When the ask being answered began (Environment.TickCount64), however many asks it is cut into.</summary>
    static readonly AsyncLocal<long?> began = new();
    /// <summary>How long a whole ask may take, inside the phone's own wait (DjAskGate.ASK_DEADLINE_MS, 6 s): past it the phone answers for itself, and the
    /// server's answer would go nowhere (24 Dec, 4i7).</summary>
    public TimeSpan AskTime { get; set; } = TimeSpan.FromSeconds(5.2);
    const string TooSlow = "I can't get through to look for that just now. Try again in a moment.";
    /// <summary>What is left of <see cref="AskTime"/>, a second and a half at the least.</summary>
    TimeSpan Left() => TimeSpan.FromMilliseconds(Math.Max(Math.Min(1500, AskTime.TotalMilliseconds), AskTime.TotalMilliseconds - (Environment.TickCount64 - (began.Value ?? Environment.TickCount64))));

    /// <summary>Looks [words] up to be fetched, for as long as the ask still has. Slow: it did not answer in time.</summary>
    async Task<(AlexaRequested? Got, bool Slow)> SearchAsync(IDjAskUser u, string words, CancellationToken ct)
    {
        if (gathering.Value) return (null, false);
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct); limit.CancelAfter(Left());
        try { return (await u.RequestDownloadAsync(words, limit.Token).WaitAsync(limit.Token), false); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { return (null, true); }
        catch (OperationCanceledException) { throw; }
        catch (Exception) { return (null, false); }
    }

    async Task<DjAskAnswer?> StationAsync(IDjAskUser u, StationSaid w, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? hour)
    {
        if (w.Remove) return u.RemoveStation(w.What) ? Said($"{Cap(w.What)} is off air. It’s gone.") : w.Kind is null ? null : Said($"You haven’t made a station called {w.What}.");
        if (w.Make) return await MakeAsync(u, w, current, recent, ct, hour);
        if (w.Kind is null)
        {
            // "play X radio": a song really called that is the song
            var full = string.Join(' ', SearchRank.Words(w.What + " radio"));
            if (u.Songs.Any(t => string.Join(' ', SearchRank.Words(t.Title)) is var n && (n == full || n == string.Join(' ', SearchRank.Words(w.What)) && !w.What.Contains(' ') && w.What.StartsWith("radio")))) return null;
        }
        if (w.Kind is null or StationKind.Live && u.LiveStation(w.What) is { } live) return Tune("live", live.Id, $"Joining {live.Name}, live.");
        if (w.Kind == StationKind.Live) return Said($"There’s no live station called {w.What}. I can make one: say, make a live station of {w.What}.");
        if (w.Kind is null or StationKind.Dab && await u.DabStationAsync(w.What, w.Kind == StationKind.Dab, ct) is { } dab) return Tune("dab", dab.Id, $"{dab.Name}, on DAB.", dab.Name);
        if (w.Kind == StationKind.Dab) return Said($"I couldn’t find {w.What} on DAB radio.");
        return Tune("mix", w.What, $"Here’s {Cap(w.What)} Radio.");
    }

    static DjAskAnswer Said(string say) => DjAskAnswer.Said(say, "Station");
    static DjAskAnswer Tune(string kind, string id, string say, string? name = null) => new(DjAskDo.None, say, Intent: "Station") { Steps = [new(DjAskDo.Station, Title: kind, Playlist: id, Say: name)]   /* the phone looks a DAB station up by its name */ };
    static string Cap(string s) => string.Join(' ', s.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => w.Length <= 3 && w.Any(char.IsDigit) || w is "gta" or "uk" or "usa" or "dj" ? w.ToUpperInvariant() : char.ToUpperInvariant(w[0]) + w[1..]));

    async Task<DjAskAnswer?> MakeAsync(IDjAskUser u, StationSaid w, string? current, IReadOnlyList<string> recent, CancellationToken ct, int? hour)
    {
        if (w.What.Length == 0) return DjAskAnswer.Said(w.Kind == StationKind.Live ? "Which songs should be on it? Say something like: make a live station of my liked songs." : "What should it play? An artist, a mood, a game, anything.", "Clarify");
        var mine = System.Text.RegularExpressions.Regex.IsMatch(w.What, @"^(?:my|the songs|songs i|liked|favou?rites?|favs?|faves?)\b");
        // an endless mix of anything that isn't the person's own list is the Radio page's own
        if (w.Kind == StationKind.Mix && !mine) return Tune("mix", w.What, $"Here’s {Cap(w.What)} Radio.");
        DjAskAnswer list;
        // one of FLACie's own station ideas ("backroad songs" is Backroads: country, folk, americana, bluegrass) is filled the way that station is
        if (StationSongs.Idea(w.What) is { } idea && u.Songs.Where(Playable).Where(idea.Fits).OrderBy(_ => Random.Shared.Next()).Take(StationSongs.Most).Select(t => t.Path).ToList() is { Count: > 0 } fits)
            list = new(DjAskDo.Play, "", fits, idea.Name);
        else
        {
            gathering.Value = true;
            try { list = await AnswerCoreAsync(u, "play " + w.What, current, recent, ct, hour); } finally { gathering.Value = false; }
        }
        var songs = (list.Paths ?? list.AllSteps.FirstOrDefault(s => s.Do == DjAskDo.Play)?.Paths ?? []).Select(u.Find).OfType<Track>().Where(t => t.JellyfinId is { Length: > 0 }).DistinctBy(Matching.MatchKey).ToList();
        if (songs.Count < MadeStations.Least)
            return Said(songs.Count == 0 ? $"I couldn’t find songs of yours for {w.What}." : $"That’s only {songs.Count} {(songs.Count == 1 ? "song" : "songs")}. A station needs at least {MadeStations.Least}.");
        var of = list.Title is { Length: > 0 } t0 ? t0 : Cap(w.What);
        if (w.Kind == StationKind.Mix)
        {
            // your own list and songs like it, one of those after every two
            var like = new Queue<string>(u.RecommendNext(songs.Take(20).Select(t => t.Path).ToList(), 40).Select(t => t.Path).Except(songs.Select(t => t.Path)));
            var mix = new List<string>(); var n = 0;
            foreach (var t in songs.OrderBy(_ => Random.Shared.Next())) { mix.Add(t.Path); if (++n % 2 == 0 && like.TryDequeue(out var x)) mix.Add(x); }
            return new(DjAskDo.Play, $"{w.Name ?? of + " Radio"}: yours, with more like them.", mix, w.Name ?? of + " Radio", Intent: "Station");
        }
        var name = w.Name ?? (mine && u.Name.Length > 0 ? $"{u.Name}’s {char.ToLowerInvariant(of[0])}{of[1..]}" : of);
        if (u.MakeStation(name, songs) is not { } id) return Said("I can’t make a live station here.");
        CanTakeBack(() => u.RemoveStation(name) ? $"{name} is off air again." : null);
        return Tune("live", id, $"{name} is on air, with {songs.Count} songs. It’s on the Live stations page, and everyone who joins hears the same second.");
    }
}
