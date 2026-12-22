# FLACie: what's left, in plain words

Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.

## 0. New, not sorted yet (4)

1. Account 1 keeps about 20% of every 5-hour limit free for the managing chat  [3z6, 22 Dec ~20:35]
2. Lyric timing: the early/late buttons scroll out of reach before the next line, the 0.5 s step is too coarse, and synced lyrics should be right without any nudging  [3z5, 22 Dec ~20:34]
3. The gaming PC and the streaming PC carry the heavy work (about 5 phone emulators between them, web tests, many helpers)  [3z4, 22 Dec ~20:29]
4. The Hub can move an account to another PC, or have one account set up on two PCs with one active at a time  [3z3, 22 Dec ~20:26]

## 1. Nearly done: finish, land, into the next beta (8)

5. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
6. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
7. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
8. Audio test page: improve  [3u0, 21 Dec ~21:07]
9. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
10. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
11. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
12. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 2. What you see: the look, page by page (9)

13. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
14. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
15. Every page puts its subject first  [3h0, 20 Dec ~16:56]
16. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
17. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
18. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
19. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
20. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
21. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]

## 3. What you see: animations (10)

22. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
23. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
24. Laggy, inconsistent animations everywhere (started)  [3e8, web]
25. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
26. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
27. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
28. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
29. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
30. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]
31. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]

## 4. Broken things you would notice (13)

32. Radio still drops out for you (started)  [2c9, 2g2]
33. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
34. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]
35. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
36. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
37. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
38. FLACie loads forever at the plain address: check it is gone  [3w6, 21 Dec ~21:37]
39. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
40. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
41. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
42. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
43. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]
44. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]

## 5. Features and the back end (9)

45. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
46. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
47. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
48. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
49. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
50. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
51. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
52. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]
53. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 6. Fits every screen (6)

54. Zero clipping at every size  [3g7, 20 Dec ~16:53]
55. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
56. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
57. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]
58. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
59. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]

## 7. Speed, memory and battery (7)

60. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
61. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
62. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
63. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
64. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
65. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]
66. Everything faster and lighter, on every platform, with before and after numbers  [3y8, 22 Dec ~15:23]

## 8. Re-check what was ticked off earlier (1)

67. Everything to a much higher bar; re-check what was ticked off earlier, phone and web  [3z0, 22 Dec ~20:16]

## 9. iPhone, iPad and CarPlay (3)

68. Apple CarPlay  [3s0, 21 Dec ~20:57]
69. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
70. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]

## 10. Hub and the three accounts (16)

71. An account at its limit hands its work over at once  [3x3, 21 Dec ~22:09]
72. The accounts never get in each other's way  [3x0, 21 Dec ~21:54]
73. Hub: Jarvis with context, chat with every account, 3D Brain  [3y5, 22 Dec ~00:25]
74. Hub: Brain like Obsidian, tasks tick off live  [3x6, 21 Dec ~23:11]
75. Hub shows what each PC uses  [3y4, 21 Dec ~23:55]
76. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
77. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]
78. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
79. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
80. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
81. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
82. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
83. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
84. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
85. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
86. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]

## 11. Behind the scenes: checks, tools, private notes (10)

87. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
88. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
89. Security checklist: apply what fits (started)  [3a6, web]
90. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
91. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
92. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
93. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
94. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
95. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
96. Your words out of the public history (done here, GitHub still has to clear old copies)  [3y6, 22 Dec ~09:22]

## 12. Waits for you, or guides the work (3)

97. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
98. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
99. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
