# FLACie: what's left, in plain words

Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.

## 1. Nearly done: finish and land (8)

1. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
2. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
3. Audio test page: improve  [3u0, 21 Dec ~21:07]
4. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
5. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
6. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
7. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
8. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 2. Broken or unreliable (13)

9. Radio still drops out for you (started)  [2c9, 2g2]
10. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
11. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]
12. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
13. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
14. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
15. FLACie loads forever at the plain address: check it is gone  [3w6, 21 Dec ~21:37]
16. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
17. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
18. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
19. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
20. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]
21. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]

## 3. Speed, memory and battery, every page and platform (8)

22. Everything faster and lighter, on every platform, with before and after numbers  [3y8, 22 Dec ~15:23]
23. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
24. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
25. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
26. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
27. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
28. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]
29. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 4. Every feature: checked, better, the same on web and phone (8)

30. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
31. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
32. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
33. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
34. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
35. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
36. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
37. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]

## 5. The look, page by page (9)

38. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
39. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
40. Every page puts its subject first  [3h0, 20 Dec ~16:56]
41. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
42. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
43. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
44. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
45. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
46. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]

## 6. Animations (10)

47. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
48. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
49. Laggy, inconsistent animations everywhere (started)  [3e8, web]
50. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
51. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
52. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
53. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
54. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
55. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]
56. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]

## 7. Fits every screen (6)

57. Zero clipping at every size  [3g7, 20 Dec ~16:53]
58. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
59. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
60. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]
61. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
62. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]

## 8. Cars, iPhone and iPad (3)

63. Apple CarPlay  [3s0, 21 Dec ~20:57]
64. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
65. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]

## 9. Hub and the three accounts (16)

66. An account at its limit hands its work over at once  [3x3, 21 Dec ~22:09]
67. The accounts never get in each other's way  [3x0, 21 Dec ~21:54]
68. Hub: Jarvis with context, chat with every account, 3D Brain  [3y5, 22 Dec ~00:25]
69. Hub: Brain like Obsidian, tasks tick off live  [3x6, 21 Dec ~23:11]
70. Hub shows what each PC uses  [3y4, 21 Dec ~23:55]
71. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
72. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]
73. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
74. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
75. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
76. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
77. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
78. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
79. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
80. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
81. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]

## 10. Behind the scenes: checks, tools, private notes (10)

82. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
83. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
84. Security checklist: apply what fits (started)  [3a6, web]
85. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
86. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
87. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
88. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
89. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
90. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
91. Your words out of the public history (done here, GitHub still has to clear old copies)  [3y6, 22 Dec ~09:22]

## 11. Waits for you, or guides the work (3)

92. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
93. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
94. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
