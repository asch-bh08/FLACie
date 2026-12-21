// Git merge driver for the board files, used only by board-op.mjs while it rebases: node merge-driver.mjs <base> <ours> <theirs> (result goes in <ours>).
// Lists merge by whole lines (every line either side added stays, a line either side removed goes), so two asks added at the same spot never conflict.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function mergeLines(base, ours, theirs) {
  const L = (s) => s.split(/\r?\n/), b = new Set(L(base)), o = L(ours), t = L(theirs), tset = new Set(t);
  const out = o.filter((l) => !l.trim() || !b.has(l) || tset.has(l)), have = new Set(out);
  let after = -1;
  for (const l of t) {
    if (!l.trim()) continue;
    if (have.has(l)) { after = out.indexOf(l); continue; }
    if (b.has(l)) continue;   // ours removed it
    out.splice(++after, 0, l); have.add(l);
  }
  return out.join('\n');
}
export function mergeEdits(base, ours, theirs) {
  const P = (s) => { try { return JSON.parse(s); } catch { return {}; } }, b = P(base), o = P(ours), t = P(theirs), out = {};
  for (const k of ['names', 'order']) {
    out[k] = { ...o[k] };
    for (const id of new Set([...Object.keys(b[k] || {}), ...Object.keys(t[k] || {})])) {
      const was = JSON.stringify(b[k]?.[id]), now = JSON.stringify(t[k]?.[id]);
      if (was !== now) { if (now === undefined) delete out[k][id]; else out[k][id] = t[k][id]; }
    }
  }
  return JSON.stringify(out, null, 1) + '\n';
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [b, o, t] = process.argv.slice(2, 5).map((f) => fs.readFileSync(f, 'utf8'));
  fs.writeFileSync(process.argv[3], (o.trimStart().startsWith('{') ? mergeEdits : mergeLines)(b, o, t));
}
