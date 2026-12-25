using FLACie.Core;
using FLACie.Server.Dj;
using Xunit;
using Xunit.Abstractions;

namespace FLACie.Tests;

/// <summary>4i7: what the DJ does with everyday words when its model does not answer (busy, over its cap, too slow): the quick rules alone, on a library like a real one.</summary>
public class DjProbeTests(ITestOutputHelper log)
{
    internal static Track G(string title, string artist, string genre, int year = 2015) =>
        new($"/p/{artist}/{title}", title, artist, "Album", artist, 1, 1, 200000, year, null, 1, TrackSource.Jellyfin, JellyfinId: Guid.NewGuid().ToString("N"), Genre: genre);

    internal static DjAskUnderstandTests.User Library()
    {
        var u = new DjAskUnderstandTests.User();
        u.Library.AddRange([G("Phantom", "EsDeeKid", "Hip-Hop", 2025), G("LV Sandals", "EsDeeKid", "Hip-Hop", 2025), G("Lab 4", "Rico Ace", "Hip-Hop", 2025), G("Firestarter", "The Prodigy", "Electronic", 1996), G("Breathe", "The Prodigy", "Electronic", 1996),
            G("Doses & Mimosas", "Cherub", "Electronic", 2012), G("Backroad", "Some Band", "Rock", 2010), G("Someone Like You", "Adele", "Pop", 2011), G("Mr. Brightside", "The Killers", "Rock", 2004), G("Sweater Weather", "The Neighbourhood", "Alternative", 2013),
            G("bad guy", "Billie Eilish", "Pop", 2019), G("Freaks", "Timmy Trumpet", "Dance", 2014), G("HUMBLE.", "Kendrick Lamar", "Hip-Hop", 2017), G("N95", "Kendrick Lamar", "Hip-Hop", 2022), G("Rhythm of the Night", "Corona", "Dance", 1993)]);
        for (var i = 0; i < 24; i++) u.Library.Add(G($"Dirt Road {i}", $"Country Star {i % 6}", "Country"));
        for (var i = 0; i < 24; i++) u.Library.Add(G($"Slow Hours {i}", $"Calm Act {i % 6}", "Ambient"));
        for (var i = 0; i < 24; i++) u.Library.Add(G($"Night Shift {i}", $"Rapper {i % 6}", "Hip-Hop"));
        for (var i = 0; i < 24; i++) u.Library.Add(G($"Big Drop {i}", $"Club Act {i % 6}", "Dance"));
        u.Hearts.AddRange(u.Library.Take(8));
        Playlist L(string id, string name, int from, int n) => new(id, name, 1, null, [.. u.Library.Skip(from).Take(n).Select(t => new PlaylistEntry(t.Path, t.Title, t.Artist))]);
        u.Lists.AddRange([L("a", "Driving", 15, 12), L("b", "Backroads 🚗", 15, 20), L("c", "GYM MIX 2026", 60, 20), L("d", "Late Nite Vibes", 40, 15)]);
        return u;
    }

    // said => what a friend would do. "~x": the title or the words hold x; "genre:x": most songs are x; "do:x": one step is x
    public static TheoryData<string, string> Said => new()
    {
        { "play lab four", "~Lab 4" }, { "play lab floor", "~Lab 4" }, { "play SD kid", "~EsDeeKid" }, { "play s d kid", "~EsDeeKid" }, { "play es dee kid", "~EsDeeKid" }, { "play phantom by sd kid", "~Phantom" },
        { "play the product g", "~Prodigy" }, { "play mister bright side", "~Brightside" }, { "play doses and mimosas", "~Mimosas" }, { "play kendrick", "~Kendrick" }, { "play kendrick llama", "~Kendrick" }, { "play billy eyelash", "~Billie" },
        { "play backroad songs", "genre:Country" }, { "play some backroad music", "genre:Country" }, { "put on something for a long drive at night", "do:Play" }, { "play something chill", "genre:Ambient" }, { "i want something to vibe to", "do:Play" },
        { "play something to get me hyped", "do:Play" }, { "play songs that make me want to drive fast", "do:Play" }, { "play sad songs", "do:Play" }, { "something for the gym", "do:Play" }, { "play some music for a bbq", "do:Play" }, { "i'm tired play something easy", "do:Play" },
        { "play liked songs", "~liked" }, { "play my likes", "~liked" }, { "Play Liked Songs.", "~liked" }, { "play my driving playlist", "~Driving" }, { "play uh my um driving playlist", "~Driving" }, { "play... uh... my driving playlist", "~Driving" },
        { "play backroads playlist", "~Backroads" }, { "play the gym mix", "~GYM" }, { "play late night vibes", "~Late Nite" }, { "play my gym playlist", "~GYM" }, { "open my driving playlist and shuffle it", "~Driving" },
        { "add this to liked songs", "do:Favourite" }, { "add it to my liked songs", "do:Favourite" }, { "like this song", "do:Favourite" }, { "save this one", "do:Favourite" }, { "add this to my driving playlist", "do:AddToPlaylist" }, { "stick this on the gym mix", "do:AddToPlaylist" },
        { "turn it up a bit", "do:VolumeUp" }, { "too loud", "do:VolumeDown" }, { "skip", "do:Next" }, { "nah not this one", "do:Next" }, { "i don't like this", "do:Next" }, { "go back a song", "do:Control" }, { "stop", "do:Pause" }, { "shut up", "do:DjOff" },
        { "what is this", "~Firestarter" }, { "who's this by", "~Prodigy" }, { "what's this song called", "~Firestarter" }, { "play something else by them", "~Prodigy" }, { "play more like this", "do:UpNext" },
        { "play humble then play n95", "~HUMBLE" }, { "play some dance music from the 90s", "do:Play" }, { "play the prodigy next", "~Prodigy" }, { "queue up breathe", "~Breathe" }, { "play breathe after this", "~Breathe" },
    };

    // a second set, written after the first was fixed: the rules must not only know the first one's words
    public static TheoryData<string, string> SaidLater => new()
    {
        { "play s dee kid", "~EsDeeKid" }, { "put on some SD kid", "~EsDeeKid" }, { "play the killas", "~Killers" }, { "play sweater whether", "~Sweater" }, { "play the prodigee", "~Prodigy" }, { "play billie eyelish", "~Billie" }, { "play bad guy by billy eyelash", "~bad guy" },
        { "play lab for", "~Lab 4" }, { "play cherub", "~Cherub" }, { "play n ninety five", "~N95" }, { "play some adele", "~Adele" }, { "play timmy trumpet", "~Trumpet" },
        { "hey dj um play something relaxing", "genre:Ambient" }, { "fancy some music", "do:Play" }, { "i want some bangers", "do:Play" }, { "just play anything", "do:Play" }, { "play something good", "do:Play" }, { "give me something to wake me up", "do:Play" }, { "i'm stressed, put on some music", "do:Play" },
        { "play some songs for a barbecue", "do:Play" }, { "play driving songs", "do:Play" }, { "play some back road tunes", "genre:Country" }, { "play country music", "genre:Country" }, { "play some rap", "genre:Hip-Hop" },
        { "start my driving playlist", "~Driving" }, { "load the backroads playlist", "~Backroads" }, { "shuffle my gym playlist", "~GYM" }, { "play driving", "~Driving" }, { "play my late nite vibes playlist", "~Late Nite" }, { "play the backroad playlist", "~Backroads" },
        { "turn that down a little", "do:VolumeDown" }, { "way too loud", "do:VolumeDown" }, { "turn it up more", "do:VolumeUp" }, { "make it louder", "do:VolumeUp" }, { "not this again", "do:Next" }, { "no not this song", "do:Next" }, { "next song please", "do:Next" },
        { "heart this", "do:Favourite" }, { "save this song", "do:Favourite" }, { "put this in my liked songs", "do:Favourite" }, { "add this to my likes", "do:Favourite" }, { "love this one", "do:Favourite" }, { "add this song to the gym playlist", "do:AddToPlaylist" },
        { "who sings this", "~Prodigy" }, { "what song is this", "~Firestarter" }, { "play another one by them", "~Prodigy" }, { "more songs like this", "do:UpNext" }, { "be quiet", "do:DjOff" },
    };

    // not in the library: looked for elsewhere under the name said, never swapped for something that only sounds a bit like it
    [Theory]
    [InlineData("play halo by beyonce")][InlineData("play thriller")][InlineData("play espresso by sabrina carpenter")][InlineData("play hotel california")][InlineData("play travis scott")][InlineData("play easy lover")][InlineData("play kenny rogers")][InlineData("play adelaide")]
    [InlineData("play the kinks")][InlineData("play freak out")][InlineData("play phantom planet")][InlineData("play lab rats")][InlineData("play tired of being alone")]
    public async Task A_song_that_is_not_there_is_looked_for_not_swapped(string said)
    {
        var u = Library(); var a = await new DjAskEngine().AnswerAsync(u, said, u.Library[3].Path, []);
        Assert.True(a.Do != DjAskDo.Play && u.Fetched.Count == 1, $"{said}: {a.Do} {a.Say} {string.Join(",", u.Fetched)}");
    }

    static bool Right(DjAskUnderstandTests.User u, DjAskAnswer a, string want)
    {
        var songs = a.AllSteps.Append(new DjAskStep(a.Do, a.Paths, a.Title)).SelectMany(s => s.Paths ?? []).Select(u.Find).OfType<Track>().ToList();
        if (want.StartsWith("do:")) return a.Do.ToString() == want[3..] || a.AllSteps.Any(s => s.Do.ToString() == want[3..]);
        if (want.StartsWith("genre:")) return songs.Count >= 10 && songs.Count(t => t.Genre == want[6..]) * 2 > songs.Count;
        return $"{a.Say} {a.Title} {string.Join(" ", a.AllSteps.Select(s => $"{s.Title} {s.Playlist} {s.Say}"))} {string.Join(" ", songs.Take(1).Select(t => t.Title + " " + t.Artist))}".Contains(want[1..], StringComparison.OrdinalIgnoreCase)
            && !a.Say.Contains("find", StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData(1)][InlineData(2)]
    public async Task Everyday_words_do_what_a_friend_would_do(int set)
    {
        var wrong = new List<string>(); var n = 0;
        foreach (var row in set == 1 ? Said : SaidLater)
        {
            var (said, want) = ((string)row[0], (string)row[1]); n++;
            var u = Library(); var a = await new DjAskEngine().AnswerAsync(u, said, u.Library[3].Path, []);
            if (!Right(u, a, want)) wrong.Add($"\"{said}\" wanted {want}: {a.Do} \"{a.Say}\" {a.Title} {a.Paths?.Count} [{a.Intent}]{(u.Fetched.Count > 0 ? " searched the internet for: " + u.Fetched[0] : "")}");
        }
        log.WriteLine($"{n - wrong.Count} of {n} right");
        Assert.True(wrong.Count == 0, $"{n - wrong.Count} of {n} right\n" + string.Join("\n", wrong));
    }
}
