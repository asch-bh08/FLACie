// The first songs after signing in, on a server that is slow or refuses (3w6; FirstSongs.kt): Home says what it waits for, says after ten seconds that the server is
// slow, whole on a small phone with big text too, and the songs come by themselves once it answers. Never a page that loads for ever. PASS/FAIL lines and a total.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, shot, tapNode, waitUi } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, dumpSure, seedProfile } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/first-songs');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
requireEmulator(); await requireMock(MOCK);

let failed = 0, passed = 0;
const check = (name, ok, info = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const songs = (are) => fetch(`${MOCK}/__songs?are=${are}`), said = (n) => (n ?? []).map(label).filter(Boolean).slice(0, 10).join(' | ');
const LOADING = /^Loading your music/, SLOW = /^Jellyfin is taking a long time to answer/, waits = (n) => n.some((x) => LOADING.test(label(x)) || SLOW.test(label(x)));
// (the big cover says "Play Song 12", and Mixes for you is made of the library's own songs only: one swipe can go past the half circle, 24 Dec)
const there = (n) => !waits(n) && n.some((x) => /^(Quick picks|(Play |Pause )?(Song|Album) \d+.*|Play Mixes for you)$/.test(label(x)));
const words = (re, ms) => waitUi((n) => n.some((x) => re.test(label(x))), ms, 700);

// (no welcome and no setup guide: they are in no picture, 4c0, and the songs stand on the first screen)
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [], adminGuided: true, welcomed: true });
for (const are of ['held', 'failing']) {
  await songs(are);
  check(`${are}: signed in`, await signIn(DEVICE_MOCK));
  if (are === 'held') { const n = await words(/^(Loading your music|Jellyfin is taking)/, 9000); check('held: Home says what it waits for', !!n, n ? '' : said(await dumpSure())); shot(path.join(SHOTS, 'phone.png')); }
  let n = await words(SLOW, 25_000); check(`${are}: Home says that the server is slow`, !!n, n ? '' : said(await dumpSure())); shot(path.join(SHOTS, `slow-${are}.png`));
  if (are === 'held') for (const [name, size, density, font] of [['a small phone with big text', '720x1280', 360, 1.3], ['a phone on its side', '2400x1080', 420, 1]]) {
    sh(`wm size ${size}`); sh(`wm density ${density}`); sh(`settings put system font_scale ${font}`); await sleep(4000);
    n = await words(SLOW, 8000); const x = n?.find((y) => SLOW.test(label(y))), [w, h] = size.split('x').map(Number); shot(path.join(SHOTS, `slow-${w}.png`));
    check(`${name}: the words are whole`, !!x && /still trying\.$/.test(label(x)) && x.x1 >= 0 && x.x2 <= w && x.y1 >= 0 && x.y2 <= h && x.y2 > x.y1, x ? `${x.x1},${x.y1} to ${x.x2},${x.y2}` : said(await dumpSure()));
  }
  for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true });
  if (are === 'held') {
    // Try again: asked at once (Home says that it is loading), and when that hangs as well it says so once more
    const b = (await words(/^Try again$/, 8000))?.find((x) => /^Try again$/.test(label(x))); check('held: Try again is there', !!b); if (b) tapNode(b);
    n = await words(LOADING, 8000); check('held: Try again asks at once', !!n, n ? '' : said(await dumpSure()));
    n = await words(SLOW, 25_000); check('held: and says again that it is slow', !!n, n ? '' : said(await dumpSure()));
  }
  await sleep(are === 'held' ? 3000 : 500);
  // nobody touches the phone from here on
  await songs('there'); const t0 = Date.now(); n = await waitUi((x) => x.length > 5 && !waits(x), 45_000, 700); const took = Date.now() - t0;
  // (a first visit has the welcome and the setup guide above the songs: down past them, one screen at a time)
  for (let i = 0; n && !there(n) && i < 8; i++) { const [w, h] = /(\d+)x(\d+)/.exec(sh('wm size', { quiet: true })).slice(1).map(Number); sh(`input swipe ${w >> 1} ${Math.round(h * .7)} ${w >> 1} ${Math.round(h * .3)} 500`); await sleep(1500); n = await dumpSure(); }
  if (n && !there(n)) { failed++; console.log(`FAIL ${are}: a song is on the page  (${said(n)})`); }
  check(`${are}: the songs come by themselves once it answers`, !!n, n ? `${(took / 1000).toFixed(0)} s` : said(await dumpSure())); shot(path.join(SHOTS, `there-${are}.png`));
}
console.log(`first-songs: ${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
