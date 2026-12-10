# Remix studio: FLACie's own versions of a song (planned 10 Dec, owner)

> "a feature that remixes tracks, not necessarily with others, just like a re-bassed one done properly, not just upping the EQ, and/or slowed
> but properly, not just actually slowed and sped up, or just the best parts etc." Plan only; in the queue (HANDOFF-2026-12-09 bottom).

## What the person sees
- On any song (Now Playing's More, a song's menu): **Make a version** → a sheet of styles, each with a 10 s preview before it is made:
  **Bass boosted**, **Slowed + reverb**, **Sped up**, **Best bits** (the hooks only, about 1 min), later **Nightcore**, **8D**, **Instrumental**,
  **Acapella**, **Extended**.
- A made version is a song of its own in the library ("Titanium (FLACie Slowed + Reverb)"), under the original's Versions, with a small
  "Made by FLACie" tag; it plays, queues, goes in playlists and goes to the phone like any song. Delete removes it.
- Made on frank (the server) once, kept; first audio within a few seconds (the start is made first and streamed while the rest is made).

## How each one is done properly (not an EQ tweak or a rate change)
1. **Stems first.** Demucs (htdemucs_ft, CPU on frank; ~1x real time on its CPU, cached per song) splits drums / bass / vocals / other. Every
   style below works on the stems, so nothing muddies the vocal.
2. **Bass boosted:** the bass stem re-made, not turned up: its notes tracked (pitch per beat from the stem), a clean sub layer (sine at the
   octave below, shaped to each note's envelope) added under it, the kick's low end lifted with a transient-aware shelf, side-chained
   against the kick so they don't fight, then glued with a multiband compressor and a true-peak limiter to -1 dBTP (no clipping, same loudness
   as the original to within 1 LU so it isn't just "louder").
3. **Slowed + reverb:** time-stretched with a phase-vocoder/WSOLA hybrid (Rubber Band R3 "fine" engine) to 0.8x **and** pitched down by the
   same ratio the classic way only when asked ("Slowed (deeper)"); default keeps the singer's formants (no chipmunk-in-reverse). Reverb on the
   vocal and other stems only (a plate, 2.5 s, pre-delay on the beat), drums kept drier so it stays tight; a gentle low-pass sweep in the
   intro/outro.
4. **Sped up:** Rubber Band to 1.2-1.3x with formant preservation, a touch of high-shelf air, drums transient-shaped so they snap at the new tempo.
5. **Best bits:** the song's structure found from the stems (self-similarity of chroma + loudness + vocal presence → sections), the chorus /
   hook sections ranked (repetition, energy, vocal), cut on downbeats (beat tracker on the drums stem) and joined with 1-bar equal-power
   crossfades; about 60-90 s, starts on the strongest hook.
6. **Later:** Nightcore (sped + pitched up, the genre's sound), 8D (vocal/other panned in a slow circle with HRTF), Instrumental / Acapella
   (the stems alone, cleaned), Extended (intro/outro loops built from the beat grid for DJ-style mixing).

## Where it runs
- **frank, in the flacie-ytdl helper's image or a new small "flacie-remix" container** (Python: demucs, pyrubberband/rubberband-cli,
  librosa, pedalboard for reverb/compression/limiting). One job at a time, low priority (nice), never while the DJ or Whisper is busy.
  RAM cap (frank OOM'd once on Whisper, 31 Oct): demucs in segments, 4 GB limit on the container.
- **FLACie Web:** `POST /api/remix {path, style}` → job; `GET /api/remix/{id}` progress; the made file is written beside the original in the
  library (Jellyfin picks it up), tagged with the style in the title's brackets and a `FLACIE_REMIX` tag so it is never treated as a
  duplicate or upgraded "to lossless". SongVersion already reads "(Slowed + Reverb)" etc. for Info.
- **Phone:** the same menu item and sheet, asks FLACie Web; nothing heavy runs on the phone.

## Steps (each tested before the next)
1. Container + a CLI that takes a file and a style and writes the result (unit tests on a 30 s test tone track: length, loudness, no clipping,
   tempo ratio, formants).
2. Stems cache + Bass boosted + Slowed + Sped up (the three most wanted), web menu + sheet with previews, job progress in Downloads.
3. Best bits (structure + downbeats), checked by ear on 10 owner songs.
4. Phone menu + sheet; walks (smoke, playlists, search).
5. The later styles.

## Open questions for the owner (ask when starting)
- Styles' exact amounts (slowed 0.8x or 0.85x? reverb amount) or a slider in the sheet?
- Made versions visible to everyone on the server, or only the person who made them?
