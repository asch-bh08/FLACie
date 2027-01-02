// From the tap to the sound of a song that comes from a service, on the phone, step by step as the app itself says them (FLACieTap, TapClock.kt): 4r7. The library, the finder and the
// upload are pretended (service-lab.mjs), and so is the line to FLACie Web; the songs' names come from the public catalogue, as in the app. Every song is tapped while the one
// before it still plays, its row having been on the screen for a while, on Wi-Fi and on mobile data (which is paid for: there only the link is found ahead).
//   node squad/test/check.mjs --walk "page-android.mjs --run service-starts-android.mjs --old v1.0.0-b149.118"      this code next to a release
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, label, tapAt, tapNode, typeText, key, onScreen, waitUi, shot } from './adbui.mjs';
import { signIn, seedProfile, dismissGuide, dumpSure, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs'; import { freePort } from './radio-lab.mjs'; import { mid } from './service-lab.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }; setAdb(arg('adb', '')); requireEmulator();
const kids = []; process.on('exit', () => { try { sh('svc wifi enable', { quiet: true }); } catch { } for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const up = async (url) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(300); } throw new Error('did not start: ' + url); };
const MP = await freePort(), WP = await freePort(), LP = await freePort(), RP = await freePort(), MOCK = `http://127.0.0.1:${MP}`, LAB = `http://127.0.0.1:${LP}`, data = path.join(here, '.data-service');
kids.push(spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(MP), '--host', '0.0.0.0', '--items', '40'], { stdio: 'ignore', windowsHide: true })); await up(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
kids.push(spawn(process.execPath, [path.join(here, 'service-lab.mjs'), '--lab', String(LP), '--line', String(RP), '--to', String(WP)], { stdio: 'ignore', windowsHide: true })); await up(`${LAB}/__line`);
fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${WP}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data,
  FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'on', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CATALOG_REDIRECT: LAB } })); await up(`http://127.0.0.1:${WP}/healthz`);
await seedProfile(MOCK, { v: 1, updated: Date.now(), services: { flacieweb: { url: `http://10.0.2.2:${RP}` }, filemover: { url: LAB, key: 'lab' } } });
let bad = 0; const check = (n, ok, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${more ? `  (${more})` : ''}`); if (!ok) bad++; };
const line = async (delay, kbps) => { await fetch(`${LAB}/__line?delay=${delay}&kbps=${kbps}`); };
check('signed in', await signIn(`http://10.0.2.2:${MP}`)); await dismissGuide(); await sleep(8000);
async function search(text) {
  tapNav('Search'); await sleep(1500); const clear = (await dumpSure()).find((x) => label(x) === 'Clear search'); if (clear) { tapNode(clear); await sleep(800); }
  const v = await dumpSure(), box = v.find((x) => /EditText/.test(x.cls) && x.cy < 1100) ?? v.find((x) => /^Songs, albums/.test(label(x))); if (!box) return;
  tapAt(box.cx, box.cy); await sleep(800); typeText(text); await sleep(1200); key('KEYCODE_BACK');
}
/** What the app said of the song a tap at [n] asked for. */
async function heard(n) {
  sh('logcat -c', { quiet: true }); tapNode(n);
  for (const t0 = Date.now(); Date.now() - t0 < 25000;) {
    await sleep(400); const log = sh('logcat -d -s FLACieTap:I FLACie:I', { quiet: true }), l = /FLACieTap: ((?:tap|next).*)/.exec(log)?.[1]; if (!l) continue;
    const s = Object.fromEntries([...l.matchAll(/([a-z ]+?) (\d+)(?=,| ms)/g)].map((m) => [m[1].trim().replace(/^.*: /, ''), Number(m[2])])), link = Number(/phone link (\d+) ms/.exec(log)?.[1] ?? 0);
    const late = /without a touch/.test(l) ? link : 0;   // (the player was asked so long after the finger that the app no longer counts from it)
    return { said: `${l.trim()}${link ? `, asked for the link ${link} ms` : ''}`, link, ...s, sound: (s.speaker ?? NaN) + late };
  }
  console.log(`NOTHING SAID, on screen: ${String(onScreen()).slice(0, 300)}`); return null;
}
const QUERIES = ['Chandelier', 'Bohemian', 'Wonderwall', 'Thunderstruck', 'Umbrella', 'Hallelujah'];
for (const [name, delay, kbps, wifi] of [['Wi-Fi, 40 ms', 40, 50000, true], ['Wi-Fi, 150 ms', 150, 20000, true], ['mobile data, 40 ms', 40, 20000, false], ['mobile data, 150 ms', 150, 20000, false]]) {
  await line(delay, kbps); sh(`svc data enable; svc wifi ${wifi ? 'enable' : 'disable'}`, { quiet: true }); await sleep(6000); const got = [];
  for (let q = 0; got.length < 4 && q < 2; q++) {
    await search(QUERIES.shift() ?? 'Jolene'); const plays = (v) => v.filter((x) => /^Play \S/.test(label(x)) && x.cy > 700 && x.cy < 1900);
    if (!await waitUi((v) => plays(v).length > 1, 30000, 1000)) { console.log(`no songs to play: ${onScreen()}`); continue; } await sleep(7000);
    const names = plays(await dumpSure()).map(label);
    for (const title of names.slice(0, 3)) { const find = async () => (await dumpSure()).find((x) => label(x) === title && x.cy > 300 && x.cy < 1950); let n = await find();
      // (on a slow line more results still come in and push the rows down: a tap at the old place opened an album instead, 30 Dec; tapped once it has stood still)
      for (let k = 0; k < 6 && n; k++) { await sleep(700); const m = await find(); const still = m && m.cy === n.cy; n = m; if (still) break; } if (!n || got.length > 4) continue; const g = await heard(n); if (!g) { console.log(`(that was ${title} at ${n.cx},${n.cy})`); if (!(await dumpSure()).some((x) => names.includes(label(x)))) { key('KEYCODE_BACK'); await sleep(1500); } } if (g) { got.push(g); console.log(`${name}: ${title.slice(0, 40)}: ${g.said}`); } await sleep(2500); }
  }
  key('KEYCODE_MEDIA_PAUSE'); check(`${name}: a service's song is heard`, got.length >= 3, `${got.length}`);
  for (const s of ['link', 'app asks', 'line opens', 'server answers', 'first bytes', 'decoder', 'player ready', 'sound']) { const l = got.map((g) => g[s]); if (mid(l) != null) console.log(`NUMBER ${name}, ${s} | ${mid(l)} ms | ${l.map((x) => x ?? '-').join(' ')}`); }
}
// what a streamed song's label says (5c7), pictured: in a list the word alone, in Now Playing the codec and the rate really sent (the finder promised "MP3 96k" whatever the sound is)
const SHOTS = arg('shots', 'C:/wt/android-shots/service-starts'); fs.mkdirSync(SHOTS, { recursive: true });
const pic = (n) => { try { shot(path.join(SHOTS, n + '.png')); } catch { } }, words = async () => (await dumpSure()).map(label).filter(Boolean);
await line(40, 50000); sh('svc data enable; svc wifi enable', { quiet: true }); await sleep(6000); key('KEYCODE_MEDIA_PLAY'); await sleep(2000); pic('label-1-list'); console.log(`SCREEN list: ${(await words()).join(' | ').slice(0, 900)}`);
{ const bar = (await dumpSure()).filter((x) => /Open Now Playing/.test(label(x))).pop(); if (bar) tapAt(Math.round(bar.x1 + bar.w * .3), Math.round(bar.cy - bar.h * .28)); await sleep(12000); pic('label-2-player');
  const said = (await words()).join(' | '); console.log(`SCREEN player: ${said.slice(0, 900)}`); check('Now Playing says Streaming with the codec and rate', /Streaming.*\b(MP3|AAC|OPUS|FLAC) \d+ kbps/.test(said));
  const heart = (await dumpSure()).find((x) => label(x) === 'Add to liked songs'); if (heart) { tapNode(heart); await sleep(1500); }
  const to = (await dumpSure()).find((x) => label(x) === 'Simple view'); if (to) { tapNode(to); await sleep(4000); pic('label-3-simple'); const simple = (await words()).join(' | '); check('Simple says it too', /Streaming.*\b(MP3|AAC|OPUS|FLAC) \d+ kbps/.test(simple), simple.slice(0, 500)); }
  key('KEYCODE_BACK'); await sleep(1500); tapNav('Library'); await sleep(2500);
  const liked = (await dumpSure()).find((x) => /^Liked songs/.test(label(x))); if (liked) { tapNode(liked); await sleep(4000); pic('label-4-liked'); console.log(`SCREEN liked: ${(await words()).join(' | ').slice(0, 900)}`); } }
process.exit(bad ? 1 : 0);
