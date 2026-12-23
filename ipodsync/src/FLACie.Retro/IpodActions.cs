using FLACie.Core;

namespace FLACie.Server;

/// <summary>What the iPod settings rows do to the player (shared by the wheel iPods and the touch iPods): each press goes to the next choice of that setting.</summary>
public static class IpodActions
{
    static readonly double[] SpeedSteps = [0.75, 1, 1.25, 1.5, 2, 3, 0.5];

    /// <summary>Cycles a player setting ("shuffle", "repeat", "dj", "speed", "level", "fade", "sleep") or one of the iPod's own (<see cref="IpodPrefs.Cycle"/>); false when the name means nothing.</summary>
    public static async Task<bool> CycleAsync(string name, IpodPrefs prefs, PlayerState player)
    {
        switch (name)
        {
            case "shuffle": player.PressShuffle(); return true;
            case "repeat": player.CycleRepeat(); return true;
            case "dj": if (player.Dj is null) return false; await player.ToggleDjAsync(); return true;
            case "speed": { var i = (Array.FindIndex(SpeedSteps, s => Math.Abs(s - player.Speed) < 0.01) + 1) % SpeedSteps.Length; await player.SetSpeedAsync(SpeedSteps[i]); return true; }
            case "level": await player.SetLevelVolumeAsync(!player.LevelVolume); return true;
            case "fade": { var ch = FadeBetween.Choices.ToList(); await player.SetFadeSecsAsync(ch[(Math.Max(0, ch.IndexOf(player.FadeSecs)) + 1) % ch.Count]); return true; }
            case "sleep":
                await SleepAsync(SleepNow(player) is >= 0 and var on ? (IpodPrefs.SleepStep(on) + 1) % IpodPrefs.SleepMinutes.Length : 0, player);
                return true;
            default:
                if (!prefs.Cycle(name)) return false;
                if (name == "volumeLimit" && player.Volume > prefs.VolumeLimit / 100.0) await player.SetVolumeAsync(prefs.VolumeLimit / 100.0);
                return true;
        }
    }

    /// <summary>The sleep timer set to one of its steps, straight from its list (Extras &gt; Sleep Timer).</summary>
    public static async Task SleepAsync(int step, PlayerState player)
    {
        if (step < 0) { await player.SetSleepAsync(step == IpodPrefs.SleepSong ? SleepMode.EndOfTrack : SleepMode.EndOfAlbum); return; }
        var minutes = IpodPrefs.SleepMinutes[Math.Min(step, IpodPrefs.SleepMinutes.Length - 1)];
        if (minutes == 0) await player.SetSleepAsync(SleepMode.Off); else await player.SetSleepAsync(SleepMode.Minutes, minutes);
    }

    /// <summary>The timer as the iPod's lists show it: the player's own, wherever it was set.</summary>
    static int SleepNow(PlayerState player) => player.SleepMode switch
    { SleepMode.Off => 0, SleepMode.EndOfTrack => IpodPrefs.SleepSong, SleepMode.EndOfAlbum => IpodPrefs.SleepAlbum, _ => IpodPrefs.SleepMinutes[IpodPrefs.SleepStep(player.SleepSetMinutes)] };

    /// <summary>The Playback / About figures the settings rows show.</summary>
    public static IpodPlayback Info(PlayerState player, IpodPrefs prefs, Library lib, int playlists) =>
        new(player.Shuffle, player.Repeat, player.Speed, SleepNow(player),
            player.FadeSecs, player.LevelVolume, lib.Songs.Count, playlists, RetroHost.Version, player.Dj is null ? null : player.DjOn);
}
