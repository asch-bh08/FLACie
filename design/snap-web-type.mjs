// Moves the web's small hand-typed font sizes onto design/tokens.json's type roles (owner, 30 Nov: "so many different fonts"). The near-misses the
// design audit found become the role's variable: 12, 12.5 and 13.5px are meta (--k-type-meta), 10, 10.5 and 11.5px are label (--k-type-label).
// 14px and up are left alone: which role a bigger text is (item, body, section) needs a look, not a rule. The Retro skins (ipod, desk, retro)
// copy real devices and are left alone too, and so is the picture-in-picture window's mini-player.css (its window has no kit.css). `node design/snap-web-type.mjs [--dry]`; then the design audit and the layout specs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'ipodsync/src/FLACie.Server/wwwroot');
const skip = new Set(['kit.css', 'mini-player.css', 'ipod.css', 'ipod-touch.css', 'desk.css', 'retro.css', 'design-j-retro.css']);
const role = { '12': 'meta', '12.5': 'meta', '13.5': 'meta', '10': 'label', '10.5': 'label', '11.5': 'label' };
const dry = process.argv.includes('--dry');
let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.css') && !skip.has(x))) {
  const p = path.join(dir, f);
  let src = fs.readFileSync(p, 'utf8'), n = 0;
  // font-size: Npx, and the size inside a font shorthand ("font: 600 12.5px/1.2 ...")
  src = src.replace(/(font-size:\s*)(\d+(?:\.\d+)?)px/g, (m, a, v) => role[v] ? (n++, `${a}var(--k-type-${role[v]})`) : m)
    .replace(/(font:\s*(?:[\w-]+\s+)*?)(\d+(?:\.\d+)?)px(\/[\d.]+)?/g, (m, a, v, lh) => role[v] ? (n++, `${a}var(--k-type-${role[v]})${lh ?? ''}`) : m);
  if (n) { console.log(`${f}: ${n}`); total += n; if (!dry) fs.writeFileSync(p, src); }
}
console.log(`${dry ? 'would move' : 'moved'} ${total} font sizes onto the type roles`);
