# What the phone app costs (emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label post1495) on 2026-12-03T05:34:35.946Z. An emulator on a 4-core PC: compare runs, not phones.

| what | value |
|---|---|
| memory (total PSS) | 143 MB |
| CPU while playing, Now Playing open (% of one core, 5 reads) | 3.8, 71.4, 26.9, 96.1, 0 |
| frames drawn over the run | 276 |
| slow frames (janky, GPU) | 100 % |
