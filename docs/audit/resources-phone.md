# What the phone app costs (emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label b1495) on 2026-12-03T03:13:02.585Z. An emulator on a 4-core PC: compare runs, not phones.

| what | value |
|---|---|
| memory (total PSS) | 125 MB |
| CPU while playing, Now Playing open (% of one core, 5 reads) | 7.4, 6.8, 7.6, 48.3, 14.8 |
| frames drawn over the run | 267 |
| slow frames (janky, GPU) | 100 % |
