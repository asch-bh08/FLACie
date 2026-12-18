# The slim iPod engine against the full one (2d3)

The owner, 17 Dec: "keep all feartures in this flacie app remebr just test the ipod shit". The phone ships the
slim engine (TrimMode full, ca3d2f9c: 20 MB instead of 32 MB). This runs the same iPod requests through both
engines on the emulator, against a fake iPod, and compares every reply.

1. `bash build-x64.sh slim` and `bash build-x64.sh full` in WSL (needs the NDK with its x86_64 libraries): the
   emulator can't run the phone's arm64 engine ("instruction sets not supported"), so both are built for x86_64
   from the same code. Build `call64` from call.c with the NDK's x86_64 clang.
2. A fake iPod in `root/`: `python ../make_fixture.py root/iPod_Control/iTunes/iTunesDB`, a SysInfo with a model
   and FireWire id, and any small MP3 at Music/F00/ABCD.mp3, F01/EFGH.mp3 and F02/IJKL.mp3 (the write check wants
   the song files there). Put `song.mp3` and the x86_64 `libe_sqlite3-x64.so` (from the SQLitePCLRaw Android aar) beside it.
3. `powershell -File go.ps1` starts the emulator, runs run.mjs and closes the emulator.

18 Dec 06:30: 14 replies compared. Every write the phone may make (create, rename, delete a playlist, add,
remove, reorder songs in it, ratings, song details) succeeded on both engines, and both left the same iPod:
the databases differ in one byte, the time a song was added to a playlist (the runs were 9 s apart).
