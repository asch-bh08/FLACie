# Radio: exact causes and fix plan (prep, 16 Dec; owner asks 1h4, 1s7, 1t0)

## Ad break (1t0): all three causes are in FLACie.App/Components/Shared/PlayerBar.razor, AdBreak() (~line 239)
1. **Song starts ~20 s into the break**: `Player.Position < quiet.Value + 20` waits 20 s of quiet before covering.
   Fix: start when the station's network event says advert/jingle/talk (RadioService keeps it, ~line 103 "what each station's stream says is on"),
   else after ~5 s of quiet. Test: quiet for 6 s with an "advert" event -> cover starts; 6 s quiet with no event -> waits; song named again -> no cover.
2. **DJ reads the whole station name**: the line uses `cur.Title` (the station's full directory name, e.g. "KISS DANCE UK: The biggest dance
   anthems 24/7 - Londres, Inglaterra"). Fix: a SpokenName(station) in FLACie.Core/LiveRadio.cs: text before ":" or " - ", drop "24/7", country
   words and brackets ("KISS DANCE UK: ..." -> "Kiss Dance UK"), unit-tested on the saved stations in radio-stations.json.
3. **DJ talks 4-5 s late, over the song**: the song starts (`Player.Next`), then `Task.Delay(1500)`, then `Say()` builds the voice clip on demand
   (AppHost.DjLine -> TTS, ~4 s). Fix: build the line as soon as quiet starts (before covering), play the DJ first, start the song when the clip
   ends (or duck the song under it). "Back to {station}" uses the spoken name too, and is pre-made at the same time.
Phone: same logic in the Android radio code (search "ad break" in android/); keep them identical.

## Lyrics out of time (1s7): FLACie.App/Components/Shared/NowPlaying.razor LiveShift() (~line 572) + RadioService.NowStart() (~line 174)
- The song's start = `onAirSince` (when THIS server first saw the stream name it) + a fixed 3 s lag (`LiveLagMs = 3000`).
- **Joining mid-song shows lyrics from the start**: when nobody was listening to that station, the server only starts watching it when you tune
  in, so `onAirSince` = your tune-in time, i.e. the song "starts" when you join. Fix: when the watch began within a few seconds of onAirSince,
  the true start is unknown: use the network's StartUtc (minus that station's learned naming offset), else show plain lyrics until the next song.
- **Presenter talks over the intro / station names the song early**: the name changes when the last song ends, not when this song's audio
  starts. Fix (robust, every station): line the lyrics up with the audio itself: fingerprint ~8 s of what the player has heard against the
  song (the fingerprint/hum helper already exists: flacie-hum on the server, data/fingerprints) to get the real position; re-check once a
  minute; when unsure, hold the first line instead of running ahead. Keep the per-station nudge as a fallback, learned from the matches.
- Cases to test: join mid-song; song starts while listening; talk over intro; talk over outro; mixed songs (crossfade); ads/jingles between;
  name early; name late; no name at all; same song twice in a row.

## Song info on the radio Info tab (1s7 b)
FLACie.App/Components/Shared/TrackInfoPanel.razor lines ~31-34 show only Name/Country/Plays/Source for a station. Fix: when the station names
a song (onAir), show the song's block too (from the library copy if found, else MusicBrainz/Deezer facts already fetched for its cover),
then the station block. Phone InfoPanel the same.

## Drops (1h4)
15 Dec: the station itself streamed 30 min to the server with 0 gaps, so drops are between the server and the player (relay -> Tailscale ->
device). Next: an end-to-end test on the owner's signed-in account (owner OK, 16 Dec): play the relay for 30 min in the browser pane and log
stalls (audio "waiting"/"stalled" events, buffered ahead) against server relay timings. Keep the test plays out of the owner's
recommendations: remove those entries from their listen log after (data/listen/<account>.jsonl lines with the test's time span) and say so.

## Title + cover switch early (1u8, owner 16 Dec ~13:20) and "what's on" (ads/talk)
Same root as the lyrics: the switch follows the stream's metadata (the station names the next song as the last one ends, and FLACie shows it
at once) and ignores the player's delay behind live (LiveLagMs 3 s + Player.LiveBehind). Fix: hold the new title/cover until the player has
reached that point in its own stream (IcyMetaReader already records AudioBytes at each name change: convert to seconds of sound, compare
with the player's position: RadioService.Named(...) has the seconds; NowPlaying/PlayerBar show "now" = the latest name whose seconds <= the
player's position). The same "heard position" drives lyrics, the ad break start (1t0) and the Info song.
"What's on" label: RadioService keeps each station's network event (Song / advert / jingle / talk) and the quiet span: show a clear state
in the title area and bar: "Ad break" (with the cover song when FLACie covers it), "Presenter talking", "Jingle", else the song. Tuning in
mid-advert shows "Ad break" straight away, not the last song.

## What stations really send (listened to 10 public stations, 16 Dec 14:45-15:25; web side built the same afternoon)
- **Global (Heart, Capital, Smooth, LBC):** `track_info` (base64 MessagePack: songs with start times, "@") + `UTC` (the clock of that moment of the
  sound). So the song's true start is known even when joining part way through. Checked: the name changes within 1-3 s of the start they give.
- **Bauer (KISS, Magic, Greatest Hits):** adverts are marked: `adw_ad='true'` with no name, or names like "AD 6", "STOP ADBREAK 1" (with the last
  song's address still on them). Song starts come from the event address, by a clock that is out by the same amount each time (KISS DANCE 62 s, KISS 18 s):
  FLACie learns it whenever a song begins while someone listens, then uses it for songs joined part way through.
- KISS names nothing for 2-3 s between songs: the old song stays shown through that.
- Small stations send slogans and web addresses as "songs" (Joy Hits): not handled.
- Built: FLACie.Core/LiveTimeline.cs (what was said, by second of sound), RadioService.Heard (per account + station + player, `?p=`), used by the bar,
  Now Playing, lyrics and the ad break. `/api/radio/live/{id}/now?p=&pos=` gives the phone the same answer (WORK-ORDER 11).
- Left: matching lyrics by sound for stations that send no start.
