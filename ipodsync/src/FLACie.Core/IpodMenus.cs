namespace FLACie.Core;

/// <summary>What the Playback and About pages show (the page reads these from the player and the library). [Dj]: the DJ for this queue, on or off; null where there is no DJ (no row).</summary>
public sealed record IpodPlayback(bool Shuffle, int Repeat, double Speed, int SleepMinutes, int FadeSeconds, bool EvenVolume, int Songs, int Playlists, string Version, bool? Dj = null, string Eq = "FLAT");

/// <summary>
/// The menu trees of the iPod mode, as the Android emulator builds them per model family, as plain rows (see <see cref="IpodRow"/>): ids starting with "m:" open a menu or act,
/// "cyc:" cycles a setting, "tgl:" toggles one. Pure and unit-tested; the page gives the rows meaning.
/// </summary>
public static class IpodMenus
{
    public const string RootTitle = "FLACie";
    static readonly string[] RepeatNames = ["Off", "All", "One"];

    /// <summary>The main menu of a model (hidden entries left out, "Now Playing" only while something is queued, as on the real device).</summary>
    public static IReadOnlyList<IpodRow> Root(IpodModel model, IReadOnlySet<string> hidden, bool nowPlaying, bool anyMusic = true)
    {
        var rows = new List<IpodRow>();
        if (!anyMusic) rows.Add(new IpodRow("No Music", "m:none", false));
        rows.AddRange(RootAll(model).Where(r => !hidden.Contains(r.Label) || IpodPrefs.FixedMenu.Contains(r.Label)));
        if (nowPlaying) rows.Add(new IpodRow("Now Playing", "m:np"));
        return rows;
    }

    /// <summary>Every entry the model's main menu can hold (what Settings &gt; Main Menu lists, minus the fixed ones). The black-and-white iPods end with their
    /// Backlight switch; Playlists and Browse moved under Music with the 4th generation. The colour ones list what each could play: Photos on all of them, Videos
    /// where there was video, Podcasts from 2007 on, Radio on the 5th nano.</summary>
    public static IReadOnlyList<IpodRow> RootAll(IpodModel model) =>
        model.BrowseMenu ? [new("Playlists", "m:pl"), new("Browse", "m:browse"), new("Extras", "m:extras"), new("Settings", "m:settings"), new("Shuffle Songs", "m:shuffle", false), new("Backlight", "m:light", false)]
        : model.Family == IpodFamily.Mono ? [new("Music", "m:music"), new("Extras", "m:extras"), new("Settings", "m:settings"), new("Shuffle Songs", "m:shuffle", false), new("Backlight", "m:light", false)]
        : Colour(model).ToList();

    static IEnumerable<IpodRow> Colour(IpodModel m)
    {
        IpodRow photos = new("Photos", "m:photos"), videos = new("Videos", "m:videos");
        yield return new("Music", "m:music");
        if (m.Family == IpodFamily.Nano) { yield return videos; yield return photos; yield return new("Podcasts", "m:podcasts"); if (m.Id == "nano5") yield return new("Radio", "m:radio"); }
        else { yield return photos; if (m.Id == "video5") yield return videos; }
        yield return new("Extras", "m:extras"); yield return new("Settings", "m:settings"); yield return new("Shuffle Songs", "m:shuffle", false);
    }

    public static string MusicTitle(IpodModel model) => model.BrowseMenu ? "Browse" : "Music";

    public static IReadOnlyList<IpodRow> Music(IpodModel model) => model.BrowseMenu
        ? [new("Artists", "m:artists"), new("Albums", "m:albums"), new("Songs", "m:songs"), new("Genres", "m:genres")]
        : model.Family == IpodFamily.Nano ? [new("Covers", "m:cover"), .. Lists] : model.Family == IpodFamily.Video ? [.. Lists, new("Covers", "m:cover")] : Lists;
    static readonly IpodRow[] Lists = [new("Playlists", "m:pl"), new("Artists", "m:artists"), new("Albums", "m:albums"), new("Songs", "m:songs"), new("Genres", "m:genres")];

    /// <summary>The small menu of a held middle button (from 2007 on): more of the song's album or artist, and the On-The-Go list.</summary>
    public static IReadOnlyList<IpodRow> Held(bool song) => song
        ? [new("Browse Album", "h:album", false), new("Browse Artist", "h:artist", false), new("Add to On-The-Go", "h:otg", false), new("Cancel", "h:cancel", false)]
        : [new("Add to On-The-Go", "h:otg", false), new("Cancel", "h:cancel", false)];
    public const string OnTheGo = "On-The-Go";

    /// <summary>Extras: the clock, the sleep timer and the stopwatch of the iPod OS, and the voice memos (there are none on the web).</summary>
    public static IReadOnlyList<IpodRow> Extras() => [new("Clock", "m:clock", false), new("Sleep Timer", "m:sleep"), new("Stopwatch", "m:stopwatch", false), new("Voice Memos", "m:memos")];

    /// <summary>The sleep timer's list, a tick at the one that runs (minutes; 0 = Off).</summary>
    public static IReadOnlyList<IpodRow> Sleep(int minutes) => IpodPrefs.SleepMinutes.Select((m, i) => new IpodRow(m == 0 ? "Off" : m + " Minutes", "set:sleep:" + i, false, null, m == minutes))
        .Append(new("End of Song", "set:sleep:" + IpodPrefs.SleepSong, false, null, minutes == IpodPrefs.SleepSong)).Append(new("End of Album", "set:sleep:" + IpodPrefs.SleepAlbum, false, null, minutes == IpodPrefs.SleepAlbum)).ToList();

    /// <summary>Settings &gt; EQ: the player's own presets (<see cref="SceneEq"/>), Off first, a tick at the one the music goes through. A setting made by hand is a row of its own, so it is seen.</summary>
    public static IReadOnlyList<IpodRow> Eq(string now) => [.. SceneEq.Presets.Select((p, i) => new IpodRow(EqWord(p.Name), "set:eq:" + i, false, null, p.Name == now)), .. now == SceneEq.Custom ? new IpodRow[] { new("Custom", "m:none", false, null, true) } : []];
    static string EqWord(string name) => name == "FLAT" ? "Off" : SceneEq.Word(name);

    /// <summary>Settings as the wheel iPods list them: About and Main Menu first, then the switches changed right in the list (each press goes to the next choice),
    /// Reset Settings last. What only FLACie has (the model, the wheel's feel, the rest of the playback settings, the account) sits before Reset.</summary>
    public static IReadOnlyList<IpodRow> Settings(IpodPlayback s, IpodPrefs p) =>
    [
        new("About", "m:about"), new("Main Menu", "m:mainmenu"),
        new("Shuffle", "cyc:shuffle", false, s.Shuffle ? "Songs" : "Off"), new("Repeat", "cyc:repeat", false, RepeatNames[Math.Clamp(s.Repeat, 0, 2)]),
        new("Volume Limit", "cyc:volumeLimit", false, LimitName(p)), new("EQ", "m:eq", Value: EqWord(s.Eq)), new("Even Volume", "cyc:level", false, s.EvenVolume ? "On" : "Off"), new("Clicker", "cyc:clicker", false, IpodPrefs.ClickerNames[p.Clicker]),
        new("Playback", "m:playback"), new("Controls", "m:controls"), new("Appearance", "m:appearance"), new("Account", "m:account", false), new("FLACie Settings", "m:flacie", false), new("Reset Settings", "m:reset"),
    ];
    static string LimitName(IpodPrefs p) => p.VolumeLimit == 100 ? "Off" : p.VolumeLimit + "%";

    public static IReadOnlyList<IpodRow> Appearance(IpodPrefs p) =>
    [
        new("Model", "m:models", Value: p.CurrentModel.Name), new("Colour", "m:colors", Value: p.CurrentColor.Name), new("Look", "cyc:look", false, IpodPrefs.LookNames[p.Look]),
        new("Display", "cyc:clock", false, p.Clock ? "Time in Title" : "Title"),
    ];

    /// <summary>The model picker: the four groups, like the Android picker.</summary>
    public static IReadOnlyList<IpodRow> ModelGroups() => IpodModels.Groups.Select(g => new IpodRow(g == IpodModels.Classic ? "Classic" : g == IpodModels.TouchGroup ? "Touch" : g == IpodModels.Mini ? "Mini" : "Nano", "m:group:" + g)).ToList();

    public static string GroupTitle(string group) => ModelGroups().First(r => r.Id == "m:group:" + group).Label;

    public static IReadOnlyList<IpodRow> Models(string group, string currentId) =>
        IpodModels.InGroup(group).Select(m => new IpodRow(m.Name, "set:model:" + m.Id, false, m.Year.ToString(), m.Id == currentId)).ToList();

    public static IReadOnlyList<IpodRow> Colors(IpodModel m, int current) =>
        m.Colors.Select((c, i) => new IpodRow(c.Name, "set:color:" + i, false, null, i == current)).ToList();

    public static IReadOnlyList<IpodRow> PlaybackPage(IpodPlayback s, IpodPrefs p)
    {
        var rows = new List<IpodRow>
        {
            new("Shuffle", "cyc:shuffle", false, s.Shuffle ? "Songs" : "Off"),
            new("Repeat", "cyc:repeat", false, RepeatNames[Math.Clamp(s.Repeat, 0, 2)]),
        };
        // the DJ for this queue (the Now Playing DJ button's switch), where there is a DJ
        if (s.Dj is { } dj) rows.Add(new("DJ", "cyc:dj", false, dj ? "On" : "Off"));
        rows.AddRange(
        [
            new("Speed", "cyc:speed", false, s.Speed.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) + "x"),
            new("Even Out Volume", "cyc:level", false, s.EvenVolume ? "On" : "Off"),
            new("Crossfade", "cyc:fade", false, s.FadeSeconds <= 0 ? "Off" : s.FadeSeconds + " s"),
            new("Volume Limit", "cyc:volumeLimit", false, LimitName(p)),
            new("Sleep Timer", "cyc:sleep", false, s.SleepMinutes switch { 0 => "Off", IpodPrefs.SleepSong => "End of song", IpodPrefs.SleepAlbum => "End of album", var m => m + " min" }),
        ]);
        return rows;
    }

    public static IReadOnlyList<IpodRow> Controls(IpodPrefs p) =>
    [
        new("Wheel Speed", "cyc:wheelSpeed", false, IpodPrefs.SpeedNames[p.WheelSpeed]),
        new("Wheel Accel", "cyc:wheelAccel", false, IpodPrefs.AccelNames[p.WheelAccel]),
        new("Clicker", "cyc:clicker", false, IpodPrefs.ClickerNames[p.Clicker]),
        new("Click Volume", "cyc:clickVolume", false, IpodPrefs.ClickVolumeNames[p.ClickVolume]),
    ];

    public static IReadOnlyList<IpodRow> About(IpodPlayback s) =>
    [
        new("Songs", "m:none", false, s.Songs.ToString()), new("Playlists", "m:none", false, s.Playlists.ToString()), new("Voice Memos", "m:none", false, "0"), new("Version", "m:none", false, s.Version),
    ];

    /// <summary>Main Menu: a tick per entry the model's main menu can show; the fixed ones are not listed.</summary>
    public static IReadOnlyList<IpodRow> MainMenu(IpodModel model, IReadOnlySet<string> hidden) =>
        RootAll(model).Where(r => !IpodPrefs.FixedMenu.Contains(r.Label)).Select(r => new IpodRow(r.Label, "tgl:menu:" + r.Label, false, null, !hidden.Contains(r.Label))).ToList();

    public static IReadOnlyList<IpodRow> Reset() => [new("Cancel", "m:cancel", false), new("Reset", "m:doreset", false)];
}
