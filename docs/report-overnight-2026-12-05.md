# Overnight 4–5 Dec: every page on every size, b149.15

Owner's ask (00:20): do the runs properly on every page, every device, web and phone; beta, release, web by the morning.

## Phone sweep (b149.14 APK, emulator, mock library)

Every page (28 screens: Home, Quick picks, Search, song menu, album, artist, genre, playlist, Favourites, Now Playing and its More / Info / seek / Lyrics, the graph, Devices, Car mode, Settings and its Look, empty Search, the account menu, Import, Audio test, Library and its filters, the DJ panel) at seven sizes: S22 360×780, 375×667, 390×844, 412×915, the Fold folded (344×882) and open (690×829), and a tablet 768×1024.

- Yesterday afternoon's sweep was mostly blank white pictures: on the host GPU the emulator's screencap goes blank after a few minutes. The walk now boots a fresh emulator per size and falls back to the emulator's own screenshot when screencap comes back blank (tools/loadtest/adbui.mjs).
- At 375×667 the walk's scroll started on the mini player and opened Now Playing instead of scrolling (walk-1129.mjs: it now scrolls from higher up).

## Found and fixed (phone)

| Where | Size | What was wrong | Fix |
|---|---|---|---|
| Home, "Setting up FLACie" card | S22, 375, Fold folded | the buttons squeezed the words into three lines and cut titles ("Getting new so…") | under 420 dp wide each button goes under its words |
| Home, a new account | every phone | a tall empty band of colour at the top (the hero's height with no covers to show) | with no covers the hero is only as tall as its words and buttons |
| Album, artist, genre, catalogue song pages | 375×667, Fold open | the cover pushed Play below the fold | upright, the cover is at most 30% of the height (DetailFit.coverCap) |
| Favourites | every size | Shuffle filled only the column beside the cover (owner, 4 Dec: "make the shuffle button a whole row") | Shuffle alone is a whole row across the card |
| Now Playing 50/50, Up next | Fold open, tablet | the panel is ~200 dp: "Song / 102" broke over two lines | in a narrow panel the rows tighten (smaller gaps, cover and More; no time) |

## Search (owner, 4 Dec, "bubble gum")

Your own song (a favourite, rated, played, or on the phone kept offline) whose name starts with what was typed, words joined or not, stays the Top result over a song to download. "bubble gum" now tops with "Bubblegum Bitch"; Clairo's "Bubble Gum" is in the download results. Phone and web, with tests.
