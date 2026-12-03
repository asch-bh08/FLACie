# New looks and how to roll each one back

Owner, 3 Dec: "add easy roll backs for each menu and what it looked like before and what you changed".

**The quick way back:** turn the look off in Settings → **New looks**, on the web or the phone. It's saved in your account, so the other one follows within a second or two. There's no release or deploy, and turning it on again brings the new look back.

**The code way back:** each look sits behind one switch id:
- **Web:** every rule is written under `html:not(.old-<id>)` in `orbit.css`, so deleting that block removes it.
- **Phone:** the code asks `Looks.on("<id>")`, and the old code path is still there next to it.

The commit is listed for each look below.

| id | What changed | Before | After | Code |
|---|---|---|---|---|
| `playlist` | **The playlist page in the DJ panel's look.** It takes its own cover's colours. The header and song list are dark cards on the cover's ground with an accent rim and shadow. The buttons are the DJ panel's (Play in the accent, the rest translucent). The playing row is lit in the accent with a rim. On a phone-width browser the header starts under the account button instead of behind it. | [web PC](rollbacks/before/playlist-pc-before.png), [web phone width](rollbacks/before/playlist-phone-before.png) | [web PC](rollbacks/after/playlist-pc-after.png), [web phone width](rollbacks/after/playlist-phone-after.png), [rolled back](rollbacks/after/playlist-pc-rolled-back.png) | Web: `orbit.css` block "NEW LOOK playlist". Phone: `PlaylistLook.cardFill`/`cardRim`, `playlistNowRow` (PlaylistLookUi.kt). |
| `popups` | **Every phone menu, pop-up and sheet in the DJ panel's look.** Each sheet takes the playing (else the last) song's colours, as the DJ panel and Now Playing's sheets do. It gets an accent rim. A short list of choices with one picked (speed, sleep, equaliser and so on) shows as the DJ panel's chips. Other rows sit on soft rounded cards, and the picked one is lit with a rim. | phone shots below | phone shots below | Phone: `popupColours()`, `djLook` and `chips` in `Sheet` (Kit.kt). |
| `volume` | **The volume dial.** On the web, the Sound pop-up's MAX word is a proper Max button beside a new **Volume dial** page. On the phone, Now Playing's ... → **Volume…** opens a dial (it was "Volume to max"). Both have Min and Max, a click per step, and numbers. | Max was the small MAX word / "Volume to max" | [web dial](screens-b149/volume/web-volume-dial.png) | Web: `VolumeDial.razor`, the `pop-vol-row` in `SoundTile.razor`, the "volume rollback" block in `orbit.css`. Phone: `VolumeDialUi.kt`, the Volume row in `LivingSleeve.kt`. |

Not behind a switch, because they're fixes rather than looks:
- Search puts your own songs (favourites, good ratings, offline on the phone) first among close matches, and a title typed without its spaces counts as the word ("golddust" finds "Gold Dust").
- Fast drags and a fast-spun wheel move the volume further.
