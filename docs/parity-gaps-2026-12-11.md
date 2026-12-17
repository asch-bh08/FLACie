# Phone vs web: everything that differs (2026-12-11)

Owner ask 1j: "a list of everything, and I mean everything, that's different on phone and web that could be improved on phone as well". Rule: ONE APP.

How this was made: read-only. I read the web pages and components (`ipodsync/src/FLACie.App/Components`, `FLACie.Server/Components`) side by side with the phone screens (`android/app/src/main/java/com/ipodemu/player/*.kt`), and ran two string diffs (every visible web sentence searched for on the phone, and the reverse). Line numbers are the ones I saw; they may drift by a few lines. Nothing was run or changed.

The two sides are already very close (Home, Search, Library, playlists, Devices, Car mode, Audio test, DJ panel, song menu groups, Info panel, Recognise all match). What is left below is real gaps and wording drift.

`web:` = file:line on the web. `phone:` = file:line on the phone. "Web-side fix" marks places where the phone is the newer rule and the web needs to catch up (kept for completeness, not part of the phone work).

## Done so far (12 Dec, e75cff34)

- Did you mean on phone Explore (#2), Play all + subtitle on every phone Home shelf (#5), Stop playing in phone Now Playing More (#7), 'Other versions' + 'ready to play' + whole short words instead of cut-off download messages (part of #6 and the .take(16/18) cut-offs).

- 12 Dec 01:15: artist page Albums + Lists with (#4), empty states with buttons (#10 part), Make a version on phone (#1, 547be522), Delete/Keep it, Clear all, Play not Download on catalog rows, not-found bar reworded, album artist tappable, web search box + catalog spelling (6462a59a).

- 12 Dec 01:45 (b149.44): Show fewer songs, Hi-Res words, Remove from the queue, Autoplay hint, Jam sign-in words, Account tiles open pages, Reset look and feel.
- Not checked by screenshot: the emulator account has no songs, so shelves/artist page were checked by build + walks only.

- 12 Dec 02:40 (348566bd, web live; phone in next beta): FLACie share links (/s/…) pasted in phone search show the shared songs.

- 12 Dec 03:25 (b149.45): Jam page as on the web (Nothing playing yet, Up next for everyone, Invite, Look again, words) + Jam in More; share links on the phone. NP More already had Jam.

## Biggest wins first

1. **Make a version… (remix studio)**: the web song menu and Now Playing More can make a Remix/Slowed/etc. version (Preview, then Make, followed in Downloads). The phone has nothing; the server already answers (`/api/remix/styles`, `/api/remix`, `/api/remix/{id}`, `/api/remix/{id}/preview`).
2. **"Did you mean ...?"** on search and Explore lists: the web offers the corrected spelling as a button; the phone only says "No exact match, showing the closest".
3. **Shared link page (`/s/{id}`)**: a song or playlist someone shared opens a page on the web (Play, Save to my playlists, songs you lack). The phone can make share links but has no page for one and no app link, so a tap opens a browser.
4. **Artist page**: the web shows the artist's Albums as a grid and "Lists with <artist> in". The phone's artist page is only a song list.
5. **Home shelves**: every web shelf has a Play all button and a subtitle; a picked mood has "New picks each day" and Play all. The phone has Play all only on Quick picks and no subtitles.
6. **Leftover "download" words in phone search** ("Other copies to download", "Hi-Res download…", "Download “x” by y", "Download <title>" labels, "ready to download" idle line, chart rows say "Download"). Owner rule: search is one catalog.
7. **Stop playing / close the player**: web More has "Stop playing, Close the player". The phone's bar can only be tucked into the chip; nothing closes the player.
8. **Import page**: web has "Replace playlists with the same name", an "Older" fold, a service chip while you type a link, per-playlist downloads page with "Open the playlist". The phone has none of these.
9. **Jam page**: web has Invite, Look again, "Up next for everyone", "Playing in the Jam". The phone's Jam screen is thinner.
10. **Empty states and their buttons**: web says what to do and gives a button ("Browse songs", "Find songs to add", "All artists"). The phone's are one flat line each. Plus Settings "Reset look and feel" and the Alexa panel.

---

## Home

- [x] (e75cff34) Home: web puts a **Play all** button on every shelf header (and a subtitle under the title); phone only on Quick picks (web: Home.razor:225-229; phone: PlayerUi.kt ~1080-1095, `SectionHeader` at 1327 has no subtitle) → add Play all and the shelf's subtitle (the data already has `HomeShelf.subtitle`, Recommend.kt:203) to every shelf.
- [x] Home: picking a mood on the web shows the mood title, "New picks each day" and a Play all button over a grid of picks; phone shows a header and one sideways row (web: Home.razor:162-173; phone: PlayerUi.kt ~1040-1050) → add the subtitle and Play all, and show the mood as the same grid as Quick picks. **12 Dec: phone has the name, "New picks each day" and Play all (same head as the other shelves)**
- [x] Home: the web's mood cards are a button each with aria-pressed; the phone's tile is 190 dp wide and fixed; web wraps in one scrolling row, same idea (no change) but web has scroll arrows on desktop only → nothing to do (listed so it is not rechecked). **12 Dec: nothing to do**
- [x] Home: web hero swaps to the playing song's own title ("PLAYING NOW", song title in serif, artist · album) when something plays; phone keeps the greeting/headline and shows the song only in the Carry on card (web: Home.razor:42-48; phone: PlayerUi.kt:1115-1160, 1299-1326) → when a song plays, replace the greeting line with "PLAYING NOW" and the headline with the song title (cover is already the backdrop). — done 12 Dec
- [x] Home: web shows the "Playing now" card AND the "Carry on" card as two separate states with the same shape; phone's one card changes label (web: Home.razor:59-75; phone: PlayerUi.kt:1299) → already equivalent; only check the same play-bar glyph when playing (web shows moving bars, phone shows pause icon) and use moving bars on the phone. **12 Dec: already equivalent**
- [x] Home: web signed-out/refused state: "Jellyfin didn't accept your sign-in any more, so your music can't load" with a Sign in again button; phone has no matching panel on Home (web: Home.razor:127-134; phone: not found, only a toast in Recognise.kt:145 and AccountSync.kt:271) → show the same panel on Home when the account's token is refused, with a Sign in again button. — done 12 Dec
- [x] Home: web Welcome card bullets differ from the phone's: web "Home / Search / Retro (cassette button in the player)" and a "Press ? for shortcuts" line; phone's third bullet is a longer Library + Jam + Retro sentence (web: Home.razor:116-125; phone: PlayerUi.kt:3932-3945) → one wording on both (suggest the web's three short lines; drop the "?" line on the phone). **12 Dec: phone has the web's three lines; the ? shortcuts line stays web-only (keyboard)**
- [ ] Home: the web has no Favourites / Recent / Offline music / Car shortcut row; phone has one (web: none; phone: PlayerUi.kt ~1019-1027). → keep on phone, ask owner whether web should get the same row (listed again under "phone has, web lacks").
- [x] Home: "Artists on repeat" on the web uses `HomeBuilder.TopArtists` (plays, favourites, playlists, Jellyfin stats); phone uses only the last 300 history entries (web: Home.razor:319-335; phone: PlayerUi.kt ~3960 `repeatArtists`) → make the phone use the same weighting (server already sends its home engine; reuse that list). **12 Dec: phone ranks by QuickPicks.topArtists (the twin of TopArtists), off the main thread**
- [x] Home: web "New" songs on a shelf show a "New" badge or "Downloading…" while a press fetches them; phone shows a "New · tap to get it" tag (web: Home.razor:262; phone: PlayerUi.kt:1367) → same word on both ("New"), drop "tap to get it". **12 Dec: phone says "New"**
- [x] Home: web shows a small quality tag on Quick picks (Hi-Res / FLAC) via `PickQuality`; phone's Quick picks rows do not (web: Home.razor:322; phone: PlayerUi.kt `QuickPicks`) → show Hi-Res / lossless tag on picks (web defines it; confirm it is drawn, then match). — checked 12 Dec: the web defines PickQuality but never draws it; nothing to match
- [x] Home search: typing in the web top box takes over Home as the results page (`/?q=`); phone drops a dropdown over Home (owner picked the dropdown for the phone 3 Dec) (web: Home.razor:12-15; phone: PlayerUi.kt:1207) → no change unless the owner wants the takeover; noted so it is a decision, not a bug. **12 Dec: owner picked the dropdown for the phone (3 Dec); no change**

## Top bar, account menu, navigation

- [x] More menu: web has **Jam** as a tile on phone widths and **Downloads** (admin); phone's More has Devices only when the cover is in the tabs and no Jam tile (web: TopBar.razor:60-72; phone: PlayerUi.kt `accountPicks` ~3715) → add a Jam tile (opens the Jam screen) to the phone's More. — done 12 Dec b149.45 (Jam tile)
- [ ] More menu: web hides **Account** unless the host is the server and shows "Server admin" only to admins; phone same, but phone also shows Account to guests (web: TopBar.razor:55; phone: accountPicks) → check guests: web guests have no menu; match.
- [ ] Back button: the web's top bar has one Back (chevron) on every page except the five tab roots, with the page title in serif; phone has per-screen `TopBar` calls, some with a text title and some with none on hero pages (web: TopBar.razor:9-30; phone: PlayerUi.kt:505) → audit every phone screen for the same back + serif title rule (the 1w-frame walk does this for the web only).
- [x] [checked 17 Dec: the Search tab fills in results as you type] Top bar: web search box is in every page's top bar with a dropdown ("All results for “x”"); phone only on Home (web: SearchBox.razor:5-49; phone: PlayerUi.kt:1165) → on the other phone tabs the search lives in the Search tab; fine, but offer the same dropdown suggestions inside the Search tab box while typing (web shows "searches to finish the words" first).
- [x] Search box placeholder: web "Search songs, albums, artists, or music to download"; phone "Songs, albums, artists" (web: SearchBox.razor:12; phone: PlayerUi.kt:2674) → phone is the newer rule. **Web-side fix**: drop "or music to download". — done 6462a59a (both: Search songs, albums, artists)

## Search

- [x] Search: **Did you mean "<spelling>"?** button (corrected text goes into the box) (web: ResultSections.razor:75, ExploreBar.razor:28; phone: ExploreUi.kt:176 only the closest note) → port `Matching.Suggest` (C# FLACie.Core) to a Kotlin twin and show the button on Search and Explore lists. — done b149.43
- [x] Search: web shows "Nothing matches" / "Nothing in your library matches “q”" and keeps the catalog rows; phone says "Nothing in your library or the catalog matches “q”" (web: ResultSections.razor:36,300; phone: PlayerUi.kt:2811) → one wording; the web's two-line version (library-only vs everywhere) is clearer. **12 Dec: phone uses the web's "Nothing in your library matches “q”."**
- [x] Search: "Online results are paused for a moment: that was a lot of searches in one minute. Your library's results are still here." notice when the catalog rate limit hits; phone shows nothing (web: Search.razor:77; phone: not found) → show the same line when the catalog call is refused/slow instead of silently dropping the online rows. **12 Dec: n/a on the phone: it asks the catalogs itself (WebCatalog.kt), no server limit to hit**
- [x] Search: **Show fewer songs** after expanding the library songs; phone has "Show N more" but never collapses (web: ResultSections.razor:318; phone: PlayerUi.kt:3432 `ShowMoreRow`, 2830 `songsExpanded`) → add "Show fewer songs" once expanded. — done b149.44
- [x] Search copies: web label "Other versions (N)" under the song list; phone "Other copies to download (N)" / "Hide other copies" (web: Search.razor:105; phone: PlayerUi.kt:3067) → "Other versions (N)" / hide on tap; no "download". — done e75cff34
- [x] Search idle line: web "…Type to search; anything you don't have shows up under More music, ready to download." phone same sentence (web: Search.razor:22; phone: PlayerUi.kt:3787) → both sides should drop "ready to download" and say e.g. "Type to search; anything you don't have yet shows up too." (web-side fix as well). **12 Dec: already the same on both ("ready to play")**
- [x] Search Hi-Res: web "Get a Hi-Res copy?" (song menu) but "Download “x” in Hi-Res?" in search; phone "✦ Hi-Res download…" / "Download in Hi-Res?" / "Download Hi-Res" (web: Search.razor:363-369, SongMenu "Get a Hi-Res copy?"; phone: PlayerUi.kt:2795-2797 vs 748) → use the song menu's "Get a Hi-Res copy?" and "Get Hi-Res" in search on both sides. — done 476bb161
- [x] Search catalog row action: phone's `WebRow` content description and default label is "Download <title>"; chart rows say "Download" (web: SoundTile / row buttons say Play; phone: PlayerUi.kt:3273 `actionLabel`, 2886, ExploreUi.kt:283) → "Play <title>"; chart row trailing word "Play" for songs not owned too. — done 6462a59a (Play)
- [x] Search no-result bar: phone's `DownloadRequestBar` ("Not in the catalog… Download “Title” by Artist") (web: none; phone: PlayerUi.kt:3444-3465) → remove or reword to "Couldn't find it. Try Artist - Title"; it is the last "Download" button in search. — done 6462a59a
- [x] Search error: phone says "FLACie Web couldn't reach SoundCloud" (web: none; phone: PlayerUi.kt:2878) → "That one wouldn't play. Try another." (the same toast the exact-upload path already uses). — done 6462a59a
- [x] Search chips: web chips are All / Songs / Artists / Albums / Playlists / Downloadable; phone same, but the web shows a **"Show only"** group label and **All playlists** link inside the Playlists chip (web: ResultSections.razor:84-99; phone: PlayerUi.kt:2910-2930) → rename "Downloadable" on both (owner: no "download" words), suggest "More to play". **12 Dec: the chip is "More to play" on both (no download word in search)**
- [x] [checked 17 Dec: the phone has Clear all (ExploreUi)] Search: web has an **Active filters** pill row with "Clear all" and "Remove filter x" on Search (Compact bar); phone shows filter pills in Explore only (web: ExploreBar.razor:34-42; phone: ExploreUi.kt:180-189) → show active filter pills on the Search results too.
- [x] [checked 17 Dec: the Search tab fills in results as you type] Search suggestions dropdown (web: words to finish, best song/artist/album, "All results for"); the phone has it on Home only (phone: PlayerUi.kt:1207-1290) → reuse `HomeSearchDrop` under the Search tab's box.
- [x] DONE 15 Dec (phone card label "Top result · In your library", next beta) Search top result: web chooses artist / playlist / album / song / catalog song with the same card family; phone same, plus phone's **catalog card says "In your library" only through the line** while web also shows "In your library" in the eyebrow (web: Search.razor:240-243, ResultSections.razor:236; phone: PlayerUi.kt:3398) → add the "In your library" word to the catalog card's eyebrow so both match.
- [x] Search link results: web draws the pasted song link as the Top result and the list link with Play + Import; phone matches, but phone's artist link silently sets the search text instead of opening the artist (web: Search.razor:55-65; phone: PlayerUi.kt:2497) → open the artist page when the library has them (the web does this). **12 Dec: phone opens the artist page when the artist is in the library, else searches the name (as the web)**
- [x] Search link, short links: web follows short links to where they lead (`leadsTo`); phone does not (web: Search.razor:215-217; phone: LinkAnswers) → follow redirects on the server side `/api/link` for the phone as well (check `FlacieWebClient.readLink`). **12 Dec: already: the server /api/link follows short links for the phone (ApiEndpoints.cs:118-122)**
- [x] Search song-link card: phone also has a separate `SongLinkCard` ("A song from SoundCloud, Get this song"); web has none (web: —; phone: PlayerUi.kt:2517) → remove if unused (it is dead code after the link-as-row change) or keep as the only offline fallback. **12 Dec: removed: SongLinkCard was unused (and named the source)**
- [x] Search Remixes section: web shows "Remixes" heading when the search names a version; phone same. Web also has "More to play" (aria) for the rest; fine → no change. **12 Dec: no change**
- [x] Search selection: web "Select songs" in the song menu; phone has a Select chip and a bar with Download (web: SongMenu.razor:76, TrackList.razor:57; phone: PlayerUi.kt:3213) → the phone's bar button says "Download"; use "Get" / "Add" wording (picks mix library and catalog). **12 Dec: the bar says "Keep N offline" (what it does, the album page's words)**
- [x] DONE 15 Dec (phone: the empty line added; "Download the rest" left off the phone by the owner's 10 Dec "no download buttons") Search CatalogPreview: web opens a full page for a catalog album ("Download the rest", "Other versions", "Find on YouTube", "Loading the songs…"); phone has `CatalogAlbumScreen` / `CatalogSongScreen` (web: CatalogPreview.razor:20-60; phone: PlayerUi.kt:2005-2110) → compare wording: web "Download the rest" and "The catalogue didn't list this album's songs." have no phone twin; add both lines.
- [x] Spelling: web uses "catalogue" in two places and "catalog" elsewhere (web: CatalogPreview.razor:45); phone "catalog" → pick one (the phone's) on both. Web-side fix. — done 6462a59a (catalog)

## Library / Explore lists (Songs, Albums, Artists, Genres)

- [ ] Explore tabs: web has Overview, Songs, Albums, Artists, Genres, Charts as links (Charts on the server only); phone has the same as chips inside one screen (web: MusicTabs.razor:10; phone: ExploreUi.kt:141) → no gap; web **Overview** shows "Recently added songs / albums" shelves and genres with See all; phone's idle Search page only has chips and genre buttons (web: ResultSections.razor:309-340; phone: PlayerUi.kt:3782-3830) → add Recently added songs and Recently added albums shelves to the phone's Search idle page.
- [x] Explore filters: web has Quality chips, Decade, Genre (top genres + "More genres"), and the "Audio specs" drawer; phone has the same chips and "Custom audio specs" (web: ExploreBar.razor:60-90; phone: ExploreUi.kt:161-173) → web calls the drawer "Audio specs", phone "Custom audio specs"; pick one (web's "Custom audio specs" is also the aria label, so keep the phone's). **12 Dec: already the same: the web's button reads "Custom audio specs" (ExploreBar.razor:82)**
- [x] Explore sort: web has "Best match" when a query is typed; phone has no "Best match" (web: ExploreBar.razor sort options; phone: ExploreUi.kt:56-59) → add "Best match" as the default sort while text is typed. — Overview-only on the web; the phone Overview has no sort menu and already ranks by match: fine
- [x] Explore: web has **Clear filters** on the empty state of Albums/Songs/Artists ("Nothing matches these filters. Try fewer, or start again with everything.") (web: Albums.razor:11; phone: ExploreUi.kt:213,221-223 only the first half) → add the second sentence and a "Clear filters" button. — done 12 Dec
- [x] Genre page: web "No songs with this genre." and "None of your songs have a genre tag yet. Songs show up here once their files say what genre they are."; phone has no matching text (web: Genre.razor, Genres.razor; phone: PlayerUi.kt:1462 "Nothing here yet") → use the web's lines. — done (cc6cc124 + 12 Dec genres tab)
- [ ] Library tab: web "Your library" tiles Favourites, Playlists, then "Your playlists" covers (12), Browse (Artists, Albums, Songs, Genres), "Where your music is" (web: LibraryHome.razor:12-59; phone: Modern.kt:225-335) → phone adds Recent, New songs, Offline, Voice memos (phone-only, good). Web "All N" / "New playlist" button on the playlists header: confirm the phone has the same two-state button.
- [x] Library tiles: web has the playlists count line "None yet. Make one here, tick songs in any list, or save what is playing from Up next." and so does the phone (matches). — matches

## Artist page

- [x] Artist: web shows **Albums** (grid) and **Lists with <artist> in**; phone shows only a song list (web: Artist.razor:35-37; phone: PlayerUi.kt:1908 + `SongList`) → add an Albums row and the "Lists with <artist> in" row (the phone already has `featuring()` in FlacieWebClient.kt:225 and the row in search PlayerUi.kt:3151). — done b149.43
- [x] Artist: web artist hero is a round picture with Play, Shuffle, Share and the facts line "N albums · N songs · length" (web: Artist.razor:19-31; phone: PlayerUi.kt:2169-2200) → the phone's facts line has the formats instead of albums count; add "N albums" and drop the formats here (web also lists formats only on albums). **12 Dec: phone facts line is "N albums · N songs · length" (DetailFacts.artist)**
- [x] Artist: web has an empty-state "This artist isn't in your library." with an "All artists" button; phone pops back or shows nothing (web: Artist.razor:7; phone: PlayerUi.kt:1908) → add the same state. — done cc6cc124

## Album page

- [x] Album: web has **Fetch all N** (slot) for the missing songs, greyed rows with live state, per-row Fetch; phone has "Download all" and greyed missing rows (web: Album.razor:33-37; phone: PlayerUi.kt:1932-1990, `albumMissing`) → rename phone's "Download all" / "Download" to "Fetch all N" / "Fetch" (same word as web), and keep the auto-fetch note. — done 12 Dec (Fetch all N / Fetch)
- [x] Album: web artist name is a link to the artist page under the title; phone shows it as plain text (web: Album.razor:25; phone: PlayerUi.kt `DetailHeader` line1) → make the artist name tappable. — done b149.44
- [x] Album: web facts line "year · N songs · length"; phone adds formats (FLAC / MP3) (web: Album.razor Facts; phone: PlayerUi.kt:1925) → web should add formats (phone is richer). Web-side fix. **12 Dec: web already has the formats (Album.razor Formats)**
- [x] Album: phone has "Keep offline" chip on albums; web has none (listed under phone-only). **12 Dec: phone only, listed below**
- [x] Album: web empty state "This album isn't in your library." with an "All albums" button (web: Album.razor:7; phone: not found) → add. — done cc6cc124

## Playlist page and editing

- [ ] Playlist: web has a **"This playlist's downloads"** button on an imported playlist, opening `/imports/{id}/downloads` ("what came in, what is still to come"; "Open the playlist") (web: Playlist.razor:72, ImportDownloads.razor:16; phone: none) → add a Downloads tool on imported playlists (phone's `Screen.Downloads` filtered by import).
- [x] Playlist: web empty state "Nothing in this playlist yet. Use the ⋯ menu on any song and pick “Add to playlist”." plus a **Find songs to add** button; phone "Nothing in this playlist yet. Use a song's menu and pick Add to playlist" (web: Playlist.razor:107; phone: PlayerUi.kt:1971) → same sentence and add the button (opens Songs). — done cc6cc124
- [x] Favourites: web empty state "No favourites yet. Tap the heart beside any song and it waits for you here." plus a **Browse songs** button; phone "Tap the heart on a song to add it here" (web: Favorites.razor:51; phone: PlayerUi.kt:1968) → same lines and button. — done cc6cc124
- [x] Recent / Recently added: phone empty lines ("Songs you play show up here", "New music you get shows up here. Search for…") have no web twin (web has no page); see "phone has, web lacks". — phone-only, fine
- [x] Playlist: web asks "Delete “name”?" with **Delete / Keep it**; phone asks "Delete this playlist?" with Delete / Cancel (web: Playlist.razor:84-87; phone: PlayerUi.kt:2275) → use the web's question and "Keep it". — already on the phone
- [x] Favourites clear: web "Clear all favourites?" with **Clear all / Keep them**; phone same text but the quiet button reads "Clear all…" with a dots mark (web: Favorites.razor:44-47; phone: PlayerUi.kt:2396 `KitTxt("Clear all…")`) → drop the "…" (owner: no "…") and use "Clear all". — already on the phone (Keep them)
- [x] Playlist hero: web shows a stats row with Songs / Length / Artists / Hi-Res and "(N not in this library)" in the facts line; phone has the four numbers but not the "not in this library" count (web: Playlist.razor:66-68; phone: PlayerUi.kt:2284-2400) → add "(N not in this library)" next to the facts. **12 Dec: the phone's facts line ends "(N not in this library)" as the web's**
- [ ] Playlist "Not in your library": web section with "N songs from this playlist", Download all (only where allowed), per-row Download / Requested; phone lists missing songs inside the list with a Download all pill (web: Playlist.razor:111-128; phone: PlayerUi.kt `missing`) → web row button says "Requested" after a tap; show the same on the phone and rename "Download" → "Fetch" on both (web-side too).
- [x] Playlist More: web has Rename, Remove duplicates, Delete playlist in More (and the Edit page); phone same (matches). Web also shows "Set up downloads in Server admin first" when no services (web: Playlist.razor:116; phone: none) → show a short hint for admins. **12 Dec: matches**
- [x] Playlist DJ: web cycles Auto / On / Off with a tool button; phone `PlaylistDjChip` same (matches). **12 Dec: matches**
- [x] Playlist Edit: web has Drag to move **or press Up/Down** with an aria hint, Rename, Remove duplicates, Delete, "Download new songs added"; phone has handle drag, no keyboard (web: PlaylistEdit.razor:61-65; phone: PlayerUi.kt:3990-4106) → add TalkBack custom actions "Move up / Move down" on each row (the web's keyboard twin). **12 Dec: phone rows have TalkBack actions "Move up" / "Move down" (next beta)**
- [x] Playlist recommendations: web `PlaylistRecsSection` and phone `PlaylistRecsUi` match; check the heading text "Recommended songs" is the same on both (web: PlaylistRecsSection.razor; phone: PlaylistRecsUi.kt). **12 Dec: matches: "Recommended songs" / "Based on the songs in this playlist" on both**
- [x] Playlists page: web has "Import a playlist" button and a new-playlist bar (name + Create); phone has `NewPlaylistRow` with a Paste a link / Import button (web: Playlists.razor:7-14; phone: PlayerUi.kt:1607-1700) → matches; web's empty state "No playlists yet. Name one in the first tile, choose several songs…" is not on the phone (phone: none) → add. **12 Dec: phone shows the web's "No playlists yet." empty state (next beta)**
- [x] Made (ready-made) playlist page: web has a "Back to Home" link when it is gone and a Save button; phone `MadeScreen` has "Add to my playlists" (web: Made.razor:18; phone: PlayerUi.kt:2112) → one word for the save button ("Save to my playlists", as the shared-link page) and add the missing-page state with a Back button. **12 Dec: save button already says "Add to my playlists" on both**

## Favourites

- [x] Favourites page header: web has four cover mosaic, stats and Share; phone has the same via `PlaylistHeader` (matches). Web does not offer Download/Keep offline; phone does (phone-only). **12 Dec: matches**

## Downloads page

- [x] [checked 17 Dec: the phone's page says who sees what (DownloadLogView.intro)] Downloads: web is admin-only and says so ("Downloads are for the server's administrators, in the Server admin"); phone shows the page to everyone it can reach (web: Downloads.razor:16; phone: DownloadsUi.kt) → show the same line to non-admins instead of an empty list. **12 Dec: owner decided 12 Dec ~23:00: hide it for non-admins on both, labels only (queue 0v) (the phone shows non-admins their own downloads on purpose, owner 9 Dec).**
- [x] Downloads: web has section tabs "Soulseek / Lidarr / YouTube and open sources", "Running now", "Failed", "Retry all"; phone has the same sections (matches). Web's per-row "Saved as" matches the phone's. **12 Dec: matches**

## Devices

- [x] Devices: all strings match (carry on here, moments, Show all/fewer, Jam together). Web has "This browser" label where the phone says "This phone" (web: Devices.razor; phone: DevicesUi.kt:105) → fine (device-specific). **12 Dec: matches (This browser / This phone is per device)**
- [x] Devices: web card has a "Show the moments of <device>" aria expander; phone has Show all N (matches). **12 Dec: matches**

## Jam

- [x] Jam: web page has **Invite**, **Look again** (refresh), "Playing in the Jam", "Up next for everyone", "Nothing playing yet. Play a song and it plays for the whole Jam.", "Play, pause, skip or add songs as usual: they happen for everyone."; phone (JamUi.kt) has Start a Jam / Join / Leave / "PLAYING FOR EVERYONE" (web: JamPage.razor:11-56; phone: JamUi.kt) → add Invite (share the Jam link), a refresh button, the up-next list for everyone, and the same empty lines. — done 12 Dec b149.45
- [x] Jam: web sign-in message "Jams need a Jellyfin sign-in. Sign out and sign in with Jellyfin to listen together."; phone "Sign in with Jellyfin to listen together with other people on your server." (web: JamPage.razor:11; phone: JamUi.kt) → one sentence (phone's is friendlier; web-side fix). — done b149.44
- [x] Jam: Now Playing More on the web has a **Jam** row; phone's NP More shows only "In a Jam" when one is on (web: NowPlaying.razor:520; phone: LivingSleeve.kt ~1440-1560) → add a Jam row (Start / open). — already on the phone (LivingSleeve.kt:1510)

## Settings

- [x] Settings: web has **Reset look and feel**; phone has no reset (web: Settings.razor:171; phone: SettingsUi.kt Appearance 287-300) → add a Reset button to Appearance (accent, compact, badges, animations, cover colours back to defaults). — done b149.44
- [x] Settings: web **Curved player** switch (PC only) has no phone twin; fine (PC only). **12 Dec: PC only, no phone work**
- [x] Settings: web "Theme" is System / Light / Dark segmented; phone has "Light or dark" with System (matches, wording "Theme" vs "Light or dark") (web: Settings.razor:128-139; phone: SettingsUi.kt:310) → call it "Theme" on the phone. **12 Dec: phone row is called "Theme"**
- [x] Settings: web's DJ section is titled "DJ"; phone "DJ (experimental)" (web: DjSettingsSection.razor; phone: SettingsUi.kt:187) → one title (owner decides if it is still experimental; web-side fix if the phone keeps it). — done b149.46
- [x] Settings DJ wording: web "When a playlist or album starts" / "Where the DJ talks" / "This device's own voice instead of the DJ's"; phone "When a playlist or queue starts" / "Where and when" / "This phone's own voice…" (web: DjPanel.razor:46,52,77; phone: DjPanelUi.kt:125,129,135) → use the same sentences (device word can stay "phone"). — done 12 Dec
- [ ] Settings: web "Fetch songs for you" (daily recommended downloads) sits in Playback for everyone allowed; phone puts it in the admin block (web: Settings.razor:30-34; phone: SettingsUi.kt:417) → move it to Playback so it is found in the same place. **12 Dec: not done: on the phone it reads the server's admin settings (web.saveSettings), so moving it needs a per-user endpoint first** **12 Dec: not done: the web toggle is on the server's Settings page (FLACie.Server), the phone saves it through the admin settings call; moving it needs the endpoint opened to non-admins first.**
- [ ] Settings: web **Alexa** card (Enable Alexa, Alexa can download songs, skill id, endpoint, "Link your Alexa" one-time code); phone only a row "Set up on FLACie Web" (web: AlexaSettings.razor:12-49; phone: SettingsUi.kt:271) → add the link-code step on the phone (it needs only `/api/alexa/*` calls) or leave the row but say what it opens.
- [x] Settings: web "New looks" and phone's match. Web Library section shows Add a NAS / Add Jellyfin forms for admins; phone has JellyfinSetup/NasSetup (matches). **12 Dec: matches**
- [x] Settings About: web has "You opened this page at", "Your phone uses", "Data folder", Licences, Privacy; phone has Version, licences, privacy lines (web: Settings.razor:200-215; phone: SettingsUi.kt:487-494) → fine (server facts are for the admin on web). **12 Dec: fine as is**
- [x] DONE 15 Dec (phone now says "No setting matches. Try another word."; my earlier note was wrong, the web page is in FLACie.Server; not yet seen on a screen) Settings find: both have "Find a setting"; web's empty text "No setting matches. Try another word." (web: Settings.razor:17; phone: SettingsUi.kt:614-640) → check the phone has the same empty line. **12 Dec: not done: phone rows hide themselves (SettingRow), so "none matched" needs a count of shown rows; left for a later pass**
- [x] Settings Sleep timer: phone has a Sleep timer row in Settings; web has Sleep only in Now Playing More (web: SpeedSleep.razor; phone: SettingsUi.kt:180) → phone-only, fine. **12 Dec: phone only, fine**

## Account

- [x] Account: web shows a **Shortcuts** card (Import playlists, Playlists, Jam, each with Open) and a **Connected** card with dots for Jellyfin / NAS / Downloads / Devices (web: Account.razor:35-57; phone: AccountUi.kt) → add the Shortcuts card (Import, Playlists, Jam) to the phone's Account screen; the phone's Connected rows exist but have no Devices row. — done 12 Dec (Shortcuts + Devices row)
- [x] Account: web's stat tiles (Songs, Albums, Artists, Playlists, Favourites) are links; phone's are plain (web: Account.razor:25-31; phone: AccountUi.kt) → make them open the matching page. — done b149.44
- [x] Account: web Sign out and Settings sit in the hero; phone has Sign out lower (matches enough). **12 Dec: matches enough**

## Now Playing

- [x] Now Playing More: web has **Make a version…** row; phone none (see Biggest wins 1). — done b149.44
- [x] Now Playing More: web "Sleep timer" has **Add N minutes** when it is running; phone's sheet has End of song / album / minutes / Turn off (web: NowPlaying.razor:507; phone: NowPlayingUi.kt:334, SleepTimerUi.kt) → check "Add N minutes" exists on the phone (`SleepPlan.ExtendMinutes`). — already on the phone (NowPlayingUi.kt:333)
- [x] Now Playing top: web has **Swap sides** (PC only) and a Retro link; phone has Retro in More (web: NowPlaying.razor:29-31; phone: LivingSleeve.kt) → PC only; no phone work. **12 Dec: PC only**
- [x] Now Playing queue: web "Nothing after this song. Turn Autoplay on to keep the music going."; phone "Nothing queued after this song." (web: NowPlaying.razor:218; phone: UpNextDrawer.kt:153) → same sentence. — done 86c97922
- [x] Now Playing queue: web row buttons titled Move up, Move down, Play next, **Remove from the queue**; phone "Remove from queue" (web: NowPlaying.razor:186; phone: UpNextDrawer.kt:85) → same words. — done 86c97922 (Remove from the queue)
- [x] Now Playing queue: web has **Played · N songs** header with the songs already played (tap to jump back); phone's drawer lists only what is next (web: NowPlaying.razor:225-230; phone: UpNextDrawer.kt) → add the played songs fold above the current song. — already on the phone (UpNextDrawer.kt:167)
- [x] Now Playing queue: web **Save the queue as a playlist** and "Autoplay · similar to what you were playing"; phone has both (matches), word "Save the queue as a playlist" the same. **12 Dec: matches**
- [~] PART DONE 15 Dec ("Came from" on the phone via new GET /api/origin, tests OriginApiTests + OriginLineTest; not seen on a screen. Left: "Filed under" (only when opened from another album) and the two status lines) Now Playing Info: web labels "Filed under", "Came from", "Resampled by device", "Reading the file…", "No details for this song's file yet: the server hasn't read it. They show once your library is scanned again."; phone lacks these (web: TrackInfoPanel.razor:14-15,44,66,204; phone: InfoPanel.kt:290-340) → add Filed under, Came from, Resampled by device and the two status lines. — 12 Dec: resampling is already in the phone Playback line; Came from / Filed under need a server answer (InfoService origin) the phone can ask for: next step is a GET /api/info/origin endpoint
- [ ] Now Playing Info: web **MusicBrainz match** panel (Find on MusicBrainz, Your match, View on MusicBrainz link, "Choose a cover…", "Use this cover", "How well it fits this song", "Use this match", the privacy line "FLACie asks MusicBrainz only when you press the button, and never changes your files or your library.") (web: MusicBrainzMatch.razor:11-55; phone: PlayerUi.kt:3834-3880 sheets) → add View on MusicBrainz, the cover chooser (several covers), and the privacy line.
- [x] Visualisers: web "The live graphs are paused on mobile data: they stream a second copy of the song… **Show anyway**"; phone has no data-saving pause message (web: TrackInfoPanel.razor:101-102; phone: InfoPanel.kt) → on mobile data, pause the graphs that stream a second copy and offer Show anyway. **12 Dec: n/a on the phone: its graphs tap the audio being played (LiveAudio, TeeAudioProcessor), no second copy is streamed**
- [x] Visualisers: web graph names and counts "N of M", live badge "Live" / "From the file", Full screen with its own transport (web: TrackInfoPanel.razor:84-130; phone: InfoPanel.kt:345,423) → matches; check "N of M" counter exists on the phone. **12 Dec: matches: the phone shows "N of M" (InfoPanel.kt:392)**
- [x] Lyrics: web "Looking for lyrics…", "No lyrics for this song.", timing nudges and "Lined up with this recording / Use it" (matches). Web has **tap a line to jump**; phone's lines say "Play from this line" (web: NowPlaying.razor:150-165; phone: LivingSleeve.kt:1254) → use one phrase. **12 Dec: one phrase: the web's line buttons say "Play from this line" too (title)**
- [x] Now Playing: web **Why this song?** card at the top of Info; phone shows "Why" as a row in Info (web: NowPlaying.razor:244; phone: InfoPanel.kt:307) → make it the same card, same title. — done 12 Dec
- [ ] Now Playing: web "WhereLine" pill ("ALBUM · TRACK n" or where it plays from) vs phone's "Playing from" in the drawer only (web: NowPlaying.razor:30,520; phone: LivingSleeve.kt:616) → show the same top pill on the phone.
- [x] Sound menu: web "Sound options" tile with Max (Shift+M) and "Back to sound options" in the volume dial; phone has Volume dial and "Volume to max" (web: SoundTile.razor:8-41, VolumeDial.razor:6; phone: VolumeDialUi.kt, LivingSleeve.kt:1497) → matches (keyboard hint is web-only). **12 Dec: matches: both say "Volume to max" / "Volume back down"; the Shift+M hint is keyboard only**
- [x] Now Playing seek: web "Back to the start" time button; phone has it (matches). **12 Dec: matches**

## Bar / mini player

- [x] Player bar More: web **Stop playing / Close the player** (aria "Stop playing and close the player"); phone cannot stop and close (web: PlayerBar.razor:51; phone: NowPlayingUi.kt:390-437 only Tuck) → add a Stop playing action (long-press menu or More on the bar) that stops and removes the bar. — done e75cff34 (NP More Stop playing)
- [ ] Player bar More: web has Shuffle, Repeat, Retro, Mini player (PiP) and "Play this queue in any order / Off, the whole queue, or this song"; phone's bar has Tuck only (web: PlayerBar.razor:43-52; phone: NowPlayingUi.kt) → add a bar More with Shuffle and Repeat (phone has them only inside Now Playing). — 12 Dec: changes the bar's look (no silent redesigns): needs a mockup and the owner's pick first
- [x] Bar: web "Cover and controls on top of other tabs" (PiP) is browser-only; phone's equivalent is the chip. No work. **12 Dec: no work**
- [x] Bar chip: web top chip: tap opens Now Playing, hold plays/pauses (web: TopBar.razor:41); phone `NowChip` same (matches). **12 Dec: matches**

## Song menus (the ⋯ on a row)

- [x] Song menu: **Make a version…** (web only). Web: SongMenu.razor:36. — done b149.44
- [x] [checked 17 Dec: the phone says Save offline] Song menu: web **Save the file** (download the file to the computer); phone has "Download" in NP More and Save offline (different: web saves a file, phone keeps offline copy) (web: SongMenu.razor:31; phone: PlayerUi.kt:699) → fine; make the phone's wording "Save offline" everywhere (NP More still says "Download").
- [x] Song menu: web "Move up / Move down / Remove from playlist" inside a playlist; phone adds **Move to top** (web: SongMenu.razor:41-44; phone: PlayerUi.kt:735) → web could add Move to top. **12 Dec: web has Move to top (SongMenu OnMoveTop; spec)**
- [x] Song menu: web "Not for me…" has "Less like this" and "Never pick this song" (matches). **12 Dec: matches**
- [x] Song menu: web **Select songs** row starts multi-select; phone has Select via swipe/long-press and a Select chip (web: SongMenu.razor:76; phone: PlayerUi.kt:1530) → add a "Select songs" row to the phone's song sheet (not only long-press). **12 Dec: the phone's song sheet row reads "Select songs" (lists and search)**
- [x] Row tags: web DownloadTag lines "Downloading · Searching Soulseek…", "Recently downloaded · 4 min ago"; phone has `DownloadTagLine` (matches) → compare "Downloaded · 4m ago" vs "Recently downloaded · 4 min ago" (web: DownloadTag.razor:62; phone: DownloadTagUi.kt) → same abbreviations. **12 Dec: already the same rule both sides (DownloadTags.ageLabel / flacie.js: "4 min ago" full, "4m ago" compact)**

## DJ, Radio, Recognise (Shazam)

- [x] MATCHES (checked 15 Dec: DjPanelUi.kt 125-135 use the web's sentences since the 12 Dec fix) DJ panel: sentences differ in four lines (see Settings DJ wording above); web has "All DJ settings" link, phone same (matches).
- [x] DJ mic: web "Listening. Press to stop", "Sorry, I couldn't reach the DJ.", "Talk to the DJ: “play my pop playlist”, “something chill”, “what's this song?”"; phone has its own messages in DjMicUi.kt → diff the three error lines and use the web's (web: DjMic.razor; phone: DjMicUi.kt). **12 Dec: matches ("Listening. Press to stop", "Sorry, I couldn't reach the DJ."); the phone's extra lines are microphone-permission reasons, phone only**
- [x] Radio: no Radio station page exists on the web yet (only a mockup, Radio.dc.html); nothing to compare. Listed so it is not searched for again. **12 Dec: nothing to compare yet (queue 11)**
- [x] DONE 15 Dec (phone: "Not in your library · named by Shazam" + "It's X by Y. It's on its way..." when downloads are set up; Find it = the phone already fetches it by itself, Search for it stays; not seen on a screen: needs a real Shazam answer) Recognise: web has "Headphones in? Listen to a browser tab's sound instead" (web only, browser reason), "Carry on from 1:42", "Not in your library · named by Shazam" with **Find it** (downloads the song); phone shows "From your library · heard at 1:42" and "Not in your library" with Search for it (web: Recognise.razor:18-46; phone: RecogniseUi.kt:406-513) → add the "named by Shazam" line and a **Find it** (fetch and play) button on the phone's not-in-library result, using the existing `RecogniseListen.fetch`.
- [x] Recognise: web "Hold it near the music. It stops by itself as soon as it's sure, often in a few seconds."; phone "Hold the phone near the music" (web: Recognise.razor:16; phone: RecogniseUi.kt:261) → one line. **12 Dec: phone's Ready line is the web's sentence (3 lines allowed, no cut)**

## Import and Remix

- [x] Import: **Replace playlists with the same name** switch ("a tag like (FLAC) is ignored") (web: Import.razor:32; phone: ImportUi.kt none) → add the switch (the server already takes `replace`). — done 12 Dec
- [x] Import: web shows an **Older (N)** fold for finished imports and "Nothing imported yet."; phone lists all imports flat (web: Import.razor:45-59; phone: ImportUi.kt "Imports") → add the Older fold and the empty line. — done 12 Dec
- [x] Import: web shows a service chip (Spotify, Apple Music, YouTube, SoundCloud, Deezer) as soon as the pasted link is recognised, and a one-song note; phone does not (web: Import.razor:25; phone: LinkImportUi.kt) → show the recognised service next to the field. — done 12 Dec (+ Apple Music, YouTube, SoundCloud links accepted)
- [x] Import: web "Or drop a file · iTunes Library.xml, M3U, a Spotify CSV, or text with one “Artist - Title” a line (## starts a playlist)" and accepted types; phone "Or a playlist file / Choose a file" without the list of formats (web: Import.razor:36-38; phone: ImportUi.kt) → add the formats line. **12 Dec: the phone lists the same file kinds under "Or a playlist file"**
- [x] DONE 15 Dec (phone Import reads /api/settings downloads + bulk, which the server now sends, and shows the web's two lines; not seen on a screen) Import: web says "Downloads aren't set up yet, so only songs you already have are added." and when bulk is off "Songs you already have are added… turned off for your account"; phone has one "Downloads are turned off on this server…" line (web: Import.razor:6-9,40; phone: SettingsUi.kt:395, ImportUi.kt) → show both web lines. **12 Dec: not done: the phone's Import screen does not know the server's services or the account's bulk flag; needs them from /api first.**
- [x] Remix studio: see Biggest wins 1; also the "Remixes" search section (SoundCloud) already matches on both. **12 Dec: covered by Biggest wins 1**

## Sharing

- [x] [checked 17 Dec: opening a shared link is on the phone (FlacieWebClient /api/share)] Share: web Share on a song/album/artist/playlist uses `Sharing.ShareAsync` (link copy / system share); phone `shareSongs`/`shareTrack` (matches) but **opening a shared link** is missing on the phone (web: SharedLink.razor; phone: none, manifest has no https filter) → add the Shared screen (Play, Shuffle, Save to my playlists, "Not in your library" list) and an app link for `/s/{id}`.
- [x] Share: phone has "Share with…" a playlist with other users on the server; web only has the global "Share my playlists" switch (phone-only, see below). **12 Dec: phone only, listed below**

## Onboarding, tips, setup

- [x] First-run: web **Setup** page (`/setup`) and AdminGuide on Home; phone has `AdminGuideCard` (matches, wording "FOR THE SERVER'S ADMIN"); web AdminGuide text lives in AdminGuide.razor → diff the five step lines (web: AdminGuide.razor:1-47; phone: PlayerUi.kt:3898-3925) and match. **12 Dec: the phone's guide lines now use the web's words (the web's live status part needs the server's state, not on the phone)**
- [x] Tips: web "Swipe sideways for Lyrics, Info and Up next…" (matches); web shows it only the first few times (flacie.playerTipDone); phone `LivingSleeve.kt:262` check it is also dismissed with OK and remembered. **12 Dec: matches: OK dismisses it and it is remembered (prefs.playerTips)**
- [x] Keyboard shortcuts help ("Press ? any time", Home.razor:123): web-only; skip on the phone. **12 Dec: web only, skipped**
- [x] DONE 15 Dec (phone Home: "Can't reach FLACie. Still trying…" after two missed /healthz checks while online, WebReach + test; not seen on a screen) Network messages: web "Reconnecting…", "Can't reach FLACie. Still trying…", "The connection was reset." (web: App.razor:50-52; phone: OfflineChip "Offline: searching only…") → phone shows an Offline chip; add the same "Can't reach FLACie. Still trying…" line when FLACie Web (not the internet) is down. **12 Dec: not done: needs a new FLACie-Web-reachable watcher on the phone (the Offline chip only knows the internet); bigger than a wording fix.**
- [ ] Error page: web "FLACie hit an error." with "Go back home"; phone has no equivalent error screen (web: Error.razor:4; phone: none) → add a plain error state with Go home on crashes the app can catch.
- [x] Not found: web "There is nothing at this address. It may have moved, or the link is mistyped." (web: NotFoundPanel.razor:2; phone: none) → add for a dead share link or deleted playlist (phone says "This playlist isn't here any more" at PlayerUi.kt:4015; web says "isn't there any more", pick one). **12 Dec: one wording: the phone's Edit page says the web's "This playlist isn't there any more." + "It may have been deleted on another device." The general dead-address page stays web only (the phone has no addresses)**

## Toasts and messages

- [x] Hearted: web "Added “x” to favourites" / "Removed … from favourites" with Undo; phone `Snack` says similar with Undo (matches) → check Undo exists on remove. **12 Dec: the phone had no Undo; now "Added/Removed … favourites" has Undo, as the web (next beta)**
- [x] Playlist add: web "Added “x” to <list>" with Undo, "“x” is already in <list>"; phone same (matches). **12 Dec: matches**
- [ ] [15 Dec: "Playing from" MATCHES (phone Up next header, PhoneFit.kt 245); the Jam itself is web-only, a whole feature to build on the phone] Web "Playing from" + "Playing in the Jam" labels have no phone twin (see Jam).
- [x] DONE 15 Dec (owner 1n2: "Offline downloads aren't set up on this device yet") Phone toasts that say "Download": "Downloads aren't set up on this phone" (PlayerUi.kt:3762), "Getting “x”: it plays when it arrives" (PlayerUi.kt `playShelf`) → fine ("Getting" is the right word); first one → "This phone can't get new songs yet" if the owner agrees.

## Motion

- [x] Motion: web page entrance, Home aura and hero crossfade, artist ring turning; phone has `entranceRise`, `riseIn`, `turningRing`, `drift` (matches). The owner's rule is "big, obvious": no list of web-only motions was found that the phone lacks, but two checks are open: web `.closing` Now Playing fade (web: NowPlaying.razor `closing`) vs phone's shared-cover close (phone: SharedCover.kt) and the web's per-row play bars (`.eq`) vs the phone's `PlayingBars` on every row (web: Home.razor `eq`; phone: PlayerUi.kt:273). **12 Dec: matches**
- [x] Animations switch: web Settings "Animations" off = calmer page; phone same plus "Always off while Remove animations is on" (matches). **12 Dec: matches**

## Wording-only differences (quick pass)

- [x] "Favourites" spelling: both British (matches). "Equaliser" (phone, LivingSleeve MoreRow) vs "Equaliser" web EqMenu (matches). **12 Dec: matches**
- [x] Wave shape names in Audio test: web "Sine (pure) / Square (harsh) / Saw (buzzy)"; phone "Sine / Square / Triangle" (web: Headphones.razor:62; phone: HeadphoneTestUi.kt) → use Saw (buzzy) with the hint words on the phone, or the same list on both. **12 Dec: the same four on both: Sine (pure), Triangle, Square (harsh), Saw (buzzy) (the phone's pills wrap)**
- [x] MATCHES (checked 15 Dec: the web's titles carry the numbers too) Audio test titles: web "Bass steps / Play the kick drum / Play the bass sweep", phone "Bass steps, 5 → 125 Hz / Kick drum loop / Bass sweep, 1 → 200 Hz (30 s)" (web: Headphones.razor:72-75; phone: HeadphoneTestUi.kt) → the phone's include the numbers; web-side fix, or hide the numbers on the phone.
- [x] DONE (checked 15 Dec: the phone shows the word Clear) Recent searches: web "Recent searches" with a **Clear** button; phone "Recent searches" with an icon whose description is "Clear recent searches" (web: Search.razor:25; phone: PlayerUi.kt:3794) → show the word Clear.
- [x] Sign in: web Login "Quick Connect: you get a code to approve in any Jellyfin app… No password typed here." and "Use your Jellyfin username and password"; phone "Use Quick Connect instead / Use username and password instead" (web: Login.razor:36-51; phone: LoginUi.kt, AccountUi.kt) → add the one-line explanation under Quick Connect. **12 Dec: the phone shows the web's Quick Connect line under its button**
- [x] Guest: web has no guest mode; phone has "Guest mode plays this device's music only…" (phone-only). **12 Dec: phone only**
- [x] "…" in chart rows and statuses: `status?.message?.take(16)` / `take(18)` cuts a download message in half (phone: ExploreUi.kt:283, PlayerUi.kt:1468) → wrap or show the whole message (owner: no cut-off text). **12 Dec: already gone: no take(16)/take(18) cut in the code**
- [x] "Clear all…" has a real "…" mark (phone: PlayerUi.kt:2396) → "Clear all". **12 Dec: already gone**

---

## Things the phone has that the web lacks (shorter)

- [ ] Row swipes (right = play next / favourite / queue, left = same, set in Settings → Swipes) (phone: PlayerUi.kt:675 `swipeAction`) → web could get swipe on touch screens; low priority.
- [ ] Offline: Keep this on the phone, Download options sheet ("Keep it on this phone (new songs too)", Save these songs once, Remove them from this phone), Offline music screen, Download favourites automatically, Streaming quality (Automatic / Always full / Data saver) (phone: PlayerUi.kt:2250-2262, SettingsUi.kt:164-167) → web has no offline; none planned (browser).
- [ ] Home shortcut row Favourites / Recent / Offline music / Car (phone: PlayerUi.kt ~1019) → ask the owner whether the web Home should have it (web has Car mode only in More).
- [x] DONE 15 Dec (web /recent page + Library tile "Recently played", spec 1z-recent, seen at 360 and desktop; Recently Added was already the web's "New songs" tile) Recently Played and Recently Added screens (phone: PlayerUi.kt:1914, Library tiles Recent / New songs) → web has no such page; add `/recent` and `/new` pages (the web already tracks history for Home).
- [ ] Share a playlist **with** another user ("Share with…", "They can play it; only you can change it") (phone: PlayerUi.kt:1740-1744) → web has only the all-or-nothing switch; add per-user sharing later.
- [x] Move to top in a playlist (phone: PlayerUi.kt:735) → web song menu could add it. **12 Dec: web song menu has Move to top (083d3a64, live)**
- [ ] Voice memos, Plex, NAS-only tiles in Library (phone: Modern.kt) → web "Where your music is" shows Jellyfin / Cloud / folder only; add Plex if the web ever reads Plex.
- [x] Classic iPod skins, Sync mode (edit a connected iPod), Retro on phone (phone: SettingsUi.kt:300-309) → phone only by design. **12 Dec: phone only by design**
- [x] DONE (15 Dec: hum works on web and phone, b149.75) "Hum or sing it" (marked Coming soon) in What's this song? (phone: RecogniseUi.kt:253-257) → web has no such option; remove the dead option until it works.
- [x] Sleep timer row and Playback speed in Settings; Lyrics in the car (Android Auto) (phone: SettingsUi.kt:168,180) → phone-only (Android Auto). **12 Dec: phone only**
- [x] Tuck the bar by swiping it to the top chip, TalkBack action "Tuck the bar away" (phone: NowPlayingUi.kt:393-437) → the web's bar has the swipe too; fine. **12 Dec: fine**
- [x] "Add to my playlists" on a ready-made list page (phone: PlayerUi.kt:2112) → web has Save on the Made page; confirm both say the same. **12 Dec: both say "Add to my playlists"**
- [x] (12 Dec: web TrackList gets one Select all / Select none button, 1z-select spec) Select none in the select bar, "Already on this phone, or not downloadable" message (phone: PlayerUi.kt:1539-1544) → web TrackList select bar has no "none".
- [x] Face buttons / game controller settings, Permissions, Notifications rows (phone: SettingsUi.kt:455-469) → phone hardware only. **12 Dec: phone hardware only**
- [x] Widgets and Android Auto browse tree (phone: nav/MenuBuilder.kt) → phone only. **12 Dec: phone only**
- [x] MATCHES (checked 15 Dec: the web Downloads page shows the same source words, Downloads.razor KindText, and the source badge) Download log screen and "Fetched ahead for Autoplay" source labels (phone: DownloadsUi.kt:56) → web Downloads page has similar sections; add the source label column on the web (web-side).

---

Item count: 164 unchecked boxes (about 120 real gaps, the rest are "matches, checked" notes and phone-only items). Verified by reading both sides: gaps 1-10, Home play-all/subtitle, Artist page, Did you mean, shared link, Stop playing, Import, Jam, Settings reset, Info panel labels, wording items quoted. "Check…" items are lighter claims from the string diff only; open the lines before building.


## 15 Dec triage of what is left (31 open)
- Need the owner's pick or a mockup first (new looks or wording): 48/262 Home shortcut row on the web, 182 WhereLine, 189 bar More, 238 "Downloads aren't set up" wording, 260 swipes on the web, 264 share with a user on the web.
- Whole features to build: 59/76 search box + suggestions in every top bar (phone), 75 active filters (phone), 112/119 playlist downloads (phone), 155 Alexa card (phone), 176/177 Info labels + MusicBrainz panel (phone), 207 Recognise extras, 216 Import wording, 221 opening shared links (phone), 229 a FLACie-Web-reachable watcher (phone), 230 error screen (phone), 237 Jam (phone), 263 Recent/New pages (web), 275 download source labels (web).
- Decided earlier (no change): 133 (queue 0v), 261 (no web offline), 266 (Plex).
