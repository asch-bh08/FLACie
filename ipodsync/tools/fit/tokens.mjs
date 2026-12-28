// fit.mjs --fix, the part that needs no browser: a text size written as a number, in a rule that already names its role by the role's family token, becomes the role's
// size token when the two are the same number today. Nothing changes on screen; the next change of the role's size reaches the rule too.
import fs from 'node:fs';
import path from 'node:path';

const SKIP = /^(retro|desk|ipod)/;   // fixed devices drawn on purpose
/** The role sizes the sheets define exactly once (a role redefined somewhere means different things in different places: left alone). */
export function roleSizes(texts) {
  const seen = new Map();
  for (const t of texts) for (const m of t.matchAll(/--k-type-([a-z]+)\s*:\s*([^;}]+)/g)) if (m[1] !== 'family') seen.set(m[1], [...(seen.get(m[1]) ?? []), m[2].trim()]);
  return new Map([...seen].filter(([, v]) => v.length === 1 && /^[\d.]+px$/.test(v[0])).map(([k, v]) => [k, v[0]]));
}
/** One stylesheet -> { text, changes: [{ line, was, now }] }. */
export function swap(text, sizes) {
  const changes = [];
  const out = text.replace(/\{[^{}]*\}/g, (body, at) => {
    const roles = [...new Set([...body.matchAll(/var\(--k-type-([a-z]+)-family\)/g)].map((m) => m[1]))];
    if (roles.length !== 1 || !sizes.has(roles[0])) return body;
    const role = roles[0], px = sizes.get(role).replace('.', '\\.'), token = `var(--k-type-${role})`;
    const now = body
      .replace(new RegExp(`(?<![-\\w])(font-size\\s*:\\s*)${px}(?=\\s*(;|\\}|!))`, 'g'), `$1${token}`)
      .replace(new RegExp(`((?<![-\\w])font\\s*:[^;}]*?(?<![\\d.\\w-]))${px}(?=(\\s*\\/\\s*[\\d.]+(px|em)?)?\\s+var\\(--k-type-${role}-family\\))`, 'g'), `$1${token}`);
    if (now !== body) {
      const a = body.split('\n'), b = now.split('\n'), first = text.slice(0, at).split('\n').length;
      a.forEach((was, i) => { if (was !== b[i]) changes.push({ line: first + i, was: was.trim(), now: b[i].trim() }); });
    }
    return now;
  });
  return { text: out, changes };
}
/** Every sheet of the folder; write false only says. Returns the diff as lines. */
export function fixTokens(dir, write = true) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.css') && !SKIP.test(f)), texts = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  const sizes = roleSizes(texts), diff = [];
  files.forEach((f, i) => {
    const r = swap(texts[i], sizes); if (!r.changes.length) return;
    if (write) fs.writeFileSync(path.join(dir, f), r.text);
    for (const c of r.changes) diff.push(`${f}:${c.line}`, `- ${c.was}`, `+ ${c.now}`);
  });
  return diff;
}
