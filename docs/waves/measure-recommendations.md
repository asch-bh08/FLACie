# Recommendations, measured on real listening (16 Dec 2026, queue 1r1)

From a read-only copy of the server's data, with `ipodsync/tools/receval` (RECEVAL_FEATURES=<prefix> writes every play with what was known of the
song just before it and how it ended). The owner's log: 2212 plays, 25 Oct to 16 Dec.

## What was wrong
- Autoplay's own picks: 31 % finished, 57 % skipped. Songs never finished before: 18 % finished, 70 % skipped. Songs finished before: about half.
- What tells a finish from a skip (0.5 = nothing, 1 = always right), over Autoplay's picks: plays of the song itself 0.73, lately played 0.71, similar
  sound 0.58, its artist played a lot **0.39**, its genre played a lot **0.34**. The score added those last two as if they meant "likes this song".

## What changed (Engine.QueueWeights, web and phone, as both ask the server)
Only the song's own plays count as liking it in a queue, for more (0.5), and what is played lately adds 0.3. Home's picks keep their weights.
- Score against how plays ended: 0.59 to about 0.70 over Autoplay's picks; 0.62 to 0.68 over all plays (skips made while hunting left out).
- The song really played next in the top ten: 54 to 63 of 400 (the second measure, which the change was not chosen on).
- These are replays of old listening. Check again with new plays after a week: is Autoplay's 57 % skipped lower?

## Next, in order
1. After a week: the same two tables. If songs new to the person are still skipped 70 %, let each person's own answer set the new-song share (now 0.2).
2. The car: 1206 of the 2212 plays, 46 % skipped, and about two thirds of them say nothing about where they came from (context empty). Send the context
   from Android Auto, else Autoplay can't learn from the place it is used most. (phone)
3. Home's rows: the same table for plays begun from Home (138 so far: 47 % finished, 38 % skipped).
4. Taste from other services as a starting signal that fades as real listening grows: needs the owner to choose the services (sign-in or an exported file).
