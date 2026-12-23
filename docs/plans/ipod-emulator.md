# Retro's iPods as emulators (item 3t9, 23 Dec 2026)

Each model runs the system that model really had: its own screens, menus, face, sizes, status bar, scroll bar and wheel, with the person's whole FLACie library behind it.
Nothing on a screen that the model could not draw. Everything is redrawn by us in CSS/SVG; the faces are free ones already in the repo.
One set of components serves web, Windows and phone: the Android app shows `FLACie.Retro` through `FLACie.RetroWasm` (`ui/RetroActivity.kt`), so one change is both.

Facts from the makers' user guides (4th gen 2004, colour display 2004, nano 4th gen 2008, classic 160 GB 2009). **(?)** = from memory or pictures, not confirmed by a guide.

## Rules for every screen
1. Draw in the pixels of the real screen (`IpodModels.ScreenSize`), then scale the whole. No half pixels in a 1:1 drawing.
2. No blur, glow, reflections, rounded cards or fades unless that system had them.
3. What FLACie adds (Covers on old models, lyrics on models without them, account rows) borrows a screen the system did have: its note reader, its list, its switches.
4. No maker's marks in names we show (`NoMenuModelColourOrSceneNameCarriesAnApplesOrSonysMark`).

## The systems
| Models here | Screen | Look and face (ours) | Main menu | Now Playing; what the middle button goes through |
|---|---|---|---|---|
| Classic 1, 2, 3; mini 1 (2001-04) | 160x128 mono (mini 138x110) | one ink on lit glass; Chicago (Chicago Kare); the mini a smaller sans (Espy Sans; we have none) | Playlists, Browse, Extras, Settings, Backlight, Now Playing | "1 of 12", then title, artist, album centred; outlined bar; times. Volume; place (diamond); stars from the 3rd gen on (?) |
| Classic 4; mini 2 (2004-05) | the same | the same | Music, Extras, Settings, Shuffle Songs, Backlight, Now Playing | the same; stars |
| Video 5 (2005) | 320x240 colour | white page, pale grey title bar, blue bar on the chosen row, full-width lists, no split screen; Podium Sans (Source Sans 3) | Music, Photos, Videos, Extras, Settings, Shuffle Songs, Now Playing | cover left, "1 of 12" and three lines right, bar and times under. Place, large cover, words, stars (order ?) |
| Nano 1, 2 (2005-06) | 176x132 colour | as the video's, smaller; about 6 rows (?) | Music, Photos, Extras, Settings, Shuffle Songs, Now Playing | small cover left, three lines right; the same steps |
| Nano 3, Classic 6, 7 (2007-09) | 320x240 colour | Helvetica Bold (Arimo); **menus** fill the left half, a drifting cover the right; **lists** (artists, songs) are full width; albums are two lines with a cover | Music, Videos, Photos, Podcasts, Extras, Settings, Shuffle Songs, Now Playing | tilted cover with a reflection left (real), lines right, place in the list under them. Place, shuffle, stars, words |
| Nano 4, 5 (2008-09) | 240x320, 240x376 | as the classic's but upright: menu over the page, no split; large cover | as above; the 5th adds the camera and radio | the cover as wide as the screen, title and artist under it; place, shuffle, stars, words; on its side: Cover Flow |
| Nano 6 (2010) | 240x240 touch | tiles, 4 to a page, swiped sideways, the page turns with two fingers | tiles: Playlists, Now Playing, Artists, Genius, Radio, Songs, Albums, Genres, Settings, Clock ... | the cover fills the screen; a tap shows the controls, a swipe the place and words |
| Nano 7 (2012) | 240x432 touch | round icons, a Home button | Music, Videos, Fitness, Podcasts, Photos, Radio, Clock, Settings | cover on top, controls under; a tap: place, repeat, shuffle, words |
| Touch 1-3 (iPhone OS 1-3/iOS 4) | 320x480 | glossy bars, pinstripes, black tab bar; Helvetica (Arimo) | Home of icons; Music: Playlists, Artists, Songs, Albums, More | cover full width; black see-through bars; a tap: place, repeat, shuffle, words over the cover |
| Touch 4 (iOS 4-6) | 640x960 | the same, twice as sharp | the same, folders | the same |
| Touch 5 (iOS 6, up to 9) | 640x1136 | ours shows the flat look (iOS 7) (?) | Music: Playlists, Artists, Songs, Albums, More | flat, white |
| Touch 6, 7 (iOS 8-15) | 640x1136 | flat; San Francisco (Inter) | Library, For You, Browse/Radio, Search | a card, large cover, words that follow (real from iOS 13 on) |

Wheel, all click wheel models: a tick per row (speaker or phones, Settings > Clicker); a fast spin skips; from late 2006 on a very fast one shows a letter and goes letter by letter
until the thumb lifts. Hold MENU: main menu (from 2007; before that it lit the screen). Hold the middle: On-The-Go; from 2007 a small menu (Browse Artist, Browse Album, Add to On-The-Go).
Left on a screen, Now Playing goes back to its plain form after a few seconds.

## What ours did wrong before this work
- All black-and-white models had one menu, Playlists and Browse at the top, though the 4th gen and mini 2 have Music; no Backlight; Settings a set of folders instead of the flat list of switches.
- Their rows were 16 px in a 110 px page (a 14 px hole at the bottom), signs were text characters from other faces, the scroll bar grey, a glass shine over the pixels.
- Lyrics looked like a modern lyrics view (a filled bar, centred lines, a fade at the bottom on the colour ones) instead of the plain text page the system had.
- Classic 6/7, nano 3 and video 5 lists of songs, albums and artists were split with a pane; the real ones are full width. The main menu's right half was an icon tile, not a cover.
- Nano 1 and 2 run at 320x240 (real: 176x132), the minis at 160x128 (real: 138x110): twice too fine.
- The letter shows but the wheel does not jump letter by letter. No On-The-Go, no held middle button, no shuffle step on Now Playing.
- Touch: one system per look, not per model; nano 6 and 7 are small copies of the touch.

## The work, most visible first (1-2 hours each)
| # | Piece | Models | State |
|---|---|---|---|
| 1 | The black-and-white system: menus per generation, 20+6x18 px, own pixel signs, outlined scroll bar, Backlight, flat Settings, Now Playing, stars, words as a text page | Classic 1-4, minis | done 23 Dec |
| 2 | The 2007 system: half menu with drifting cover, full-width lists, two-line albums, Now Playing with the shuffle step, words as a plain page | Classic 6, 7, nano 3 | done 23 Dec |
| 3 | The colour system of 2005: full-width everything, large cover step, words | Video 5, nano 1-2 | done 23 Dec (at 320x240 for the nanos, see 5) |
| 4 | The upright nanos: large cover, menu over the page, words over the darkened cover (?) | Nano 4, 5 | has the shuffle step, two-line albums and the words page; cover and menu still to do |
| 5 | Real sizes for the small ones: 176x132 and 138x110, with a small pixel face (needs a free one: check the licence) | Nano 1-2, minis | |
| 6 | The wheel: letter by letter on a fast spin, hold the middle (Browse Artist/Album, Add to On-The-Go), On-The-Go list | all wheels | built 23 Dec: letter by letter, the hold menu, On-The-Go as a playlist |
| 7 | Extras: Clock with a face, Alarms/Sleep Timer, Stopwatch with laps, a brick game of our own | all wheels | built 23 Dec: clock face, sleep timer, laps; the game still to do |
| 8 | Search with the wheel; EQ in Settings (the tone presets exist); Composers and Compilations when the library has them | 2005 on | EQ built 23 Dec; the rest still to do |
| 9 | Nano 6: tiles, turning; nano 7: round icons | Nano 6, 7 | |
| 10 | Touch 1-4: iPhone OS as it was, words over the cover on a tap | Touch 1-4 | |
| 11 | Touch 5-7: check each against its iOS | Touch 5-7 | |

Each piece: before and after pictures of the same state with no panel open (phone, 1366, 1920), the Playwright specs that touch it, a line in this table.
