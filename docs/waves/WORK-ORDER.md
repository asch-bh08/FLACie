# WORK ORDER (written 16 Dec ~13:30, account C at 96%). Do these in order; each line says where, what, the test, model + effort.
Read ONLY this file + the named measure file for an item. Don't re-read the big handoffs. Log asks with log-ask.py; ship with ship-web.sh / ship-beta.ps1.
Model: O = Opus (judgement), S = Sonnet (clear, test-checked). Effort: H/M/L. Size = % of a week, rough.

| # | Item | Where / cause (already found) | Test first | Model/effort | Size |
|---|---|---|---|---|---|
| 1 | Radio timing: title, cover, lyrics, ad-break start follow what is HEARD (1s7, 1t0c, 1u8a) | measure-radio.md: IcyMetaReader AudioBytes at each name change vs player position; RadioService.Named/SongAt; NowPlaying LiveShift; PlayerBar AdBreak `+ 20` | LiveRadioTests: name at 30 s of sound, player at 28 s -> old song shown; at 31 s -> new | O/H | 4% |
| 2 | Radio "what's on" state: Ad break / Talk / Jingle (1u8b) | RadioService network event (~line 103) + QuietAt; title area + bar | unit: event advert -> "Ad break" | S/M | 1.5% |
| 3 | Ad break: short spoken name, DJ line pre-made and first (1t0a,b) | PlayerBar.AdBreak + Say(); LiveRadio.SpokenName new | SpokenName("KISS DANCE UK: The biggest... - Londres") == "Kiss Dance UK" | S/M | 1.5% |
| 4 | Radio Info: song block + station block (1s7b); half lyric line at top (1u4) | TrackInfoPanel.razor ~31; Lyrics list top padding/mask in NowPlaying | screenshot check | S/M | 1% |
| 5 | Radio drops end to end (1h4) | measure-radio.md "Drops": browser pane 30 min on owner's account, log stalls vs relay | numbers | S/L | 1.5% |
| 6 | Phone twins of today's web fixes: Add to playlist = song on air (1t9), ad break returns (1u0), stations after restart (server: done) | android radio code ("ad break", playlist sheet) | unit tests like LiveRadioTests | S/M | 1.5% |
| 7 | Phone CPU round 2 (1q4): AliveClock 30x/s, InfoPanel graphs, idle spikes | measure-resources.md "WHY"; IdleFramesLintTest exists: extend it | lint test + re-measure (same adb steps) | S/M | 2% |
| 8 | Beta b149.83 (phone CPU fix + 6 + 7) | ship-beta.ps1 -N 83 (first real run: read its log) | smoke 29/29 | S/L | 1% |
| 9 | Web slow list (1q4): covers (pre-sized webp + cache headers), first Search, Radio directory cache, Now Playing open 0.8 s, skips of 1.7-3 s | measure-speed-web.md | timings before/after with 1w-measure-speed.spec.ts / browser pane | O/M | 4% |
| 10 | Server memory round 2: recognition index 857 MB -> memory-mapped or on demand | measure-resources.md | VmRSS before/after | O/M | 1.5% |
| 11 | Motion build (picks done, 1u1/1u7): NP open/close = C Morph from bar or chip; drag down = gradual into bar, A spring; chip dragged down snaps into bar, A; menus = B unfold | picker https://claude.ai/artifact/EQtUko4DdFVzxQTLFUxBUp (source docs/mockups-1216/index.html has working JS for each) | Playwright: element bounds animate from the tapped item | O/H | 5% |
| 12 | Search results = A top result + pictures with shapes per kind + hierarchy (1r0, 1u1); KISS DANCE unreachable under loading results; never "no results" while fetching (1q3) | Search.razor; phone PlayerUi search | spec: results order + shapes; scroll reaches last | O/M | 4% |
| 13 | DJ understands chained asks (1r2): the 4 failing asks in measure-speed-web.md "Heavy parts" are the first tests | DjAskRules / DjAskService | DjAsk tests with those 4 sentences | O/H | 6% |
| 14 | Recommendations + imports + Frequently played (1r1): measure first | | | O/H | 6% |
| 15 | Phone Info from tags/Jellyfin/MusicBrainz (1p3), offline favourites + quality setting (1q9), graphs fit (1r5), Dust redo (1r4), Make a version faster (1r6), parity gaps (measure-parity.md) | queue items | per item | S/M each | 8% |
| 16 | History wipe (approved), hub (1r7), llms setup guide (1q2) | queue | | S/L | 3% |
Total about 55% of one week. Keep the 1u-series picks; never b150.
