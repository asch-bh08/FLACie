// fit.mjs --fix (4t2): a button, cover or gap of the wrong size is put right by itself, where that is safe: a line of CSS is tried on the open page, everything is measured
// again, and only one that takes the fault away and brings no other is written, beside the rule of the same class. What needs a choice of look is only reported.
import fs from 'node:fs';
import path from 'node:path';

const named = (sel) => /^[a-z0-9]+(\.[A-Za-z_][\w-]*)+$/.test(sel ?? '');
/** The lines worth trying for a fault, the smallest change first; none when its parts have no class to speak to them by. */
export function tries(fix) {
  if (!fix || !named(fix.group) || !named(fix.unit) || !(fix.want >= 0)) return [];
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
