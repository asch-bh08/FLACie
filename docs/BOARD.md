# FLACie: what's left, in plain words

Made from docs/QUEUE-OPEN.md by board.py (don't edit by hand). Numbers are the working order; [id] is the queue's own id, when the owner said it.

## 0. New, not sorted yet (11)

1. Before/after benchmarks: loading times and resource use, web and phone, old version against new  [3y7, 22 Dec ~10:08]
2. Take the owner's old messages and prompts out of the public repo's whole history  [3y6, 22 Dec ~09:22]
3. Hub: Jarvis answers with context and says when something is done and by whom  [3y5, 22 Dec ~00:25]
4. Hub shows each machine's CPU, memory, GPU, storage and what uses it, per machine and account  [3y4, 21 Dec ~23:55]
5. The Hub's Brain must be properly interactive like Obsidian, and tasks tick off live in the Hub as the accounts finish them, along with everything else in the goal  [3x6, 21 Dec ~23:11]
6. When an account hits its limit another can pick up its work at once, no waiting  [3x3, 21 Dec ~22:09]
7. The 3 accounts must never get in each other's way: claims, separate files, one deploy/beta/emulator at a time, safe merging.  [3x0, 21 Dec ~21:54]
8. Confirms: Claude accounts run on the NUC (1) and hs-1 (2), never on frank (frank only hosts the squad page and watchdog)  [3w9, 21 Dec ~21:53]
9. The design taste list is too strict: make it preferences/guidance, to follow by default but break when something is clearly better (and say so).  [3w7, 21 Dec ~21:38]
10. BUG: FLACie at the new plain address loads forever (Home stuck on 'Loading your music').  [3w6, 21 Dec ~21:37]
11. Go-ahead: do the rules cut: CLAUDE.md becomes the one short rules + preferences file  [3w5, 21 Dec ~21:36]

## 1. Finishing now (6)

12. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
13. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
14. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
15. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
16. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
17. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]

## 2. Feature sweep: every feature faster, reliable, consistent (front and back end) (31)

18. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
19. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
20. Sweep includes recommendations, listening, DJ, mic, requests, playlists, queue, autoplay  [3v1, 21 Dec ~21:15]
21. Less RAM, memory, battery; no glitches  [3u5, 21 Dec ~21:10]
22. Profile button sometimes doesn't work  [3t8, 21 Dec ~21:06]
23. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
24. Search: keyboard hides on Search; top result always visible  [3t5, 21 Dec ~21:06]
25. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
26. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
27. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
28. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
29. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
30. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
31. Start the smooth/reliable work now (go-ahead)  [3p1, 21 Dec ~19:03]
32. Smooth, reliable, light on memory, same look  [3o9, 21 Dec ~19:00]
33. What Is Love (7" Mix): timed lyrics gone, wrong font  [3l4, 21 Dec ~11:39]
34. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
35. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
36. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
37. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
38. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
39. Pickup prompt for the other account  [3i6, 20 Dec ~19:16]
40. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
41. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
42. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
43. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
44. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]
45. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]
46. Security checklist: apply what fits (started)  [3a6, web]
47. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
48. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]

## 3. Look and feel: mockups first, phone first (29)

49. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
50. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
51. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
52. Audio test page: improve  [3u0, 21 Dec ~21:07]
53. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
54. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
55. Use the whole screen: no wasted space  [3s7, 21 Dec ~21:00]
56. Floating DJ: less in your face, hold for options  [3s6, 21 Dec ~21:00]
57. Better navigation: More is a dumping ground  [3r8, 21 Dec ~20:56]
58. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
59. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
60. Home picker (circle) rethink: fits the phone, one tap to play  [3r4, 21 Dec ~20:56]
61. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
62. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
63. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
64. Playlist header too tall  [3j9, 20 Dec ~22:47]
65. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
66. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]
67. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
68. Every page puts its subject first  [3h0, 20 Dec ~16:56]
69. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
70. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
71. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
72. Laggy, inconsistent animations everywhere (started)  [3e8, web]
73. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
74. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
75. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
76. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
77. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]

## 4. Fits every screen, no clipping (the checking tool) (6)

78. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
79. Zero clipping at every size  [3g7, 20 Dec ~16:53]
80. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
81. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
82. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]
83. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]

## 5. Cars: Android Auto and CarPlay (2)

84. Apple CarPlay  [3s0, 21 Dec ~20:57]
85. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 6. iPhone and iPad (3)

86. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]
87. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
88. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 7. Radio (7)

89. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
90. Radio still drops out for you (started)  [2c9, 2g2]
91. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
92. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
93. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
94. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]
95. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]

## 8. Squad app and the 3 accounts (17)

96. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]
97. Setup prompt: slim PCs, headless accounts, squad page with editable list  [3w1, 21 Dec ~21:30]
98. FLACie on frank's plain address (done)  [3w0, 21 Dec ~21:28]
99. Two addresses today: hms-jellyfin and frank  [3v8, 21 Dec ~21:26]
100. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
101. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
102. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
103. Jarvis kit with real context (answered: LiveKit)  [3v4, 21 Dec ~21:21]
104. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
105. Plain names and order for asks, shown on the page  [3s9, 21 Dec ~21:01]
106. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
107. You set it up with Opus 5.6  [3q3, 21 Dec ~20:43]
108. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
109. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
110. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
111. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
112. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]

## 9. Repo, rules and notes (6)

113. '…' is guidance now, not a hard rule  [3w3, 21 Dec ~21:34]
114. Mockups as live interactive simulations with motion and 3D  [3v9, 21 Dec ~21:28]
115. Mockups: 5 versions, 10 for big pages  [3s8, 21 Dec ~21:00]
116. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
117. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
118. Rules cut to what matters (CLAUDE.md done)  [3p6, 21 Dec ~20:37]

## 10. Goals and decisions (guide the work) (3)

119. Rule: animations never delay what you tapped  [3u4, 21 Dec ~21:10]
120. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
121. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
