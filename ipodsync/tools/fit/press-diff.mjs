// Every button pressed on the last release and on today's code, on the same slow line: which answers later than it did (4u2).
//   node ipodsync/tools/fit/press-diff.mjs --old <press-times.json> --new <press-times.json>      the walk: tests/web-smoke/4u1-press-times.spec.ts with MEASURE_PRESSES
// Red = a button that answered in the browser itself and now waits for the server, or one that takes clearly longer. Exit 1 then.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Below this the browser answered by itself: the line in the walk takes 250 ms each way. */
export const OWN = 60, LATER = 150, NEVER = 1600;
/** (on a PC four times slower every answer comes later and moves more: only what is clearly later counts there.)
 *  Buttons of both walks that got slower, and how many both have. A button that answered nothing counts as [NEVER]. */
export function slower(old, now, busy = false) {
  const key = (x) => `${x.route}|${x.name}|${x.at}`, was = new Map(old.map((x) => [key(x), x.ms ?? NEVER])), out = []; let both = 0;
  for (const x of now) {
    const a = was.get(key(x)), b = x.ms ?? NEVER; if (a === undefined) continue; both++;
    if (busy ? b > Math.max(a, OWN) + 2 * LATER : a <= OWN ? b > OWN + 40 : b > a + LATER) out.push({ route: x.route, name: x.name, was: a, now: b });
  }
  return { both, out: out.sort((p, q) => (q.now - q.was) - (p.now - p.was)) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => process.argv[process.argv.indexOf('--' + n) + 1], read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const old = read(arg('old')), now = read(arg('new')), r = slower(old, now, process.argv.includes('--busy')), wait = (l) => l.filter((x) => (x.ms ?? NEVER) > OWN).length;
  for (const x of r.out.slice(0, 40)) console.log(`press: SLOWER ${x.route}: ${x.name}: ${x.was} -> ${x.now >= NEVER ? 'nothing seen' : x.now + ' ms'}`);
  console.log(`press: ${r.both} buttons on both, ${r.out.length} slower; waiting for the server: ${wait(old)} of ${old.length} then, ${wait(now)} of ${now.length} now`);
  if (r.both < 20) { console.log('FAILED: too few buttons to compare'); process.exit(2); }
  process.exit(r.out.length ? 1 : 0);
}
