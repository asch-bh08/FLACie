# Hum to search (queue 1b5, way A: on frank, free and private; owner OK 14 Dec ~14:45 "Yes yes yes")

Plan written 15 Dec ~04:10 (overnight, owner away; build it in steps, each tested before the next).

1. Helper `flacie-hum` on frank (a new container beside flacie-remix; Python + numpy + librosa pyin), internal port 8094, never public.
   - Index: for each library song, the predominant melody of the whole track (harmonic part, pyin, 10 frames a second), stored as
     semitone steps (key-free) in one compact file per song under /home/hms/docker/flacie-hum/index (about 4 KB a song).
   - Built slowly in the background at low CPU priority (nice 19, one core), newest songs first; resumes where it stopped.
   - Check `df -h /` before starting (47 GB free on 15 Dec); the index for 20k songs is well under 1 GB.
2. Matching: a hum (5-15 s) -> the same melody steps -> quick shortlist by step n-grams, then subsequence DTW on the shortlist;
   key and tempo don't matter. Answers the top 5 with a score.
3. FLACie.Server: POST /api/hum (the recording, signed-in users only) -> the helper -> songs from the caller's library.
4. Web: a Hum button in Search beside Listen (records up to 15 s, shows the top results as song rows). Same look as the Listen button.
5. Phone: the same button (phone batch, end of week).
Tests: helper unit tests on synthetic melodies (a tune transposed and slowed still matches); a server test with a stub helper; a web spec.
