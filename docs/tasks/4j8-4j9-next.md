# Where 4j8, 4j9, 4j7 and 4j6 stand (24 Dec, account a1)

**4j8, Lyrics and the sound (branch squad/a1).** Cause: the Lyrics page's glows moved the playing song into a sound graph (createMediaElementSource) the first time it
opened, 60 ms of silence. Fixed: they read the silent copy the Visualisers use, or the EQ's graph when that is on. Never on mobile data, live radio or an iPhone.
Left: the touched run on GitHub (`check.mjs --no-wait`; on a busy PC 1o-ipod-desk-page:296 and 1p-mobile-data:38 ran out of time, not yet passed on this code), the
phone walk with the EQ really on (`--walk "pages-sound-android.mjs"`, commit 3221f0642; the first run failed because the walk pressed a song's own More), parts 4 to 9, then land.

**4j9, the mixes (branch work/a1-mixes).** The new rules are in FLACie.Core/ForYouMixes.cs and NewShare.cs. They compile; nothing is tested. Left there: rewrite
ForYouMixesTests.cs (JavaRandom is gone), pass vibe and related songs in Home.razor and Made.razor (an AppHost.Related beside AppHost.Vibe, set in Program.cs from RelatedCache.Peek),
and read every mix of the real accounts before and after.
Helpers' branches, each stopped half way and to be reviewed: work/a1-mixphone (endpoint /api/recommend/mixes and the phone), work/a1-autoplay (4j7), work/a1-learn (car plays,
new songs at each person's rate, Home rows, the measurement), work/a1-norestart (4j6). Land 4j9 and 4j7 only after beta 149.112 is out.
