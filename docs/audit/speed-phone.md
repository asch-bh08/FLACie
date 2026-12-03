# Speed report (phone, emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label post1495) on 2026-12-03T05:59:39.879Z. Times in ms, read through adb (coarse: each read is a few hundred ms).

| what | median | all |
|---|---|---|
| start | 1383 | 1383, 1366 |
| skip | 614 | 614, 718, 410 |
| weakSkip | 612 | 612, 378 |
| coldStart | 2069 | 2069 |
