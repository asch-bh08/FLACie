// Reads a trace of cold-start.mjs --trace (Android's method sampler, dual clock) and says where one thread's processor time went (4i2).
//   node cold-trace.mjs <file.trace> [--thread main] [--min 8 (ms)] [--depth 40] [--from 0 --to 99999 (ms of wall clock)] [--flat] [--grep com.ipodemu]
import fs from 'node:fs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, flag = (n) => process.argv.includes('--' + n);
const buf = fs.readFileSync(process.argv[2]), end = buf.indexOf('*end\n') + 5, head = buf.subarray(0, end).toString('utf8');
const part = (n) => (new RegExp(`\\*${n}\\n([\\s\\S]*?)(?=\\n\\*|$)`).exec(head)?.[1] ?? '').split('\n').filter(Boolean).map((l) => l.split('\t'));
const threads = new Map(part('threads').map(([id, n]) => [Number(id), n])), methods = new Map(part('methods').map((m) => [Number(m[0]), `${m[1]}.${m[2]}`]));
let at = end; if (buf.readUInt32LE(at) !== 0x574f4c53) throw new Error('not a trace');
const size = buf.readUInt16LE(at + 16) || 14; at += buf.readUInt16LE(at + 6);
const want = arg('thread', 'main'), from = Number(arg('from', 0)) * 1000, to = Number(arg('to', 1e6)) * 1000, stacks = new Map(), sums = new Map();
const root = { n: 'all', t: 0, kids: new Map() }, flat = new Map();
for (; at + size <= buf.length; at += size) {
  const tid = buf.readUInt16LE(at), v = buf.readUInt32LE(at + 2), cpu = buf.readUInt32LE(at + 6), wall = buf.readUInt32LE(at + 10), name = threads.get(tid) ?? String(tid);
  let s = stacks.get(tid); if (!s) stacks.set(tid, s = { st: [root], cpu, seen: new Map() });
  const d = Math.max(0, cpu - s.cpu); s.cpu = cpu; if (wall >= from && wall <= to) {
    sums.set(name, (sums.get(name) ?? 0) + d);
    if (name === want && d) { for (const x of new Set(s.st)) x.t += d; for (const n of new Set(s.st.map((x) => x.n))) flat.set(n, (flat.get(n) ?? 0) + d); }
  }
  if (name !== want) continue;
  const m = methods.get((v & ~3) >>> 0) ?? String(v), top = s.st[s.st.length - 1];
  if ((v & 3) === 0) { let k = top.kids.get(m); if (!k) top.kids.set(m, k = { n: m, t: 0, kids: new Map() }); s.st.push(k); } else if (s.st.length > 1) s.st.pop();
}
const ms = (t) => (t / 1000).toFixed(1).padStart(8), min = Number(arg('min', 8)) * 1000, deep = Number(arg('depth', 40)), only = arg('grep', '');
console.log('threads: ' + [...sums].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([n, t]) => `${n} ${Math.round(t / 1000)}`).join(', '));
if (flag('flat')) { for (const [n, t] of [...flat].filter(([n, t]) => t >= min && n.includes(only)).sort((a, b) => b[1] - a[1]).slice(0, 120)) console.log(ms(t), n); }
else (function show(x, d) { if (x.t < min || d > deep) return; const kids = [...x.kids.values()].sort((a, b) => b.t - a.t); if (!(kids.length === 1 && x.t - kids[0].t < min / 4)) console.log(ms(x.t), ' '.repeat(d) + x.n); for (const k of kids) show(k, d + (kids.length === 1 ? 0 : 1)); })(root, 0);
