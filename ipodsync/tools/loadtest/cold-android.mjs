// cold-start.mjs as a walk on GitHub's emulators (4i2): the last release and this build take turns on one emulator, so the machine cannot decide the answer.
//   node squad/test/check.mjs --walk "cold-android.mjs --old v1.0.0-b149.111" "cold-android.mjs --modes installed --turns 1 --starts 2 --trace 3" --no-wait
// --turns 2: each build this many times, one after the other. Everything else goes to cold-start.mjs as it is (--starts, --modes, --stacks, --trace, --items).
import fs from 'node:fs';
import path from 'node:path';
import { adb, requireEmulator, setAdb } from './adbui.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const tag = arg('old', ''), shots = arg('shots', '/tmp/shots'), dir = '/tmp/apk', turns = Number(arg('turns', 2));
setAdb(arg('adb', '')); requireEmulator(); fs.mkdirSync(shots, { recursive: true });
const one = [['new', path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.apk')))]];
if (tag) {
  if (!/^v[0-9a-z.-]+$/.test(tag)) { console.log('FAIL not a release: ' + tag); process.exit(1); }
  const r = await fetch(`https://github.com/asch-bh08/FLACie/releases/download/${tag}/FLACie-${tag.replace(/^v(\d+\.\d+)\.\d+/, '$1')}.apk`); if (!r.ok) { console.log(`FAIL ${tag} could not be fetched: ${r.status}`); process.exit(1); }
  const old = path.join(shots, '..', 'old.apk'); fs.writeFileSync(old, Buffer.from(await r.arrayBuffer())); one.unshift(['old', old]);
}
adb(['uninstall', 'app.flacie'], { quiet: true });
process.argv.push('--apks', Array.from({ length: turns }, () => one).flat().map(([n, f]) => `${n}=${f}`).join(','));
await import('./cold-start.mjs');
