using FLACie.Core;
using FLACie.Server.Components.Shared;

namespace FLACie.Server;

/// <summary>The stations in Home's half circle (4m1, 27 Dec), its third choice beside Playlists and Quick picks: the ones you play and saved, then FLACie's own.
/// Until then they stood in a strip of their own over it (4i4). The phone app has the same (player/HomeStations.kt).</summary>
public sealed class HomeStations(UserSession session, PlayerState player)
{
    StationPlayer St => StationPlayer.For(player);
    readonly IReadOnlyList<LiveRadio.Station> dab = AppHost.Radio is { } r ? r.FrequentFor(session, 10).Concat(r.SavedFor(session)).DistinctBy(x => x.Id).Take(30).ToList() : [];
    IReadOnlyList<StationDef> own = []; int ownFor = -1;

    /// <summary>FLACie's own stations are worked out of the whole library: off the page's own thread, and again only when the library changed. True when there are others now.</summary>
    public async Task<bool> LoadAsync()
    {
        var lib = session.Library;
        if (session.FirstLoad || !AppHost.Server || ownFor == lib.Songs.Count) return false;
        ownFor = lib.Songs.Count; var server = StationPlayer.ServerOf(session);
        try { own = await Task.Run(() => StationPlayer.Stations.All(server, lib).Take(20).ToList()); } catch (Exception) { return false; }
        return own.Count > 0;
    }

    /// <summary>All of them in order. One that is on and not among them comes first.</summary>
    public List<RadioTuner.Stop> All()
    {
        var l = dab.Select(x => new RadioTuner.Stop(x.Id, x.Name, "dab", x.Favicon)).Concat(own.Select(x => new RadioTuner.Stop(x.Id, x.Name, "own"))).ToList();
        if (DabOn() is { } d && l.All(x => x.Id != d)) l.Insert(0, new(d, Station()!.Title, "dab", LiveRadio.Logo(Station()!) ?? ""));
        if (St.Now is { } n && l.All(x => x.Id != n.Id)) l.Insert(0, new(n.Id, n.Name, "own"));
        return l;
    }
    /// <summary>The station listened to; over its adverts, with a song of your own in their place, it still is that one.</summary>
    Track? Station() => player.Current is { } t && LiveRadio.IsLive(t) ? t : player.BreakOn;
    string? DabOn() => Station() is { } t ? Uri.UnescapeDataString(t.Path[LiveRadio.Prefix.Length..]) : null;
    /// <summary>The station that is on, stopped or not.</summary>
    public string? OnId => DabOn() ?? St.Now?.Id;

    /// <summary>What it is, for the line under its name: on air, or which kind of radio.</summary>
    public string Kind(RadioTuner.Stop s)
    {
        var playing = s.Id == OnId && player.Playing;
        return s.Kind == "own" ? playing ? "Live" : "Live station" : !playing ? "DAB radio" : player.BreakOn is null ? "On air" : player.BreakEnding ? "Music’s back" : "Ad break";
    }
    static string Song(Track? t) => t is null ? "" : t.Artist.Length > 0 ? $"{t.Title} · {t.Artist}" : t.Title;
    /// <summary>The song on it now, else what it plays.</summary>
    public string Line(RadioTuner.Stop s)
    {
        var on = s.Id == OnId;
        if (s.Kind == "own")
        {
            var song = on ? St.Now?.Song : StationPlayer.Stations.Get(StationPlayer.ServerOf(session), session.Library, s.Id, StationPlayer.Clock(), session.Id)?.Look("", StationPlayer.Clock())?.Song;
            return Song(song) is { Length: > 0 } x ? x : "Your library, always on";
        }
        return on && Song(player.BreakOn is null ? player.Air : player.Current) is { Length: > 0 } air ? air : Tags(s);
    }
    /// <summary>What a station plays and how well, without asking what is on it.</summary>
    public string Tags(RadioTuner.Stop s)
    {
        if (s.Kind == "own") return "Your library, always on";
        var st = dab.FirstOrDefault(x => x.Id == s.Id);
        return string.Join(" · ", new[] { st?.Tags.FirstOrDefault() is { Length: > 0 } tag ? char.ToUpperInvariant(tag[0]) + tag[1..] : "", st?.Quality ?? "" }.Where(x => x.Length > 0));
    }

    /// <summary>Plays it; the one that is on stops, or goes on.</summary>
    public async Task Press(RadioTuner.Stop s)
    {
        if (s.Id == OnId) { await player.Toggle(); return; }
        if (s.Kind == "own") { await St.JoinAsync(session, s.Id); return; }
        // the others after it, so Next in the player changes station too
        var i = dab.ToList().FindIndex(x => x.Id == s.Id);
        if (i >= 0) await player.Play(dab.Select(LiveRadio.AsTrack).ToList(), i, "DAB radio");
    }
}
