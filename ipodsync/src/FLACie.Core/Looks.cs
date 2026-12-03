namespace FLACie.Core;

/// <summary>
/// The new looks that can be turned back to how they were, one switch each (owner, 3 Dec: "add easy roll backs for each menu and what it looked
/// like before and what you changed"). A look the person turns off is kept in their profile ("oldLooks"), so it is off on the web and the phone
/// alike; the web puts an <c>old-&lt;id&gt;</c> class on the page and every rule of the new look is written under <c>html:not(.old-&lt;id&gt;)</c>.
/// The phone has the same list (Looks.kt). docs/rollbacks.md has each one's before and after pictures and what changed.
/// </summary>
public static class Looks
{
    public sealed record Look(string Id, string Name, string Changed, string Since);

    public static readonly IReadOnlyList<Look> All =
    [
        new("playlist", "Playlist page", "The playlist page in the DJ panel's look: its own cover's colours, the header and the song list on dark cards with an accent rim, matching buttons.", "b149.11"),
        new("popups", "Menus, pop-ups and settings (phone)", "Every phone menu, pop-up, sheet and Settings panel in the DJ panel's look: the playing song's colours, 22 dp corners, an accent rim, chip-style choices.", "b149.11"),
        new("volume", "Volume dial and Max", "The Sound pop-up's Max as a proper button with a Volume dial page (web), the Volume row opening a dial (phone).", "b149.11"),
    ];

    public static bool Known(string id) => All.Any(l => l.Id == id);
}
