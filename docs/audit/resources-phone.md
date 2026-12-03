# What the phone app costs (emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label b1496) on 2026-12-03T06:14:07.014Z. An emulator on a 4-core PC: compare runs, not phones.

| what | value |
|---|---|
| memory (total PSS) | 143 MB |
| CPU while playing, Now Playing open (% of one core, 5 reads) | 3.8, 66.6, 73, 50, 0 |
| frames drawn over the run | 281 |
| slow frames (janky, GPU) | 100 % |
