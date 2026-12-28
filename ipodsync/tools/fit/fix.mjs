// fit.mjs --fix (4t2): a button, cover or gap of the wrong size is put right by itself, where that is safe: a line of CSS is tried on the open page, everything is measured
// again, and only one that takes the fault away and brings no other is written, beside the rule of the same class. What needs a choice of look is only reported.
import fs from 'node:fs';
import path from 'node:path';

const named = (sel) => /^[a-z0-9]+(\.[A-Za-z_][\w-]*)+$/.test(sel ?? '');
/** The lines worth trying for a fault, the smallest change first; none when its parts have no class to speak to them by,
 *  or when the odd one has a class of its own (its size may be meant). */
export function tries(fix) {
  if (!fix || fix.own || !named(fix.group) || !named(fix.unit) || !(fix.want >= 0)) return [];
  const w = Math.round(fix.want * 100) / 100, unit = `${cls(fix.group)} ${cls(fix.unit)}`;
  if (fix.what === 'gap') return [`${unit} { margin-left: 0; margin-right: 0; }`, `${cls(fix.group)} { column-gap: ${w}px; }`];
  if (fix.what === 'height') return [`${unit} { height: ${w}px; min-height: 0; }`];
  if (fix.what === 'width') return [`${unit} { width: ${w}px; min-width: 0; flex: none; }`];
  return [];
}
const cls = (sel) => sel.slice(sel.indexOf('.'));

const key = (f) => `${f.kind}|${f.detail.replace(/\d+(\.\d+)?/g, '#')}`;
/** Did it help? The fault is gone and nothing stands there that was not there before. */
export function better(before, after, fault) { const was = new Set(before.map(key)); return !after.some((f) => key(f) === key(fault)) && after.every((f) => was.has(key(f))); }
/** The same over a whole run (page, state and size count too): something got better and nothing got worse: ''. Else what is wrong with it. */
export function unhurt(before, after) { const k = (f) => [f.page, f.state, f.size, key(f)].join('|'), was = new Set(before.map(k)), now = new Set(after.map(k)); return [...now].find((x) => !was.has(x)) ?? (now.size < was.size ? '' : 'nothing better'); }
/** Did a button change its size that was right on that page and screen? Then the line is no repair but another look: says which ('' = none). Keys: page|np|size|row|number|button;
 *  wrongRow: page|np|size|row -> the faults of that row: there the odd one may change, and with an uneven gap all of them.
 *  The odd one of one screen may change on another too, where its row wraps and nobody sees it is odd (three figures, two in a row on a small phone): only to the size of its neighbours there. */
export function moved(now, trial, wrongRow) {
  const dims = ['width', 'height'], cut = (k) => { const [page, np, size, row, ...one] = k.split('|'); return { line: [page, np, size, row].join('|'), who: [page, np, row, ...one].join('|'), group: [page, np, size, row, one[0]].join('|') }; };
  const isOdd = (o, d, faults) => faults.some((f) => f.what === dims[d] && Math.abs(o[d] - f.want) > 2), odd = new Set();
  for (const [k, o] of now) { const c = cut(k), faults = wrongRow.get(c.line) ?? []; for (const d of [0, 1]) if (isOdd(o, d, faults)) odd.add(`${c.who}|${d}`); }
  const likeOthers = (k, size, d) => { const g = cut(k).group, rest = [...trial].filter(([x]) => x !== k && cut(x).group === g); return rest.length > 0 && rest.every(([, s]) => Math.abs(s[d] - size[d]) <= 1); };
  return [...trial].find(([k, size]) => {
    const o = now.get(k), faults = wrongRow.get(k.split('|').slice(0, 4).join('|')) ?? []; if (!o || faults.some((f) => f.what === 'gap')) return false;
    return dims.some((_, d) => Math.abs(o[d] - size[d]) > 1 && !isOdd(o, d, faults) && !(odd.has(`${cut(k).who}|${d}`) && likeOthers(k, size, d)));
  })?.[0] ?? '';
}

/** Where the line belongs: the stylesheet with the last rule of the group's own class, right after that rule. Null: no file speaks of it. */
export function place(sheets, rule) {
  const own = /^\.[\w-]+/.exec(rule)[0], start = new RegExp(`^${own.replace(/[-.]/g, '\\$&')}(?![\\w-])[^{}\\n]*\\{[^{}]*\\}`, 'gm');   // (a rule that begins its line: never inside an @media)
  for (const [file, text] of sheets) { const m = [...text.matchAll(start)].at(-1); if (m) return { file, at: m.index + m[0].length }; }
  return null;
}
/** Writes the lines; says for each where it went, or that it found no place. */
export function write(dir, rules) {
  const said = [];
  for (const rule of new Set(rules)) {
    const p = place(fs.readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]), rule);
    if (!p) { said.push(`no stylesheet has a place for: ${rule}`); continue; }
    const file = path.join(dir, p.file), t = fs.readFileSync(file, 'utf8'), nl = t.includes('\r\n') ? '\r\n' : '\n';
    fs.writeFileSync(file, `${t.slice(0, p.at)}${nl}${rule}   /* fit.mjs --fix: the size of the others in its row */${t.slice(p.at)}`); said.push(`${p.file}: ${rule}`);
  }
  return said;
}
