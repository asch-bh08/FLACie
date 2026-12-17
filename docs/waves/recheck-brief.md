# Full re-check brief (queue 2c8, owner 17 Dec ~23:20: "niether are trust worthy please que a FULL recheck")

Redo docs/waves/phone-gaps-check.md and docs/waves/whole-list-check.md from scratch. The first pass judged the code against Claude's own notes, so
items such as 1r2 passed although the owner's examples don't work. This time:

1. Read the item's QUOTED owner words only (and any later owner words that change it). Ignore every [bracketed note], ticked box, commit message
   and "done"/"live"/"phone coded" label: they are what is being checked.
2. Split the words into every separate thing asked, including examples the owner gave ("like this ..." sentences are tests that must work).
3. For each thing: find the code that does it on EACH platform it is for (web: ipodsync/src; phone: android/app/src/main/java). Give file:line.
   No file:line, no DONE. "Code exists" is not enough: read it and say whether it does what the words ask, with the owner's example walked through.
4. Web: is it in what runs on frank? (`ssh root@frank 'docker inspect flacie-web --format "{{.Config.Image}}"'` and the deploy log
   C:/FLACie-handoff/ship-web.log give the live commit; `git merge-base --is-ancestor <commit> <live>`.) Phone: in a released beta
   (`git tag --contains <commit>` shows v1.0.0-b149.N).
5. Verdict per thing and per item: DONE (both platforms, released) / PART (say which part, which platform) / NOT DONE / STALE NOTE (the note says
   otherwise) / NEEDS OWNER / CAN'T TELL (needs a real run: name the test that would settle it).
6. Read only. Never edit code or the queue. Never reach the real Jellyfin; ssh to frank only for the read above.

Split: three Sonnet agents, a third of the queue each (by line). Opus then re-checks every PART and CAN'T TELL, and every DONE on a DJ, radio or
"every page" item (the wide ones are where the first pass went wrong). Output: counts and a grouped gap list at the top, the full table below.
Commit those two files only.
