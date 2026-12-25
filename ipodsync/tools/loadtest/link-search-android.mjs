// A link in the phone's Search is a link, never words (queue item 3; 1d2, 25 Dec):
//   - one song link each of Spotify, Apple Music, YouTube and SoundCloud: that very song as the Top result, with its cover, also when the catalogue doesn't know it
//   - an address FLACie can't read says so, and nothing else shows: no kind chips, no result rows (an address searched as text showed junk)
//   node squad/test/check.mjs --walk "link-search-android.mjs"      FLACie Web is .pub-dj (dotnet publish src/FLACie.Server)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, label, tapAt, tapNode, typeText, key, shot, waitUi } from './adbui.mjs';
import { PKG, signIn, seedProfile, dismissGuide, dumpSure, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';
import { freePort } from './radio-lab.mjs';
import { LINK_SONGS, linkServices } from './link-lab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', '.'); setAdb(arg('adb', '')); requireEmulator(); fs.mkdirSync(SHOTS, { recursive: true });
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const waitOk = async (url) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(300); } throw new Error('did not start: ' + url); };
const PORT = await freePort(), WEB = await freePort(), FM = await freePort(), MOCK = `http://127.0.0.1:${PORT}`, data = path.join(here, '.data-links');
kids.push(spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200'], { stdio: 'ignore', windowsHide: true }));
await waitOk(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
// the phone fetches the cover itself, from the service: one picture that is really there, for all four
const services = linkServices({ art: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }); await new Promise((ok) => services.listen(FM, '127.0.0.1', ok));
fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
  FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_CATALOG_REDIRECT: `http://127.0.0.1:${FM}` } }));
await waitOk(`http://127.0.0.1:${WEB}/healthz`);
await seedProfile(MOCK, { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } });

let bad = 0, n = 0; const words = () => (dump() ?? []).map(label).filter(Boolean).slice(0, 14).join(' | ');
const check = (name, yes, info = '') => { n++; if (!yes) { bad++; shot(path.join(SHOTS, `failed-${n}.png`)); } console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info && !yes ? `  (${info})` : ''}`); return yes; };
const done = () => { console.log(`link-search: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };
/** How many clearly different colours stand in a part of the screen: a cover has dozens, an empty place one or two. */
function colours(x0, y0, x1, y1) {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4, seen = new Set();
  for (let y = y0; y < y1; y += 4) for (let x = x0; x < x1; x += 4) { const o = at + (y * w + x) * 4; seen.add(`${b[o] >> 4},${b[o + 1] >> 4},${b[o + 2] >> 4}`); } return seen.size;
}
async function paste(text) {
  for (let i = 0; i < 3; i++) {
    tapNav('Search'); await sleep(1500); const u = await dumpSure(), clear = u.find((x) => label(x) === 'Clear search'); if (clear) { tapNode(clear); await sleep(800); }
    const v = await dumpSure(), box = v.find((x) => /EditText/.test(x.cls) && x.cy < 1100) ?? v.find((x) => /^Songs, albums/.test(label(x))); if (!box) continue;
    tapAt(box.cx, box.cy); await sleep(800); typeText(text); await sleep(600); key('KEYCODE_BACK'); return true;
  }
  return false;
}

if (!check('signed in', await signIn(`http://10.0.2.2:${PORT}`))) done();
await dismissGuide(); await sleep(8000);

for (const s of LINK_SONGS) {
  const is = (x) => label(x).startsWith(`Top result: ${s.title} by ${s.artist}`);
  await paste(s.link); const u = await waitUi((v) => v.some(is), 30000, 1000), top = u?.find(is);
  if (!check(`${s.service}: that very song is the Top result`, !!top, words())) continue;
  let many = 0; for (let i = 0; i < 8 && many < 12; i++) { await sleep(1500); const c = (dump() ?? []).find(is) ?? top, y = c.cy - 60; many = Math.max(many, colours(90, y - 90, 330, y + 90)); }
  shot(path.join(SHOTS, `link-${s.service.toLowerCase().replace(/ /g, '-')}.png`)); check(`${s.service}: with its cover`, many >= 12, `${many} colours where the cover is`);
  const now = dump() ?? []; check(`${s.service}: the address is not searched for`, !now.some((x) => /couldn't read that link/i.test(label(x)) || (label(x).includes(new URL(s.link).hostname) && !/EditText/.test(x.cls))), now.map(label).filter(Boolean).slice(0, 14).join(' | '));
}

// shared from another app, words round it, as Spotify's Share does
{ const s = LINK_SONGS[0]; tapNav('Home'); await sleep(1500);
  sh(`am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Listen to this: ${s.link}' -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  check('a song shared from another app is the Top result too', !!await waitUi((v) => v.some((x) => label(x).startsWith(`Top result: ${s.title} by ${s.artist}`)), 30000, 1000), words()); shot(path.join(SHOTS, 'shared.png')); }

await paste('https://example.org/harbour/song-3');
check("an unknown address says FLACie couldn't read it", !!await waitUi((v) => v.some((x) => /couldn't read that link/i.test(label(x))), 15000, 800), words());
await sleep(3000); const now = dump() ?? []; shot(path.join(SHOTS, 'unknown-link.png'));
check('no kind chips', !now.some((x) => /^(Songs|Artists|Albums|Playlists)$/.test(label(x)) && x.cy > 300 && x.cy < 900), words());
check('no result rows', !now.some((x) => /^Song \d+$/.test(label(x)) || /^All results for/.test(label(x)) || /^Top result: /.test(label(x))), words());
done();
