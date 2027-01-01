# Every action in FLACie

Made from the code by `node ipodsync/tools/inventory/inventory.mjs`: do not edit by hand, run it again.

**806 controls on the web, 881 on the phone.** "Test" is a test that names the control: a lead, not proof that it presses it. "-" = no test names it. "no words" = the control has no label of its own in the code (its words come from data, or it is a shared piece). "common word" = a word like Play, too common to look up.

Named in a test: 71 % on the web, 67 % on the phone.

At the end: gestures and keys in the web's scripts, the phone's gestures, its home-screen widget, Alexa, the car. Not in here: what the system itself draws, such as the lock screen.

# Web

## PageGuard.razor

Part of: Error pages

| Control | How | Test |
|---|---|---|
| Try again | tap | 4i4-tuner |
| Go home | open | - |

## Album.razor

Part of: Albums

| Control | How | Test |
|---|---|---|
| All albums | open | - |
| no words: Uri | open | - |

## Albums.razor

Part of: Albums

| Control | How | Test |
|---|---|---|
| Clear filters | tap | 1z-music-fit |

## Artist.razor

Part of: Artists

| Control | How | Test |
|---|---|---|
| All artists | open | - |

## Artists.razor

Part of: Artists

| Control | How | Test |
|---|---|---|
| Clear filters | tap | 1z-music-fit |

## Car.razor

Part of: Car mode

| Control | How | Test |
|---|---|---|
| no words: Key | keys | - |
| Exit car mode | tap | 1z-car |
| Back to the start of the song | tap | 1z-thumbs-down |
| Seek | press or drag, type, change | 1z-car |
| Graph: … Click for the next one | tap | - |
| Previous graph | tap | 1z-car |
| Next graph | tap | - |
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| Shuffle … / on / off | tap | 1z-car |
| Remove from liked songs / Add to liked songs | tap | 1o0-album-whole |
| DJ | tap | common word |
| Repeat all / Repeat one / Repeat off | tap | 1x-new-look |

## Favorites.razor

Part of: Liked songs

| Control | How | Test |
|---|---|---|
| Browse songs | open | 1z-music-fit |

## Genre.razor

Part of: Genres

| Control | How | Test |
|---|---|---|
| All genres | open | - |

## Genres.razor

Part of: Genres

| Control | How | Test |
|---|---|---|
| Clear filters | tap | 1z-music-fit |
| Browse songs | open | 1z-music-fit |
| song / songs | open | common word |

## Home.razor

Part of: Home, See all of a row

| Control | How | Test |
|---|---|---|
| lists / picks / radio | press or drag | 1y-home |
| Playlists | tap | 1y-home |
| Quick picks | tap | 1z-home-dial-actions |
| Radio | tap | 1y-home |
| New picks | tap | 3z7-home-cover |
| Click to see it, double-click to play | tap | - |
| Got it | tap | 1q4-light |
| no words: Pick | tap | - |
| Live DAB radio | open | - |
| Play all | tap | 1z-music-fit |
| Play / by | tap | common word |
| no words: Uri | open | - |

## LibraryHome.razor

Part of: Library page

| Control | How | Test |
|---|---|---|
| heart-fill / heart / Size= / /> Liked songs @(Session.Favorites.Count == 0 ? | open | 1d0-station-next-save |
| All / New playlist | open | 1q-dj |
| Jams … / invite / waiting / Listen at the same time with friends | open | 1c-api |
| Jellyfin … / New downloads / song | open | 1-pages |

## Made.razor

Part of: Made for you

| Control | How | Test |
|---|---|---|
| Go home | open | - |
| Added | open | 1z-made-playlists |
| Add to my playlists | tap | 1z-made-playlists |

## Playlist.razor

Part of: Playlists

| Control | How | Test |
|---|---|---|
| Your playlists | open | 3d2-public-playlists |
| no words: Rename | send | - |
| Playlist name | set | 1z-playlist-edit |
| Cancel | tap | common word |
| Find songs to add | open | 2d1-share-playlist |
| Download all | tap | 1z-downloads-switch |
| Server admin | open | 1-pages |
| no words: Play More | tap | - |
| Requested / Download | tap | 1z-import-playlist |

## PlaylistEdit.razor

Part of: Playlists, Remove duplicates

| Control | How | Test |
|---|---|---|
| Your playlists | open | 2g2-shared-with-you |
| Done | open | common word |
| no words: Rename | send | - |
| Playlist name | set | 1z-playlist-edit |
| Cancel | tap | common word |
| Rename | tap | 1z-page-buttons |
| Delete | tap | 1q-dj |
| Keep it | tap | 1z-playlist-edit |
| Remove duplicates | tap | 1z-playlist-edit |
| Delete playlist | tap | 1q-dj |
| Remove … from playlist | tap | common word |

## Playlists.razor

Part of: Playlists

| Control | How | Test |
|---|---|---|
| Import a playlist | open | 1y-home |
| Create | send | 1z-playlists |
| New playlist name | set | 1z-playlists |
| From by · / p.Entries.Count (p.Entries.Count == 1 ? (2 places) | open | - |

## Radio.razor

Part of: Live radio

| Control | How | Test |
|---|---|---|
| no words: Make | send | - |
| Find a station or make a mix | set | 4s8-break-it |
| no words: Count (2 places) | tap | - |
| … Radio An endless mix of “…”, every song once | open | common word |
| no words: Pick Kind | tap | - |
| Try again (2 places) | tap | 4i4-tuner |
| Remove / Save / from your stations / to your stations | tap | 1z-radio |
| Stop / Play | tap | 4w1-radio-dial |
| … s1 ? AirCover.Words(s1) : Sub(x)) is Length: > 0 sub) … ON AIR | tap | common word |
| See all … | open | 1z-list-steps |
| Finding… / Near me | tap | 1z-radio |
| no words: Uri | open | - |
| All | tap | common word |
| no words: Pick | tap | - |

## RadioStation.razor

Part of: Radio from a song or artist

| Control | How | Test |
|---|---|---|
| Back to Radio | open | 3v2-station-search |
| Playing / Play | tap | 1d-g2 |
| Saved | open | 1h-queue |
| Save as playlist | tap | 2e5-save-all |
| Save files | tap | 2e5-save-all |
| no words: () => { st = o; shown = null; } | tap | - |
| no words: station-more | tap | 3v2-station-search |

## Recent.razor

Part of: Recently played

| Control | How | Test |
|---|---|---|
| Browse songs | open | 1z-music-fit |

## Search.razor

Part of: Versions of one song, Search, Paste a link

| Control | How | Test |
|---|---|---|
| Clear | tap | 1n-search-typing |
| no words: Uri (2 places) | open | - |
| Play | tap | common word |
| Import (2 places) | open | 1-pages |
| Show even more | tap | 3v2-station-search |
| song / songs | open | common word |
| Server admin | open | 1-pages |
| Other versions (…) | tap | - |

## SharedLink.razor

Part of: Share as a link

| Control | How | Test |
|---|---|---|
| Save to my playlists | tap | 1o6-one-colour |
| no words: Id | open | - |
| Download all | tap | 1z-downloads-switch |
| no words: Play More | tap | - |
| Requested / Download | tap | 1-pages |

## Songs.razor

Part of: Songs

| Control | How | Test |
|---|---|---|
| Shuffle … / these / all | tap | 1c-api |
| Clear filters | tap | 1z-music-fit |

## Stations.razor

Part of: Stations from your music

| Control | How | Test |
|---|---|---|
| no words: Value | change | - |
| Back to Radio | open | 3v2-station-search |

## Together.razor

Part of: Together

| Control | How | Test |
|---|---|---|
| Join … | tap | 1z-jam-in-line |
| Put away the invite to … | tap | 2h0-together |
| Start a Jam Everyone in it hears the same songs | open | - |
| Live stations Tune in with others, or start your own | open | - |

## AdminGuide.razor

Part of: Setup guide

| Control | How | Test |
|---|---|---|
| Library settings | open | - |
| Downloads | open | 1i-download-tags |
| Permissions | open | 1z-radio |
| DJ settings | open | 1z-dj-panel |
| Devices | open | 1-pages |
| Done | tap | common word |

## AlbumGrid.razor

Part of: Albums

| Control | How | Test |
|---|---|---|
| no words: Album Link | open | - |

## ArtistGrid.razor

Part of: Artists

| Control | How | Test |
|---|---|---|
| song / songs | open | common word |

## CatalogPreview.razor

Part of: Music you do not have yet

| Control | How | Test |
|---|---|---|
| > @a.CleanTitle @a.Artist @Facts(a, tracks?.Count is > 0 and var n ? n : a.TrackCount) Count: 0 ) PlayAlbum(a, | keys | - |
| Close | tap | common word |
| Play (2 places) | tap | common word |
| Download | tap | 1-pages |

## ChipMenu.razor

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: Toggle (2 places) | tap | - |

## DabDial.razor

Part of: Live radio

| Control | How | Test |
|---|---|---|
| INFO | tap | 4w1-radio-dial |
| Preset …: … | tap | - |

## DjHelper.razor

Part of: DJ helper

| Control | How | Test |
|---|---|---|
| Close the DJ helper | tap | 2g5-dj-helper |
| Show me | send | 2g5-dj-helper |
| Ask the DJ how to do something | set | 2g5-dj-helper |
| Do it | tap | 2g5-dj-helper |

## DjMic.razor

Part of: The mic

| Control | How | Test |
|---|---|---|
| Listening. Press to stop / Thinking… / Talking with the DJ. Press to stop / Talk to the DJ | tap | 1q-dj |

## DjPanel.razor

Part of: DJ between songs, Ask the DJ, DJ per place, The DJ changes playlists

| Control | How | Test |
|---|---|---|
| Close | tap | common word |
| DJ on for this queue | change | - |
| Ask | send | common word |
| Ask the station's DJ | set | - |
| Rare | tap | 1q-dj |
| Often | tap | 1q-dj |
| Every song | tap | 1q-dj |
| no words: Change (7 places) | change | - |
| Classic radio | tap | 1q-dj |
| Chill | tap | 1q-dj |
| Hype | tap | 1z-dj-panel |
| DJ volume | change | 1q-dj |
| Music under the DJ | change | - |
| All DJ settings | tap | 1z-dj-panel |

## DownloadActivity.razor

Part of: Fetch missing music

| Control | How | Test |
|---|---|---|
| … See | open | common word |

## Dropdown.razor

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: Toggle | tap | - |
| no words: Pick (2 places) | tap | - |

## EqMenu.razor

Part of: Equaliser

| Control | How | Test |
|---|---|---|
| Close | tap | common word |

## ExploreBar.razor

Part of: Explore

| Control | How | Test |
|---|---|---|
| Clear search | tap | 1n-search-typing |
| Filters… / ( ActiveCount active) | tap | 1w-light |
| Did you mean … ? | tap | 3v2-station-search |
| Remove filter … | tap | 3v2-station-search |
| Clear all | tap | 1z-fav-clear |
| no words: Set (4 places) | tap | - |
| Custom audio specs… / ( SpecCount ) | tap | - |
| All | tap | common word |

## InviteButton.razor

Part of: Invites

| Control | How | Test |
|---|---|---|
| Invite | tap | 1c-api |
| Invite sent to … / Invite … | tap | 2c6-invites |
| Copy a link instead | tap | 2d1-share-playlist |

## InviteNotice.razor

Part of: Invites

| Control | How | Test |
|---|---|---|
| Join | tap | 1z-jam-in-line |
| Not now | tap | 2h0-together |

## LeadPlaylist.razor

Part of: Library page

| Control | How | Test |
|---|---|---|
| no words: Uri | open | - |
| Pause / Play | tap | common word |
| Shuffle … | tap | 1c-api |
| Play … from here | tap | common word |

## LibraryStatus.razor

Part of: Error pages

| Control | How | Test |
|---|---|---|
| Trying… / Try again | tap | 4i4-tuner |
| Settings | open | common word |

## LiveHeart.razor

Part of: Live radio

| Control | How | Test |
|---|---|---|
| Like | tap | 1-pages |
| Close | tap | common word |
| Remove the song from liked songs / Add the song to liked songs | tap | - |
| Remove from your stations / Add to your stations | tap | 1d0-station-next-save |

## LiveStationCard.razor

Part of: Live radio

| Control | How | Test |
|---|---|---|
| Play … s0 && !on ? / + AirCover.Words(s0) : | tap | - |

## MakeVersionSheet.razor

Part of: Versions of a song

| Control | How | Test |
|---|---|---|
| no words: Close Async | tap | - |
| slowed / deeper / sped / > @st.Name n) @n Pick a version else if (!kept.TryGetValue(style, out var done)) Keep | keys | 1w-a11y |
| Close | tap | common word |
| Pause / Play | tap | common word |
| no words: Pick Async | tap | - |
| Pick a version else if (!kept.TryGetValue(style, out var done)) Keep …!.Name.ToLowerInvariant() else if (done) | tap | - |

## MusicBrainzMatch.razor

Part of: Fix a wrong match

| Control | How | Test |
|---|---|---|
| View on MusicBrainz | open | - |
| Change | tap | 1k-musicbrainz |
| Forget this match | tap | 1k-musicbrainz |
| Choose a cover | tap | 1k-musicbrainz |
| Use the original cover | tap | 1k-musicbrainz |
| Find on MusicBrainz | tap | 1k-musicbrainz |
| Use this cover | tap | 1k-musicbrainz |
| Use this match | tap | 1k-musicbrainz |

## MusicTabs.razor

Part of: Library page

| Control | How | Test |
|---|---|---|
| no words: @href | open | - |

## NotFoundPanel.razor

Part of: Error pages

| Control | How | Test |
|---|---|---|
| Go home | open | - |
| Search | open | common word |

## NowPlaying.razor

Part of: Play, pause, next, previous, Seek, Playback speed, Sleep timer, Full player, Lyrics, Up next, One or two columns

| Control | How | Test |
|---|---|---|
| Close Now Playing | tap | 1d-g2 |
| Simple | tap | 1u-retro-mode |
| Full | tap | 1u-retro-mode |
| DJ (3 places) | tap | common word |
| Swap sides | tap | 1z-np-curve |
| Retro | open | 1-pages |
| Settings | tap | common word |
| no words: Press (2 places) | press or drag | - |
| Pause / Play (3 places) | tap | common word |
| Ad break Play a song | tap | - |
| no words: Go Artist | tap | - |
| no words: Go Album | tap | - |
| … · … Back / Music’s back / Ad break | tap | 1z-radio-breaks |
| Remove from liked songs / Add to liked songs (2 places) | tap | 1o0-album-whole |
| Back to the start of the song (2 places) | tap | 1z-thumbs-down |
| Carried on from Listen · … | tap | 1z-recognise-rounds |
| Shuffle … / on / off (2 places) | tap | 1c-api |
| Previous (2 places) | tap | common word |
| Seek (2 places) | type, change | 1w-living-sleeve |
| no words: Player | tap | - |
| Repeat all / Repeat one / Repeat off (2 places) | tap | 1x-new-look |
| Back 10 seconds | tap | 1j-speed-sleep |
| Forward 10 seconds | tap | 1j-speed-sleep |
| Lyrics (2 places) | tap | 1w-kit |
| Visualisers (2 places) | tap | 1p-mobile-data |
| Info (2 places) | tap | 1c-api |
| Up next: … (3 places) | tap | 1z-motion |
| no words: Show | tap | - |
| Back to the cover (3 places) | tap | - |
| Save these stations to Your stations | tap | - |
| Save the queue as a playlist | tap | 1h-queue |
| Save these songs' files to this computer | tap | 2e5-save-all |
| no words: Player | change | - |
| Next | tap | common word |

## Orbit.razor

Part of: The carousel

| Control | How | Test |
|---|---|---|
| Play | tap | common word |
| Open | open | common word |
| no words: Key | tap | - |

## OrbitCaption.razor

Part of: The carousel

| Control | How | Test |
|---|---|---|
| Play (3 places) | tap | common word |
| Shuffle | tap | 1c-api |
| Spinning / Spin | tap | 1z-home-dial-actions |
| See all (2 places) | open | 1z-list-steps |
| t.DurationMs / 60000 : t.DurationMs / 1000 % 60:00 | tap | - |
| More for | tap | 1i-download-tags |
| no words: For | tap | - |

## OrbitDial.razor

Part of: The carousel

| Control | How | Test |
|---|---|---|
| Quick picks | tap | 1-pages |
| Your playlists | tap | 2g2-shared-with-you |
| Playlist | tap | 1-pages |
| Play / Pause / Stop | tap | 1-pages |

## OrbitPair.razor

Part of: The carousel

| Control | How | Test |
|---|---|---|
| no words: Pick | tap | - |
| Play | tap | common word |
| See all (2 places) | open | 1z-list-steps |
| t.DurationMs / 60000 : t.DurationMs / 1000 % 60:00 | tap | - |

## PageButtons.razor

Part of: Share as a link, many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: Play Or Pause | tap | - |
| Page buttons | keys | 1q-dj |
| Shuffle | tap | 1c-api |
| Share | tap | 1o6-one-colour |
| More | tap | common word |
| no words: Run (3 places) | tap | - |
| Keep it | tap | 1z-playlist-edit |
| Add to playlist (2 places) | tap | 1w-a11y |
| no words: Add All | tap | - |
| Start a radio Plays songs like these from your library, on and on | tap | - |
| Play next | tap | 1h-queue |
| Add to queue | tap | 1z-select |
| Save every song's file to this computer, as one zip | tap | - |

## PlayerBar.razor

Part of: Play, pause, next, previous, Seek, Shuffle, Repeat all or one, Mini player

| Control | How | Test |
|---|---|---|
| Seek (2 places) | press or drag, type, change | 1w-living-sleeve |
| no words: Open | tap | - |
| Open Now Playing | tap | 1d-g2 |
| Shuffle … / on / off (2 places) | tap | 1c-api |
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| Repeat all / Repeat one / Repeat off (2 places) | tap | 1x-new-look |
| Back to the start of the song | tap | 1z-thumbs-down |
| DJ | tap | common word |
| Remove from liked songs / Add to liked songs | tap | 1o0-album-whole |
| Mini player | tap | 1-pages |
| More player options | tap | 1-pages |
| Retro | tap | 1-pages |
| Stop playing and close the player | tap | 1z-song-start |
| Mini player (picture in picture) | tap | - |
| Stop | tap | 1-pages |
| Tuck the bar away | tap | 1z-no-cut-text |

## PlaylistRecsSection.razor

Part of: Playlist suggestions

| Control | How | Test |
|---|---|---|
| Play … by … | tap | common word |
| Added / Add / to this playlist | tap | 1z-clear-buttons |
| Refresh | tap | 1w-kit |

## RadioQueue.razor

Part of: Live radio

| Control | How | Test |
|---|---|---|
| Back to | tap | 1q-dj |
| Finding the song… / Play the song | close | 3v2-carry-on |
| Finding the song… / Play the song | tap | 3v2-carry-on |
| Keep the radio | tap | 4w1-radio-dial |

## Recognise.razor

Part of: What's this song?

| Control | How | Test |
|---|---|---|
| What's this song? | tap | 1z-recognise-fetch |
| Close What's this song? | tap | - |
| What's this song? | keys | 1z-recognise-fetch |
| Microphone | tap | 4v1-listen-window |
| This computer | tap | 4v1-listen-window |
| Hum it (2 places) | tap | 1z-hum |
| Close | tap | common word |
| Stop (2 places) | tap | 1-pages |
| no words: Play At (2 places) | tap | - |
| Hum again | tap | 1z-hum |
| Try again | tap | 4i4-tuner |
| Play | tap | common word |
| Find it | tap | 1z-recognise-fetch |
| Listen again (2 places) | tap | 1z-song-start |
| Search for it | tap | - |

## RemoteNowPlaying.razor

Part of: Remote control

| Control | How | Test |
|---|---|---|
| Listening on …: …. Open Devices | open | 1z-devices |
| Previous on … | tap | 4g9-small-phone |
| … on … / Play / Pause | tap | common word |
| Next on … | tap | - |
| Play here | tap | 1w-kit |

## ResultSections.razor

Part of: Search

| Control | How | Test |
|---|---|---|
| Did you mean … ? | tap | 3v2-station-search |
| no words: Pick Kind | tap | - |
| … Playlist … (2 places) | open | common word |
| song / songs / @onclick:stopPropagation title= / Pause (3 places) | tap | - |
| Open artist … (2 places) | tap | - |
| no words: Noop (5 places) | tap | - |
| Pause / Play (5 places) | tap | common word |
| … Album … | open | common word |
| Single / EP / Album | open | 1-pages |
| no words: Uri (2 places) | open | - |
| song / songs | tap | common word |
| Open playlist … | tap | - |
| Open album … | tap | - |
| title= / > heroMenu = false | tap | 1c-api |
| Play … and open the player | tap | common word |
| More for … | tap | 1i-download-tags |
| Close | tap | common word |
| See all songs | tap | 1f5-show-more |

## SearchBox.razor

Part of: Search, Recent searches

| Control | How | Test |
|---|---|---|
| Search. Hold to ask the DJ | send | - |
| Clear search | tap | 1n-search-typing |
| Close search suggestions | tap | - |
| no words: Search | tap | - |
| … Song · … (3 places) | tap | common word |
| … Artist | tap | common word |
| … Album · … | tap | common word |
| All results for “…” Enter | tap | - |

## SharePlaylist.razor

Part of: Share inside the server

| Control | How | Test |
|---|---|---|
| no words: Close | tap | - |
| For everyone on this server, once Jellyfin has taken it | change | 2d1-share-playlist |
| Shared with …, tap to stop / Share with … | tap | 2d1-share-playlist |
| Copy a link instead | tap | 2d1-share-playlist |

## ShelfHead.razor

Part of: Home

| Control | How | Test |
|---|---|---|
| See all: | open | - |
| Pause / Play | tap | common word |

## Slot.razor

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: Href | open | - |
| no words: On Click | tap | - |

## SongMenu.razor

Part of: Less like this, never pick, Rate a song, Song menu, The DJ and this song, Save the file, Get Hi-Res

| Control | How | Test |
|---|---|---|
| More for | keys | 1i-download-tags |
| Play next | tap | 1h-queue |
| Add to queue | tap | 1z-select |
| Add to playlist | tap | 1w-a11y |
| Remove from liked songs / Add to liked songs | tap | 1o0-album-whole |
| Go to artist … | tap | 3v2-song-menu |
| Go to album … | tap | 3v2-song-menu |
| Share | tap | 1o6-one-colour |
| Move to top | tap | 1z-playlist-undo |
| Move up | tap | 3v2-private-moves |
| Move down | tap | 3v2-private-moves |
| Remove from playlist | tap | 1z-playlist-undo |
| no words: Sub | tap | - |
| More for this song | tap | 1i-download-tags |
| Back (2 places) | tap | common word |
| Start a radio from this | tap | 3l5-song-menu |
| Save the file | tap | 3v2-private-moves |
| Make a version | tap | 1z-remix-studio |
| no words: Rate | tap | - |
| The DJ and this song | tap | 1z-thumbs-down |
| Not for me | tap | 1z-thumbs-down |
| Song info | tap | 3l5-song-menu |
| Fix the match | tap | 4d7-song-menu |
| ✦ Hi-Res version | tap | - |
| Select songs | tap | 1z-select |
| Create | send | 1q-dj |
| New playlist name | set | 1q-dj |
| Add to … | tap | 1d0-station-next-save |
| Less like this | tap | 1z-thumbs-down |
| Never pick this song | tap | 1z-thumbs-down |
| Get Hi-Res | tap | 1i-download-tags |
| Cancel | tap | common word |

## SoundTile.razor

Part of: Even out volume

| Control | How | Test |
|---|---|---|
| no words: Key | keys | - |
| Sound options | tap | 1x-new-look |
| Unmute / Mute (2 places) | tap | 1x-new-look |
| Volume | change | 1j-speed-sleep |
| Open the volume dial, …% | tap | - |
| Volume back down / Volume to max | tap | - |
| Even out volume | change | 1x-new-look |
| Off | tap | common word |
| Close | tap | common word |

## StationAskCard.razor

Part of: Stations from your music

| Control | How | Test |
|---|---|---|
| skip / Skip it / Yes | tap | 1-pages |
| skip / Keep it / No | tap | 1-pages |

## StationStrip.razor

Part of: Stations from your music

| Control | How | Test |
|---|---|---|
| Join everyone / Go private | tap | 1z-stations |
| (a.Kind == / ) anyway in left s / skip / Skip anyway | tap | 1-pages |

## StationTile.razor

Part of: Stations from your music

| Control | How | Test |
|---|---|---|
| …. {(here ? / )}{(now is null ? / + now.Song.Title + / + now.Song.Artist)} | tap | - |

## ToastHost.razor

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: Toast | tap | - |
| no words: Action | tap | - |
| Dismiss | tap | - |

## TopBar.razor

Part of: Player at the top, Private session

| Control | How | Test |
|---|---|---|
| Menu | tap | 1m-ipod |
| FLACie home | open | - |
| … by …. Open Now Playing. Hold for the song menu | press or drag, keys | common word |
| Close the song menu | tap | - |
| Pause / Play | tap | common word |
| Shuffle | tap | 1c-api |
| Repeat | tap | 1m-ipod |
| Stop, Stop playing | tap | - |
| Account: | tap | 1z-early-tap |
| Close menu | tap | - |
| Close | tap | common word |
| Radio | tap | 1-pages |
| Jam | tap | common word |
| Car mode | tap | 1-pages |
| Account Your details, password and devices | tap | - |
| Player at the top … / A small chip by your account, no bar / Off: the bar; swipe it away for the chip | tap | 1z-bar-dock |
| Private session … / On: what you play stays out of your history / Off: what you play shapes your mixes | tap | 3v2-private-moves |
| Sign out | tap | 1w-menus |

## TrackInfoPanel.razor

Part of: Visualisers, Song info

| Control | How | Test |
|---|---|---|
| no words: Open | tap | - |
| kbps / not known yet | tap | 1o-ipod-desk-page |
| Breathing cover | change | 1z-car |
| All the visualisers | tap | 1z-viz-picked |
| Previous graph | tap | 1z-car |
| Next graph | tap | - |
| Show anyway | tap | 1p-mobile-data |
| Shuffle … / on / off | tap | 1c-api |
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| Repeat all / Repeat one / Repeat off | tap | 1x-new-look |
| Seek | press or drag, type, change | 1w-living-sleeve |
| no words: Pick | tap | - |

## TrackList.razor

Part of: Select many songs

| Control | How | Test |
|---|---|---|
| Select … | tap | 1-pages |
| Tick / Play / by | tap | 4d7-song-menu |
| version / versions | tap | 1d-g2 |
| Remove from liked songs / Add to liked songs | tap | 1o0-album-whole |
| More for … | tap | 1i-download-tags |
| Select none / Select all | tap | 1z-select |
| Play next | tap | 1h-queue |
| Add to queue | tap | 1z-select |
| Add to playlist | tap | 1w-a11y |
| no words: To Playlist | tap | - |
| Cancel | tap | common word |

## VolumeControl.razor

Part of: Volume dial

| Control | How | Test |
|---|---|---|
| Sound options | tap | 1x-new-look |
| Unmute / Mute | tap | 1x-new-look |
| Volume | change | 1j-speed-sleep |
| Volume back down / Volume to max | tap | - |

## VolumeDial.razor

Part of: Volume dial

| Control | How | Test |
|---|---|---|
| Back to sound options | tap | - |
| no words: On Value | change | - |
| Volume back up / Volume to silent | tap | - |
| Volume back down / Volume to max | tap | - |

## App.razor

Part of: Error pages

| Control | How | Test |
|---|---|---|
| Reload | open | - |

## Account.razor

Part of: Account

| Control | How | Test |
|---|---|---|
| Settings | open | common word |
| … Songs | open | common word |
| … Albums | open | common word |
| … Artists | open | common word |
| … Playlists | open | common word |
| … Liked songs | open | common word |
| Add / Manage (2 places) | open | - |
| Manage / Set up | open | 1w-normal-user |
| Open (4 places) | open | common word |

## Admin.razor

Part of: Lossless upgrades, Server admin, Hearts copied by mistake, Notifications

| Control | How | Test |
|---|---|---|
| Downloads (2 places) | open | 1w-admin-only |
| Allow downloads | open | 1z-downloads-switch |
| Download services | open | - |
| Open sources | open | - |
| Background downloads | open | - |
| Lossless | open | 1-pages |
| Storage (2 places) | open | 1h-queue |
| Notifications (2 places) | open | - |
| AI DJ (2 places) | open | 1c-api |
| Download log | open | 1z-downloads-switch |
| Setup guide | open | - |
| Resume / Pause | tap | - |
| Stop | tap | 1-pages |
| Details | tap | - |
| no words: Key | tap | - |
| Got it | tap | 1q4-light |
| … Accounts on | tap | common word |
| … Songs in your library | tap | common word |
| Music storage free / No music drive connected / Music drive not answering | tap | - |
| … Downloads running | tap | common word |
| … Imports running | tap | common word |
| Explore | open | 1-pages |
| Storage settings | open | - |
| Import page | open | 1z-import-page |
| Checking… (asking MusicBrainz how names are written: a few minutes the first time) / Check again / Check artis | tap | 1z-artist-names |
| Approve and fix … in Jellyfin / song / songs | tap | - |
| Undo all … | tap | - |
| Leave {string.Join( / , c.OldArtists)} as it is | tap | - |
| Undo | tap | 1h-queue |
| HH:mm | change | - |
| The other account's name | set | - |
| Working… / Take my hearts out | tap | - |
| Off | change | common word |
| no words: Budget | change | - |
| Upgrade … old WMA songs | tap | - |
| Undo the album fix of | tap | - |
| Show all … | tap | 1f5-show-more |
| https://server.your-tailnet.ts.net:8443 | set | - |
| Save address | tap | 1z-public-address |
| ntfy | open | - |
| Send notifications … | set | - |
| https://ntfy.example.com | set | - |
| flacie | set | 1-pages |
| Access token (only if the topic needs one…) | set | - |
| Imports finished | set | - |
| Daily charts | set | 3v2-admin-forms |
| Storage nearly full | set | - |
| Someone signs in | set | - |
| Server started | set | - |
| Someone plays music | set | - |
| Someone downloads music | set | - |
| Also plays through Jellyfin (live, with playlist name) | set | - |
| e.g. hms | set | - |
| Save (2 places) | tap | common word |
| Sending… / Send a test | tap | - |
| 32 letters and numbers | set | - |
| API token (…) | set | - |
| Kokoro · … Aura-2 · … Aura-1 · … / aura-1: / (default) | set | 1q-dj |
| Daily cap (% of the 10,000 free neurons a day the DJ may use; near it the DJ keeps to the chosen voice: lines  | set | - |
| Write the lines with Workers AI (Llama 3.1 8B, about 15 neurons a line); off, or when it fails: the built-in l | set | - |
| no words: Test Dj (4 places) | tap | - |
| Making a clip… / Test | tap | 1f5-show-more |
| Checking names… / Check pronunciations | tap | - |
| Remove the token | tap | - |

## Charts.razor

Part of: Charts

| Control | How | Test |
|---|---|---|
| no words: Pick | tap | - |
| Try again | tap | 4i4-tuner |
| Downloading… / Try again / Download | tap | 1-pages |
| Play … | tap | common word |

## Devices.razor

Part of: Devices, Carry on

| Control | How | Test |
|---|---|---|
| Carry on with …, …, … | tap | 4e2-devices-hard |
| Play here: take over …'s song | tap | - |
| Carry on here from where … left off | tap | - |
| Send this …’s song to … | tap | 1z-devices |
| Previous | tap | common word |
| Play / Pause | tap | common word |
| Next | tap | common word |
| This | tap | 1z-devices |
| All | tap | common word |
| no words: Device Id | tap | - |
| Carry on from … at …, …, … | tap | 1z-devices |
| Show fewer / The whole last day | tap | - |
| Jam Everyone hears the same song | open | - |
| Car mode Big buttons for the road | open | - |

## Downloads.razor

Part of: Fetch missing music

| Control | How | Test |
|---|---|---|
| Server admin | open | 1-pages |
| Running … | open | - |
| Failed … | open | 1-pages |
| Soulseek … | open | 1i-download-tags |
| Lidarr … | open | 1w-normal-user |
| YouTube and open sources … | open | - |
| no words: Value | change | - |

## Error.razor

Part of: Error pages

| Control | How | Test |
|---|---|---|
| Go home | open | - |

## Import.razor

Part of: Import a playlist

| Control | How | Test |
|---|---|---|
| @ var seen = PlaylistLinks.Recognise(link); @ var oneSong = seen is null ? PlaylistLinks.SongLink(link) : null | send | 1z-import-everyone |
| Playlist or song link | set | 1z-import-page |
| no words: import-replace | change | 1z-import-page |
| Server admin | open | 1-pages |

## ImportDownloads.razor

Part of: Follow the import

| Control | How | Test |
|---|---|---|
| Open the playlist | open | - |
| Try again | tap | 4i4-tuner |

## JamPage.razor

Part of: Jam

| Control | How | Test |
|---|---|---|
| Leave the Jam | tap | 3d-sweep-h |
| Starting… / Start a Jam | tap | 1z-jam-in-line |
| Looking… / Look again | tap | 3f7-menu-stays |
| … Join | tap | common word |

## Settings.razor

Part of: Fade between songs, Look and feel, Bring your listening, Library kept up to date, Download log, More sources on the phone, Settings

| Control | How | Test |
|---|---|---|
| Playback … / Fade Player.FadeSecs s / No fade | open | 1z-settings-find |
| DJ | open | common word |
| Appearance … / Dark | open | 1z-settings-find |
| Library … songs | open | 1z-settings-find |
| Alexa | open | 1c-api |
| Account | open | 1w-settings |
| About | open | 1z-settings-find |
| Audio test | open | 1-pages |
| Retro | open | 1z-np-settings |
| Downloads … / dlNow coming in | open | 1w-settings |
| Server admin | open | 1z-settings |
| no words: Player (2 places) | change | - |
| no words: State | change | - |
| · Last: | change | - |
| Off (2 places) | tap | common word |
| Reload library | tap | - |
| nas.local | set | 2-login |
| Music | set | common word |
| Music folder (optional) | set | - |
| Username (2 places) | set | - |
| Password (2 places) | set | - |
| Checking… / Add NAS | tap | - |
| https://jellyfin.example.com | set | - |
| Signing in… / Add Jellyfin | tap | 1w-normal-user |
| no words: Set Look (3 places) | tap | - |
| Simple | tap | 1u-retro-mode |
| Full | tap | 1u-retro-mode |
| no words: Set Look (4 places) | change | - |
| data-testid= | change | 1m-ipod |
| Ask the DJ how to do something now | tap | - |
| Reset look and feel | tap | - |
| New look: … | change | - |
| Account details | open | - |
| Third-party licences | open | - |
| What this server keeps and sends | open | - |

## AlexaSettings.razor

Part of: Alexa

| Control | How | Test |
|---|---|---|
| no words: Change (2 places) | change | - |
| amzn1.ask.skill.… | set | 3v2-admin-forms |
| Save skill ID | tap | 3v2-admin-forms |
| Create a code | tap | - |
| Done | tap | common word |
| Revoke access | tap | - |
| Revoke all | tap | - |

## CacheLine.razor

Part of: Settings

| Control | How | Test |
|---|---|---|
| Clearing… / Clear cache | tap | 1g-burst |

## DevicePicker.razor

Part of: Devices

| Control | How | Test |
|---|---|---|
| Devices, music is playing on another device / Devices | tap | 1-pages |
| Play here (2 places) | tap | 1w-kit |
| Send here | tap | 3v2-device-picker |
| All devices and Jams | tap | 3v2-device-picker |

## DjSettingsSection.razor

Part of: Words of the DJ on screen

| Control | How | Test |
|---|---|---|
| no words: Change (7 places) | change | - |
| Rare | tap | 1q-dj |
| Often | tap | 1q-dj |
| Every song | tap | 1q-dj |
| Classic radio | tap | 1q-dj |
| Chill | tap | 1q-dj |
| Hype | tap | 1z-dj-panel |
| DJ volume | change | 1q-dj |
| Music under the DJ | change | - |

## ServerSettings.razor

Part of: Server admin

| Control | How | Test |
|---|---|---|
| Set by FLACIE_DOWNLOADS on this server, so it can't be changed here. | change | - |
| no words: Policy | change | - |
| https://host/slskd | set | - |
| slskd API key … | set | - |
| downloads | set | 1-pages |
| https://host/filemove | set | - |
| File mover key … | set | - |
| https://host/lidarr | set | - |
| Lidarr API key … | set | - |
| Save downloads | tap | 1i-download-tags |
| Move up | tap | 3v2-private-moves |
| Move down | tap | 3v2-private-moves |
| no words: Set Source | change | - |
| your Jamendo client id | set | - |
| Save open sources | tap | 3v2-admin-forms |
| Check Jamendo ID | tap | - |
| Import a playlist file | open | - |
| Stop downloading when the music storage has less than | set | - |
| no words: State | change | - |
| no words: Toggle Chart | change | - |
| New songs per chart, per day | set | - |
| Running… / Run now | tap | - |
| Measuring… / Measure the Jellyfin library | tap | - |

## Ipod.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| Close Retro | open | 1o-ipod-desk-sizes |
| Hide the panel / Show the panel | tap | 1m-ipod |
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| no words: Pick Scene | tap | - |
| no words: Group | tap | - |
| no words: Pick Model | tap | - |
| …[ci].Name | tap | common word |
| Device | tap | 1-pages |
| Wheel only | tap | - |
| Desk | tap | 1n-ipod-desk |
| no words: Desk Set | tap | - |

## DeskCds.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| Now playing: … by … | tap | 1o-ipod-desk-page |
| Up next: hover, swipe along the rack, scroll or use the arrow keys to look through the CDs; Enter plays one | press or drag, wheel, keys | 1o-ipod-desk-page |
| …: … by … | tap | 1o-ipod-desk-page |
| Play … by … (…) | tap | 1o-ipod-desk-page |

## DeskPreamp.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| EQ … Hz | keys, wheel | common word |
| no words: Pick | tap | - |
| Volume | keys, wheel | 1j-speed-sleep |
| Bass | keys, wheel | 1z-eq |
| Treble | keys, wheel | - |

## IpodTouchOs.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| no words: ios | keys | - |
| no words: Launch | tap | - |
| no words: ios-back (5 places) | tap | 1m-ipod |
| Now Playing | tap | 1d-g2 |
| mi) … | tap | 1m-ipod |
| …[ti].Label | tap | common word |
| no words: ios-setting | tap | 1m-ipod |
| FLACie Settings | tap | - |
| Account | tap | 1-pages |
| Open FLACie | tap | - |
| no words: ios-clock | tap | 1m-ipod |
| Reset | tap | 1m-ipod |
| Stop / Start | tap | 1-pages |
| Nothing is playing. Tap to go home. | tap | - |

## RetroBoombox.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| Play … | tap | common word |
| EQ … Hz | type, wheel | common word |
| Volume | type, wheel | 1j-speed-sleep |
| Rewind: previous song | tap | - |
| Pause / Play | tap | common word |
| Fast forward: next song | tap | - |
| Stop and eject | tap | - |

## RetroCar.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| Volume | tap | 1j-speed-sleep |
| Put the disc back in | tap | 1v-retro-touch |
| Preset …: … | tap | - |
| Eject | tap | - |
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| EQ: …. Press for the next sound | tap | common word |
| no words: Turn (3 places) | tap | - |

## RetroDiscman.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| Stop | tap | 1-pages |
| Bass boost | tap | 1z-eq |
| Close the lid / Open the lid | tap | - |
| Volume down | tap | - |
| Volume up | tap | - |
| Play … | tap | common word |

## RetroHifi.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| Drop the needle: nearer the middle goes further into the song | tap | 1r-retro-scenes |
| Stop / Start | tap | 1-pages |
| PITCH | change | 1r-retro-scenes |
| Play … | tap | common word |
| Flip back | tap | 1v-retro-touch |
| Flip on | tap | 1r-retro-scenes |
| Tuning: turn to seek | wheel, keys | 1v-retro-touch |
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |

## RetroMinidisc.razor

Part of: Retro

| Control | How | Test |
|---|---|---|
| MD … | tap | 1r-retro-scenes |
| Jog dial: turn it or use the arrow keys to skip / . Now: | wheel, keys | 1r-retro-scenes |
| Pause / Play | tap | 1r-retro-scenes |
| Previous | tap | common word |
| Next | tap | common word |
| Eject | tap | - |
| Sound: …. Press for the next | tap | - |
| Volume down | tap | - |
| Volume up | tap | - |
| Play … | tap | common word |

# Phone

## AccountCatcher.kt

Part of: Account

| Control | How | Test |
|---|---|---|
| no words: AccountCatcher | tap | - |

## AccountUi.kt

Part of: Account

| Control | How | Test |
|---|---|---|
| Settings | tap | common word |
| Sign out (2 places) | tap | DangerInkTest |
| Manage / Add | tap | TestApp |
| Syncing… / Sync now | tap | SyncRetryTest |
| Sign in | tap | OddPhoneTest |
| Cancel | tap | common word |
| Signing in… / Sign in with Quick Connect | tap | HeartsMirrorTest |
| Use username and password instead | tap | - |
| Signing in… / Sign in | tap | OddPhoneTest |
| Use Quick Connect instead | tap | - |
| no words: close | tap | - |
| Open … | tap | common word |

## CarMode.kt

Part of: Car mode

| Control | How | Test |
|---|---|---|
| Previous | tap | common word |
| Pause / Play | tap | common word |
| Next | tap | common word |
| Shuffle on / Shuffle off | tap | CarReadyTest |
| Remove from liked songs / Add to liked songs | tap | WordsTest |
| no words: CarScreen | press or drag | - |
| Exit car mode | tap | phone-bits-android |
| Graph: | tap | - |
| Graph: | press or drag | - |
| no words: CarScreen | tap | - |
| On / Off | tap | common word |
| Back to the start of the song | tap | PhoneFitTest |
| Seek / of (2 places) | press or drag | OddPhoneTest |

## Carousel.kt

Part of: The carousel

| Control | How | Test |
|---|---|---|
| no words: bring | press or drag | - |
| no words: angle (2 places) | tap | - |
| no words: AccentPlay | tap | - |

## DabDial.kt

Part of: Live radio

| Control | How | Test |
|---|---|---|
| no words: said | press or drag | - |
| Info | tap | PhoneFit |
| Station up: / Station down: | tap | tuner-android |
| no words: said | tap | - |

## DesignI.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: IconMain | tap | - |

## DeviceFrame.kt

Part of: Retro

| Control | How | Test |
|---|---|---|
| no words: DeviceFrame | press or drag | - |
| Scroll to top / Scroll to bottom | tap | - |

## DevicesUi.kt

Part of: Carry on

| Control | How | Test |
|---|---|---|
| Carry on with … | tap | devices-android |
| Play here | tap | - |
| Carry on here | tap | devices-android |
| Now Playing | tap | devices-android |
| Send this phone’s song | tap | - |
| All | tap | common word |
| no words: carryOn | tap | - |
| no words: DeviceRow | tap | - |
| no words: MomentRow | tap | - |
| no words: TogetherBox | tap | - |

## DjHelperUi.kt

Part of: DJ helper

| Control | How | Test |
|---|---|---|
| Show me | tap | dj-helper-android |
| Do it | tap | dj-helper-android |
| no words: helpSpot | press or drag | - |
| no words: ask | tap | - |
| Ask your DJ | tap | - |

## DjMicUi.kt

Part of: The mic

| Control | How | Test |
|---|---|---|
| Not now | tap | invites-android |
| Continue | tap | CarListsTest |
| Listening. Press to stop / Working. Press to cancel | tap | - |

## DjPanelUi.kt

Part of: DJ between songs, DJ per place, Names said right

| Control | How | Test |
|---|---|---|
| DJ | switch | common word |
| Talk after skips | switch | DjRulesTest |
| DJ volume | tap | LevelBarTest |
| Music under the DJ | tap | DjCaptionsTest |
| Device voice | switch | DjCoordinatorTest |
| Announce the first song | switch | - |
| Talk before the song | switch | DjTimingTest |
| Captions | switch | DjCaptionsTest |
| Cue sound | switch | DjCaptionsTest |
| On for new queues | switch | - |
| Phone | switch | common word |
| Android Auto | switch | BrowseTreeTest |
| Web | switch | common word |
| Windows | switch | CoverReliabilityTest |
| no words: DjPanelBody (2 places) | tap | - |
| no words: DjSwitchRow | tap | - |

## DownloadsUi.kt

Part of: Fetch missing music

| Control | How | Test |
|---|---|---|
| All | tap | common word |
| Try all again | tap | WordsTest |
| Nothing is downloading. | tap | - |
| failed / Nothing failed. / done / Nothing downloaded yet. | tap | DownloadsViewTest |
| Show more (… older) | tap | sweep-radio-android |
| no words: RecordCard | tap | - |
| no words: DownloadActivityBar | tap | - |

## EqUi.kt

Part of: Equaliser

| Control | How | Test |
|---|---|---|
| On / Off | tap | common word |
| … dB (2 places) | press or drag | common word |

## ExploreChips.kt

Part of: Explore

| Control | How | Test |
|---|---|---|
| Lossless | tap | ExploreChipsTest |
| ✦ Hi-Res | tap | ExploreChipsTest |
| CD quality 16/44.1 | tap | ExploreChipsTest |
| Lossy | tap | ExploreChipsTest |
| MP3 | tap | common word |
| AAC | tap | common word |

## ExploreUi.kt

Part of: Explore, Charts

| Control | How | Test |
|---|---|---|
| Starts with · / Any | tap | - |
| Codec · / Any | tap | - |
| Bit rate · / Any | tap | - |
| Bit depth · / Any | tap | - |
| Sample rate · / Any | tap | - |
| Filters · … / Filters | tap | ExploreEngineTest |
| More genres | tap | - |
| Custom audio specs (…) / Custom audio specs | tap | - |
| Letter … | tap | OddPhoneTest |
| Clear all | tap | - |
| Shuffle | tap | PhoneFit |
| “…” needs a connection to play | tap | common word |
| Clear search | tap | album-missing-android |
| no words: openSpecs | tap | - |
| All | tap | common word |

## Focus.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: SearchPill | tap | - |

## FoldPageUi.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| pause / play | tap | common word |

## ForYouUi.kt

Part of: Home

| Control | How | Test |
|---|---|---|
| Music | tap | common word |
| Voice Memos | tap | - |
| Settings | tap | common word |
| Shuffle Songs | tap | - |
| Now Playing | tap | CoverTripTest |
| no words: MixCard | tap | - |
| no words: PickRow (2 places) | tap | - |
| no words: QuickPicksFeature | tap | - |

## FullPageUi.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| Pause / Play | tap | common word |
| pause / play (2 places) | tap | common word |
| On (2 places) | tap | common word |
| no words: PageChip | tap | - |

## Gestures.kt

Part of: Swipes

| Control | How | Test |
|---|---|---|
| no words: settle (2 places) | press or drag | - |

## HeadphoneTestUi.kt

Part of: Audio test

| Control | How | Test |
|---|---|---|
| Frequency, 1 Hz to 44 kHz | drag | - |
| −1 Hz | tap | - |
| +1 Hz | tap | - |
| ½× lower | tap | - |
| 2× higher | tap | - |
| Test level | drag | - |
| no words: TestSlider (2 places) | press or drag | - |
| no words: Test | tap | - |
| no words: Line (3 places) | tap | - |
| no words: Line (3 places) | press or drag | - |
| Stop | tap | MediaKeysTest |

## HoldBar.kt

Part of: Player at the top

| Control | How | Test |
|---|---|---|
| no words: calculatePosition | press or drag | - |
| Playing | press or drag | CoverTripTest |
| no words: calculatePosition | tap | - |
| no words: ChipHoldPanel | press or drag | - |
| Song menu | press or drag | dock-android |
| no words: ChipHoldPanel | tap | - |

## HomeAllUi.kt

Part of: See all of a row

| Control | How | Test |
|---|---|---|
| Shuffle | tap | PhoneFit |
| no words: HomeAllScreen (2 places) | tap | - |

## HomeRadio.kt

Part of: The carousel

| Control | How | Test |
|---|---|---|
| no words: RadioAct | tap | - |
| Show less / Show all … | tap | ListStepsTest |
| no words: HomeRadioList | tap | - |

## HomeTopUi.kt

Part of: Home

| Control | How | Test |
|---|---|---|
| Show more | tap | ListStepsTest |
| Show less / Show all … | tap | ListStepsTest |
| New picks | tap | home-cover-android |
| no words: index | tap | - |
| no words: ShortSong | tap, hold | - |
| no words: Stepped | tap | - |
| no words: PickTile | tap | - |

## ImportUi.kt

Part of: Follow the import

| Control | How | Test |
|---|---|---|
| Choose a file | tap | - |
| Open the playlist | tap | - |
| Try again | tap | LinkImportTest |
| Replace playlists with the same name | tap | - |
| no words: JobRow | tap | - |
| Hide older imports / Show older imports | tap | - |

## Infinity.kt

Part of: The carousel

| Control | How | Test |
|---|---|---|
| no words: spin (2 places) | press or drag | - |
| Playlist / Station | tap | PhoneFitTest |
| no words: coverTaps | tap, hold | - |
| no words: DialChip | tap | - |

## InfoPanel.kt

Part of: Visualisers, Song info

| Control | How | Test |
|---|---|---|
| no words: TrackInfoPanel | tap | - |
| Full screen (3 places) | tap | viz-android |
| no words: TrackInfoPanel | press or drag | - |
| no words: VizPage (2 places) | tap | - |
| no words: VizPage | press or drag | - |
| Close | tap | common word |
| no words: FullGraph | press or drag | - |
| On / Off (2 places) | tap | common word |
| no words: FullGraph | tap | - |
| Seek / of (2 places) | press or drag | OddPhoneTest |
| …, ${if (kbps > 0) / else | tap | CarListsTest |

## InviteUi.kt

Part of: Share inside the server, Invites

| Control | How | Test |
|---|---|---|
| Join | tap | InviteTapTest |
| Not now | tap | invites-android |
| Invite | tap | InviteTapTest |
| no words: InviteSheet | press or drag | - |
| Invite to … | press or drag | invites-android |
| no words: InviteSheet | tap | - |
| Share a link instead | tap | - |
| no words: PlaylistShareSheet | press or drag | - |
| Share … | press or drag | LikedOfflineDefaultTest |
| Make public, on / Make public, off | tap | share-android |
| Shared with …, tap to stop / Share with … | tap | pl-android |
| no words: PlaylistShareSheet | tap | - |

## IpodPicker.kt

Part of: iPod sync, Retro

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Sync mode | tap | - |
| Modern theme | tap | - |
| Done | tap | common word |
| no words: PickerScreen | press or drag | - |
| no words: ModeCard | tap | - |
| no words: DeviceCard | tap | - |
| no words: Chip | tap | - |
| no words: Swatch | tap | - |
| no words: IpodCarousel | tap | - |
| Previous / Next | tap | common word |

## JamUi.kt

Part of: Jam

| Control | How | Test |
|---|---|---|
| jam | tap | common word |
| Leave the Jam | tap | DangerInkTest |
| Starting… / Start a Jam | tap | sweep-jam-android |
| Looking… / Look again | tap | DownloadLogViewTest |
| Join | tap | jam-line-android |

## JellyfinSetup.kt

Part of: More sources on the phone

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Connecting… / Connect | tap | PhoneFitTest |
| Use my account (${p.accountUserName.ifBlank { | tap | - |
| Disconnect | tap | - |
| Jellyfin | press or drag | OddPhoneTest |

## Kit.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| On (2 places) | tap | common word |
| no words: MainButton | tap | - |
| no words: SmallButton | tap | - |
| Selected | tap | - |
| no words: SongRow | tap | - |
| More for … | tap | HeldSongTest |
| no words: CloseX | tap | - |
| no words: Sheet (2 places) | press or drag | - |
| Drag to close | tap | PhoneFit |
| no words: Sheet | tap | - |
| 1 star / … stars / Selected | tap | RatingStoreTest |
| no words: SheetBar | tap | - |
| no words: SheetMore | tap | - |
| no words: SheetTileRow | tap | - |

## LibraryCovers.kt

Part of: Library page

| Control | How | Test |
|---|---|---|
| Liked songs | tap | BrowseTreeTest |
| no words: LeadCard | tap | - |
| no words: LeadButton | tap | - |
| no words: PlaylistPress | tap | - |

## LidarrSetup.kt

Part of: Fetch missing music

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Connecting… / Connect | tap | PhoneFitTest |
| Connecting… / Connect Soulseek | tap | - |
| Connecting… / Connect File Mover | tap | - |
| On / Off | tap | common word |
| Move up | tap | SongMenuGroupsTest |
| Move down | tap | SongMenuRowsTest |
| Checking… / Turn Jamendo off / Save Jamendo | tap | - |
| Lidarr | press or drag | DownloadLogViewTest |

## LinkImportUi.kt

Part of: Paste a link

| Control | How | Test |
|---|---|---|
| Paste | tap | PressedTwiceTest |
| Import | tap | LinkImportTest |

## LiveRadioUi.kt

Part of: Live radio

| Control | How | Test |
|---|---|---|
| Remove the song from liked songs / Add the song to liked songs | tap | - |
| Remove from your stations / Add to your stations | tap | - |
| On air now / Stopped | tap | OfflineRecheckTest |
| no words: StationStar | tap | - |
| Like | tap | LikedOfflineDefaultTest |

## LivingSleeve.kt

Part of: Play, pause, next, previous, Seek, Playback speed, Full player, Lyrics, Visualisers, One or two columns, Live radio

| Control | How | Test |
|---|---|---|
| Close Now Playing | tap | PhoneFitTest |
| One column / Side by side | tap | info-copy-android |
| Settings | tap | common word |
| Retro | tap | PhoneFitTest |
| Music’s back · / Ad break · | tap | - |
| Ad break | tap | PhoneFitTest |
| More options | tap | OddPhoneTest |
| Reset | tap | DjCoordinatorTest |
| Use it | tap | - |
| Lyrics early | tap | lyrics-timing-android |
| Lyrics late | tap | LyricsHeldButtonTest |
| Close | tap | common word |
| Devices | tap | PhoneFitTest |
| Paused | tap | StationsTest |
| no words: LivingSleeveBody | tap | - |
| Back to the cover (2 places) | tap | info-copy-android |
| no words: GlassButton | tap | - |
| no words: SleeveTopBar | tap | - |
| no words: SleeveTitle | tap | - |
| Remove from liked songs / Add to liked songs | tap | WordsTest |
| Back 10 seconds / Forward 10 seconds | tap | - |
| no words: SleeveToggle | tap | - |
| On / Off | tap | common word |
| On / Off | tap, hold | common word |
| no words: SleevePillButton | tap | - |
| Go back there | tap | - |
| no words: seek | press or drag | - |
| Pause / Play | tap | common word |
| Back to the start of the song | tap | PhoneFitTest |
| no words: SleeveSeekLine | press or drag | - |
| no words: SleeveOutline | tap | - |
| no words: SleeveTab | tap | - |
| Play from this line | tap | - |
| no words: LyricsSyncButton | tap | - |
| no words: RemotePlayHere | tap | - |
| no words: SleeveUpNextPeek (2 places) | tap | - |

## LoginUi.kt

Part of: Sign in

| Control | How | Test |
|---|---|---|
| Sign in with a NAS | tap | SignInEmptyBoxesTest |
| Music on this phone | tap | moves-android |
| Its address / Or type its address | type | - |
| Address (2 places) | type | JellyfinDiscoveryTest |
| Username (2 places) | type | real-phone |
| Password (2 places) | type | AccountTwoDevicesTest |
| Shared folder | type | - |
| Folder inside it, if there is one | type | - |
| Back | tap | common word |
| no words: siPress | tap | - |

## MakeVersionUi.kt

Part of: Versions of a song

| Control | How | Test |
|---|---|---|
| Pause / Play | tap | common word |
| no words: keep (2 places) | tap | - |

## MiniDock.kt

Part of: Mini player

| Control | How | Test |
|---|---|---|
| no words: DockCoverFace | press or drag | - |
| no words: DockCoverFace | tap, hold | - |
| no words: NowChip | press or drag | - |
| no words: NowChip | tap, hold | - |

## Modern.kt

Part of: Library page

| Control | How | Test |
|---|---|---|
| Liked songs | tap | BrowseTreeTest |
| Recent | tap | AutoplaySourceTest |
| Mixes | tap | WordsTest |
| Offline | tap | LikedOfflineDefaultTest |
| Offline music | tap | DownloadsViewTest |
| New songs | tap | - |
| Import music | tap | AccountMenuTest |
| All … / New playlist | tap | OddPhoneTest |
| DAB radio | tap | WordsTest |
| Stations from your music | tap | LibMoreTest |
| Jams | tap | LibMoreTest |
| Devices | tap | PhoneFitTest |
| Audio test | tap | AccountMenuTest |
| Retro | tap | PhoneFitTest |
| Artists | tap | ThemePagesTest |
| Albums | tap | AutoplaySourceTest |
| Songs | tap | common word |
| Genres | tap | JellyfinListingTest |
| Jellyfin | tap | OddPhoneTest |
| Plex | tap | CarLabelTest |
| NAS | tap | common word |
| Voice memos | tap | - |
| no words: IconAction | tap, hold | - |
| no words: LibraryHome | tap | - |
| no words: LibTiles | tap | - |

## MotionPicks.kt

Part of: Look and feel

| Control | How | Test |
|---|---|---|
| no words: recordTaps | press or drag | - |
| no words: PageOver | press or drag | - |

## NasSetup.kt

Part of: More sources on the phone

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Connecting… / Connect | tap | PhoneFitTest |
| NAS | press or drag | common word |

## NowPlayingUi.kt

Part of: Play, pause, next, previous, Shuffle, Sleep timer, Mini player

| Control | How | Test |
|---|---|---|
| Pause / Play (3 places) | tap | common word |
| Next (3 places) | tap | common word |
| Shuffle all | tap | BrowseTreeTest |
| Close | tap | common word |
| Up next | tap | NowPlayingFitTest |
| Shuffle | tap | NowPlayingSlotsTest |
| Previous | tap | common word |
| Remove from liked songs / Add to liked songs | tap | WordsTest |
| Equaliser | tap | WordsTest |
| Sleep timer | tap | OddPhoneTest |
| More | tap | common word |
| Add … minutes | tap | common word |
| End of this song | tap | DangerInkTest |
| End of this album | tap | - |
| … minutes | tap | common word |
| Off | tap | common word |
| Even out volume (on) / Even out volume | tap | LevelDefaultTest |
| No fade between songs / Fade … s between songs | tap | AlbumGroupTest |
| (normal) | tap | - |
| Open Now Playing | tap | CoverTripTest |
| no words: MiniPlayer | press or drag | - |
| NOW PLAYING / PAUSED | tap | DevicesOrderTest |
| no words: NowPlayingScreen | press or drag | - |
| no words: letGo | press or drag | - |
| no words: shapeNow | press or drag | - |
| Open Now Playing | tap, hold | CoverTripTest |

## OfflineUi.kt

Part of: Offline music

| Control | How | Test |
|---|---|---|
| Pause downloads | tap | - |
| Wi-Fi only | tap | - |
| Download quality | tap | offline-android |
| Keep liked songs offline | tap | - |
| Liked songs limit | tap | - |
| Download now on mobile data (2 places) | tap | - |
| Try the failed ones again | tap | - |
| Remove (2 places) | tap | common word |
| Keep it (4 places) | tap | DangerInkTest |
| Remove all downloads (2 places) | tap | - |
| Remove all (2 places) | tap | - |
| Keep them (2 places) | tap | - |
| Play (2 places) | tap | common word |
| Shuffle (2 places) | tap | PhoneFit |
| Remove download | tap | - |
| Download liked songs automatically | tap | - |
| Try again | tap | WordsTest |
| Remove / Stop and remove | tap | - |
| Stop and remove / Remove | tap | - |
| no words: shelfRow (2 places) | tap | - |
| no words: KeepNewSongsSwitch | tap | - |
| no words: QualityPanel | tap | - |

## PermissionUi.kt

Part of: Sign in

| Control | How | Test |
|---|---|---|
| Continue | tap | CarListsTest |
| Not now | tap | invites-android |
| Open app settings | tap | - |
| Allow access | tap | - |

## PlayerUi.kt

Part of: Up next, Home, See all of a row, Made for you, Less like this, never pick, Rate a song, Liked songs, Recently played

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Play next (3 places) | tap | QueueEditTest |
| Add to queue (2 places) | tap | SheetMoreInSightTest |
| Remove from liked songs / Add to liked songs (3 places) | tap | WordsTest |
| Add to playlist (3 places) | tap | WordsTest |
| Go to artist | tap | SheetMoreInSightTest |
| Go to album | tap | SheetMoreInSightTest |
| Start a radio from this | tap | SongMenuRowsTest |
| Song info | tap | InfoTaggedCopyTest |
| Share (5 places) | tap | LikedOfflineDefaultTest |
| Save offline | tap | OfflineKeepTest |
| Remove from offline / Save again / Stop saving | tap | SongMenuRowsTest |
| Not for me | tap | SongMenuGroupsTest |
| Less like this | tap | - |
| Never pick this song | tap | - |
| More (2 places) | tap | common word |
| Liked / Like | tap | LikedOfflineDefaultTest |
| Rate (2 places) | tap | PhoneFit |
| The DJ and this song | tap | SongMenuRowsTest |
| ✦ Hi-Res version (2 places) | tap | SongMenuRowsTest |
| Make a version | tap | VersionSoundTest |
| Fix the match | tap | SongMenuGroupsTest |
| Get Hi-Res (2 places) | tap | - |
| Cancel (5 places) | tap | common word |
| New playlist (2 places) | tap | OddPhoneTest |
| Save / Create | tap | JellyfinListingTest |
| Can't reach FLACie. Still trying… | tap | WebReachTest |
| Sign in again | tap | - |
| Shuffle all | tap | BrowseTreeTest |
| Shuffle on / Shuffle off | tap | CarReadyTest |
| Liked songs (3 places) | tap | BrowseTreeTest |
| Recent (2 places) | tap | AutoplaySourceTest |
| Offline music (2 places) | tap | DownloadsViewTest |
| Recently added (2 places) | tap | AutoplaySourceTest |
| Play all (3 places) | tap | BrowseTreeTest |
| Playlists | tap | AccountTripsTest |
| Artists (3 places) | tap | ThemePagesTest |
| Albums (3 places) | tap | AutoplaySourceTest |
| Songs (2 places) | tap | common word |
| Genres (2 places) | tap | JellyfinListingTest |
| Voice memos | tap | - |
| Jellyfin | tap | OddPhoneTest |
| Plex | tap | CarLabelTest |
| NAS only | tap | - |
| search (2 places) | tap | common word |
| Offline only | tap | - |
| Play (9 places) | tap | common word |
| Shuffle (2 places) | tap | PhoneFit |
| Filters · … / Filters | tap | HeartsMirrorTest |
| Select songs (2 places) | tap | SongMenuRowsTest |
| Select (2 places) | tap | ExploreEngineTest |
| Download all … | tap | album-missing-android |
| Select none / Select all (2 places) | tap | PickSetTest |
| Import a playlist | tap | - |
| Paste a link | tap | - |
| Open (2 places) | tap | common word |
| Delete playlist (3 places) | tap | DangerInkTest |
| Delete (3 places) | tap | CoverStoreTest |
| Keep it (4 places) | tap | DangerInkTest |
| Try again | tap | WordsTest |
| Remove from playlist (2 places) | tap | DangerInkTest |
| Clear all (4 places) | tap | - |
| Keep them (3 places) | tap | - |
| Downloads and storage (3 places) | tap | - |
| Try again / Download | tap | WordsTest |
| Added to my playlists / Adding… / Add to my playlists | tap | DownloadLogViewTest |
| Keep it on this phone (new songs too) | tap | - |
| Stop following it (keep what's saved) | tap | - |
| Save these songs once | tap | untested-android |
| Remove them from this phone | tap | - |
| Remove from my Library | tap | share-android |
| Remove | tap | common word |
| Rename (2 places) | tap | AccountTripsTest |
| Remove duplicates (2 places) | tap | - |
| Keep on this phone | tap | - |
| Import (2 places) | tap | WordsTest |
| Show all / Show even more | tap | ListStepsTest |
| See all songs (2 places) | tap | show-more-android |
| Show fewer songs | tap | show-more-android |
| Find on YouTube | tap | - |
| Look everywhere for “…” by … / Look everywhere for “…” | tap | - |
| Clear | tap | PhoneFit |
| Move to top (2 places) | tap | SongMenuRowsTest |
| Move up (2 places) | tap | SongMenuGroupsTest |
| Move down (2 places) | tap | SongMenuRowsTest |
| Remove from the queue | tap | SongMenuRowsTest |
| Sign out | tap | DangerInkTest |
| Overview | tap | DownloadsViewTest |
| Explore | tap | DjPagesTest |
| Find a different match | tap | - |
| Choose a cover | tap | - |
| View on MusicBrainz | tap | - |
| Use the original cover | tap | - |
| Forget this match | tap | - |
| The Cover Art Archive / The Cover Art Archive has no pictures for this release. | tap | - |
| MusicBrainz | tap | MusicBrainzTest |
| MusicBrainz knows nothing like this song. | tap | - |
| Clear the rating | tap | - |
| Done | tap | common word |
| Got it | tap | DownloadLogViewTest |
| no words: TrackRow | tap | - |
| no words: save | press or drag | - |
| Rename playlist / New playlist | press or drag | OddPhoneTest |
| no words: keepLocal (3 places) | tap | - |
| DAB radio | tap | WordsTest |
| no words: HomeSearchField | press or drag | - |
| no words: all | tap | - |
| no words: DropRow | tap | - |
| no words: AlbumCard (2 places) | tap | - |
| no words: TrackCard | tap | - |
| Clear search | tap | album-missing-android |
| Create (2 places) | tap | JellyfinListingTest |
| no words: PlaylistCard | tap, hold | - |
| no words: DetailFullPage | tap | - |
| no words: DetailHeader | tap | - |
| no words: PlaylistHeader | tap | - |
| no words: playSong | tap | - |
| no words: webId | tap | - |
| no words: ArtistResults | tap | - |
| no words: SearchCover | tap | - |
| Top result: playlist …, … ${if (songs == 1) / else | tap | CarListsTest |
| no words: BestResultCard (2 places) | tap | - |
| Top result: … by … | tap | link-search-android |
| Play … | tap | common word |
| no words: ShowMoreRow | tap | - |
| no words: QueueScreen (2 places) | tap | - |
| Account: … / Account / Menu open | tap | PhoneFitTest |
| no words: AccountMenu | tap | - |
| Account | tap | PhoneFitTest |
| Player as a chip at the top, ${if (coverOnly) / else | tap | CarListsTest |
| Private session, ${if (priv) / else | tap | CarListsTest |
| Clear recent searches | tap | - |
| Use this cover: … | tap | - |
| no words: MoodTile | tap | - |
| no words: step | press or drag | - |

## PlaylistLookUi.kt

Part of: Playlists

| Control | How | Test |
|---|---|---|
| no words: b | tap | - |

## PlaylistRecsUi.kt

Part of: Playlist suggestions

| Control | How | Test |
|---|---|---|
| Refresh | tap | CoverShowFirstTest |
| no words: mine | tap | - |

## PlexSetup.kt

Part of: More sources on the phone

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Connecting… / Connect | tap | PhoneFitTest |
| Plex | press or drag | CarLabelTest |

## PopLook.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: PopSegmented | tap | - |

## PressWhileClosing.kt

Part of: Mini player

| Control | How | Test |
|---|---|---|
| no words: PressWhileClosing | press or drag | - |

## RadioTuner.kt

Part of: Live radio

| Control | How | Test |
|---|---|---|
| Try again | tap | WordsTest |
| Play / Pause / Stop | tap | MediaKeysTest |
| no words: tune | tap | - |

## RadioUi.kt

Part of: Live radio

| Control | How | Test |
|---|---|---|
| See all … | tap | PhoneFitTest |
| Finding… / Near me | tap | RadioTuneTest |
| Try again | tap | RadioTuneTest |
| All | tap | common word |
| Show more stations | tap | - |
| Playing / Play | tap | LiveRadioTest |
| … Radio | tap | common word |
| no words: head | tap | - |
| no words: PopularStationCard | tap | - |
| no words: LiveStationRow | tap | - |

## RadioUpNext.kt

Part of: Live radio

| Control | How | Test |
|---|---|---|
| Play the song | tap | radio-android |
| Keep the radio | tap | radio-android |
| no words: RadioSongRow | tap | - |

## RecogniseUi.kt

Part of: What's this song?

| Control | How | Test |
|---|---|---|
| Microphone | tap | CarDjMicTest |
| Hum it | tap | - |
| Stop | tap | RecogniseTest |
| Try again / Hum | tap | WordsTest |
| Stop listening | tap | recognise-android |
| In the background | tap | recognise-android |
| Try again | tap | WordsTest |
| Listen | tap | RecogniseTest |
| Heard at … | tap | - |
| Carry on from … | tap | devices-android |
| Hum again | tap | - |
| Play the top one | tap | - |
| Search for it | tap | - |
| Listen again (2 places) | tap | CoverReliabilityTest |
| no words: CoverGround (2 places) | press or drag | - |
| no words: OtherVersions | tap | - |
| no words: Guesses | tap | - |

## RemoteUi.kt

Part of: Remote control

| Control | How | Test |
|---|---|---|
| Open Devices | tap | - |
| Open Now Playing on … | tap | - |

## Says.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: SaysChip | tap | - |

## SettingsUi.kt

Part of: Autoplay, Fade between songs, Even out volume, Volume limit, Player at the top, Streaming from the server, Look and feel, Library kept up to date

| Control | How | Test |
|---|---|---|
| On | switch | common word |
| Autoplay | tap | SimpleViewTest |
| Fetch ahead | tap | - |
| Songs in other apps | tap | recognise-android |
| Fetch songs for you | tap | - |
| Download on this phone when FLACie Web can't | tap | - |
| Offline music | tap | DownloadsViewTest |
| Download liked songs automatically | tap | - |
| Download quality | tap | offline-android |
| Streaming quality | tap | SettingsFindTest |
| Lyrics in the car | tap | - |
| Equaliser | tap | WordsTest |
| Fade between songs | tap | SettingsFindTest |
| Even out volume | tap | LevelDefaultTest |
| Volume limit | tap | - |
| Sleep timer | tap | SettingsFindTest |
| DJ | tap | common word |
| How chatty | tap | - |
| Style | tap | DjRulesTest |
| Talk after skips | tap | DjRulesTest |
| First song | tap | DjCoordinatorTest |
| Everywhere | tap | LyricsTimingTest |
| Only in the car | tap | pages-android |
| Only on web | tap | - |
| Phone | tap | common word |
| Android Auto | tap | BrowseTreeTest |
| Web | tap | common word |
| Windows | tap | CoverReliabilityTest |
| DJ volume | tap | LevelBarTest |
| Music under the DJ | tap | DjCaptionsTest |
| Cue sound | tap | DjCaptionsTest |
| Talk before the song | tap | DjTimingTest |
| Captions | tap | DjCaptionsTest |
| Device voice | tap | DjCoordinatorTest |
| Jellyfin | tap | OddPhoneTest |
| Plex | tap | CarLabelTest |
| NAS | tap | common word |
| Reload library | tap | JellyfinSyncTest |
| Sharing playlists | tap | - |
| Choose file | tap | pages-android |
| Download log (2 places) | tap | phone |
| Audio test | tap | AccountMenuTest |
| Alexa | tap | SearchHelloTest |
| iPod sync | tap | TrademarkLabelsTest |
| … (since …) | tap | common word |
| Now Playing view | tap | - |
| Accent colour | tap | - |
| … (on) | tap | common word |
| Cover colours in the player | tap | - |
| Compact lists | tap | - |
| Format and source badges | tap | - |
| Ask the DJ how | tap | DjClearTest |
| Player at the top | tap | MiniDockTest |
| Animations | tap | MotionFollowsSystemTest |
| Reset look and feel | tap | - |
| Mode | tap | PermissionPlanTest |
| Modern | tap | AccountMenuTest |
| Classic (skins and wheel) | tap | - |
| Sync mode (edit a connected iPod) | tap | - |
| Retro (classic players, the desk and listening scenes) | tap | - |
| Retro | tap | PhoneFitTest |
| Player appearance | tap | - |
| Theme | tap | ThemePagesTest |
| Last … downloads | tap | CarListsTest |
| from ${com.ipodemu.library.OpenSourceNames.of(src).let { if (src == / else if (src == / else it }} | tap | - |
| Download services | tap | - |
| Web dashboard | tap | - |
| Import music | tap | AccountMenuTest |
| Keep free space | tap | - |
| Daily charts | tap | - |
| Charts to follow | tap | - |
| New songs per chart | tap | - |
| Get today's chart songs | tap | - |
| Music storage | tap | - |
| Cache | tap | CoverLookupPickTest |
| Clear cache | tap | smoke-android |
| Swipe to go back | tap | - |
| Swipe a song right | tap | - |
| Swipe a song left | tap | - |
| Face buttons | tap | - |
| Music on this phone | tap | moves-android |
| Notifications | tap | PermissionPlanTest |
| Account details (2 places) | tap | - |
| Sync your profile | tap | - |
| Sign in | tap | OddPhoneTest |
| Server admin | tap | AccountMenuTest |
| Licences | tap | LegalDocsTest |
| Privacy | tap | LegalDocsTest |
| Alexa settings on FLACie Web | tap | - |
| no words: SettingRow | tap | - |
| no words: DjLevelRow (2 places) | press or drag | - |
| no words: SettingsIndexRow | tap | - |

## SharedPageUi.kt

Part of: Share as a link

| Control | How | Test |
|---|---|---|
| Saved to my playlists / Save to my playlists | tap | - |

## ShelfUi.kt

Part of: Home

| Control | How | Test |
|---|---|---|
| See all | tap | PhoneFitTest |
| Pause / Play | tap | common word |

## SignalUi.kt

Part of: Signal path

| Control | How | Test |
|---|---|---|
| What this means | tap | - |

## SimpleNp.kt

Part of: Full player

| Control | How | Test |
|---|---|---|
| Close Now Playing | tap | PhoneFitTest |
| Remove from liked songs / Add to liked songs | tap | WordsTest |
| Music’s back / Ad break / · Back to the radio | tap | PhoneFitTest |
| Ad break · Play a song | tap | - |
| More options | tap | OddPhoneTest |
| Show all … songs still to come | tap | SimpleNpTest |
| Lyrics | tap | SimpleNpTest |
| Lyrics timing | tap | dj-helper-android |
| Graphs | tap | SimpleNpTest |
| Sound | tap | SimpleNpTest |
| Play it | tap | SimpleNpTest |
| More | tap | common word |
| Autoplay on / Autoplay off | tap | - |
| Save the queue as a playlist | tap | SimpleViewTest |
| Save these songs offline | tap | - |
| Volume | tap | LevelDefaultTest |
| This song | tap | SimpleNpTest |
| … view | tap | common word |
| Pause / Play | press or drag | common word |
| no words: SimpleFace | tap | - |
| no words: SquareButton | tap | - |
| no words: SimpleTiles | tap | - |

## SleepTimerUi.kt

Part of: Sleep timer

| Control | How | Test |
|---|---|---|
| no words: SleepChip | tap | - |

## Snack.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: SnackHost (2 places) | tap | - |

## StationsUi.kt

Part of: Stations from your music

| Control | How | Test |
|---|---|---|
| station | tap | StationsTest |
| Join everyone / Go private | tap | stations-android |
| … in … s | tap | common word |
| no words: StationTile | tap | - |
| Join privately, ${if (privately) / else | tap | StationsTest |
| no words: StationAskCard | tap | - |

## SureTap.kt

Part of: many pages (a shared piece)

| Control | How | Test |
|---|---|---|
| no words: sureTap | tap | - |
| no words: onScreen | press or drag | - |

## SyncModeUi.kt

Part of: iPod sync

| Control | How | Test |
|---|---|---|
| Exit | tap | KeptTableTest |
| Looking… / iPod plugged into this device (USB) | tap | DownloadLogViewTest |
| Or an iPod folder on this device | type | - |
| Open (2 places) | tap | common word |
| PC address (host:port) | type | - |
| Looking… / Find iPods on that PC | tap | DownloadLogViewTest |
| Or the iPod's drive on that PC | type | - |
| Songs (…) | tap | info-copy-android |
| Playlists (…}) | tap | - |
| Health | tap | - |
| Backups | tap | - |
| Discard | tap | - |
| Review | tap | - |
| Songs and playlists | tap | - |
| Space | tap | Beta57RegressionTest |
| Signatures | tap | - |
| Databases | tap | - |
| Artwork | tap | - |
| Writing | tap | - |
| Create | tap | JellyfinListingTest |
| Playlist name | type | - |
| Add songs | tap | - |
| Delete | tap | CoverStoreTest |
| Done (2 places) | tap | common word |
| Title | type | PhoneSizesTest |
| Artist | type | AheadTest |
| Album | type | AheadTest |
| Cancel (2 places) | tap | common word |
| Stage change | tap | - |
| Back to editing | tap | - |
| Writing… / Write to iPod | tap | - |
| Write | tap | PhoneFitTest |
| … star${if (i == 1) / else | tap | CarListsTest |
| Move up | tap | SongMenuGroupsTest |
| Move down | tap | SongMenuRowsTest |
| Review changes | press or drag | - |
| no words: DialogFrame (2 places) | press or drag | - |

## SyncSetup.kt

Part of: iPod sync

| Control | How | Test |
|---|---|---|
| Back | tap | common word |
| Find iPods | tap | - |
| Sync | press or drag | AccountTripsTest |
| no words: SyncSetupScreen | press or drag | - |

## TogetherUi.kt

Part of: Together

| Control | How | Test |
|---|---|---|
| Join | tap | InviteTapTest |
| Start a Jam | tap | phone-bits-android |
| Live stations | tap | WordsTest |
| no words: TogetherScreen | tap | - |
| no words: TogetherTile (2 places) | tap | - |

## UpNextDrawer.kt

Part of: Up next

| Control | How | Test |
|---|---|---|
| Move to top | tap | SongMenuRowsTest |
| Move up | tap | SongMenuGroupsTest |
| Move down | tap | SongMenuRowsTest |
| Remove from the queue | tap | SongMenuRowsTest |
| Autoplay | tap | SimpleViewTest |
| On air: / Switch to | tap | - |
| no words: DrawerRow (4 places) | tap | - |

## VizCover.kt

Part of: Visualisers

| Control | How | Test |
|---|---|---|
| Breathing cover | tap | VizCoverTest |

## VolumeDialUi.kt

Part of: Volume dial

| Control | How | Test |
|---|---|---|
| Volume dial | press or drag | - |
| no words: apply | press or drag | - |
| no words: DialEnd | tap | - |

## Widgets.kt

Part of: Seek

| Control | How | Test |
|---|---|---|
| no words: combinedClickableNoRipple | tap, hold | - |
| no words: IpodRow | tap, hold | - |
| no words: SeekBar | press or drag | - |
| no words: closeAnimated (2 places) | press or drag | - |

## WidgetSetupActivity.kt

Part of: Home screen widget

| Control | How | Test |
|---|---|---|
| Done | tap | common word |
| Cover | switch | CoverTripTest |
| Song and artist | switch | - |
| Play controls | switch | - |
| What's this song? button | switch | - |
| Up next | switch | PhoneFitTest |
| Ask the DJ button | switch | - |
| Corner roundness | drag | - |
| Background opacity | drag | - |
| no words: SwitchRow | tap | - |
| no words: at (2 places) | press or drag | - |

# Gestures and keys in the web's scripts

80 places. "What" is the note the code has above it, cut short.

## flacie-pip.js

| How | What |
|---|---|
| double click | the speaker steps through levels, its number on it; a double click is full, the wheel goes 5 at a time |
| wheel | the speaker steps through levels, its number on it; a double click is full, the wheel goes 5 at a time |
| tap | the speaker steps through levels, its number on it; a double click is full, the wheel goes 5 at a time |

## flacie.js

| How | What |
|---|---|
| tap | the cover is Play (4e9): its button covers it all, but gets smaller for a moment as it is pressed, so a quick  |
| tap | Live views for the Info tab: spectrum, bars, spectrogram, loudness, stereo. Playback itself goes straight from |
| tap | a tile pressed, or the way back to the wall: where it is now is where the other grows out of (before the page  |
| the browser's Back | Back onto a "#now-playing" entry (after following a link out of the full-screen player) brings the player back |
| keys (Escape) | (an open pop-up closes first: watchOutside) |
| keys | keyboard shortcuts for the player: Space play/pause, Left/Right seek 5 s, N next, P previous. Ignored while ty |
| press or drag | / jumps to the search box; ? lists the shortcuts (a small dialog, Escape or a click outside closes it). Not wh |
| keys (Escape, /, ?) | / jumps to the search box; ? lists the shortcuts (a small dialog, Escape or a click outside closes it). Not wh |
| press or drag | one menu at a time (4n7): a press outside an open menu closes it, and so does opening another with the keyboar |
| tap | one menu at a time (4n7): a press outside an open menu closes it, and so does opening another with the keyboar |
| keys (Escape) | one menu at a time (4n7): a press outside an open menu closes it, and so does opening another with the keyboar |
| press or drag | a focus mark is for the keyboard (4n6): a menu opened with the mouse or a finger puts the focus in it too, and |
| keys (Escape) | a focus mark is for the keyboard (4n6): a menu opened with the mouse or a finger puts the focus in it too, and |
| keys (Escape) | the page's More card closes itself on Escape while the focus is in it; after a choice in it the focus comes ba |
| keys | any pop-up or dialog with a "tap outside to close" layer (button.scrim, .modal-scrim: the account menu, More,  |
| press or drag | the Invite list (jams, live stations) has no layer behind it: a tap outside or Escape presses its own button a |
| tap | The browser asks for it by itself (another tab was opened while music plays): never closes one that is open (4 |
| tap | Every Play button wears what the player really does, in the same frame; the server's own icon takes over when  |
| tap | before Blazor, which listens on the document: what is done here does not go there as well |
| press or drag | The press itself (4i2, 24 Dec), on any song in a list too: the server starts reading the song while the finger |
| press or drag | the player opens the song once its start is here (half a second at most): asked for before that, it would go a |
| press or drag | over a graph a swipe goes to the next graph, not the next page, also when it starts on the seek line under it: |
| press or drag | - |
| the browser's Back | the player slides away first, then the page changes ; at most 450 ms, then the page changes anyway |
| keys | the keys the device uses are the device's alone: a focused button must not also click on Enter or Space, and t |
| press or drag | the coast of a flick: slows down exponentially (350 ms), at most 40 rows in all, ends at a hair above standsti |
| keys | letters typed before the page went live (carried over from the server-drawn box, see textBoxCarry) or while th |
| press or drag | the screen's own points per screen pixel (the fit's zoom and the screen's scale), and the way the device lies  |
| tap | the screen's own points per screen pixel (the fit's zoom and the screen's scale), and the way the device lies  |
| press or drag | after the click that opened it has finished, or it would close at once |
| keys | after the click that opened it has finished, or it would close at once |
| press or drag | The Edit playlist page's rows, moved by their ≡ handle (as the phone's EditPlaylistScreen). Dragging only shif |
| keys (ArrowUp) | - |
| tap | a link into Retro: fetch first, then let Blazor move (in place) |
| tap | The cover's double tap (3c1): the -10 s / +10 s tag shows at once, drawn here in the browser; the skip itself  |
| press or drag | Press and hold Now Playing's cover: the song runs at 2x (the pitch kept) until the finger or mouse lets go, th |
| tap | a finger that slides away (a swipe) is not a hold |
| right click or hold | a long press on a phone opens the browser's picture menu: not on the cover |
| press or drag | every volume slider: a press puts the level where it is pressed, then a drag moves it by the drag times the ga |
| wheel | (the same one twice counts once) |
| press or drag | a small press of the knob for each click (an animation of its own: no forced layout on every notch) |
| wheel | - |
| keys (Home, End) | - |
| press or drag | Home's half circles on a phone-width browser (4 Dec, as the phone app): a sideways swipe on one side turns it  |
| press or drag | a mouse resting on a cover makes it the big one (the ring holds still under the pointer; it turns that cover t |
| tap | a drag is not a click: the cover under the pointer at its end is not picked |
| keys (ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Enter, Space) | a drag is not a click: the cover under the pointer at its end is not picked |
| press or drag | A menu opens as the mouse goes down, not when it comes up again (3e8, 22 Dec): a press lasts about a tenth of  |
| tap | the click of the same press is that one: it would close it again |
| tap | Escape pressed before the menu is there (it is still on its way from the server): it is closed as it comes, in |
| keys | Escape pressed before the menu is there (it is still on its way from the server): it is closed as it comes, in |
| tap | ...and so does the question box: it lay over the menu that the button opened (23 Dec, 3z5) |
| tap | a narrow window (4y8): the half circle scrolled away stands at the top as a small row, as long as the songs of |
| tap | A page tapped while the signal is gone: the address changed and nothing else did, for up to half a minute, unt |
| press or drag | with less motion a line too long to stand is said in words, whole |
| keys (ArrowRight, ArrowLeft) | (it follows at a third of the way, then gives less and less: it stood dead at 60 px) |
| tap | a question over everything (4l9): the browser's own dialog; Escape or a press beside it is no |
| keys (Escape) | a question over everything (4l9): the browser's own dialog; Escape or a press beside it is no |

## headphones.js

| How | What |
|---|---|
| tap | the music carries on while the page is open; it pauses when a test starts |
| keys | the music carries on while the page is open; it pauses when a test starts |

## motion.js

| How | What |
|---|---|
| tap | ready: as tall as the copy (Home's lower shelves come a moment after its top), or after a while tall enough fo |
| tap | the tab pressed is lit at once |
| press or drag | (a song's row is known by its title and artist, not by all it holds: with its menu open it passed for a new ro |
| keys (Enter, Space) | (a song's row is known by its title and artist, not by all it holds: with its menu open it passed for a new ro |
| tap | (a song's row is known by its title and artist, not by all it holds: with its menu open it passed for a new ro |

## moves.js

| How | What |
|---|---|
| press or drag | a wide row or card moves a little, a small button more: the edge moves about the same few pixels (its laid out |
| tap | a tap let go before the give was drawn (a touchpad's tap is down and up in one moment) still gives: down first |
| tap | not while the page or a column is scrolling (3e4: covers sliding under a still mouse started a lean on every o |

## retro.js

| How | What |
|---|---|
| wheel | a knob or dial turned by the wheel (data-wheel) keeps the page from scrolling under it: Blazor's own wheel lis |
| keys | (the key is sent cancelable and already cancelled, which the page's own shortcuts (flacie.js: the arrows seek  |
| press or drag | (the key is sent cancelable and already cancelled, which the page's own shortcuts (flacie.js: the arrows seek  |
| tap | (the key is sent cancelable and already cancelled, which the page's own shortcuts (flacie.js: the arrows seek  |
| press or drag | (on each fader itself, there before the finger is: on the whole page every scroll by finger waited for this, 4 |

# Gestures on the phone

60 places. "What" is the note the code has near it, cut short.

## CarMode.kt

| How | In | What |
|---|---|---|
| swipe or drag up or down | CarScreen | swipe down closes (every Full screen page); sideways stays the skip |
| swipe or drag sideways | - | a swipe on the graph changes the graph, never the song |
| tap | CarSeek | tap the time to go back to the start of the song, as the web's (plan D9) |
| swipe or drag sideways | CarSeek | tap the time to go back to the start of the song, as the web's (plan D9) |

## Carousel.kt

| How | In | What |
|---|---|---|
| swipe or drag sideways | bring | a SIDEWAYS swipe turns the arc; up and down are the page's |

## DabDial.kt

| How | In | What |
|---|---|---|
| swipe or drag sideways | said | - |

## DeviceFrame.kt

| How | In | What |
|---|---|---|
| own gesture | DeviceFrame | - |

## DjHelperUi.kt

| How | In | What |
|---|---|---|
| own gesture | helpSpot | Marks a button the DJ helper can light , by the same name the web gives it. |

## EqUi.kt

| How | In | What |
|---|---|---|
| tap | at | One band, -12 to +12 dB: tap or drag; filled from the middle (0 dB) to the value. |
| swipe or drag sideways | at | One band, -12 to +12 dB: tap or drag; filled from the middle (0 dB) to the value. |

## Gestures.kt

| How | In | What |
|---|---|---|
| own gesture | edgeSwipeBack | Swipe from the left edge to go back / close. Watches at the Initial pass so it works over lists and buttons; i |
| swipe or drag sideways | settle | Horizontal flick that skips tracks: the element follows the finger, then springs back once it fires. |
| swipe or drag sideways | settle | where the colour band is, so a swipe that does something throws 5A's sparks from it (2d8) |

## HeadphoneTestUi.kt

| How | In | What |
|---|---|---|
| tap | TestSlider | A plain drag slider (0..1): this app does not pull in a Material slider. |
| drag | TestSlider | A plain drag slider (0..1): this app does not pull in a Material slider. |
| tap | Line | the dimmed page (over the top bar too): a tap beside the sheet ends the check without an answer |

## HoldBar.kt

| How | In | What |
|---|---|---|
| tap | calculatePosition | where this popup's own window starts on the screen: it may begin below the status bar while the bar is measure |
| tap | ChipHoldPanel | - |

## HomeTopUi.kt

| How | In | What |
|---|---|---|
| hold | ShortSong | One of them; held, it opens the song's menu as every row does. |

## Infinity.kt

| How | In | What |
|---|---|---|
| swipe or drag sideways | spin | the switch: one set or another; a sideways swipe on it swaps too, to the left for the next one |
| own gesture | spin | (nothing but stations in a new account: a tap on Radio again goes back to what is playing) |

## InfoPanel.kt

| How | In | What |
|---|---|---|
| swipe or drag sideways | - | a sideways swipe on the graph moves to the next or previous graph (and keeps the player's own pages from movin |
| swipe or drag sideways | VizPage | (a swipe changes it; TalkBack has no swipe of its own here) |
| swipe or drag sideways | FullGraph | the graphs as the kit's small buttons, the shown one in ink (1g-2) |
| tap | - | - |
| swipe or drag sideways | - | - |

## InviteUi.kt

| How | In | What |
|---|---|---|
| tap | InviteSheet | down to the screen's edge and no wider than the app's other sheets (25 Dec: the tabs stuck out under it, and o |
| tap | PlaylistShareSheet | down to the screen's edge and no wider than the app's other sheets (25 Dec: the tabs stuck out under it, and o |

## Kit.kt

| How | In | What |
|---|---|---|
| tap | Sheet | whether there is a dim at all is all that is composed: its value read here, the sheet and every row were compo |

## LivingSleeve.kt

| How | In | What |
|---|---|---|
| own gesture | seek | - |
| own gesture | SleeveSeekLine | one gesture, claimed the moment the finger is down: Lyrics and Info sit in a pager that swipes sideways, and a |

## MiniDock.kt

| How | In | What |
|---|---|---|
| drag | DockCoverFace | - |
| hold | - | - |
| drag | NowChip | tapped or held; pulled, it comes along with the finger, and let go a third of the way down (or flung) it is th |
| hold | NowChip | held: its own small menu grows out of it (2g3/2g7/2g9: Pause, Shuffle, Repeat, Stop); it used to pause |

## Modern.kt

| How | In | What |
|---|---|---|
| hold | tabPresses | Ask the DJ |

## NowPlayingUi.kt

| How | In | What |
|---|---|---|
| swipe or drag up or down | MiniPlayer | Now Playing grows out of this bar |
| swipe or drag up or down | letGo | (in the bar: the player goes without playing its own close again, and the pull is cleared once it has gone, Ap |
| hold | NpExtras | the AI DJ for this queue (lit when on); a long press opens its settings. Not there without FLACie Web |
| drag | home | it only starts to move once the finger has clearly gone one way, up or sideways , so a brush or a scroll never |
| hold | - | Shuffle, repeat and mini player |
| hold | - | a long press is volume to max and back , with a tick |

## PlayerUi.kt

| How | In | What |
|---|---|---|
| tap | save | once: the box takes a moment to go, and a second press made a second playlist (4s8) |
| tap | HomeSearchField | (a finger's help only: to a screen reader the pill was a second button without a name beside the field in it,  |
| own gesture | onFingerDown | Runs [action] the moment a finger touches, before the tap completes, leaving the touch to the button under it  |
| drag | step | - |

## PressWhileClosing.kt

| How | In | What |
|---|---|---|
| own gesture | PressWhileClosing | A press on the player bar while Now Playing still shrinks into it (24 Dec). The closing player lies over the b |

## RecogniseUi.kt

| How | In | What |
|---|---|---|
| tap | CoverGround | a panel under the search field (4v1, 29 Dec, pick B), the page dimmed behind it; a press beside it closes |

## SettingsUi.kt

| How | In | What |
|---|---|---|
| tap | DjLevelRow | - |
| swipe or drag sideways | DjLevelRow | sideways only, so a finger that drifts up or down doesn't scroll the page under it; saved once, when the finge |

## SheetPull.kt

| How | In | What |
|---|---|---|
| swipe or drag up or down | pullToClose | counted from the finger's own way: the sheet moves along under it, so where it is on the handle hardly changes |

## SimpleNp.kt

| How | In | What |
|---|---|---|
| tap | SimpleFace | a tap plays or pauses; a double tap skips 10 s back on the left half, on on the right, as on the full view |

## SureTap.kt

| How | In | What |
|---|---|---|
| own gesture | onScreen | the newest action, without starting the touch handling again each time the button is drawn (that could drop a  |

## SyncModeUi.kt

| How | In | What |
|---|---|---|
| tap | DialogFrame | - |

## SyncSetup.kt

| How | In | What |
|---|---|---|
| tap | SyncSetupScreen | - |

## VolumeDialUi.kt

| How | In | What |
|---|---|---|
| drag | apply | - |

## Widgets.kt

| How | In | What |
|---|---|---|
| own gesture | SeekBar | one gesture from touch-down: the bar owns the finger (consumed at once, so Now Playing's swipe-down, track swi |
| tap | closeAnimated | the scrim fades in and the sheet slides up; tapping outside slides it down again before it is removed |

## WidgetSetupActivity.kt

| How | In | What |
|---|---|---|
| tap | at | - |
| swipe or drag sideways | at | - |

# On the phone's home-screen widget

the background: opens Now Playing, Open Now Playing, the song and artist: opens Now Playing, Play, Previous song, Next song, What's this song?, Ask the DJ

# Alexa understands

Add To Playlist, Ask Dj, Ask How, Ask What, Ask Who, Ask Why, Cancel, Choose, Dislike, Help, Is It Ready, Like, Link, Loop Off, Loop On, Name, Navigate Home, Next, No, Pause, Play, Play Album, Play Artist, Play Last Download, Play Library, Play Playlist, Play Recent, Play Similar, Play Song, Previous, Repeat, Resume, Shuffle Off, Shuffle On, Start Over, Stop, Whats Downloading, Whats Playing, Yes

# On the car's screen (Android Auto)

Home, Playlists, Library, Albums, Artists, Liked songs, Recently played, Recently added, Start radio from this song, Next station
