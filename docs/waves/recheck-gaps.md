# Full re-check, 18 Dec ~01:30 (queue 2c8): what is really missing
Judged from the owner's quoted words only, by three Sonnet agents (docs/waves/recheck-part-1..3.md, the full tables). Live web = d5258e3a;
newest phone release = b149.87. Every PART / CAN'T TELL / DJ-radio-every-page DONE is re-read by Opus when built (never ticked from these files alone).
Counts: part 1 (queue lines 80-236): DONE 49, PART 47, NOT DONE 7, CAN'T TELL 14. Part 2 (237-393): DONE 72, PART 21, CAN'T TELL 9, NEEDS OWNER 3,
STALE 2. Part 3 (394-549): DONE 24, DONE* (commit only, re-read) 33, PART 4, STALE 3, CAN'T TELL 12, NEEDS OWNER 1.

## Not built at all
- 2c7 DJ asks back ("did you mean Dad?", "which songs / what name / what vibe", "none" = empty, unnamed). A bare "create a playlist" fails.
- 2c4 / 1r2 DJ with lasting context: the owner's two examples (best songs = liked + most played; take this out and reshuffle; a live station it
  names itself, private session; add this to liked and best songs and skip).
- 2c6 invites to a jam or live station: per person, phone notification + in-app notice, a button and a DJ ask (mockup first).
- 2d1 / 1y5 playlists per person: Share = Make public + pick people; Jellyfin per-user sync; old public, new private.
- 1y7 / 1r1 taste import (Spotify, YouTube Music, Last.fm, Apple Music), deep in Settings, tested with made-up exports.
- 2c9 / 1h4 / 1i0 radio still drops: cause unknown (frank's upstream is clean; between frank and the player).

## Built on web, phone built but NOT released (b149.88 releases them)
2a0-2a4, 2a6, 2b1, 2b6-2b8, 2c5, 1x0-1x5, 1x7, 1x9, 1y0, 1y2, 1y4, 1z3, 1z7, 1t7, 1w6, 1w7, 1p7, 2c3 (phone side uses the same server).
Phone radio Ad break fails its emulator test: fix before the beta.

## Part done (what is missing)
- 2b7 tooltip "Favourite" (NowPlaying.razor:438) + Alexa wording. 2c5 PlayerBar.razor:43 "Live radio" on DAB.
- 2b0 freeze cause (page-errors.log on frank). 2c3 "procguy" (three letters out: decided not to guess; say so).
- 2d8 / 2a1 / 1t7d motion on selection and swipes, and 8 phone screens without it (DevicesUi, DjCaptionUi, DownloadTagUi, JamUi, LegalUi,
  PermissionUi, RemixUi, SignalUi) + every web pop-up/menu.
- 1f5 stepped-in rows on every list (playlist, album, artist, Library, Downloads), web + phone.
- 1i8 the phone search bar at the top; 1q9 favourites-ready drop and "saved copy keeps its quality" walk; 1t0/1s7 phone spoken station name,
  the pre-made DJ line, ad-break timing on real sound.
- 1l2/1l3/1l6/1k4 phone wide panel draws word tabs (LivingSleeve.kt:1225), web has icon tabs: make them match.
- 1o2 web tiles, 1o5 bottom bar colour, 1o0 "Finding" on download tags. 1q3(c) cut-off album name.
- 1n9 phone Home greeting is DM Mono (DesignI.kt:107): owner asked for the serif of "Pick up where you left off".
- 1n5 Home hero is 128 dp (PlayerUi.kt:1319): owner asked full height with a fade.
- 1h7 dead ids in Jellyfin's own playlists/favourites; offline "N of N" for a day. 1h5 Android Auto with no signal. 1d0 test on the
  Desktop Head Unit. 1q4 before/after numbers per action. 1u1 per-kind search pictures. 1q8 history wipe (backup first).
- 1y6 / 2d3 slim iPod engine: test, then in. 1z1 hold the bar: built (A), emulator test running.

## Stale notes to correct
1p7 (picks given in 1x9), 1s6 (scripts exist), 1h2 (phone has the ad break), 1d6 (no ✕ now, owner said remove), 1h4/1i0 (cushion reverted),
1r6 (live since 17 Dec 15:05), 1t9, 1u0, 1u4, and ~32 "phone coded" = built, not released.

## Needs a real run (CAN'T TELL)
Live station: 2a7, 2a9, 1z8, 1z9, 1u8, 1h3, 1g6. Parity shots: 1a3, 1c1, 1c2, 1b3. Real hum / other-app capture: 1b5. Chip drag: 1f1.
Server checks: 1n3 daily clean cron, 1s1 libfix backup, 2b4, 2b5, 1y9, 1v8. Owner calls: 1j four picks (most since settled), 1k1, 1q1.
