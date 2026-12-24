# Where 4j8, 4j9, 4j7 and 4j6 stand (24 Dec, account a1)

**4j8, Lyrics and the sound (branch squad/a1).** Cause: the Lyrics page's glows moved the playing song into a sound graph (createMediaElementSource) the first time it
opened, 60 ms of silence. Fixed: they read the silent copy the Visualisers use, or the EQ's graph when that is on. Never on mobile data, live radio or an iPhone.
Left: the touched run on GitHub (`check.mjs --no-wait`; on a busy PC 1o-ipod-desk-page:296 and 1p-mobile-data:38 ran out of time, not yet passed on this code), the
phone walk with the EQ really on (`--walk "pages-sound-android.mjs"`, commit 3221f0642; the first run failed because the walk pressed a song's own More), parts 4 to 9, then land.

**4j9, the mixes (branch work/a1-mixes).** The new rules are in FLACie.Core/ForYouMixes.cs and NewShare.cs. They compile; nothing is tested. Left there: rewrite
ForYouMixesTests.cs (JavaRandom is gone), pass vibe and related songs in Home.razor and Made.razor (an AppHost.Related beside AppHost.Vibe, set in Program.cs from RelatedCache.Peek),
and read every mix of the real accounts before and after.
Land 4j9 and 4j7 only after beta 149.112 is out. The sound fix's touched run on GitHub: 51674300748.

The helpers only got to read the code: their branches (work/a1-mixphone, -autoplay, -learn, -norestart) hold nothing new. What they found, by reading, nothing reproduced yet:

**4j9 on the phone.** Endpoint: `RecommendApi.Mixes` beside `Home` in RecommendEndpoints.cs; `Inputs` has no UserSession and ForYouMixes.For needs one. `For` keeps the day's first
answer per session, so every caller (Home.razor:847, Made.razor:65, the endpoint) must pass the same vibe and related songs. Phone: old rules in Recommend.kt 8-86, used in HomeAllUi.kt:54,
PlayerUi.kt:1251 and :2336 (that one on the main thread, again at every library change: an open mix can change). No GenreFamily twin there yet. Then: saved copy, day change, one source for
card and page, own rules offline, the same noise numbers tested in both languages.

**4j9, what it learns from.** Car: a song downloaded from a car search plays with no context (PlayerController.kt ~230), :249 passes none when the list has no name; look at the restored
queue (:1321) and DJ plays (:628). NewShare still to be used at RecommendEndpoints.cs:48 (0.2) and Home.cs:219 (0.5), and to be tested. Home.cs `Spread` and its phone twin keep other
versions of a song; "Similar to" needs the exact genre tag and shows nothing when the top artist has none. tools/receval needs a copy of the server's data and does not measure Home rows.

**4j7.** Likely cause: `Matching.SongKey` (Track.cs:117, phone Track.kt:92) strips only brackets and " - " tails and takes the first artist, so "Dreamer Extended Mix" or a mix credited to
the remixer is another song; `Recording` (Track.cs:92) misses the same. `IsRemixQueue` (Engine.cs:64) then lets remixes in, with +0.5, when the one song playing is a mix. NOT looked at:
which taps on one song queue its whole single (Autoplay never filters what is already queued). SongKey is also used by search, other versions and radio: a change there reaches them.

**4j6.** `autoRecover` (flacie.js:2300) reloads with "was playing", and `RestoreAsync` (PlayerState.cs:353) then starts the song: the main cause. The error retry (flacie.js:484, :496) and
radio's reconnect (:343, :394, :469) play without asking whether it was paused. Phone: restore and retries keep Play/Pause as it was; Connect, Jam and the Windows app not looked at. Rule: a
short drop without a reload plays on; any reload comes back paused at its second; a retry plays only when it was not paused. 1h-recover.spec.ts asserts the opposite and must change.
