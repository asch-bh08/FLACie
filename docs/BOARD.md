# FLACie: what's left, in plain words

Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.

## 0. New, not sorted yet (5)

1. Devices page, web and phone: mockups in the new style of Home and the Library, ready for the morning  [4d0, 23 Dec ~00:53]
2. The shuffle, share, more and play buttons on artist, album and playlist pages the way the owner asked before, on web and phone  [4d0, 23 Dec ~00:52]
3. Look for things like outdated pictures on the Hub by ourselves and fix them  [4c6, 23 Dec ~00:30]
4. Tonight: work without stopping, break nothing, forget nothing, no poor design  [4c4, 23 Dec ~00:28]
5. Tonight: account 1 works too, the owner is away, and only the home server, the main PC and the NUC are on  [4c3, 23 Dec ~00:19]

## 1. Your newest asks: first of all (11)

6. Phone Home as picked: tap the big cover to play, double tap to spin, shuffle where Spin was  [4b1, 22 Dec ~21:47]
7. Web Home: cards left, circle selector in the middle, its text on the right  [4a1, 22 Dec ~21:24]
8. Album and playlist buttons: faint small boxes, a slightly bigger Play  [4a6, 22 Dec ~21:33]
9. Playlist page: four covers across the top, no taller than now  [4a5, 22 Dec ~21:32]
10. Album and playlist header bigger on wide windows  [4a4, 22 Dec ~21:32]
11. Profile menu: one row of Radio, Jam and Car mode  [4a2, 22 Dec ~21:30]
12. Home: the cover fades out into the page  [3z7, 22 Dec ~20:49]
13. Web Home: the song list beside the selector is even  [3z8, 22 Dec ~20:49]
14. Lyrics timing: right without nudging, buttons in reach, finer steps  [3z5, 22 Dec ~20:34]
15. Library page: new mockups to pick from, playlists as big covers  [4a3, 22 Dec ~21:30]
16. Phone Home mockups (picked, built as 4b1)  [4a7, 22 Dec ~21:36]

## 2. Nearly done: finish, land, into the next beta (8)

17. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
18. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
19. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
20. Audio test page: improve  [3u0, 21 Dec ~21:07]
21. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
22. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
23. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
24. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 3. What you see: the look, page by page (9)

25. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
26. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
27. Every page puts its subject first  [3h0, 20 Dec ~16:56]
28. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
29. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
30. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
31. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
32. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
33. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]

## 4. What you see: animations (10)

34. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
35. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
36. Laggy, inconsistent animations everywhere (started)  [3e8, web]
37. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
38. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
39. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
40. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
41. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
42. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]
43. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]

## 5. Broken things you would notice (13)

44. Radio still drops out for you (started)  [2c9, 2g2]
45. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
46. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]
47. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
48. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
49. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
50. FLACie loads forever at the plain address: check it is gone  [3w6, 21 Dec ~21:37]
51. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
52. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
53. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
54. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
55. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]
56. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]

## 6. Features and the back end (9)

57. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
58. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
59. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
60. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
61. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
62. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
63. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
64. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]
65. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 7. Fits every screen (6)

66. Zero clipping at every size  [3g7, 20 Dec ~16:53]
67. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
68. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
69. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]
70. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
71. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]

## 8. Speed, memory and battery (7)

72. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
73. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
74. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
75. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
76. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
77. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]
78. Everything faster and lighter, on every platform, with before and after numbers  [3y8, 22 Dec ~15:23]

## 9. Re-check what was ticked off earlier (1)

79. Everything to a much higher bar; re-check what was ticked off earlier, phone and web  [3z0, 22 Dec ~20:16]

## 10. iPhone, iPad and CarPlay (3)

80. Apple CarPlay  [3s0, 21 Dec ~20:57]
81. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
82. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]

## 11. Hub and the three accounts (29)

83. The fast lane: small asks checked whole in minutes  [4b5, 22 Dec ~22:32]
84. Never a broken or worse beta  [4b6, 22 Dec ~22:42]
85. Same versions on every PC, old builds clear themselves  [4b7, 22 Dec ~22:42]
86. Phone emulators when the fast PCs are off  [4b8, 22 Dec ~22:48]
87. A daily check that builds time savers  [4b9, 22 Dec ~22:54]
88. Hub: nothing stalls or fails without being noticed  [4b3, 22 Dec ~22:04]
89. Every failing test looked into before a release  [4b4, 22 Dec ~22:04]
90. Hub Review: say anything, with your own screenshots  [4b2, 22 Dec ~21:47]
91. Move an account to another PC, set PCs up with one click  [3z3, 22 Dec ~20:26]
92. Gaming and streaming PC carry the heavy work  [3z4, 22 Dec ~20:29]
93. Account 1 keeps 20% of its 5 hours free for the managing chat  [3z6, 22 Dec ~20:35]
94. PC setup clears out old tools after one Y  [3z9, 22 Dec ~20:58]
95. More chats on the same accounts, across all PCs  [4a0, 22 Dec ~21:09]
96. An account at its limit hands its work over at once  [3x3, 21 Dec ~22:09]
97. The accounts never get in each other's way  [3x0, 21 Dec ~21:54]
98. Hub: Jarvis with context, chat with every account, 3D Brain  [3y5, 22 Dec ~00:25]
99. Hub: Brain like Obsidian, tasks tick off live  [3x6, 21 Dec ~23:11]
100. Hub shows what each PC uses  [3y4, 21 Dec ~23:55]
101. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
102. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]
103. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
104. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
105. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
106. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
107. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
108. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
109. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
110. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
111. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]

## 12. Behind the scenes: checks, tools, private notes (10)

112. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
113. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
114. Security checklist: apply what fits (started)  [3a6, web]
115. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
116. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
117. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
118. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
119. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
120. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
121. Your words out of the public history (done here, GitHub still has to clear old copies)  [3y6, 22 Dec ~09:22]

## 13. Waits for you, or guides the work (3)

122. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
123. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
124. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
