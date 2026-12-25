// One cover gives one colour wherever the phone opens it (1o6, 25 Dec): the mock library wears a real album's cover, so the album of the library, a playlist of its
// songs and that very album found online (and its song) must leave the very same colour in the tabs. Read from the screen's own pixels.
//   node squad/test/check.mjs --walk "one-colour-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sleep, setAdb, dump, label, tapAt, tapNode, typeText, key, shot, waitUi } from './adbui.mjs';
import { signIn, dismissGuide, dumpSure, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';
import { freePort } from './radio-lab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', '.'); setAdb(arg('adb', '')); requireEmulator(); fs.mkdirSync(SHOTS, { recursive: true });
let bad = 0, n = 0; const words = () => (dump() ?? []).map(label).filter(Boolean).slice(0, 14).join(' | ');
const check = (name, yes, info = '') => { n++; if (!yes) { bad++; shot(path.join(SHOTS, `failed-${n}.png`)); } console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); return yes; };
const done = () => { console.log(`one-colour: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };

// a purple cover, the same file for the library and for the catalogue
const ALBUM = { title: 'Currents', artist: 'Tame Impala', song: 'Let It Happen' }, file = path.join(SHOTS, 'cover.jpg');
const hit = (await (await fetch(`https://api.deezer.com/search/album?limit=5&q=${encodeURIComponent(`${ALBUM.artist} ${ALBUM.title}`)}`)).json()).data?.find((a) => a.title === ALBUM.title);
if (!check('the catalogue has the album', !!hit)) done();
fs.writeFileSync(file, Buffer.from(await (await fetch(hit.cover_medium)).arrayBuffer()));
const PORT = await freePort(), MOCK = `http://127.0.0.1:${PORT}`;
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '60', '--nopic', '0', '--cover', file], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__theirs?public=1&n=6&name=${encodeURIComponent('Paper Planes')}`);

/** The chosen tab's colour: the strongest colour in the row of tabs, as r,g,b. */
function tabColour() {
  const b = adb(['exec-out', 'screencap'], { buffer: true, timeout: 30000 }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), off = b.length - w * h * 4;
  const t = (dump() ?? []).filter((x) => /^(Home|Search|Library|Settings)$/.test(label(x)) && x.cy > h * .85); if (!t.length) return null;
  const y1 = Math.min(...t.map((x) => x.y1)), y2 = Math.min(h, Math.max(...t.map((x) => x.y2))), seen = new Map();
  for (let y = y1; y < y2; y++) for (let x = 0; x < w; x++) { const i = off + (y * w + x) * 4, d = Math.max(b[i], b[i + 1], b[i + 2]) - Math.min(b[i], b[i + 1], b[i + 2]); if (d < 40) continue; const k = `${b[i]},${b[i + 1]},${b[i + 2]}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  return [...seen].sort((p, q) => q[1] - p[1])[0]?.[0].split(',').map(Number) ?? null;
}
/** Once it stands still (it fades). */
async function colour() { let was = null; for (let i = 0; i < 12; i++) { await sleep(1000); const c = tabColour(); if (c && was && c.join() === was.join()) return c; was = c; } return was; }
const apart = (a, b) => a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : 999;
/** Searches [words] and opens the first thing named [is]. */
async function open(text, is) {
  for (let go = 0; go < 3; go++) {
    tapNav('Search'); await sleep(1500); const clear = (await dumpSure()).find((x) => label(x) === 'Clear search'); if (clear) { tapNode(clear); await sleep(800); }
    const u = await dumpSure(), box = u.find((x) => /EditText/.test(x.cls) && x.cy < 1100) ?? u.find((x) => /^Songs, albums/.test(label(x))); if (!box) continue;
    tapAt(box.cx, box.cy); await sleep(800); typeText(text); await sleep(600); key('KEYCODE_BACK');
    for (let i = 0; i < 6; i++) {
      const v = await waitUi((x) => x.some((y) => is.test(label(y)) && y.cy < 1900), i ? 2500 : 20000, 900), t = v?.find((y) => is.test(label(y)) && y.cy < 1900);
      if (t) { tapNode(t); await sleep(2500); return true; } adb(['shell', 'input swipe 540 1600 540 800 400']); await sleep(900);
    }
  }
  return false;
}

if (!check('signed in', await signIn(`http://10.0.2.2:${PORT}`), '')) done();
await dismissGuide(); await sleep(4000);
const seen = {};
for (const [name, text, is] of [
  ['the album of the library', 'Artist 002 Album', /^Open album .*Artist 002 Album/],
  ['a playlist of its songs', 'Paper Planes', /^Open playlist Paper Planes/],
  ['the album found online', `${ALBUM.title} ${ALBUM.artist}`, new RegExp(`^${ALBUM.title}, \\w+ by ${ALBUM.artist}`)],
]) {
  if (!check(`${name} opens`, await open(text, is), words())) continue;
  seen[name] = await colour(); shot(path.join(SHOTS, `${Object.keys(seen).length}-${name.replace(/ /g, '-')}.png`)); console.log(`  ${name}: ${seen[name]}`);
}
// a song on that page opens a page of its own, with the same cover
{ let t = null; for (let i = 0; i < 6 && !t; i++) { t = (await dumpSure()).find((x) => label(x).startsWith(ALBUM.song) && x.cy < 1850); if (!t) { adb(['shell', 'input swipe 540 1500 540 900 400']); await sleep(900); } }
  if (check('a song of it opens', !!t, words())) { tapNode(t); await sleep(2500); seen['its song found online'] = await colour(); shot(path.join(SHOTS, '4-song-online.png')); } }
const first = seen['the album of the library']; check("the album wears the cover's purple", !!first && first[2] > first[1] + 30 && first[0] > first[1], String(first));
for (const [name, c] of Object.entries(seen).slice(1)) check(`${name} wears the same colour`, apart(first, c) <= 6, `${first} and ${c}`);
done();
