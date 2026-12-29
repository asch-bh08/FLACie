using FLACie.Core;

namespace FLACie.Server;

/// <summary>"Start a radio" from a song: the first station made from its artist, library songs only, as an album or artist page's Radio button (PageButtons).</summary>
public static class SongRadio
{
    /// <summary>True when it plays; a note says why not.</summary>
    public static async Task<bool> Play(IRadio? radio, UserSession session, Library lib, PlayerState player, Toasts toast, Track song)
    {
        if (radio is null) { toast.Show("Radio isn't set up here", warn: true); return false; }
        var artist = song.PageArtist;
        try
        {
            var st = (await radio.Themed(session, lib, artist, CancellationToken.None)).FirstOrDefault();
            var q = st is null ? [] : RadioStations.Queue(st.Songs, (t, a) => lib.Find(t, a));
            if (q.Count == 0) { toast.Show($"No radio for “{artist}” yet", warn: true); return false; }
            await player.Play(q, 0, st!.Name); toast.Show($"Radio from “{song.Title}”");
            return true;
        }
        catch (Exception) { toast.Show("Radio isn't answering", warn: true); return false; }
    }
}
