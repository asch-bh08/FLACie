# What the phone app costs (emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label post1495) on 2026-12-03T05:59:39.879Z. An emulator on a 4-core PC: compare runs, not phones.

| what | value |
|---|---|
| memory (total PSS) | 129 MB |
| CPU while playing, Now Playing open (% of one core, 5 reads) | 0, 3.2, 37, 57.1, 7.6 |
| frames drawn over the run | 269 |
| slow frames (janky, GPU) | 100 % |
