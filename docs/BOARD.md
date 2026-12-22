# FLACie: what's left, in plain words

Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.

## 0. New, not sorted yet (7)

1. The PC setup finds old phone emulators and Android tools, shows their sizes and removes them after one Y, so only the new tools are left  [3z9, 22 Dec ~20:58]
2. Home on the web: the half-circle selector's list of songs sits awkwardly, uneven with the rest and wasting space (its own scroll bars, buttons on two rows, rows of different heights)  [3z8, 22 Dec ~20:49]
3. Home, web and phone: the cover art itself fades out into the page's background colour (asked before, still not there)  [3z7, 22 Dec ~20:49]
4. Account 1 keeps about 20% of every 5-hour limit free for the managing chat  [3z6, 22 Dec ~20:35]
5. Lyric timing: the early/late buttons scroll out of reach before the next line, the 0.5 s step is too coarse, and synced lyrics should be right without any nudging  [3z5, 22 Dec ~20:34]
6. The gaming PC and the streaming PC carry the heavy work (about 5 phone emulators between them, web tests, many helpers)  [3z4, 22 Dec ~20:29]
7. The Hub can move an account to another PC, or have one account set up on two PCs with one active at a time  [3z3, 22 Dec ~20:26]

## 1. Nearly done: finish, land, into the next beta (8)

8. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
9. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
10. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
11. Audio test page: improve  [3u0, 21 Dec ~21:07]
12. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
13. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
14. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
15. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 2. What you see: the look, page by page (9)

16. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
17. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
18. Every page puts its subject first  [3h0, 20 Dec ~16:56]
19. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
20. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
21. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
22. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
23. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
24. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]

## 3. What you see: animations (10)

25. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
26. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
27. Laggy, inconsistent animations everywhere (started)  [3e8, web]
28. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
29. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
30. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
31. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
32. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
33. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]
34. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]

## 4. Broken things you would notice (13)

35. Radio still drops out for you (started)  [2c9, 2g2]
36. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
37. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]
38. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
39. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
40. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
41. FLACie loads forever at the plain address: check it is gone  [3w6, 21 Dec ~21:37]
42. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
43. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
44. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
45. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
46. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]
47. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]

## 5. Features and the back end (9)

48. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
49. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
50. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
51. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
52. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
53. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
54. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
55. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]
56. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 6. Fits every screen (6)

57. Zero clipping at every size  [3g7, 20 Dec ~16:53]
58. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
59. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
60. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]
61. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
62. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]

## 7. Speed, memory and battery (7)

63. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
64. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
65. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
66. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
67. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
68. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]
69. Everything faster and lighter, on every platform, with before and after numbers  [3y8, 22 Dec ~15:23]

## 8. Re-check what was ticked off earlier (1)

70. Everything to a much higher bar; re-check what was ticked off earlier, phone and web  [3z0, 22 Dec ~20:16]

## 9. iPhone, iPad and CarPlay (3)

71. Apple CarPlay  [3s0, 21 Dec ~20:57]
72. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
73. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]

## 10. Hub and the three accounts (16)

74. An account at its limit hands its work over at once  [3x3, 21 Dec ~22:09]
75. The accounts never get in each other's way  [3x0, 21 Dec ~21:54]
76. Hub: Jarvis with context, chat with every account, 3D Brain  [3y5, 22 Dec ~00:25]
77. Hub: Brain like Obsidian, tasks tick off live  [3x6, 21 Dec ~23:11]
78. Hub shows what each PC uses  [3y4, 21 Dec ~23:55]
79. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
80. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]
81. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
82. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
83. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
84. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
85. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
86. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
87. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
88. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
89. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]

## 11. Behind the scenes: checks, tools, private notes (10)

90. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
91. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
92. Security checklist: apply what fits (started)  [3a6, web]
93. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
94. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
95. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
96. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
97. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
98. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
99. Your words out of the public history (done here, GitHub still has to clear old copies)  [3y6, 22 Dec ~09:22]

## 12. Waits for you, or guides the work (3)

100. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
101. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
102. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
