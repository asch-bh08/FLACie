# FLACie 1.0 b149.1: the morning report (1 Dec)

| | What | Where |
|---|---|---|
| **Broken / bad → fixed** | Home's fonts all over the place, different shuffle/repeat icons per app | One icon set and one type and spacing scale for web, mini player, phone, Windows (242 phone spacings, 87 web font sizes moved onto the scales) |
| | Settings shortcuts looked like recent searches; Clear all looked like a result | Section links are underlined words; Clear all is a quiet word that still asks first (Favourites, Recent searches) |
| | Jam and Devices both lit on the Jam page | Only Jam is lit |
| | Retro's Back went Home | Back returns where you came from |
| | The playing song wasn't obvious in lists | Its row is lit in the accent with a bar at its edge, every list |
| | Full-screen graph had no clear close | An X |
| | "DJ on" words under the DJ button; a second Back in the mini player | Gone |
| | Phone tabs cut their words on small phones | Words whole; the chosen tab is a rounded square |
| | Lyrics missing for songs tagged with the wrong artist | Found by the song's length |
| | Jellyfin dropping your sign-in made the player skip every song | It takes you to sign in instead |
| | Home's new circle selector had lost the head start a song gets while you point at it (found by the tests this morning) | Fixed: a Quick pick starts 27 ms after Play |
| | Import playlists was admin-only | Everyone (fetching missing songs stays with allowed accounts) |
| | Audio test stopped the music when you opened it | Music carries on until you start a test |
| | Dad's account had copies of your hearts | Admin → favourites clean-up takes them back out (his own kept, both profiles backed up first, his phone won't re-add them, he can still heart them later) |
| **New** | Home: circle selector | Quick picks and playlists on a ring; pointing shows one big in the centre; only Play plays. Phone: a ring you turn with a swipe, a tick per step, centre plays |
| | Home: Playing now | The playing song big on its cover where the empty band was |
| | Search | Big bar with the cursor in it, recent searches under it; "bubble gum" finds "Bubblegum"; genres one at a time |
| | Import music | One tap from the side menu and the account panel |
| | Audio test (was Headphone test) | Test tunes (bass groove, clarity chime, stereo sweep) and Speakers (sub pulses, wiring check, centre image) |
| | Jam | Rebuilt: what plays big on its cover, who's in, Up next for everyone, Invite, Leave; or Start and Jams to join |
| | Account panel | From the right on a PC, drops from the top on a phone, page stays visible |
| | Sign-in | New look |
| | Server admin first run | Setup guide (music, downloads, permissions, DJ/Alexa, devices/Jams); again at /setup |
| | Hold a cover | 2x speed |
| | New logo options | docs/logo-options/new/sheet.png (pick one) |
| **Not done** | Phone versions of | Account panel, Search page, Import, Audio test (web only so far) |
| | From your list | Back closing pop-ups (7), one song list everywhere (22), wasted space (11), easy max volume (19), lyrics font (26), drag-as-swipe (28), haptics beyond the ring (33), phone page frame (35), the last Now Playing spacings and web font sizes (17), FFT memory (36), plain-player wording (37), lyrics timing (31), slow Settings reconnect (9) |

## Speed: b148 vs b149.1 (phone emulator, 10,000-song test server, 3 runs each)

| | b148 | b149.1 |
|---|---|---|
| Sign-in to library | 6.7 s | 6.6 s |
| Cold start (app closed → first screen, median of 9) | 1.98 s | 1.90 s |
| Tap a song → playing (Now Playing open) | 1.30 s | 1.32 s |
| First song plays during 40 fast skips | 1.3 s | 1.4 s |
| Last song ready after 40 fast skips | 6.4 s | 6.6 s |
| Memory after first sync | 76 MB | 72 MB |
| Memory after warm start | 79 MB | 80 MB |
| Memory with Now Playing open | 142 MB | 138 MB |
| Crashes / freezes | 0 | 0 |

Level with b148: the new pages cost nothing. Seek, search and CPU aren't measured by this test rig yet. Scroll timings swung 0-38 ms run to run, too noisy to compare.

## Screens

Web: web-orbit-1440x900, web-orbit-390x844, web-playing-now, web-account-1440, web-account-390, web-jam-1440, web-jam-390, web-signin-1440, web-signin-390, web-admin-guide. Phone: phone-ring-home, phone-tab-square. All in docs/screens-b149.
