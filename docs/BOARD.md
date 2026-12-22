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

## 1. Finishing now (7)

12. Web: white background when dragging over album art  [3u6, 21 Dec ~21:10]
13. Your lag video: fix what stutters  [3o4, 21 Dec ~17:31]
14. Lag and animation gaps you're waiting on  [3o3, 21 Dec ~17:28]
15. Every page smooth on web and phone, not just Home  [3g1, 20 Dec ~14:52]
16. Phone Home: smoother scrolling (draw the top first)  [3g0, 20 Dec ~14:52]
17. Home scroll lag fix, look unchanged (go-ahead) (started)  [3f9, 20 Dec ~14:50]
18. Home scrolling stutter: measure and fix (started)  [3e4, 20 Dec ~10:49]

## 2. Feature sweep: every feature faster, reliable, consistent (front and back end) (31)

19. Lossless gently (no 24/7 downloading); define Radio stations clearly in the app  [3w4, 21 Dec ~21:35]
20. Every user action checked and improved (play, skip, DJ, radio, jam, car mode, admin...)  [3v2, 21 Dec ~21:18]
21. Sweep includes recommendations, listening, DJ, mic, requests, playlists, queue, autoplay  [3v1, 21 Dec ~21:15]
22. Less RAM, memory, battery; no glitches  [3u5, 21 Dec ~21:10]
23. Profile button sometimes doesn't work  [3t8, 21 Dec ~21:06]
24. Web, Android, iPhone look and work the same  [3t6, 21 Dec ~21:06]
25. Search: keyboard hides on Search; top result always visible  [3t5, 21 Dec ~21:06]
26. Buttons and text: one way everywhere  [3t3, 21 Dec ~21:06]
27. Sweep EVERYTHING, even forgotten bits (Listen glow, Import page, Spotify links)  [3t0, 21 Dec ~21:02]
28. Back end: downloads, storage, transcoding, Devices, invites, DJ links  [3s4, 21 Dec ~21:00]
29. Consistency: every problem you named, checked everywhere  [3s1, 21 Dec ~20:57]
30. Full feature sweep: improve, research, test every feature  [3r1, 21 Dec ~20:56]
31. Close items only after real checks; find phone gaps  [3p4, 21 Dec ~19:15]
32. Start the smooth/reliable work now (go-ahead)  [3p1, 21 Dec ~19:03]
33. Smooth, reliable, light on memory, same look  [3o9, 21 Dec ~19:00]
34. What Is Love (7" Mix): timed lyrics gone, wrong font  [3l4, 21 Dec ~11:39]
35. Songs with lyrics timed for another version  [3l3, 21 Dec ~11:36]
36. Web: 'playing on your phone' strip missing  [3k1, git log "3k1"]
37. Offline song gets a better copy: replace the phone's copy  [3j7, see git log "3j7"]
38. Open bits of the 18 Dec list  [3j4, 20 Dec ~21:46]
39. Audit of the 18 Dec list against live web and beta  [3i7, 20 Dec ~19:18]
40. Pickup prompt for the other account  [3i6, 20 Dec ~19:16]
41. Jams: devices drift out of sync after pause  [3h2, 20 Dec ~16:59]
42. Same song, two different covers on the phone  [3g4, 20 Dec ~16:33]
43. Web deploy and phone beta at the same time; faster smoke  [3g2, 20 Dec ~14:55]
44. Tests pick themselves from what changed (started)  [3e7, 20 Dec ~10:55]
45. Audit every feature ever added, web and phone (started)  [3b5, uncommitted, in the next APK]
46. Audit the phone and web for missing moves (started)  [3b1, motion.js waited for the page to settle]
47. Security checklist: apply what fits (started)  [3a6, web]
48. Re-check every queue item ever against the real code (started)  [1y1, 17 Dec ~14:11]
49. Honest built/live check: radio lyrics and others (started)  [1w9, 17 Dec ~13:30]

## 3. Look and feel: mockups first, phone first (29)

50. Theme colour follows the page (cover/station); one motion language, same web and phone  [3u9, 21 Dec ~21:12]
51. One accent colour: follow the page; Home follows Now Playing; never clash  [3u8, 21 Dec ~21:10]
52. Every page: spacing, grouping, long rows, the See-all/play/arrows row  [3u2, 21 Dec ~21:09]
53. Audio test page: improve  [3u0, 21 Dec ~21:07]
54. Retro mode up to today's standards  [3t9, 21 Dec ~21:06]
55. Lyrics highlight and visualizers feel cheap  [3t1, 21 Dec ~21:06]
56. Use the whole screen: no wasted space  [3s7, 21 Dec ~21:00]
57. Floating DJ: less in your face, hold for options  [3s6, 21 Dec ~21:00]
58. Better navigation: More is a dumping ground  [3r8, 21 Dec ~20:56]
59. Mobile first: every Android page better, Settings from the mockup  [3r7, 21 Dec ~20:56]
60. Remove the full-screen button by Stop (web); declutter; one quick motion set  [3r6, 21 Dec ~20:56]
61. Home picker (circle) rethink: fits the phone, one tap to play  [3r4, 21 Dec ~20:56]
62. Professional feel: learn from Spotify, keep FLACie's buttons  [3r3, 21 Dec ~20:56]
63. Much cleaner sign-in screen  [3r2, 21 Dec ~20:56]
64. Walk every page and button with you (Keep/Change)  [3p0, 21 Dec ~19:01]
65. Playlist header too tall  [3j9, 20 Dec ~22:47]
66. Pages that still look different: join the one design  [3h9, 20 Dec ~19:10]
67. Your TikTok video: work out what you want  [3h5, 20 Dec ~19:04]
68. Web: Now Playing background is the cover itself  [3h3a, 20 Dec ~17:33]
69. Every page puts its subject first  [3h0, 20 Dec ~16:56]
70. Motion as one built-in standard for every pop-up and page  [3f7, 20 Dec ~14:33]
71. Drag the Now Playing bar anywhere (free drag)  [3f5, 20 Dec ~14:26]
72. Phone animation fixes (EQ ring, pop-ups grow)  [3f3, 20 Dec ~14:20]
73. Laggy, inconsistent animations everywhere (started)  [3e8, web]
74. Prove the phone animations are in the beta (started)  [3b0, new moves-android.mjs, videos in C:/wt/android-shots/moves]
75. Phone animation picks (11 moments): built? (started)  [3a9, 19 Dec ~21:24]
76. Same animation rules on Now Playing and sub pages (started)  [2a6, 17 Dec ~15:42]
77. Animation picks: loading and scrolling (started)  [1y4, 17 Dec ~14:25]
78. Scrolling and hover animations (started)  [1w6, 17 Dec ~13:19]

## 4. Fits every screen, no clipping (the checking tool) (6)

79. The checking tool: every page, menu, pop-up, every size, web and mobile web  [3r5, 21 Dec ~20:56]
80. Zero clipping at every size  [3g7, 20 Dec ~16:53]
81. Automatic phone fit check on every build  [3g6, 20 Dec ~16:49]
82. New and old features fit any page and tablet automatically (started)  [3f1, 20 Dec ~12:51]
83. Fit tool faster and more thorough (started)  [3f0, 20 Dec ~11:30]
84. Fitting automatic for every screen size (started)  [3e9, 20 Dec ~11:28]

## 5. Cars: Android Auto and CarPlay (2)

85. Apple CarPlay  [3s0, 21 Dec ~20:57]
86. Android Auto: lag and inconsistency fixed, more added  [3r9, 21 Dec ~20:56]

## 6. iPhone and iPad (3)

87. Install through SideStore (decision)  [3r0, 21 Dec ~20:51]
88. Build iOS without a Mac, install by cable from Windows  [3q9, 21 Dec ~20:49]
89. IPhone/iPad version: home-screen web app first  [3q8, 21 Dec ~20:48]

## 7. Radio (7)

90. Radio easy to find; one status system (ad break etc.)  [3s5, 21 Dec ~21:00]
91. Radio still drops out for you (started)  [2c9, 2g2]
92. KISS DANCE shows only the station, not the song (started)  [2a9, 17 Dec ~15:52]
93. Web radio sound drops out (KISS DANCE) (started)  [1z8, 17 Dec ~15:28]
94. Own song shown over the radio's ad (started)  [1y0, 17 Dec ~14:06]
95. Radio ~15 s behind DAB (started)  [1w7, 17 Dec ~13:23]
96. Live radio wouldn't play; Lyrics tab bug  [1u4, 2d0]

## 8. Squad app and the 3 accounts (17)

97. Frank plain address + :8443 = FLACie; ntfy on :10000; phones use the plain one  [3w2, 21 Dec ~21:32]
98. Setup prompt: slim PCs, headless accounts, squad page with editable list  [3w1, 21 Dec ~21:30]
99. FLACie on frank's plain address (done)  [3w0, 21 Dec ~21:28]
100. Two addresses today: hms-jellyfin and frank  [3v8, 21 Dec ~21:26]
101. One public address, no port; strong login (Jellyfin + second step)  [3v7, 21 Dec ~21:26]
102. Reach the squad app through the Funnel?  [3v6, 21 Dec ~21:25]
103. Use LiveKit Agents for Jarvis (decision)  [3v5, 21 Dec ~21:23]
104. Jarvis kit with real context (answered: LiveKit)  [3v4, 21 Dec ~21:21]
105. Product demo + every feature listed, on the squad site  [3u1, 21 Dec ~21:07]
106. Plain names and order for asks, shown on the page  [3s9, 21 Dec ~21:01]
107. Jarvis: talks back, sit reps by voice and visuals  [3s2, 21 Dec ~20:57]
108. You set it up with Opus 5.6  [3q3, 21 Dec ~20:43]
109. Right skills and plugins on all 3 accounts  [3q2, 21 Dec ~20:43]
110. Watchdog every ~30 min, 5-word replies  [3q1, 21 Dec ~20:41]
111. 2 accounts on this PC, 1 on the NUC; slim both PCs  [3p8, 21 Dec ~20:40]
112. Quick prompts, the live sit-rep room, home page, phone friendly  [3p7, 21 Dec ~20:38]
113. Squad control app on frank (3 accounts, live view)  [3p5, 21 Dec ~20:36]

## 9. Repo, rules and notes (6)

114. '…' is guidance now, not a hard rule  [3w3, 21 Dec ~21:34]
115. Mockups as live interactive simulations with motion and 3D  [3v9, 21 Dec ~21:28]
116. Mockups: 5 versions, 10 for big pages  [3s8, 21 Dec ~21:00]
117. Private notes repo on frank + push check (go-ahead)  [3q6, 21 Dec ~20:46]
118. Keep repo public; move sensitive notes to frank  [3q5, 21 Dec ~20:45]
119. Rules cut to what matters (CLAUDE.md done)  [3p6, 21 Dec ~20:37]

## 10. Goals and decisions (guide the work) (3)

120. Rule: animations never delay what you tapped  [3u4, 21 Dec ~21:10]
121. Order: finish now, then the sweep, then the look  [3s3, 21 Dec ~21:00]
122. FLACie 1.5 out in about 2 weeks (~4 Jan)  [3q4, 21 Dec ~20:44]
