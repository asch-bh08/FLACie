// One song pressed on the phone is never followed by its own other versions (4j7, 25 Dec): not by the rest of a single that holds only its remixes, not by
// Autoplay's picks. An album goes on without the pressed song's live version; Play on the page still plays everything.
//   node squad/test/check.mjs --walk "one-song-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sleep, setAdb, dump, find, label, tapNode, tapAt, typeText, key, sh, shot, mediaSession, waitUi } from './adbui.mjs';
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

/** The keyboard put away; without one up Back would leave Search (the emulators at GitHub often show none, 25 Dec: the walk stood on Search's front page and tested nothing). */
const keysAway = async () => { if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }))) { key('KEYCODE_BACK'); await sleep(900); } };
/** The page of the album [name], through Search: what is typed, then "All results for" where that row is there, then the album itself; [song] is on its page.
 *  Search also shows its results on the page itself, without that row, and the album ("Open album ...") stands below the songs: then the Albums chip brings it up (25 Dec, run 51738008997: the walk gave up before it tried the chip). */
async function album(name, song) {
  for (let i = 0; i < 5 && !tab(await read(), 'search'); i++) { key('KEYCODE_BACK'); await sleep(1000); }
  const box = (u) => u?.find((x) => /^Songs, albums/.test(label(x))) ?? u?.find((x) => /EditText/.test(x.cls) && x.cy < 800), all = (u) => u?.find((x) => /^All results for/.test(label(x)));
  const own = (u) => u?.find((x) => label(x).replace(/^(Top result: |Open album )/, '').split(/[,·\n]/)[0].trim() === name && !/EditText/.test(x.cls) && x.cy > 500 && x.cy < 2050);
  const albums = (u) => u?.find((x) => label(x) === 'Albums' && x.cy < 1000);
  for (let n = 0; n < 3; n++) {
    const t = tab(dump() || [], 'search'); if (t) { tapNode(t); await sleep(1500); }
    const u = await waitUi((x) => !!box(x), 10000, 800), clear = find(u || [], 'Clear search'); if (clear) { tapNode(clear); await sleep(700); }
    const b = box(clear ? dump() : u); if (!b) { console.log(`(no search field: ${words(u ?? dump())})`); continue; }
    tapAt(b.cx, b.cy); await sleep(1200); typeText(name); const some = await waitUi((x) => !!all(x) || !!own(x) || !!albums(x), 15000, 1000); if (!some) { console.log(`(nothing found yet: ${words(dump())})`); continue; }
    await keysAway(); const a = all(dump()); if (a) { tapNode(a); await sleep(2000); }
    let hit = await waitUi((x) => !!own(x), 8000, 1000);
    if (!hit) { const chip = albums(dump()); if (chip) { tapNode(chip); hit = await waitUi((x) => !!own(x), 8000, 1000); } }
    if (!hit) { console.log(`(not among the results: ${words(dump())})`); continue; }
    tapNode(own(hit)); if (await waitUi((x) => x.some((y) => label(y).startsWith(song)) && !box(x), 10000, 1000)) return true;
    console.log(`(not its page: ${words(dump())})`);
  }
  return false;
}
/** What comes after the song playing, as Up next shows it. */
async function upNext() {
  for (let i = 0; i < 80 && mediaSession().state !== 3; i++) await sleep(150);
  await sleep(2500); let u = await read(); const bar = u.find((x) => label(x) === 'Next' && x.cy > 1500); if (!bar) return null; tapAt(420, bar.cy); await sleep(2500);
  u = await read(); const ok = u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(700); u = await read(); }
  // the line at the foot: UP NEXT, and the song as a text of its own beside or under it (25 Dec, run 51753401613: only "Up next" was looked for)
  const line = u.filter((x) => /^up next/i.test(label(x))).sort((a, b) => b.cy - a.cy)[0]; if (!line) return null; const says = [line, ...u.slice(u.indexOf(line) + 1).filter((x) => label(x)).slice(0, 1)].map(label).join(' '); tapNode(line); await sleep(2500); u = await read();
  return { says, page: u.map(label).filter(Boolean) };
}
const home = async () => { for (let i = 0; i < 6 && !tab(await read(), 'search'); i++) { key('KEYCODE_BACK'); await sleep(1100); } };
const songRow = async (re) => (await read()).find((x) => re.test(label(x)) && x.cy > 500 && x.cy < 2000);

requireEmulator(); await requireMock(MOCK);
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); { const g = find(dump() || [], 'Got it'); if (g) { tapNode(g); await sleep(800); } }

check('the page of a single with only its remixes opens', await album('Zorvanka', 'Zorvanka (Club Mix)'), words(dump())); if (!results.at(-1)) done();   // (nothing after it could say anything)
{ const r = await songRow(/^Zorvanka \(Club Mix\)/); if (r) tapAt(420, r.cy); check('one of its songs is pressed', !!r, words(dump()));
  const n = await upNext(); shot(path.join(SHOTS, 'single-pressed.png')); const other = (n?.page ?? []).filter((x) => /^Zorvanka/.test(x) && !/Club Mix/.test(x) && x !== 'Zorvanka');
  check('none of its other versions comes after it', !!n && !/Zorvanka/.test(n.says) && !other.length, n ? `the line: ${n.says}; its versions: ${other.join(', ') || 'none'}` : words(dump()));
  check('and other songs do', !!n && n.page.some((x) => /^Song \d+/.test(x)), (n?.page ?? []).slice(0, 25).join(' | ')); await home(); }

check('the page of an album opens', await album('Quillbarrow', 'Paper Moon'), words(dump())); if (!results.at(-1)) done();   // (nothing after it could say anything)
{ const r = await songRow(/^Long Way Down$/); if (r) tapAt(420, r.cy); check('one of its songs is pressed', !!r, words(dump()));
  const n = await upNext(); shot(path.join(SHOTS, 'album-pressed.png'));
  // (4z9, 30 Dec: the songs before the pressed one stay in Up next, so Signals is next and Paper Moon after it)
  check('the album goes on, without that song live', !!n && /Signals/.test(n.says) && n.page.some((x) => /^Paper Moon/.test(x)) && !n.page.some((x) => /Long Way Down \(Live\)/.test(x)), n ? `${n.says}; ${n.page.slice(0, 25).join(' | ')}` : words(dump())); await home(); }

check('the single again', await album('Zorvanka', 'Zorvanka (Club Mix)')); if (!results.at(-1)) done();   // (nothing after it could say anything)
{ const p = (await read()).filter((x) => /^Play( |$)/.test(label(x)) && x.cy < 1600)[0]; if (p) tapNode(p); check('Play on the page is pressed', !!p, words(dump()));
  const n = await upNext(); shot(path.join(SHOTS, 'single-played.png')); const all = new Set((n?.page ?? []).filter((x) => /^Zorvanka ?(\(Club|\(Loveland|Extended)/.test(x)).map((x) => x.slice(0, 14)));
  check('it plays all of it', !!n && all.size === 3, n ? `${n.says}; ${[...all].join(', ')}` : words(dump())); }
done();
