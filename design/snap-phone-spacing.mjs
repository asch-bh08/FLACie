// Moves the phone's paddings and gaps onto design/tokens.json's spacing scale, file by file (owner, 30 Nov: every page had its own spacing).
// `node design/snap-phone-spacing.mjs SettingsUi.kt AccountUi.kt ...` rewrites those files; `--dry` only prints what would change.
// Each off-scale value goes to its step (6→8, 10→12, 14→16, 18 and 20→16 the page margin, 22→24, 3 and 5→4); anything over 32 dp is a
// layout size, not spacing, and is left alone. Run design/audit-phone.mjs after, then the phone's tests and the screen walk.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'android/app/src/main/java/com/ipodemu/player');
const step = { 3: 4, 5: 4, 6: 8, 10: 12, 14: 16, 18: 16, 20: 16, 22: 24 };
const dry = process.argv.includes('--dry');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let total = 0;
for (const f of files) {
  const p = path.join(dir, f);
  let src = fs.readFileSync(p, 'utf8'), n = 0;
  const snap = (s) => s.replace(/(\d+)\.dp/g, (m, v) => (step[+v] ? (n++, `${step[+v]}.dp`) : m));
  src = src.replace(/\bpadding\([^)]*\)/g, snap).replace(/\bspacedBy\(\d+\.dp/g, snap).replace(/\bSpacer\(Modifier\.(?:height|width)\(\d+\.dp/g, snap);
  total += n;
  console.log(`${f}: ${n}`);
  if (!dry && n) fs.writeFileSync(p, src);
}
console.log(`${dry ? 'would move' : 'moved'} ${total} values onto the scale`);
