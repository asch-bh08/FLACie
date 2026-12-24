// Android's sampling trace (am profile start --sampling), summed up: where the app's own thread spent its time. By itself: the method the time was spent in;
// whole: the method and all it called. No other tool needed (list-scroll-android.mjs, 4i2).
//   node trace-top.mjs songs.trace [lines] [smallest % in the tree of calls]
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function top(buf, lines = 70, least = 1.5) {
  const cut = buf.indexOf('*end\n'), head = buf.subarray(0, cut).toString('utf8'), names = new Map(), threads = new Map(); let part = '';
  for (const l of head.split('\n')) {
    if (l.startsWith('*')) { part = l.slice(1); continue; }
    const f = l.split('\t');
    if (part === 'threads') threads.set(+f[0], f[1]);
    if (part === 'methods' && f.length > 2) names.set(parseInt(f[0], 16), `${f[1].replace(/^(androidx|kotlinx?|com)\./, (m) => m[0] + '.')}.${f[2]}`);
  }
  let o = cut + 5; if (buf.toString('latin1', o, o + 4) !== 'SLOW') throw new Error('not a trace');
  const ver = buf.readUInt16LE(o + 4) & 0xff; const from = o + buf.readUInt16LE(o + 6), size = ver >= 3 ? buf.readUInt16LE(o + 16) : 10;
  const main = [...threads].find(([, n]) => n === 'main')?.[0], self = new Map(), whole = new Map(), stack = [], tree = { t: 0, by: new Map() }; let last = 0, total = 0;
  const add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
  for (o = from; o + size <= buf.length; o += size) {
    if (buf.readUInt16LE(o) !== main) continue;
    const v = buf.readUInt32LE(o + 2), act = v & 3, id = (v & ~3) >>> 0, t = buf.readUInt32LE(o + 6), d = Math.max(0, t - last); last = t;
    // the thread's own processor clock: waiting for the next frame counts nothing
    if (stack.length) { total += d; add(self, stack[stack.length - 1], d); for (const m of new Set(stack)) add(whole, m, d); let n = tree; for (const m of stack) { if (!n.by.has(m)) n.by.set(m, { t: 0, by: new Map() }); n = n.by.get(m); n.t += d; } }
    if (act === 0) stack.push(id); else { const i = stack.lastIndexOf(id); if (i >= 0) stack.length = i; }
  }
  const table = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(100 * v / total).toFixed(1).padStart(6)}%  ${names.get(k) ?? k.toString(16)}`).join('\n');
  // who called whom: a method that only hands on to one other is left out
  const out = []; const walk = (n, deep) => { for (const [k, c] of [...n.by].sort((a, b) => b[1].t - a[1].t)) { if (100 * c.t / total < least) break; const big = [...c.by.values()].some((x) => x.t > .97 * c.t); if (!big) out.push(`${' '.repeat(deep)}${(100 * c.t / total).toFixed(1)}% ${names.get(k) ?? k.toString(16)}`); walk(c, big ? deep : deep + 1); } }; walk(tree, 0);
  return `the app thread worked ${(total / 1000).toFixed(0)} ms\nby itself\n${table(self, lines)}\nwhole\n${table(whole, lines * 5)}\ncalls\n${out.join('\n')}\n`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(top(fs.readFileSync(process.argv[2]), Number(process.argv[3] ?? 70), Number(process.argv[4] ?? 1.5)));
