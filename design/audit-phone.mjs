// The phone half of the design audit, from the source (no emulator needed): every padding, gap and font size in the phone's screens that is
// not on design/tokens.json's scales, by file, so "every page feels like a different app" (owner, 30 Nov) becomes a short list to work
// through. `node design/audit-phone.mjs` writes docs/audit/phone.md and prints one line; `--max N` exits 1 when more than N values are off
// (a gate once the phone is moved onto the scales).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const t = JSON.parse(fs.readFileSync(path.join(root, 'design/tokens.json'), 'utf8'));
const dir = path.join(root, 'android/app/src/main/java/com/ipodemu/player');

const spaceOk = new Set([0, 1, 2, ...t.space.gaps, t.space.page.phone, t.space.section.phone, t.space.card]);
const roles = Object.entries(t.type).filter(([k, v]) => v && typeof v === 'object' && k !== 'families');
const typeOk = new Set(roles.map(([, v]) => v.phone));

const kinds = [
  // padding(...= N.dp), spacedBy(N.dp), Spacer(height/width(N.dp)): spacing
  ['space', /\b(?:padding\([^)]*?|spacedBy\(|Spacer\(Modifier\.(?:height|width)\()(\d+(?:\.\d+)?)\.dp/g, spaceOk],
  // fontSize = N.sp, size = Nf in the kit's text helpers: type
  ['type', /\bfontSize = (\d+(?:\.\d+)?)\.sp/g, typeOk],
];

const off = { space: new Map(), type: new Map() };
let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.kt') && !x.startsWith('Kit'))) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  for (const [kind, re, ok] of kinds) {
    for (const m of src.matchAll(re)) {
      // (the "padding(...)" match may hold several values: check each N.dp in it)
      const vals = kind === 'space' && m[0].startsWith('padding') ? [...m[0].matchAll(/(\d+(?:\.\d+)?)\.dp/g)].map((x) => +x[1]) : [+m[1]];
      for (const v of vals) {
        if (ok.has(v)) continue;
        total++;
        const k = `${v}`; if (!off[kind].has(k)) off[kind].set(k, new Map());
        off[kind].get(k).set(f, (off[kind].get(k).get(f) ?? 0) + 1);
      }
    }
  }
}

const list = (m) => [...m].sort((a, b) => [...b[1].values()].reduce((x, y) => x + y, 0) - [...a[1].values()].reduce((x, y) => x + y, 0))
  .map(([v, files]) => `- **${v}**: ${[...files.values()].reduce((x, y) => x + y, 0)} uses: ${[...files].sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} ${n}`).join(', ')}`);
const md = ['# Design audit (phone source)', '',
  `Made by design/audit-phone.mjs on ${new Date().toISOString().slice(0, 10)}. Spacing scale (dp): ${[...spaceOk].filter((v) => v > 2).sort((a, b) => a - b).join(', ')}. Type (sp): ${[...typeOk].sort((a, b) => a - b).join(', ')}.`, '',
  `## Spacing off the scale (${[...off.space.values()].reduce((n, m) => n + [...m.values()].reduce((x, y) => x + y, 0), 0)} uses)`, ...list(off.space), '',
  `## Font sizes off the type roles (${[...off.type.values()].reduce((n, m) => n + [...m.values()].reduce((x, y) => x + y, 0), 0)} uses)`, ...list(off.type), ''];
fs.mkdirSync(path.join(root, 'docs/audit'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/audit/phone.md'), md.join('\n'));
console.log(`phone audit: ${total} values off the scales (docs/audit/phone.md)`);
const max = process.argv.indexOf('--max');
if (max > 0 && total > +process.argv[max + 1]) process.exit(1);
