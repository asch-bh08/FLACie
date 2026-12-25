// One song pressed on the phone is never followed by its own other versions (4j7, 25 Dec): not by the rest of a single that holds only its remixes, not by
// Autoplay's picks. An album goes on without the pressed song's live version; Play on the page still plays everything.
//   node squad/test/check.mjs --walk "one-song-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sleep, setAdb, dump, find, label, tapNode, tapAt, typeText, key, shot, mediaSession, waitUi } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8298)), SHOTS = arg('shots', 'C:/wt/android-shots/one-song');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '600', '--versions', '1'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) shot(path.join(SHOTS, `failed-${results.length}.png`)); };
const done = () => { const f = results.filter((r) => !r).length; console.log(`one-song: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const words = (u) => (u || []).map(label).filter(Boolean).slice(0, 40).join(' | ');
/** The screen, read while nothing moves on it. */
const read = async () => { if (mediaSession().state === 3) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } return (await waitUi((u) => u?.length > 5, 8000, 700)) || dump() || []; };
const tab = (u, name) => u.find((x) => new RegExp(`^${name}$`, 'i').test(label(x)) && x.cy >= 2000);

/** The page of the album [name], through Search. */
async function album(name) {
  for (let i = 0; i < 5 && !tab(await read(), 'search'); i++) { key('KEYCODE_BACK'); await sleep(1000); }
  const t = tab(dump() || [], 'search'); if (!t) return false; tapNode(t); await sleep(1200);
  // the box is only a text field once it was tapped, and shows its hint only while it is empty: what the last search left is cleared first
  let u = await read(); const clear = find(u, 'Clear search'); if (clear) { tapNode(clear); await sleep(900); u = await read(); }
  const f = u.find((x) => /^Songs, albums/.test(label(x))) ?? u.find((x) => /EditText/.test(x.cls)); if (!f) return false;
  tapAt(f.cx, f.cy); await sleep(1000); typeText(name); await sleep(2500); key('KEYCODE_BACK'); await sleep(1200);
  // the album's own row or card: named exactly so (its songs all say more), below the field
  for (let i = 0; i < 5; i++) { u = await read(); const a = u.filter((x) => label(x).split(/[,·\n]/)[0].trim() === name && !/EditText/.test(x.cls) && x.cy > f.cy + 60)[0]; if (a) { tapNode(a); await sleep(2200); return true; } await sleep(900); }
  return false;
}
/** What comes after the song playing, as Up next shows it. */
async function upNext() {
  for (let i = 0; i < 80 && mediaSession().state !== 3; i++) await sleep(150);
  await sleep(2500); let u = await read(); const bar = u.find((x) => label(x) === 'Next' && x.cy > 1500); if (!bar) return null; tapAt(420, bar.cy); await sleep(2500);
  u = await read(); const ok = u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(700); u = await read(); }
  const line = u.filter((x) => /^Up next/.test(label(x))).sort((a, b) => b.cy - a.cy)[0]; if (!line) return null; const says = label(line); tapNode(line); await sleep(2500); u = await read();
  return { says, page: u.map(label).filter(Boolean) };
}
const home = async () => { for (let i = 0; i < 6 && !tab(await read(), 'search'); i++) { key('KEYCODE_BACK'); await sleep(1100); } };
const songRow = async (re) => (await read()).find((x) => re.test(label(x)) && x.cy > 500 && x.cy < 2000);

requireEmulator(); await requireMock(MOCK);
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); { const g = find(dump() || [], 'Got it'); if (g) { tapNode(g); await sleep(800); } }

check('the page of a single with only its remixes opens', await album('Dreamer'), words(dump()));
{ const r = await songRow(/^Dreamer \(Club Mix\)/); if (r) tapAt(420, r.cy); check('one of its songs is pressed', !!r, words(dump()));
  const n = await upNext(); shot(path.join(SHOTS, 'single-pressed.png')); const other = (n?.page ?? []).filter((x) => /^Dreamer/.test(x) && !/Club Mix/.test(x) && x !== 'Dreamer');
  check('none of its other versions comes after it', !!n && !/Dreamer/.test(n.says) && !other.length, n ? `the line: ${n.says}; its versions: ${other.join(', ') || 'none'}` : words(dump()));
  check('and other songs do', !!n && n.page.some((x) => /^Song \d+/.test(x)), (n?.page ?? []).slice(0, 25).join(' | ')); await home(); }

check('the page of an album opens', await album('Night Roads'), words(dump()));
{ const r = await songRow(/^Long Way Down$/); if (r) tapAt(420, r.cy); check('one of its songs is pressed', !!r, words(dump()));
  const n = await upNext(); shot(path.join(SHOTS, 'album-pressed.png'));
  check('the album goes on, without that song live', !!n && /Paper Moon/.test(n.says) && !n.page.some((x) => /Long Way Down \(Live\)/.test(x)), n ? n.says : words(dump())); await home(); }

check('the single again', await album('Dreamer'));
{ const p = (await read()).filter((x) => /^Play( |$)/.test(label(x)) && x.cy < 1600)[0]; if (p) tapNode(p); check('Play on the page is pressed', !!p, words(dump()));
  const n = await upNext(); shot(path.join(SHOTS, 'single-played.png')); const all = new Set((n?.page ?? []).filter((x) => /^Dreamer ?(\(Club|\(Loveland|Extended)/.test(x)).map((x) => x.slice(0, 14)));
  check('it plays all of it', !!n && all.size === 3, n ? `${n.says}; ${[...all].join(', ')}` : words(dump())); }
done();
