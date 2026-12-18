# The 31 built-but-never-tested items (2h7 step 4, 18 Dec): each tested by Claude on web AND phone, then ticked with proof or reopened

| id | owner's ask (short) | tests named on its line | web result | phone result | verdict |
|---|---|---|---|---|---|
| 1u8 | The radio also like changes the cover art and title quick whlst the old song is still palying osmetimes so us tget the timngi right aswell a |  | PASS 1z-radio + LiveRadio/PlanetRadio/RadioSong unit tests (47) | to test | web ok |
| 1u4 | radio not palying and theres like half a lyric line at the top of lyrics left over |  | PASS 1z-lyrics-top (half line gone) + 1z-radio | to test | web ok |
| 1u1 | C morph, b Unfold from the button , A Top result first but make it pick picsutes aswell for like playlsists alubms and arti and slighyt diff |  | PASS 1w-search-shapes (top result + pictures), 1w-menu-place (unfold) | to test | web ok |
| 1o9 | is make a verson on mobile | RemixItemTest | PASS 1z-remix-studio 4/4 after fix c8671bb1 (song menu was drawn under the rows on long lists) | to test | web ok after fix |
| 1q3 | ? |  | PASS 1z-recognise-rounds | to test | web ok |
| 1p8 | also make the selectrion you was on in palying save expect for on mlbile (not unfoled or tabvlet) liek lyircs uop next iunof graoh |  | PASS 1w-np-remember-tab (18 Dec 22:55, local build of b715f167) | to test | web ok |
| 1p6 | whjy does that open there an it iopens jacnklty not the contents laoding the pop up opping up |  | PASS 1w-menu-place | to test | web ok |
| 1p2 | ? |  | PASS 1z-dust 3/3 + 2e6-dust-colour | to test | web ok |
| 1p3 | ? |  | PASS 1z-viz-no-info (web Info is the reference the phone copies) | to test | web ok |
| 1p1 | also what is this got all on web? |  | PASS 1z-page-buttons 3/3 (updated for 2e4 Share in the row) | to test | web ok |
| 1p0 | why is the web dj so dumb | DjAskTests | PASS DjAsk unit tests (180 passed with radio) | to test | web ok |
| 1o8 | Add the current downloads to a simple logo in the downloads button in the top right (H) Profile menu |  | NOT PROVEN: TopBar.razor:74 counts running jobs, but the shots mock has no download service so no job starts; needs a spec with a seeded job | to test | web not proven |
| 1o5 | Also remove the downaladung X songs now and see bar at the hotel give more space to the screen and buttons at the bootm also need to match t |  | PASS 1z-bar 18/18 (bottom bar in the page colours); the Downloading bar was phone-only | to test | web ok |
| 1o6 | ? |  | PASS 1z-cover-colour (playlist and album pages use the one colour rule) | to test | web ok |
| 1o0 | ? |  | PASS by code: no "Finding" word on any web song row (only Radio station loading) | to test | web ok |
| 1o1 | ? |  | PASS 1z-cover-colour (small second colour never colours page or menus; song menu wears its own cover) | to test | web ok |
| 1o2 | ? |  | PASS browser pane: song menu top row all 92x72 (Play next, Add to queue, Like, Add to playlist) | to test | web ok |
| 1n6 | ? |  | n/a: phone graph timing | to test | phone only |
| 1n7 | ? |  | n/a: phone Lyrics fade (web is the model) | to test | phone only |
| 1n8 | ? |  | n/a: phone status bar band | to test | phone only |
| 1m4 | Not download just when I press play on anything on the car it takes ages and cuts off and it bugfy and doesn't play straight away , Also the |  | PASS 1z-car | to test | web ok |
| 1m2 | ? |  | n/a: phone cover + weak signal | to test | phone only |
| 1r0 | Also make improvements to search results on phone and web like not just a list of songs , |  | PASS 1w-search, 1w-search-shapes | to test | web ok |
| 1q9 | And why now do I have less favs downloaded ? I haven't done a thing, maybe flac upgrades changjng the files but I'll clear all my downloads  |  | n/a: Download quality is a phone setting (the web streams) | to test | phone only |
| 1t0 | and make the ad bvreak better the dj says the hwoel radio staion name which is like 10 words and it also takes like 4-5 to laod it so the so |  | PASS AdBreak/LiveRadio unit tests + 1z-radio | to test | web ok |
| 1s7 | the ltics liek start form the start of the song no matter when you join not sycned , aswell as gimme the song info aswell as the rdaio ifo |  | PASS LyricsSync + 1z-radio | to test | web ok |
| 1s6 | ? |  | PASS: pickup, log-ask, check (--list ok), shots, server-health (ran 23:10), watch-downloads-copies, ship-web all in C:/FLACie-handoff and used tonight | to test | DONE (tools, no phone part) |
| 1h3 | ? |  | PASS RadioSong/RadioCover unit + 1z-radio | to test | web ok |
| 1b5 | No pay |  | PASS 1z-hum + 1z-recognise-fetch 3/3 | to test | web ok |
| 1j | make a list of everything and I mens everything that's different on phone and web that could be improved on phone aswell then work through t |  | 4 owner picks left (Home shortcut row, More on the bar, row swipes, sharing per person); not tickable until picked | to test | waits on picks |
