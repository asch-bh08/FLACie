# FLACie: what's left, in plain words

Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.

## 0. New, not sorted yet (10)

1. The profile menu gets its shortcuts back, but fewer and nicer, on web and phone: one row of Radio, Jam and Car mode  [4a2, 22 Dec ~21:30]
2. Home on the web: cards on the left (fewer, so it is less tall and rows fit under it), the circle selector in the middle, its title, buttons and songs on the right  [4a1, 22 Dec ~21:24]
3. Extra chats on the same accounts: account 1 stays on HS-1, account 3 on the NUC, two chats with helpers on the gaming PC and one on the streaming PC, all at the same time  [4a0, 22 Dec ~21:09]
4. The PC setup finds old phone emulators and Android tools, shows their sizes and removes them after one Y, so only the new tools are left  [3z9, 22 Dec ~20:58]
5. Home on the web: the half-circle selector's list of songs sits awkwardly, uneven with the rest and wasting space (its own scroll bars, buttons on two rows, rows of different heights)  [3z8, 22 Dec ~20:49]
6. Home, web and phone: the cover art itself fades out into the page's background colour (asked before, still not there)  [3z7, 22 Dec ~20:49]
7. Account 1 keeps about 20% of every 5-hour limit free for the managing chat  [3z6, 22 Dec ~20:35]
8. Lyric timing: the early/late buttons scroll out of reach before the next line, the 0.5 s step is too coarse, and synced lyrics should be right without any nudging  [3z5, 22 Dec ~20:34]
9. The gaming PC and the streaming PC carry the heavy work (about 5 phone emulators between them, web tests, many helpers)  [3z4, 22 Dec ~20:29]
10. The Hub can move an account to another PC, or have one account set up on two PCs with one active at a time  [3z3, 22 Dec ~20:26]

## 1. Nearly done: finish, land, into the next beta (8)

11. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
12. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
13. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
14. Audio test page: improve  [3u0, 21 Dec ~21:07]
15. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
16. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
17. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
18. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 2. What you see: the look, page by page (9)

19. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
20. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
21. Every page puts its subject first  [3h0, 20 Dec ~16:56]
22. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
23. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
24. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
25. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
26. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
27. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]

## 3. What you see: animations (10)

28. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
29. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
30. Laggy, inconsistent animations everywhere (started)  [3e8, web]
31. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
32. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
33. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
34. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
35. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
36. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]
37. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]

## 4. Broken things you would notice (13)

38. Radio still drops out for you (started)  [2c9, 2g2]
39. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
40. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]
41. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
42. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
43. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
44. FLACie loads forever at the plain address: check it is gone  [3w6, 21 Dec ~21:37]
45. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
46. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
47. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
48. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
49. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]
50. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]

## 5. Features and the back end (9)

51. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
52. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
53. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
54. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
55. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
56. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
57. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
58. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]
59. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 6. Fits every screen (6)

60. Zero clipping at every size  [3g7, 20 Dec ~16:53]
61. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
62. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
63. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]
64. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
65. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]

## 7. Speed, memory and battery (7)

66. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
67. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
68. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
69. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
70. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
71. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]
72. Everything faster and lighter, on every platform, with before and after numbers  [3y8, 22 Dec ~15:23]

## 8. Re-check what was ticked off earlier (1)

73. Everything to a much higher bar; re-check what was ticked off earlier, phone and web  [3z0, 22 Dec ~20:16]

## 9. iPhone, iPad and CarPlay (3)

74. Apple CarPlay  [3s0, 21 Dec ~20:57]
75. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
76. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]

## 10. Hub and the three accounts (16)

77. An account at its limit hands its work over at once  [3x3, 21 Dec ~22:09]
78. The accounts never get in each other's way  [3x0, 21 Dec ~21:54]
79. Hub: Jarvis with context, chat with every account, 3D Brain  [3y5, 22 Dec ~00:25]
80. Hub: Brain like Obsidian, tasks tick off live  [3x6, 21 Dec ~23:11]
81. Hub shows what each PC uses  [3y4, 21 Dec ~23:55]
82. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
83. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]
84. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
85. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
86. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
87. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
88. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
89. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
90. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
91. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
92. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]

## 11. Behind the scenes: checks, tools, private notes (10)

93. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
94. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
95. Security checklist: apply what fits (started)  [3a6, web]
96. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
97. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
98. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
99. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
100. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
101. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
102. Your words out of the public history (done here, GitHub still has to clear old copies)  [3y6, 22 Dec ~09:22]

## 12. Waits for you, or guides the work (3)

103. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
104. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
105. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
