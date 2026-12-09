# Plan: FLACie fast everywhere (9 Dec)

Owner: "everything is slow: pages, search, playing, skipping, loading" and "every song on SoundCloud, YouTube, Deezer/Spotify should play
with a normal loading time, like a song already in the library; lossless/Hi-Res first; every library song should get its chance to be
lossless". And: plan first, then do it right. Nothing below is built yet.

## 0. The bar: measure first
Before any change, record these, signed in, on the web and on the phone (emulator walk + frank logs), 10 runs each, median and worst:
- open Home, Library, an album, a playlist (tap to page drawn)
- search: typed to results shown
- library song: tap to first sound; skip to next song's first sound
- not-in-library song: tap Download to first sound (tap-to-ear)
- a download: tap to "ready to play", per source (Soulseek, YouTube, SoundCloud) and per step
Saved as docs/audit/speed-2026-12-09.md, so every step below shows before and after against the same numbers.
The library song's tap-to-sound is the bar the outside songs must meet.

## 1. "Everything is slow": Jellyfin queue (biggest, do first)
Found: FLACie Web sends every Jellyfin call through one queue (JellyfinGate) that halves how many may run at once whenever a call takes
over 1.5 s. The background library check (song count + id listing, GET /Users/{id}/Items) takes 6-12 s while Jellyfin scans
(50 times in 2 h), so the queue drops 5 -> 2 -> 1 and pages, search and the playing song wait behind it.
- Background and prefetch calls are judged as neutral: they never shrink the queue or mark Jellyfin "slow". Visible and playing calls
  still do. (Test written, GateTests: a 12 s background call leaves the limit at 5; a slow visible call still halves it.)
- One slot is always kept for playing/visible: background work never takes the last one.
- The count check runs at most every few minutes, not on every sync, and is skipped while Jellyfin is scanning.
- "Started playing" report (0.7-2.4 s): make sure play and skip never wait for it.
- Jellyfin itself: IntroSkipper's automatic analysis keeps a full core busy; turning it off is the owner's call.
- Phone: check its own Jellyfin queue (JellyfinSync) has the same shrink rule; fix it the same way.
Done when: section 0's page/search/play/skip numbers are back under 0.5 s median while Jellyfin scans.

## 2. Downloads: real speed, step by step (owner 9 Dec: "look at each step of the actual download, not the trick that makes it seamless")
This comes before any of section 3. Every step of a real download is timed, for each source, on 20+ real downloads, and each slow
step is fixed on its own:
 1. tap -> request reaches frank (phone and web)
 2. waiting in line (per source: "Waiting for YouTube's turn")
 3. search, per source: Soulseek (fixed 4 s wait now), YouTube, SoundCloud
 4. picking the copy (lossless first; how long the checks take)
 5. Soulseek: waiting for the peer to start; the transfer itself (MB/s per peer)
 6. YouTube/SoundCloud: yt-dlp start-up, link, the transfer, the remux
 7. checks: the file is whole, the right song, the right length
 8. tags and cover written
 9. filed into the library folder
10. Jellyfin noticing and indexing it (may be a big hidden wait: it scans on a timer)
11. the phone/web seeing it in the library and able to play it ("ready to play")
12. the phone downloading it for offline, when it is a favourite
Report: a table, median and worst per step per source, before and after each fix. Target: Soulseek FLAC and YouTube both under 3 s to
"ready to play" for a normal song on a good peer.

### Known so far
Measured (before today's changes, 3 downloads): Soulseek Hi-Res 6.2 s (4 s search wait), YouTube 5.1 s, a 2nd YouTube 10.3 s (waited for
the 1st), SoundCloud "no match" 3 s, a DRM SoundCloud track failed after 14 s.
- Per-step timings for every source (search, pick, fetch, import), like tap-to-ear's, logged and in section 0's report.
- YouTube: several at once, not one at a time; download from the link tap-to-ear already has (no second yt-dlp search).
- Soulseek: take the first good lossless answer instead of always waiting out the search.
- SoundCloud: skip encrypted tracks at once (the search says so); MP3 or HLS straight from the found link (HlsFile).
- Order stays lossless/Hi-Res first; a lossy copy is only ever a stand-in until the lossless one lands (the tap-to-ear swap).

## 3. Goal: every song plays like a library song
- Any search result (FLACie catalogue = Deezer/Spotify names, YouTube, SoundCloud) starts in about the library's time: the stream is
  found and its first audio fetched before the tap (top results when results show, the next songs in a queue/playlist/DJ ahead of time),
  and the download runs behind it.
- Keep the stream (owner 9 Dec): the bytes frank streams are the same file yt-dlp would fetch, so frank writes them to disk as it serves
  them, fills any parts the player skipped over itself, and files the finished copy into the library (tags, cover; HLS remuxed to .m4a).
  One fetch, not two: no second yt-dlp download. That copy is the song for anything with no lossless version (SoundCloud remixes,
  unpopular songs), and it still gets its chance to be upgraded later.
- Play a Soulseek file while it arrives: where there is no quick stream, start on the lossless file itself once its first bytes are in
  (about 4-5 s), with a few seconds of buffer so a slow peer doesn't stall; where there is a quick stream, hand over to the Soulseek file.
- The cold tap (owner 9 Dec: "improve the cold speed, just tap Download or a trigger"): a song nothing guessed must start nearly as fast.
  Now 0.5-0.7 s on frank (search 0.4 s is YouTube's own time). Ideas, each measured before it stays:
  - start on finger-down, not finger-up (about 0.1-0.15 s gained on the phone; mousedown on the web)
  - ask ahead for every result on screen, and the ones scrolled to, not only the top 3 (with the YouTube safety limits below)
  - race YouTube Music search and SoundCloud/plain YouTube search, take the first good match
  - start fetching the top candidate's first audio while the match is still being checked (thrown away if it was wrong)
  - kept connections to YouTube for search, player and audio (player 0.1 s -> about 0.06 s measured)
  - the artist+title -> video match kept on disk (survives restarts) and shared by every account on frank
  - songs likely to be asked for (charts, Home's picks, the DJ's next ideas, artists in the library) matched ahead overnight
  Target: a cold tap within 0.3 s of a library song's tap-to-sound.
- Swap to the lossless file mid-song when it lands (exists: LosslessAlign 0.85).
- Every library song gets its chance to be lossless: a background "upgrade" pass finds lossy library songs (MP3/AAC/Opus) and quietly
  looks for a lossless copy of the same recording (same length, same match check), swapping the file in place, a few at a time when
  nobody is playing. Shown in Downloads as "Upgraded to FLAC".
- Safety (owed): ask-ahead memory capped (64 songs), back off an hour if YouTube says too many requests or asks for a bot check, an hourly
  count of YouTube requests in the log.

## 4. From the owner's remix test (9 Dec 13:39, web, FANCY Hoodtrap remix)
- It took ages and didn't start by itself: the web on frank is still the image before the remix stream (0c4cc13e not deployed), so the
  remix waited for the whole download. Deploy, then time it again.
- SoundCloud results take about 10 s to show in search: time each step (search, art, durations) and show them in step with the rest.
- "Getting it…" on the row: no "…" ever; say it whole ("Getting it", or a small progress ring) and keep the row's layout.
- Downloads panel for non-admins: no source lines or addresses ("Song from SoundCloud · soundcloud.com/..."): just the song, artist and
  its state, laid out whole without them (not a gap). Check every such label (source, URL, ids) on web and phone; admins keep them.
- Lyrics at the same time: when a stream starts, fetch its lyrics (LRCLIB/ the usual finders) straight away, and for songs with none
  (remixes), make them with Whisper on frank from the streamed bytes, timed, cached for the song, so they are there when it is filed.

- A shown SoundCloud result already carries its own address: start resolving it (link + first audio) the moment the row shows, no search
  at all, so its Download starts at library speed. Same for any result whose source address is known (YouTube links, pasted links).

## 5. DJ, autoplay and shuffle (owner 9 Dec)
- Autoplay/recommendations are "so bad": collect 20 real autoplay runs (seed song, what came next, skipped or not), find why, fix, and
  re-run the same seeds before/after. Owner's skips are the score.
- New DJ asks, from any playlist, genre, year, decade, artist or mood:
  - "play my favs from <playlist>": only the songs in it the owner loves most (hearted first, then most played/least skipped)
  - "play <playlist> starting with my favs": the favourites first, in the order the recommender ranks them (shuffled first when shuffle
    is on), then the rest of the playlist (shuffled when shuffle is on, else the recommender's order)
- Name before style, matched loosely (owner's real playlist is "80s 90s rally music", asked for as "80s 90s playlist" or "80s 90s rally"): a
  playlist whose name contains the asked words, or most of them, wins; "playlist" itself is not a name word. When none matches; only when none does is it the era or genre
  (songs from the 80s and 90s). Same rule for every genre, year and mood word ("my chill playlist" vs chill songs).
- Shuffle as a DJ ask, on anything it can queue (owner 9 Dec, the real meaning): "play late night songs, shuffle them", "shuffle songs
  from <playlist/artist/genre/mood>", "shuffle songs I love", "play this, then later shuffle that" (a queued step: the second part is
  shuffled when it is reached). Works for every source the DJ can queue.
- Shuffling never restarts the queue: the song playing keeps playing, only what comes after it is shuffled. It starts again from the
  top only when asked ("shuffle again", "shuffle them from the start", "shuffle from the beginning") or when the shuffle button is pressed
  twice, the way repeat cycles (queue / one).
- Shuffle rules the DJ understands and keeps: "shuffle it", "no shuffle", "shuffle but favs first", "don't repeat artists back to
  back"; and shuffle itself made better: as leanings, never hard caps (owner: "no hard caps"): nothing fixed in advance; the
  leanings come from the owner's own listening and from what is in the queue. A queue that is all one artist, or an artist the owner
  plays back to back without skipping, is not spread out at all; spreading only happens where the owner's skips show it helps
  (skipped the 2nd same-artist song in a row more than other songs). Same for albums, genres, tempo. Recently played leans later only
  as much as the owner's skips of recent songs say. Measured with the owner's real skip history before/after.
- Dynamic shuffle and queues (owner: "big on this"): the queue keeps listening while it plays.
  - A skip leans the rest of the shuffled queue away from songs like the skipped one (artist, sound, tempo); a song played to the end
    or replayed leans it towards more like it. Only what is still to come moves; the next song shown stays put once it is close.
  - DJ asks are layered into the queue, not replacing it: "play this next", "after this play my favs", "then shuffle late night songs"
    each become a step in the queue the owner can see and reorder; "replace the queue" only when said.
  - Time and context steer it softly: late at night leans calmer, in the car (Android Auto) leans to what is downloaded and loved.
  - The queue shows why a song is there ("you loved this", "like the one you replayed", "from 80s 90s rally music"), small, admins and all.
  - Tests: unit tests for the re-ranking (a skip moves similar songs later; nothing already playing or next moves) and a DJ walk with a
    layered ask.
- Tests: the DJ's ask parser for each phrase above (unit), and the DJ emulator walk with a favs-first playlist ask.

## Order and checks
1 then 2 then 3, each: test first, then build, unit tests, the emulator walks (smoke, playlists, search, dj, weak), the web smoke, then
section 0's numbers again. Web deploys at a quiet moment; the phone in the next beta (b149.30, with the low-signal branch merged).
