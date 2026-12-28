// The phone's buttons, this version beside the last release (4u1, 4u2): node squad/test/phone-presses.mjs <presses.txt before> <presses.txt now>
// Both lists come from PhoneFitTest.presses with FIT_PRESS=all. A button that shows its press more than one frame later than before is red (exit 1).
import { readFileSync } from 'node:fs';
export function read(text) {
  const out = new Map();
  for (const line of text.split(/\r?\n/)) {
    const p = line.split(' | '); if (p.length < 3) continue;
    const m = /press in frame (\d+)/.exec(p[2]);
    out.set(p[0] + ' ' + p[1].trim().replace(/ \d+x\d+$/, ''), m ? +m[1] : p[2].includes('not shown') ? 99 : null);   // (null: a picture that moves by itself says nothing)
  }
  return out;
}
export const slower = (before, now) => [...now].filter(([k, v]) => v !== null && before.get(k) != null && v > before.get(k) + 1).map(([k, v]) => `${k}: frame ${before.get(k)} before, ${v === 99 ? 'not shown' : 'frame ' + v} now`);
if (process.argv[2]?.endsWith('.txt')) {
  const [b, n] = [2, 3].map((i) => read(readFileSync(process.argv[i], 'utf8'))), bad = slower(b, n);
  console.log(`${[...n.keys()].filter((k) => b.has(k)).length} buttons in both, ${bad.length} slower`); bad.forEach((x) => console.log(x)); process.exit(bad.length ? 1 : 0);
}
