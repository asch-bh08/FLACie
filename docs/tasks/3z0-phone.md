# 3z0, phone: items ticked before the checklist, checked again

Phone app only, 22 and 23 Dec. Checked against the code; **no emulator was used and nothing was compiled or run** (except the inventory check in
3v3). "Read" = the code was read. "Test" = a unit test that exists for it, **not run**. "Walk" = an emulator walk that exercises it, **not run**.
Line numbers are from after merging `ui/living-sleeve` on 23 Dec; the phone's Home (3r4, 3s7) was being rebuilt then (4b1), so those rows are about
the Home before it. Verdicts: holds, partly, missing, not provable.
Paths are under `android/app/src/main/java/com/ipodemu/`; walks under `ipodsync/tools/loadtest/`.

| Item | Part asked | Verdict | Evidence | Run or only read |
|---|---|---|---|---|
| 3p2 | Queue split into open and done | holds | `docs/QUEUE-OPEN.md` has no ticked line; `docs/QUEUE-DONE.md` | read |
| 3p2 | A plan to get the open list to 0 | holds as written | `docs/PLAN-2026-12-21-week.md` (not reached: many lines are still open) | read |
| 3p3 | Working rules and design rules in two files | replaced | 3p6 removed both files; `CLAUDE.md` has both. The head of `docs/QUEUE-OPEN.md` still names `RULES-WORKING.md`, and ticked lines say "now a standing rule in RULES-*.md" | read |
| 3p3 | Tell the owner what CLAUDE.md holds | not provable | said in chat | - |
| 3r4 | The picker: a half circle that fits a phone | holds | `player/Infinity.kt:102`; `InfinityLayoutTest`; walk `dial-android.mjs` (360 and 320 dp) | test, walk |
| 3r4 | Easy to just play: one tap | holds | `player/Infinity.kt:265`; walk `dial-android.mjs` step 7 | walk |
| 3r4 | A new account (no playlists, nothing played) gets the big cover | **missing, not fixed** | the random picks, which the big cover is taken from, show under a narrower rule than the top (`player/PlayerUi.kt:1264` has no `shelves.isNotEmpty()`; the line above it has). One-line fix, left to 4b1, which holds this code; walk `phone-bits-android.mjs --parts new` shows it | read |
| 3r4 | No small text above big text | **partly** | the random-pick tiles write the kind in small capitals over the name: `player/HomeTopUi.kt:353`. The web does the same (`orbit.css` `.htri-tile-kind`). Not changed: it is a look | read |
| 3r4 | Tablet or Fold | holds, not walked | side by side from 600 dp: `player/HomeTopUi.kt:101` | read |
| 3r8 | The picture opens your account (and, since 4a2, Radio, Jam and Car mode) | holds | `player/PlayerUi.kt:4302`; `AccountMenuTest`; walk `dial-android.mjs` step 10 | test, walk |
| 3r8 | Import and Radio in Library, Jam and Car mode in Devices, the rest in Settings | holds | `player/Modern.kt:270`, `player/DevicesUi.kt:201`, `player/SettingsUi.kt:163`; `LibMoreTest`, `AccountMenuTest`; walk | test, walk |
| 3r8 | Nothing dumped in one place | holds, one note | the account page itself still has a Shortcuts card (Import, Playlists, Jam): `player/AccountUi.kt:142`, as the web's | read |
| 3s6 | Small and quiet; wakes when touched | holds | `player/DjHelperUi.kt`; walk `dial-android.mjs` step 8 | walk (the fading itself only read) |
| 3s6 | Hold: hide for now, other side, what it can do, off; Settings has it back | holds | `player/DjHelperUi.kt:271`, `player/SettingsUi.kt:339`; `DjQuietTest`; walk (now also turns it off and back) | test, walk |
| 3s6 | Slow or no answer | **was partly, fixed** | nothing showed while FLACie Web was asked, and an answer arriving after the helper was shut still dimmed the page: `player/DjHelperUi.kt:76`; `LatestAskTest` | test (not run) |
| 3s6 | Offline | partly | the phone asks FLACie Web for every answer and says it needs it; the web answers from its own list (`DjHelper.razor`) with no server call | read |
| 3s7 | No greeting, no boxes, rows to the screen's edge | holds | `player/PlayerUi.kt:1458`; walk `dial-android.mjs` "no greeting"; `greeting()` is left unused (`player/PlayerUi.kt:4251`) | walk, read |
| 3t2 | Artist on its own line, quality under it, no source word | holds | `player/LivingSleeve.kt:663`; walk `phone-bits-android.mjs --parts cover` (new check) | walk |
| 3t2 | Short screens | holds, by design | the quality chip steps aside when there is no room (Song info has it) | read |
| 3t4 | The small cover on Visualisers and Info goes back, growing into the big one | holds | `player/LivingSleeve.kt` ("Back to the cover"), `player/MotionPicks.kt:180`; walk (now Lyrics too) | walk (the growing only read) |
| 3t5 | Search: the search key puts the keyboard away, the top result stays in sight | holds | `player/Focus.kt:117`; walk `phone-bits-android.mjs --parts search` | walk |
| 3t5 | The same from Home's search box | holds, not walked before | `player/PlayerUi.kt:1499`; new walk steps | walk |
| 3t7 | A film is no strip and not on Devices | holds | `library/JellyfinConnect.kt:126`; `ConnectMusicOnlyTest`; walk `--parts device` | test, walk |
| 3t8 | The account button always answers | holds | `player/AccountCatcher.kt:16`, `player/SureTap.kt:32`; `AccountAskTest`, `SureTapMovingTest`; walk `--parts profile` | test, walk |
| 3u3 | Artist pictures round on See all | holds | square box in a circle: `player/HomeAllUi.kt:89`; walk `dial-android.mjs` 9b takes a picture to look at | read; picture to look at |
| 3u6 | No white box when a cover is dragged with a mouse | not a phone matter | the app has no drag-and-drop of covers | read |
| 3u7 | Page buttons plain | holds | `player/FullPageUi.kt:212` | read |
| 3v0 | One set of fonts | **was partly, mostly fixed** | about 25 texts and typing fields named no face, so Android drew them in its own (mini bar, live labels, station covers, sign-in fields). Fixed; `FontLintTest` | test |
| 3v0 | Still in Android's face | **partly** | Home's search box (`player/PlayerUi.kt:1496`), the search pill (`player/Focus.kt:115`), the hold bar's song and artist (`player/HoldBar.kt:189`): left for whoever holds those files. Home-screen widgets use the system serif and sans (`res/layout/widget_*.xml`) | read |
| 3v3 | Every action is in the list | **partly** | `docs/ACTIONS.md` matches today's code (`inventory.mjs --check` ok). Missing by name on the phone: the home-screen widget's buttons (`ui/widget/WidgetRender.kt:163`: the scan does not look for them), the DJ button's three options (listed as "DjOption"), and phone gestures (swipes on Now Playing, drags), which only the web's scripts get a section for | inventory check run before the merge; read |
| 3w8 | One history from phone, car and web | holds | `App.kt:170` (marked "car" or "phone"), `library/ListenQueue.kt`; `ListenQueueTest`, `HistorySyncTest` | test, read |
| 3w8 | The queue's last song, and the one playing as the app is swiped away | **was missing, fixed** | a play was only told when another song began: `library/ListenQueue.kt:62`, `playback/PlaybackService.kt:377`; `PlayLogTest` | test (the rule); the player itself only compiled |
| 3w8 | Better picks from it | not provable here | the ranking is the server's | - |

## Not checked for any item
Big text (font scale 1.3), tablet and Fold pictures, scroll speed, and a comparison with the best app: `fit-android.mjs` and `scroll-android.mjs` cover
the first three and were not run.
