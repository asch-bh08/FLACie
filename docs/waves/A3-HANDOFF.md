# a3, 26 December, 10:34 UTC: where the work stands

Item 3z0 and batch 6 (every page once). Shared branch: up to 1a6aa3af0. On `squad/a3` only, not tested, phone code not compiled, not for a release yet:

- 1de091016: one wording for the same menu row on web and phone (3t6, 3t3). Its specs: 1j-speed-sleep, 1k-musicbrainz, 1l-ratings, 1x-new-look, 1i-download-tags; phone: SongMenuGroupsTest, SongMenuRowsTest, PhoneFitTest.
- db33ebd34: an empty answer from the server is never kept as a saved song (1h7). Phone: OfflineHardCasesTest, OfflineQualityTest; the offline walk runs at GitHub (walk/a3, 53f875f82). That walk was red because its machine had no ffmpeg; the empty file it left showed the fault in the app.

Runs to read: 51934231943 (menu tap, 3t8), 51933437011 (devices, theme-colour, recognise, motion), 51930363166 (phone-bits, dial, stations, radio), 51930227154 (scroll numbers), 51929892380 (red in 1z-share:18 and 1o6-one-colour:14 on the smallest phone, neither looked into).

Next: test and land the two commits, sort out those two reds, read the walks and tick docs/tasks from what they show, run the press-everything specs for 3v2, then the checklists 3u9, 3r3, 3v2, 3t6, 3s1, 3r7, 3j4, the phone pictures of 4l7 and 4l8, and the closing lines under batches 2, 4, 5 and 6.
