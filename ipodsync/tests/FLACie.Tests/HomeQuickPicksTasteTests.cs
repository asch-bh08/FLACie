using FLACie.Core;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>
/// Quick picks lean towards what the person really plays now (owner, 12 Dec, queue 0y: "really good improvements for the algorithm"): a month of
/// playing the same 20 songs over and over has to show first, with a few older loves and never-played songs still mixed in.
/// </summary>
public class HomeQuickPicksTasteTests(ITestOutputHelper output)
{
    static readonly DateTime Now = new(2026, 12, 12, 14, 10, 0, DateTimeKind.Utc);
    static long Ms(double daysAgo) => new DateTimeOffset(Now.AddDays(-daysAgo)).ToUnixTimeMilliseconds();
    static readonly string[] Genres = ["Pop", "Rock", "Hip-Hop", "House", "Jazz", "Classical", "R&B", "Ambient"];

    // 2000 songs: 400 artists of five songs, one album each
    static Library Lib() => new(Enumerable.Range(0, 2000).Select(i => new Track($"jf:{i:x32}", $"Song {i}", $"Artist {i / 5}", $"Album {i / 5}", $"Artist {i / 5}",
        i % 5 + 1, 1, 200_000, 1970 + i / 5 % 50, $"a{i / 5}", 0, TrackSource.Jellyfin, Genre: Genres[i / 5 % Genres.Length], JellyfinId: $"{i:x32}")).ToList());

    static ListenEvent Play(Track t, double heard, double daysAgo, string id) => new(id, ListenKind.Play, Ms(daysAgo), t.Path, t.Title, t.Artist, heard, 200);

    sealed record Person(Library Lib, List<Track> Month, List<Track> Old, List<ListenEvent> Events, List<PlayedEntry> History, List<JfPlay> Jellyfin);

    /// <summary>20 songs (two from each of eight albums, four singles) finished 4 to 8 times in the last 30 days, ten of them again this morning;
    /// 150 others loved months or a year ago, here and in Jellyfin, a hundred of them hearted.</summary>
    static Person Heavy()
    {
        var lib = Lib(); var byPath = lib.Songs.ToDictionary(t => t.Path);
        Track S(int i) => byPath[$"jf:{i:x32}"];
        var month = Enumerable.Range(0, 20).Select(j => j < 16 ? S((j / 2 * 37 + 11) % 400 * 5 + j % 2) : S((j * 53 + 7) % 400 * 5)).ToList();
        var old = Enumerable.Range(0, 150).Select(j => S((j * 13 + 3) % 2000)).Where(t => !month.Any(m => m.Artist == t.Artist)).Distinct().ToList();
        var events = new List<ListenEvent>(); var n = 0;
        for (var j = 0; j < month.Count; j++)
            for (var k = 0; k < 4 + j % 5; k++) events.Add(Play(month[j], 200, 0.5 + (j * 7 + k * 5) % 29 + j % 10 / 24.0, $"m{n++}"));
        for (var j = 0; j < 10; j++) events.Add(Play(month[j * 2 % 20], 200, (2 + j * 4 / 60.0) / 24, $"m{n++}"));   // this morning, two to three hours ago
        for (var j = 0; j < old.Count; j++)
            for (var k = 0; k < 3 + j % 3; k++) events.Add(Play(old[j], 200, 60 + (j * 11 + k * 17) % 340, $"o{n++}"));
        // a hundred of the old ones are favourites, hearted when the log was started
        events.AddRange(old.Take(100).Select(t => new ListenEvent("seed:f:" + t.Path, ListenKind.Heart, Ms(200), t.Path, t.Title, t.Artist)));
        var history = events.Where(e => e.Kind == ListenKind.Play).OrderByDescending(e => e.At).Select(e => new PlayedEntry(e.Path, e.Title, e.Artist, e.At)).ToList();
        var jellyfin = month.Select(t => new JfPlay(t.JellyfinId!, events.Count(e => e.Path == t.Path), events.Where(e => e.Path == t.Path).Max(e => e.At), false))
            .Concat(old.Select((t, j) => new JfPlay(t.JellyfinId!, 8 + j % 33, events.Where(e => e.Path == t.Path && e.Kind == ListenKind.Play).Max(e => e.At), j < 100))).ToList();
        return new(lib, month, old, events, history, jellyfin);
    }

    static Shelf Quick(Person p, DateTime? at = null) =>
        HomeBuilder.Build(p.Lib, p.History, [], [], at ?? Now, p.Jellyfin, null, p.Events).Single(s => s.Id == "quick-picks");

    [Fact]
    public void A_month_of_the_same_20_songs_fills_most_of_the_first_screen_but_not_all_of_it()
    {
        var p = Heavy(); var q = Quick(p);
        var month = p.Month.Select(Matching.MatchKey).ToHashSet(); var played = p.Events.Select(e => e.Path).ToHashSet();
        var first = q.Tracks.Take(12).ToList();
        var familiar = first.Count(t => month.Contains(Matching.MatchKey(t)));
        var never = q.Tracks.Count(t => !played.Contains(t.Path));
        output.WriteLine($"of the 20 month songs, {familiar} in the first 12 Quick picks ({q.Tracks.Take(10).Count(t => month.Contains(Matching.MatchKey(t)))} in the first 10, "
            + $"{q.Tracks.Count(t => month.Contains(Matching.MatchKey(t)))} in all {q.Tracks.Count}); never played: {never}");
        Assert.InRange(familiar, 7, 10);
        Assert.True(q.Tracks.Count(t => month.Contains(Matching.MatchKey(t))) >= 11, "most of the month's songs are on the row");
        Assert.True(never >= 2, $"never-played songs in Quick picks: {never}");
        Assert.Contains(first, t => !month.Contains(Matching.MatchKey(t)));
    }

    [Fact]
    public void A_song_finished_six_times_this_week_beats_one_finished_six_times_a_year_ago()
    {
        var lib = Lib(); var now = lib.Songs.First(t => t.Path == $"jf:{10:x32}"); var then = lib.Songs.First(t => t.Path == $"jf:{500:x32}");
        var events = Enumerable.Range(0, 6).Select(k => Play(now, 200, 1 + k, $"n{k}")).Concat(Enumerable.Range(0, 6).Select(k => Play(then, 200, 360 + k, $"t{k}"))).ToList();
        var taste = HomeBuilder.Taste(lib, [], [], [], Now, null, null, events);
        Assert.True(taste.Love(now) > taste.Love(then) + 0.3, $"{taste.Love(now):0.00} vs {taste.Love(then):0.00}");
        var picks = Engine.Next(lib, taste, _ => null, [], [], Now, new EngineOptions(Take: 20, Seed: 1)).Select(x => x.Track).ToList();
        Assert.True(picks.IndexOf(now) is >= 0 and var i && (picks.IndexOf(then) is var j && (j < 0 || i < j)), $"this week at {picks.IndexOf(now)}, a year ago at {picks.IndexOf(then)}");
    }

    [Fact]
    public void A_song_finished_six_times_this_week_leads_one_loved_in_the_autumn_by_an_artist_played_for_years()
    {
        // both count as loved (three finishes in 90 days); b's artist has years of Jellyfin plays behind it, a's only this week
        var lib = Lib(); Track S(int i) => lib.Songs.First(t => t.Path == $"jf:{i:x32}");
        var a = S(10); var b = S(500);
        var events = Enumerable.Range(0, 6).Select(k => Play(a, 200, 1 + k, $"a{k}")).Concat(Enumerable.Range(0, 3).Select(k => Play(b, 200, 80 + k, $"b{k}"))).ToList();
        var jellyfin = Enumerable.Range(500, 5).Select(i => new JfPlay(S(i).JellyfinId!, 100, Ms(80), false)).Append(new JfPlay(a.JellyfinId!, 6, Ms(1), false)).ToList();
        var taste = HomeBuilder.Taste(lib, [], [], [], Now, jellyfin, null, events);
        var picks = Engine.Next(lib, taste, _ => null, [], [], Now, new EngineOptions(Take: 20, Seed: 1, RecentHours: 1)).Select(x => x.Track).ToList();
        Assert.True(picks.IndexOf(a) >= 0 && (picks.IndexOf(b) < 0 || picks.IndexOf(a) < picks.IndexOf(b)), $"this week at {picks.IndexOf(a)}, the autumn's at {picks.IndexOf(b)}");
        Assert.True(taste.Heat(a) > 0.6 && taste.Heat(b) < 0.1, $"{taste.Heat(a):0.00} vs {taste.Heat(b):0.00}");
    }

    [Fact]
    public void Recent_repeats_lift_more_than_one_play_of_each()
    {
        var lib = Lib(); var a = lib.Songs.First(t => t.Path == $"jf:{10:x32}"); var b = lib.Songs.First(t => t.Path == $"jf:{500:x32}");
        // a: finished five times in the last fortnight; b: finished once, yesterday
        var events = Enumerable.Range(0, 5).Select(k => Play(a, 200, 2 + 3 * k, $"a{k}")).Append(Play(b, 200, 1, "b")).ToList();
        var taste = HomeBuilder.Taste(lib, [], [], [], Now, null, null, events);
        Assert.True(taste.Love(a) > taste.Love(b));
        // and its artist a little: another song of a's artist fits better than one of b's
        Assert.True(taste.ArtistFit(lib.Songs.First(t => t.Path == $"jf:{11:x32}")) > taste.ArtistFit(lib.Songs.First(t => t.Path == $"jf:{501:x32}")));
    }

    [Fact]
    public void Rushed_skips_still_do_not_mark_a_song_down_and_real_skips_do()
    {
        var lib = Lib(); var a = lib.Songs.First(t => t.Path == $"jf:{10:x32}"); var b = lib.Songs.First(t => t.Path == $"jf:{15:x32}");
        var c = lib.Songs.First(t => t.Path == $"jf:{20:x32}");
        var events = new List<ListenEvent>();
        for (var k = 0; k < 4; k++)
        {
            // a: skipped in a burst (hunting for a song); b: skipped on its own, minutes from anything else
            events.Add(Play(a, 5, 1 + k, $"a{k}")); events.Add(new($"c{k}", ListenKind.Play, Ms(1 + k) + 4_000, c.Path, c.Title, c.Artist, 4, 200));
            events.Add(Play(b, 5, 1 + k + 0.2, $"b{k}"));
        }
        var taste = HomeBuilder.Taste(lib, [], [], [], Now, null, null, events);
        Assert.Equal(0, taste.Penalty(a));
        Assert.True(taste.Penalty(b) > 0);
        // and no skip is "playing it a lot"
        Assert.Equal(0, taste.Heat(a)); Assert.Equal(0, taste.Heat(b));
    }

    [Fact]
    public void Thumbs_down_and_less_of_this_still_push_down_a_month_favourite()
    {
        var p = Heavy(); var gone = p.Month[0]; var less = p.Month[1];
        var events = p.Events.Append(new("td", ListenKind.ThumbDown, Ms(0.3), gone.Path, gone.Title, gone.Artist))
            .Append(new("less", ListenKind.LessLikeThis, Ms(0.3), less.Path, less.Title, less.Artist))
            .Append(new("less2", ListenKind.LessLikeThis, Ms(0.3), less.Path, less.Title, less.Artist)).ToList();
        var q = Quick(p with { Events = events });
        Assert.DoesNotContain(gone, q.Tracks);
        var before = Quick(p).Tracks.ToList();
        var at = q.Tracks.ToList().IndexOf(less);
        Assert.True(at < 0 || at > before.IndexOf(less), $"less of this: from {before.IndexOf(less)} to {at}");
    }

    [Fact]
    public void Owning_a_song_never_lifts_it_by_itself()
    {
        var p = Heavy(); var taste = HomeBuilder.Taste(p.Lib, p.History, [], [], Now, p.Jellyfin, null, p.Events);
        var played = p.Events.Select(e => e.Path).ToHashSet();
        Assert.All(p.Lib.Songs.Where(t => !played.Contains(t.Path)), t => Assert.Equal(0, taste.Love(t)));
    }

    [Fact]
    public void Quick_picks_are_the_same_for_the_same_hour()
    {
        var p = Heavy();
        Assert.Equal(Quick(p).Tracks.Select(t => t.Path), Quick(p, Now.AddMinutes(30)).Tracks.Select(t => t.Path));
    }
}
