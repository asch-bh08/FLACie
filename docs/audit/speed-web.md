# Speed report (web, mock library)

Written by tests/web-smoke/speed-report.spec.ts on 2026-12-02T02:11. Times in ms.

| what | median | worst | median before | all |
|---|---|---|---|---|
| start | 45 | 447 | - | 447, 20, 18, 97, 45 |
| skip | 17 | 107 | - | 107, 10, 38, 13, 17 |
| seek | 16 | 36 | - | 17, 36, 14, 16, 12 |
| search | 595 | 1041 | - | 490, 1041, 403, 651, 595 |
| page | 134 | 221 | - | 98, 151, 102, 221, 134 |
