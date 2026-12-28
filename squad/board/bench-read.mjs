// The measured numbers of the app before and after, for the Hub's Progress room (4h3). Read from docs/BENCHMARKS.md, docs/TIME-SAVERS.md and the size check's
// list of known problems (ipodsync/tools/fit/baseline.txt); nothing is typed in by hand. Prints JSON:
//   {versions:[{app:'web'|'phone', name, rows:[{kind, what, before, after, was, on, how, says}]}], tools:[{day, waste, built, before, after}]}
// A new table in BENCHMARKS.md shows by itself: a heading with its date, one line on how it was measured, columns Before (or a date) and After (or Now).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO } from './lib.mjs';

export const KINDS = ['start', 'open', 'scroll', 'memory', 'tests', 'size', 'other'];
const plain = (t) => t.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim(), DAY = /\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
export function kindOf(what, title = '') {
  if (/memory/i.test(what)) return 'memory'; if (/scroll/i.test(`${what} ${title}`)) return 'scroll'; if (/busy|processor/i.test(what)) return 'other';
  if (/\btests?\b.*passed/i.test(what)) return 'tests'; if (/size problem/i.test(what)) return 'size';
  if (/drawn|\bopen\b|server answers|results seen|first visit/i.test(what) || /another page/i.test(title)) return 'open';
  return /\bstart\b|sign-in|whole library/i.test(what) ? 'start' : 'other';
}
// "364 to 378 MB" is [364, 378]; "822 KB, 208 requests" is two units. What stands in brackets, or after a colon or semicolon, is said about the number.
function numbers(t) {
  const out = {}, all = [...t.replace(/\([^)]*\)/g, '').split(/[;:]/)[0].matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(ms|s|KB|MB|GB|%|requests|tests)?(?![\w.])/g)]; let unit = '';
  for (const m of all.reverse()) { unit = m[2] ?? unit; const [u, x] = { s: ['ms', 1000], GB: ['KB', 1048576], MB: ['KB', 1024] }[unit] ?? [unit, 1]; (out[u] ??= []).unshift(Number(m[1].replaceAll(',', '')) * x); }
  return out;
}
/** better, worse, same (no clear difference) or null (nothing to compare). What the file itself says wins; else lower is better, and numbers that overlap say nothing. */
export function verdict(before, after, kind) {
  if (after && /\b(no better|the same|no answer|within the spread|disagree)\b/i.test(after)) return 'same'; if (after && /\b(slower|worse)\b/i.test(after)) return 'worse';
  if (!before || !after) return null; const a = numbers(before), b = numbers(after), units = Object.keys(a).filter((u) => b[u]); if (!units.length) return null;
  const one = units.map((u) => { const x = a[u], y = b[u]; if (x.length === y.length) { const d = x.map((v, i) => Math.sign(y[i] - v)); return d.every((v) => v <= 0) && d.includes(-1) ? -1 : d.every((v) => v >= 0) && d.includes(1) ? 1 : 0; } return Math.max(...y) < Math.min(...x) ? -1 : Math.min(...y) > Math.max(...x) ? 1 : 0; });
  const way = one.every((v) => v === one[0]) ? one[0] * (kind === 'tests' ? -1 : 1) : 0; return way < 0 ? 'better' : way > 0 ? 'worse' : 'same';
}
/** How big the difference is, in words (4i2): "3x faster", "26% less", "14% slower". From the first number both sides have; null when it cannot be said. */
export function jump(before, after, says, kind) {
  if (!before || !after || !['better', 'worse'].includes(says) || kind === 'tests') return null; const a = numbers(before), b = numbers(after), u = Object.keys(a).find((k) => b[k]); if (u === undefined) return null;
  const x = a[u][0], y = b[u][0], time = u === 'ms'; if (!(x > 0) || (says === 'better' ? y >= x : y <= x)) return null; if (y === 0) return 'Gone';
  const f = says === 'better' ? x / y : y / x, t = f >= 9.5 ? Math.round(f) : Math.round(f * 10) / 10, p = Math.round(Math.abs(y - x) / x * 100); if (p < 1) return null;
  return f >= 2 ? `${t}x ${says === 'better' ? (time ? 'faster' : 'less') : time ? 'slower' : 'more'}` : `${p}% ${says === 'better' ? (time ? 'quicker' : 'less') : time ? 'slower' : 'more'}`;
}
/** Every table under its headings: [{path:[h1, h2, h3], text, head, rows}]. text = what stands between the heading and the table. */
function tablesOf(md) {
  const out = [], at = []; let text = [], table = null; const intro = [];
  for (const l of [...md.split(/\r?\n/), '']) {
    const h = /^(#{1,3}) (.*)$/.exec(l); if (h) { const n = h[1].length; at.length = n - 1; at[n - 1] = plain(h[2]); intro.length = n; intro[n - 1] = ''; text = []; table = null; continue; }
    if (/^\|/.test(l)) { const c = l.split('|').slice(1, -1).map(plain); if (!table) out.push(table = { path: [...at], intro: [...intro], head: c, rows: [] }); else if (!c.every((x) => /^:?-+:?$/.test(x))) table.rows.push(c); continue; }
    if (table && l.trim()) table = null; if (!table && at.length && l.trim()) { text.push(l); if (!out.some((t) => t.path.join() === at.join())) intro[at.length - 1] = plain(text.join(' ')); }
  }
  return out;
}
const device = (t) => (/emulator/i.test(t) ? `emulator${/GitHub/.test(t) ? ' on a GitHub machine' : ''}` : /GitHub/.test(t) ? 'GitHub machine' : /\bNUC\b/.test(t) ? 'NUC' : /live server/i.test(t) ? 'live server' : null);
export function benchFrom(md, known = '') {
  const versions = new Map(), put = (app, name, row) => { const k = `${app}|${name}`; if (!versions.has(k)) versions.set(k, { app, name, rows: [] }); versions.get(k).rows.push(row); };
  for (const t of tablesOf(md)) {
    const b = t.head.findIndex((h, i) => i && (/^before$/i.test(h) || new RegExp(`^${DAY.source}$`).test(h))), a = t.head.findIndex((h, i) => i && i !== b && /^(after|now)$/i.test(h)), why = t.head.findIndex((h) => /^what it was/i.test(h)); if (a < 0) continue;
    const title = t.path.slice(1).filter(Boolean).join(' '), app = /phone/i.test(t.path[1] ?? '') ? 'phone' : 'web', own = t.intro.slice(1).filter(Boolean).at(-1) || t.intro[0] || '';
    const from = /before = (.*?)(?:, (?:just|after)|\. )/i.exec(own)?.[1], to = /after = (.*?)(?:\. |\.?$)/i.exec(own)?.[1], beta = /\bb\d+(?:\.\d+)?\b/.exec(to ?? '')?.[0], day = DAY.exec(t.path.at(-1))?.[0] ?? DAY.exec(title)?.[0] ?? DAY.exec(to ?? '')?.[0] ?? null;
    const was = b < 0 ? null : DAY.test(t.head[b]) ? t.head[b] : /\bb\d+(?:\.\d+)?\b/.exec(from ?? '')?.[0] ?? DAY.exec(from ?? '')?.[0] ?? 'the version before';
    for (const r of t.rows) {
      const before = b < 0 ? null : r[b] || null, after = r[a] || null, kind = kindOf(r[0], title); if (!r[0] || (!before && !after)) continue;
      put(app, beta ?? day ?? 'No date', { kind, what: r[0], before, after, was, on: [day, device(own) ?? 'device not written down'].filter(Boolean).join(', '), how: own.slice(0, 600), says: verdict(before, after, kind), by: jump(before, after, verdict(before, after, kind), kind), part: t.path.slice(1).at(-1) ?? null, ...(why > 0 && r[why] && { why: r[why] }) });
    }
  }
  const size = known.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).length, seen = /known on (\d{4})-(\d\d)-(\d\d)/.exec(known);
  if (seen) { const day = `${Number(seen[3])} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][seen[2] - 1]}`; put('web', day, { kind: 'size', what: 'Size problems known', before: null, after: String(size), was: null, part: null, on: `${day}, the size check`, how: 'The size check looks at every page in 11 window sizes. These are the ones it lets through until they are fixed.', says: null }); }
  return [...versions.values()];
}
export const toolsFrom = (md) => tablesOf(md).flatMap((t) => t.rows.filter((r) => r.length >= 6).map(([day, , waste, built, before, after]) => ({ day, waste, built, before, after })));
export function readProgress(repo = REPO) {
  const read = (f) => { try { return fs.readFileSync(path.join(repo, f), 'utf8'); } catch { return ''; } };
  return { versions: benchFrom(read('docs/BENCHMARKS.md'), read('ipodsync/tools/fit/baseline.txt')), tools: toolsFrom(read('docs/TIME-SAVERS.md')) };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(JSON.stringify(readProgress()));
