using FLACie.Core;

namespace FLACie.Server;

// "Undo that" (4q8): the player, the playlists and the hearts as they were before the DJ's last answers. Kept here for this player only, and only the last few;
// nothing is written down. What was changed by hand since is never overwritten.
public sealed partial class PlayerState
{
    /// <summary>How many answers back "undo" goes.</summary>
    const int UndoMost = 5;
    readonly List<Before> undo = [];

    sealed class Before
    {
        public required string Session; public required List<Track> Queue; public required List<int> Order; public required int Index, AutoplayFrom, SleepSet;
        public required double At; public required bool Playing, Station;
        public required string? Context, ContextId; public required bool Paused, Resumed, Sought;
        public required Dictionary<string, Playlist> Lists; public required List<(Track Track, bool On)> Hearts; public required (Track Track, int Stars)? Stars;
        // as the answer left things: what differs from this by the time of the undo was changed since, by hand
        public Dictionary<string, Playlist> ListsAfter = []; public List<string> PlaysAfter = []; public string? SongAfter; public required Dials Were; public Dials? After;
    }

    /// <summary>Everything about the player that is one value: put back only where the answer changed it and nobody did since.</summary>
    sealed record Dials(int Repeat, double Volume, double Speed, bool Autoplay, bool Level, bool Private, bool Captions, bool? Dj, SleepMode Sleep, DateTime SleepEnds, bool Shuffle, int Fade);
    Dials DialsNow(UserSession s) => new(Repeat, Volume, Speed, Autoplay, LevelVolume, s.IsPrivate(), dj?.Settings(s).Captions == true, QueueDj, SleepMode, SleepMode == SleepMode.Minutes ? sleepEndsUtc : default, Shuffle, FadeSecs);

    static Dictionary<string, Playlist> Copy(UserSession s) => s.Playlists.ToDictionary(p => p.Id, p => p with { Entries = [.. p.Entries] });
    static bool SameList(Playlist a, Playlist b) => a.Name == b.Name && a.Entries.Select(e => e.Path).SequenceEqual(b.Entries.Select(e => e.Path));
    List<string> InOrder() => order.Count == Queue.Count ? order.Select(i => Queue[i].Path).ToList() : Queue.Select(t => t.Path).ToList();

    Before TakeBefore(UserSession s, DjAskAnswer a)
    {
        var steps = a.AllSteps;
        bool Lists(DjAskStep x) => x.Do is DjAskDo.AddToPlaylist or DjAskDo.RemoveFromPlaylist or DjAskDo.CreatePlaylist or DjAskDo.RenamePlaylist || x.Do == DjAskDo.Control && x.Title is "deleteplaylist";
        return new()
        {
            Session = s.Id, Queue = [.. Queue], Order = [.. order], Index = Index, AutoplayFrom = AutoplayFrom, At = Position, Playing = Playing, Were = DialsNow(s),
            Station = OnStation || Current is { } c && LiveRadio.IsLive(c), SleepSet = SleepSetMinutes, Context = Context, ContextId = ContextId, Paused = steps.Any(x => x.Do == DjAskDo.Pause), Resumed = steps.Any(x => x.Do == DjAskDo.Resume), Sought = steps.Any(x => x.Do == DjAskDo.Control && x.Title is "seek" or "skip"),
            Lists = steps.Any(Lists) ? Copy(s) : [],
            Hearts = steps.Where(x => x.Do is DjAskDo.Favourite or DjAskDo.Unfavourite).SelectMany(x => x.Paths ?? []).Distinct().Select(s.FindByPath).OfType<Track>().Select(t => (t, s.IsFavorite(t))).ToList(),
            Stars = steps.Any(x => x.Do == DjAskDo.Control && x.Title == "rate") && Current is { } on ? (on, s.Rating(on)) : null,
        };
    }

    /// <summary>The answer was carried out: kept for an undo when it could have changed something.</summary>
    void KeepBefore(UserSession s, Before b, DjAskAnswer a)
    {
        // looks, questions and what is on another device or page are not things to put back
        if (!a.AllSteps.Any(x => x.Do is not (DjAskDo.None or DjAskDo.Ask) && !(x.Do == DjAskDo.Control && x.Title is "whatsnext" or "open" or "device" or "jam" or "savestation" or "offline" or "share" or DjQueueWords.Undo))) return;
        if (b.Lists.Count > 0 || a.AllSteps.Any(x => x.Do is DjAskDo.CreatePlaylist or DjAskDo.AddToPlaylist)) b.ListsAfter = Copy(s);
        b.PlaysAfter = InOrder(); b.SongAfter = Current?.Path; b.After = DialsNow(s);
        undo.Add(b); if (undo.Count > UndoMost) undo.RemoveAt(0);
    }

    /// <summary>Puts back what the DJ did last; the answer says what was put back, or that there was nothing.</summary>
    async Task<string> UndoAsync(UserSession s)
    {
        undo.RemoveAll(x => x.Session != s.Id);
        while (undo.Count > 0)
        {
            var b = undo[^1]; undo.RemoveAt(undo.Count - 1);
            var did = new List<string>();
            UndoLists(s, b, did);
            foreach (var (t, on) in b.Hearts.Where(h => s.IsFavorite(h.Track) != h.On).ToList())
            {
                s.ToggleFavorite(t); did.Add(on ? $"{t.Title} is back in your liked songs." : $"{t.Title} is out of your liked songs again.");
                try { RetroHost.Listen?.Invoke(s, ListenEvent.Of(on ? ListenKind.Heart : ListenKind.Unheart, t)); } catch (Exception) { }
            }
            if (b.Stars is { } st && s.Rating(st.Track) != st.Stars)
            {
                if (Current?.Path == st.Track.Path && PageControl is { } page) await page("rate", st.Stars.ToString()); else s.SetRating(st.Track, st.Stars);
                did.Add("The stars are as they were.");
            }
            if (await UndoPlayerAsync(s, b)) did.Add("It's how it was.");
            if (did.Count > 0) { Changed?.Invoke(); return string.Join(" ", did.Distinct().Take(3)); }
        }
        return "There's nothing of mine to undo.";
    }

    static void UndoLists(UserSession s, Before b, List<string> did)
    {
        if (b.Lists.Count == 0 && b.ListsAfter.Count == 0) return;
        var now = s.Playlists.ToDictionary(p => p.Id);
        foreach (var id in b.Lists.Keys.Union(b.ListsAfter.Keys).ToList())
        {
            b.Lists.TryGetValue(id, out var was); b.ListsAfter.TryGetValue(id, out var left); now.TryGetValue(id, out var on);
            if (was is not null && left is not null && SameList(was, left)) continue;       // the DJ did not touch it
            if (left is not null && (on is null || !SameList(left, on))) { did.Add($"{left.Name} was changed since, so I left it."); continue; }
            if (was is null) { s.DeletePlaylist(id); did.Add($"{left!.Name} is gone again."); }
            else if (left is null) { if (now.Values.Any(p => p.Name.Equals(was.Name, StringComparison.OrdinalIgnoreCase))) continue; s.SetPlaylistEntries(s.CreatePlaylist(was.Name).Id, was.Entries); did.Add($"{was.Name} is back."); }
            else { if (was.Name != left.Name) s.RenamePlaylist(id, was.Name); if (!was.Entries.Select(e => e.Path).SequenceEqual(left.Entries.Select(e => e.Path))) s.SetPlaylistEntries(id, was.Entries); did.Add($"{was.Name} is how it was."); }
        }
    }

    async Task<bool> UndoPlayerAsync(UserSession s, Before b)
    {
        if (b.After is not { } left) return false;
        var did = false; var were = b.Were; var now = DialsNow(s);
        bool Mine<T>(Func<Dials, T> of) => !Equals(of(were), of(left)) && Equals(of(left), of(now));
        if (Mine(x => x.Repeat)) { Repeat = were.Repeat; did = true; }
        if (Mine(x => x.Volume)) { await SetUserVolumeAsync(were.Volume); did = true; }
        if (Mine(x => x.Speed)) { await SetSpeedAsync(were.Speed); did = true; }
        if (Mine(x => x.Autoplay)) { await SetAutoplayAsync(were.Autoplay); did = true; }
        if (Mine(x => x.Level)) { await SetLevelVolumeAsync(were.Level); did = true; }
        if (Mine(x => x.Fade)) { await SetFadeSecsAsync(were.Fade); did = true; }
        if (Mine(x => x.Private)) { s.GoPrivate(were.Private); did = true; }
        if (Mine(x => x.Captions)) { await ControlAsync(s, "captions", were.Captions ? "on" : "off"); did = true; }
        if (Mine(x => (x.Sleep, x.SleepEnds)))
        {
            await SetSleepAsync(were.Sleep == SleepMode.Minutes && were.SleepEnds <= DateTime.UtcNow ? SleepMode.Off : were.Sleep, b.SleepSet);
            if (SleepMode == SleepMode.Minutes) sleepEndsUtc = were.SleepEnds;
            did = true;
        }
        // another device or a Jam holds the queue: it is not this player's to put back. A live station has no queue to go back to
        if (Interceptor is null && !b.Station)
        {
            var wasOrder = b.Order.Count == b.Queue.Count ? b.Order.Select(i => b.Queue[i].Path).ToList() : b.Queue.Select(t => t.Path).ToList();
            var was = b.Index >= 0 && b.Index < b.Queue.Count ? b.Queue[b.Index].Path : null;
            var changed = !wasOrder.SequenceEqual(b.PlaysAfter) || was != b.SongAfter || were.Shuffle != left.Shuffle;
            // (songs Autoplay added since do not make it another queue)
            if (changed && InOrder().Take(b.PlaysAfter.Count).SequenceEqual(b.PlaysAfter))
            {
                if (was is null) { await StopAsync(); Shuffle = were.Shuffle; return true; }
                var play = b.Playing || Playing || b.Paused;
                Shuffle = were.Shuffle;
                if (Current?.Path == was && !OnStation) { Queue = [.. b.Queue]; Index = b.Index; Context = b.Context; ContextId = b.ContextId; }
                else await StartAsync(b.Queue, b.Index, (long)(b.At * 1000), !play, b.Context, b.ContextId, keepOrder: true);
                if (b.Order.Count == b.Queue.Count) order = [.. b.Order]; else Reorder();
                AutoplayFrom = b.AutoplayFrom;
                RefreshSuggestions(); Stash(true); DjAhead(); Changed?.Invoke();
                return true;
            }
            if (!changed && b.Sought && Current?.Path == was && was is not null) { await SeekRawAsync((long)(b.At * 1000)); did = true; }
        }
        if (Mine(x => x.Dj)) { QueueDj = were.Dj; await DjRefreshAsync(); did = true; }
        if (b.Paused && !Playing && Current is not null) { await ResumeAsync(); did = true; }
        else if (b.Resumed && Playing) { await PauseAsync(); did = true; }
        return did;
    }

    async Task<string?> QueueRemoveAsync(string path)
    {
        if (!CanEdit) return "I can't change this queue from here.";
        if (UpNext(int.MaxValue).Where(x => x.Track.Path == path).Select(x => (int?)x.Index).FirstOrDefault() is not { } at) return "That one isn't coming up any more.";
        await RemoveFromQueue(at); return null;
    }

    string? QueueMove(string arg)
    {
        if (!CanEdit) return "I can't change this queue from here.";
        if (DjQueueWords.ReadMove(arg) is not { } m || UpNext(int.MaxValue).Where(x => x.Track.Path == m.Path).Select(x => (int?)x.Index).FirstOrDefault() is not { } at) return "That one isn't coming up any more.";
        MoveUpNext(at, m.Place switch { "top" => QueueEdit.Step.Top, "up" => QueueEdit.Step.Up, "down" => QueueEdit.Step.Down, _ => QueueEdit.Step.Last });
        return null;
    }

    /// <summary>The page open on the screen (PlayerBar sets it), so "play this playlist" can mean the one looked at.</summary>
    public Func<string?>? PageNow { get; set; }

    DjScene SceneNow() => new(Interceptor is null ? UpNext(DjScene.Most).Select(x => x.Track.Path).ToList() : [], DjScene.PageOf(PageNow?.Invoke()), Hands: true, Paused: Current is not null && !Playing);
}
