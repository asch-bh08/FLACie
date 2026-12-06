# Plan: What's this song? + widget, Quick Settings tile, shortcuts (owner, 6 Dec)

Owner's words: "like Shazam or Google's music AI: listen to songs playing on the device itself and identify them, then play that song, the same
remix version", "widgets", "the top right swipe-down menu", "shortcuts", "Google's hold-Home overlay has a music button that listens to TikTok or
if I sing". Mockups first (design canvas, numbered); the owner picks; then build phone + web (ONE APP).

## Decisions so far
- **Mic first, no prompt.** One mic permission, ever; it hears TikTok and the like through the phone's speaker, and singing. Device audio
  (AudioPlaybackCapture + MediaProjection) only as a fallback when the mic hears nothing (headphones in): Android asks "Start recording?" every
  session, and only system apps (Google's) skip it.
- **Not inside Google's overlay** (apps can't add to it; becoming the assistant app would replace Gemini). The same one tap comes from the
  tile, the widget and the shortcut.
- **No Cloudflare / DJ allowance** for any of this.

## 1. Recognition engine
1. **Own library first (free, exact version).** Fingerprint every song on frank once, slowly, in the background (Chromaprint `fpcalc`, in the
   flacie-web image, nice 19, one at a time; ~10k songs). Keep `fingerprints.db` (song key → landmark hashes). Use landmark hashing (Shazam's
   method: spectrogram peaks paired into hashes) rather than plain Chromaprint, so a noisy 8 s clip from the mic matches.
   - API `POST /api/recognise` (clip, 8–10 s, mono 16 kHz opus/mp3) → best match with offset and confidence, or none.
   - Hit = the exact file (the remix the owner has) and where in it the clip was.
2. **Anything else (paid, later, owner to OK the price).** AudD or ACRCloud. ACRCloud also does humming (singing). Then the result → library
   match by ISRC/title+remix → else catalog search incl. the remix words (SoundCloud/YouTube for remixes) → Download / Play.
3. **Singing/humming.** Needs ACRCloud's humming product; own-library fingerprints won't match singing. Phase 3.
4. Tests: clip cut from a library song at a random point + pink noise (−10 dB) → found with its offset; a remix vs the original → told apart; no
   match → none (not a wrong song).

## 2. Phone (Android)
- **Listen UI**: a "What's this song?" sheet in the DJ sheet's style. Pulsing rings, "Listening…" (up to 12 s, sending a clip at 8 s), then the
  card: cover, title, artist, version (remix name), "From your library" or "Not in your library yet", Play / Download / Add to queue, and
  "Other versions you have". It plays from the matched point if the owner chooses "Carry on from here".
- **Quick Settings tile** (`TileService`): "What's this song?" opens the listen sheet over the lock screen (`startActivityAndCollapse`). A
  second tile, "FLACie play/pause", shows the song name as its subtitle.
- **Home-screen widget** (Glance): small (cover + play/pause), medium (cover, title, prev/play/next, the listen button), large (+ Up next).
  Colours from the cover, rounded per the kit; updates on song change only (battery).
- **App shortcuts** (long-press the icon; `shortcuts.xml` + dynamic): What's this song?, Search, Ask the DJ, Favourites, Carry on.
- **Device-audio fallback**: when the mic clip is silent (headphones), offer "Listen to the phone instead" → MediaProjection consent →
  AudioPlaybackCapture for 10 s → the same API. Foreground service with the recording indicator while it listens.
- Offline: no server reachable → "Can't check without FLACie Web", keep the clip to try once back online.

## 3. Web
- The listen button beside the mic in the search box and in the DJ panel: mic (getUserMedia) or "This tab's sound" (getDisplayMedia with
  audio, Chrome). The same card.

## 4. Order of work (each with mockups first where it has a look)
1. Mockups: listen sheet + result card (3 looks), widget sizes, tile, shortcuts list → owner picks.
2. Fingerprinting on frank + `/api/recognise` + tests (largest piece; mind frank's limits: CT 100 has 6 cores, 12 GiB, 2 GiB swap).
3. Phone listen sheet + tile + shortcuts → release.
4. Widget → release.
5. Web listen button.
6. Device-audio fallback.
7. Paid service + humming (owner OKs cost).

## Owner's answers (6 Dec)
- A recognised song you don't own **downloads straight away** (the card shows its progress; Play once it's in).
- Widgets: **all sizes, customisable** (resizable; the owner picks what shows: cover, controls, listen button, Up next, DJ; colours from the cover or the theme).

## Owner's picks from the mockups (6 Dec, https://claude.ai/artifact/5xENjf1ffVs61A5UHisBAi)
- Listen sheet **L2** (live waveform + mic level; hum mode draws the tune).
- Result card **R3** (full-screen in the cover's colour), but:
  - "Not in your library" must be **big and clear**, not tiny text (a large banner or badge over the cover, said in the title area too).
  - When the match isn't sure, show **best guesses from the library** (top 3 with how sure each is), not "nothing found". The same guesses
    layout as humming.
- Widgets **W1–W6 as the defaults** for each size, and **W7** customise screen (parts on/off, colours, corners, opacity, live preview).
- Shortcuts **S2** (Carry on first, with its cover).
- Tiles Q1/Q2 (both tiles) unless told otherwise.

## Still open
- Which paid service, and a monthly cap (only after 1–6 work)?
