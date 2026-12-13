# What the 10-11 Dec session knows that the repo doesn't (written 13 Dec for the new account)

This came from the session that ran 10 Dec 23:15 to 11 Dec ~16:00 (the overnight motion/remix/search work, b149.40, the faster FLAC upgrade). Everything it built is committed on `ui/living-sleeve` and pushed. The 12-13 Dec sessions have moved well past it, so the newest HANDOFF and the queue are the truth. This file only adds what isn't written anywhere else.

## Branches
- All my work went straight onto **ui/living-sleeve** and is merged and pushed. I have no branch of my own.
- Local worktrees still on this PC, left alone because they have uncommitted changes. **Don't delete them without the owner's OK.** Their branches are old, not merged and not needed for current work:
  - C:\wt\alexa (alexa/main-work), C:\wt\desk (release/beta71), C:\wt\r-compact, C:\wt\r-fonts, C:\wt\r-touch, C:\wt\scanfix (detached).
  - C:\FLACie\.claude\worktrees\agent-a27a107fe0f385774, agent-af1b21ddd922afe82 and low-signal-69e543: other sessions' agent worktrees, not mine to judge.
- On 11 Dec, with the owner's OK ("free as much space as you need"), I deleted:
  - 14 clean worktrees (their branches were kept);
  - the dist builds b140-b149.36;
  - the retro_square and retro_test emulators (flacie_phone and flacie_car were kept);
  - ~700 Temp installer folders.

## Built but not live or released
Nothing of mine. b149.40 (11 Dec 15:40) and the web at dda3175b went out, and later sessions shipped past both.

## Owner asks not in the queue
I checked my 11 Dec asks against docs/HANDOVER-RULES-AND-QUEUE.md: all are logged there (1b one accent, 1c faster FLAC, the search hierarchy, links, the ⋯ menu everywhere, motion much more, NP graphs/tabs, album art, Discover). Nothing to add.

## Decisions and preferences (some may already be in memory files)
- "Like Spotify" for search means how Spotify treats results, as one list where every song is just a song. It does NOT mean copying Spotify's layout (owner, 11 Dec morning).
- Disk space: the owner OK'd freeing whatever is needed, on C: and on frank (11 Dec).
- The owner reads things on their phone through Remote Control: put any question in the closing text, not only in a dialog.

## Server state I changed (frank), still in place on 13 Dec
- `/usr/local/bin/frank-health-watch.sh`: the system-disk alert is at 88% (was 95%). FLACie's cache janitor starts deleting covers and lyrics at 90% / under 12.5 GB free.
- `/usr/local/bin/slskd-watchdog.sh`: `exit 0` appended (backup `.bak-20261211`).
- The `flacie-remix` container (remix helper, 172.17.0.1:8093), with `--restart unless-stopped --memory 4g --cpus 4 --cpu-shares 256`. The full `docker run` line is in docs/HANDOFF-2026-12-11.md.

## Traps
- **The cache janitor ate the lyrics timing.** On 11 Dec frank fell under 12.5 GB free, and FLACie deleted every cached cover and all lyrics, including ~500 Whisper-timed (.sync) and by-ear (.made) lyrics.
  - 39cf6aa4 now keeps .sync, .made and .nudge.
  - Recovery from the disk (thin snapshot + debugfs on the Proxmox host) found nothing: the directory entries were zeroed. Don't try again.
  - Rerunning the timing is queue item 9 (no Claude usage needed).
  - Keep frank above 12.5 GB free; `docker builder prune` and old rollback images are the quick wins.
- **`pkill -f <pattern>` over ssh kills your own ssh shell** when the pattern is in your command line. Kill by PID.
- **A background agent kept re-sending its final report** (SubagentHandback) every few seconds after it finished. TaskStop on it fixes that; the work was already committed.
- **Flaky speed tests on this PC** fail whenever anything else is running, and pass alone or on a quiet machine:
  - HomeSpeedTests.Home_is_worked_out_quickly_for_a_big_library (~256-300 ms vs 250; fails even alone sometimes);
  - AlexaVoiceTests.Ten_thousand_songs_build_fast_and_query_fast (build ~1.5 s);
  - RecommendApiTests.Next_with_an_owner_sized_log_on_disk_answers_within_200_ms.
  Don't let them block a beta, but don't hide them: say so in the notes.
- **Old spec failures, not caused by recent work:** 1x-new-look:293 (failing since before 11 Dec) and 1i-download-tags:471 (Up next "Downloading" Autoplay rows, .q-pending 0 of 3, not investigated).
- **The FLAC upgrade's old stall** (fixed in dda3175b):
  - Unreadable old files were skipped without a note, so every pass re-probed them and went idle.
  - Now an unreadable song is pushed back an hour with a LastNote, and the worker runs 3 lanes.
  - On 12 Dec it stalled again for 9 hours after slskd's watchdog restart (team log, 12 Dec 20:10). If swaps stop, check `docker logs flacie-web | grep -A1 UpgradeWorker` first.
- The FLACie session and my session both edited NowPlaying.razor and living-sleeve.css on 11 Dec. Two sessions at once on Now Playing means checking `git status` before committing, and committing only your own named files.
- C:\FLACie-handover\ is a local copy of the 11 Dec rules, queue and memory, plus PROMPT-FOR-NEW-ACCOUNT.md. It is OLDER than the repo's docs/HANDOVER-RULES-AND-QUEUE.md: use the repo file.

## What I'd do next
1. Follow the newest HANDOFF (13 Dec) and the queue. They're newer than anything I know.
2. Check the FLAC upgrade is still swapping (frank logs), and how much of the library is FLAC now (the goal is 80%+).
3. Rerun the lyric timing for the ~500 lost songs (queue item 9), and confirm frank has 12.5 GB+ free first.
