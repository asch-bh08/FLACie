// The 2h7 phone column (19 Dec): phone checks for items built earlier that no phone test looked at yet. Each says the queue id it proves.
//   1o2 the song menu's four top tiles are one size ("…")
//   1u1 search: the Top result comes first ("…")
//   1o5 no "Downloading N songs ... See" bar over the player ("…")
// Started by phone-all.sh (group "untested"), as look-android.mjs. Prints PASS/FAIL lines and a total; shots in --shots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, tapNode, tapAt, typeText, key, waitUi, shot } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, dumpSure, tapNav, dismissGuide, seedProfile } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/untested');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`untested: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => path.join(SHOTS, n + '.png');

// a 30-song playlist in the account's profile, for 1o8's Save offline
{ const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [{ id: 'keep30', n: 'Keep thirty', m: Date.now(), jf: null,
    tracks: items.slice(100, 130).map((it) => ({ p: `${DEVICE_MOCK}/Audio/${it.Id}/stream?static=true`, t: it.Name, a: it.Artists?.[0] ?? it.AlbumArtist })) }] }); }
requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));
await dismissGuide();

// 1u1: a search for an artist puts the Top result first, with its picture
tapNav('Search'); await sleep(2000);
let u = await waitUi((n) => n.some((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)), 10000, 800);
const box = (u ?? []).find((x) => /^Songs, albums/.test(label(x))) ?? (u ?? []).find((x) => /EditText/.test(x.cls) && x.cy < 800);
if (box) tapAt(box.cx, box.cy); await sleep(800);
typeText('artist 001'); await sleep(800); key('KEYCODE_BACK');
u = await waitUi((n) => n.some((x) => label(x) === 'Top result'), 20000, 1000);
shot(S('1-search'));
{ const all = (u ?? []).filter((x) => x.cy > 300); const top = all.find((x) => label(x) === 'Top result');
  // the filter chips (All, Songs, Artists, Albums) sit in one row above the results; the sections start under them
  const chipRow = (all.find((x) => label(x) === 'All') ?? { cy: 0 }).cy;
  const headers = all.filter((x) => /^(Top result|Songs|Albums|Artists|Playlists|Popular|Singles)/.test(label(x)) && x.w < 700 && x.cy > chipRow + 60).sort((a, b) => a.cy - b.cy);
  check('1u1: the Top result is the first section', !!top && headers[0] === top, headers.map((x) => label(x) + '@' + x.cy).join(' | ')); }
key('KEYCODE_BACK'); await sleep(800);

// 1o2: a song's menu, its four top tiles the same size
tapNav('Library'); await sleep(2000);
let songs = null;
for (let i = 0; i < 6 && !songs; i++) { u = await dumpSure(); songs = u.find((x) => /^Songs(,|$)/.test(label(x)) && x.cy > 300 && x.cy < 1800); if (!songs) { sh('input swipe 540 1500 540 800 400'); await sleep(900); } }
if (songs) { tapNode(songs); await sleep(2500); }
u = await dumpSure();
const more = u.find((x) => /^More/.test(x.desc || '') && x.cy > 700 && x.cy < 1800);
if (more) { tapNode(more); await sleep(2500); }
u = await dumpSure(); shot(S('2-song-menu'));
{ // the row the Play next tile is in: every tile there (three since the short menu, 4d7: Like is a row of its own under them)
  const pn = u.filter((x) => label(x) === 'Play next' || label(x).startsWith('Play next,')).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const tiles = pn ? u.filter((x) => Math.abs(x.cy - pn.cy) < 12 && x.w > 150 && x.w < 400 && x.h > 100 && label(x)).filter((x, i, a) => a.findIndex((y) => Math.abs(y.cx - x.cx) < 20) === i).sort((a, b) => a.cx - b.cx) : [];
  console.log('tiles: ' + tiles.map((t) => label(t)).join(' | '));
  const sizes = tiles.map((t) => t ? `${t.w}x${t.h}` : 'missing');
  const ok = tiles.length === 3 && tiles.every((t) => Math.abs(t.w - tiles[0].w) <= 4 && Math.abs(t.h - tiles[0].h) <= 4);
  check('1o2: the top tiles are one size', ok, sizes.join(' ')); }
key('KEYCODE_BACK'); await sleep(1200);

// 1o5: with songs playing, no Downloading bar over the player, on Home and in Library
u = await dumpSure(); const row = u.find((x) => /^More/.test(x.desc || '') && x.cy > 700 && x.cy < 1800);
if (row) { tapAt(300, row.cy); await sleep(3000); }
const noBar = [];
for (const tab of ['Home', 'Library']) { tapNav(tab); await sleep(2500); noBar.push(!(await dumpSure()).some((x) => /^Downloading \d+ song|See downloads/.test(label(x)))); shot(S('3-' + tab.toLowerCase())); }
check('1o5: no Downloading bar over the player', noBar.every(Boolean));

// 1n8 (owner, 15 Dec: "…"): on Now Playing's Lyrics ground the strip under the status bar is the
// same colour as the page just below it (the screenshot's mean colours, rows 8-60 against 140-200, left quarter, away from the buttons)
u = await dumpSure(); const npBar = u.find((x) => /Open Now Playing|Now Playing/i.test(x.desc || '') && x.cy > 1500);
if (npBar) { tapNode(npBar); await sleep(3500); }
u = await dumpSure(); const ly = u.find((x) => (x.desc || '') === 'Lyrics' || label(x) === 'Lyrics');
if (ly) { tapNode(ly); await sleep(3500); }
shot(S('4-np-lyrics'));
{ const py = spawn('python', ['-I', '-c', `import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); w = im.width
def mean(y0, y1):
    px = [im.getpixel((x, y)) for x in range(10, w // 4, 6) for y in range(y0, y1, 4)]
    return [sum(p[i] for p in px) / len(px) for i in range(3)]
a, b = mean(8, 60), mean(140, 200)
print(round(max(abs(a[i] - b[i]) for i in range(3)), 1), [round(v) for v in a], [round(v) for v in b])`, S('4-np-lyrics')]);
  let out = ''; py.stdout.on('data', (d) => out += d); py.stderr.on('data', (d) => out += d);
  await new Promise((r) => py.on('close', r));
  const diff = Number(out.trim().split(' ')[0]);
  check('1n8: no hard band behind the status bar on Lyrics', !!ly && diff < 18, out.trim()); }

// 1o8 (owner, 15 Dec: "…"): while a playlist is
// being saved offline, Downloads in Settings says how many are coming in
// (paused: a screen that moves with the music often reads as empty, and an empty one was taken for a closed player; closed is when the tabs are there, 31 Dec)
key('KEYCODE_MEDIA_PAUSE'); await sleep(1500);
for (let i = 0; i < 6 && !(await dumpSure()).some((x) => label(x) === 'Library' && x.cy >= 2000); i++) { if ((await dumpSure()).some((x) => /^Close Now Playing/.test(label(x)))) key('KEYCODE_BACK'); await sleep(1200); }
await fetch(`${MOCK}/__profile?name=slow`);
tapNav('Library'); await sleep(2500);
for (let i = 0; i < 3; i++) { sh('input swipe 540 700 540 1600 300'); await sleep(600); }   // back to the top of Library
{ let pl = null; for (let i = 0; i < 6 && !pl; i++) { const v = await dumpSure(); pl = v.find((x) => /^Keep thirty/.test(label(x)) && x.cy > 250 && x.cy < 1800); if (!pl) { sh('input swipe 540 1500 540 800 400'); await sleep(900); } }
  if (pl) { tapNode(pl); await sleep(3000); }
  let v = await dumpSure(); const pmore = v.find((x) => label(x) === 'More' && x.cy > 500 && x.cy < 1500); if (pmore) { tapNode(pmore); await sleep(1500); }
  v = await dumpSure(); const save = v.find((x) => /^Save offline/.test(label(x)));
  if (save) { tapNode(save); await sleep(1500); }
  v = await dumpSure(); const q = v.find((x) => /Opus|smallest|Original|FLAC/i.test(label(x)) && x.cy > 900);   // the quality ask, if it comes
  const once = v.find((x) => /^Save these songs once/.test(label(x))); if (once) { tapNode(once); await sleep(1200); }
  v = await dumpSure(); const q2 = v.find((x) => /Opus|smallest|Original|as it is/i.test(label(x)) && x.cy > 900); if (q2) { tapNode(q2); await sleep(800); }
  if (!once && q) { tapNode(q); await sleep(800); }
  // the quality picker ends with a "Save N songs" button (offline-android does the same for one song)
  for (let i = 0; i < 4; i++) { const w = await dumpSure(); const go = w.find((x) => /^Save \d+ songs?$/.test(label(x))); if (go) { tapNode(go); await sleep(1000); break; } sh('input swipe 540 1800 540 1000 300'); await sleep(700); }
  // (Downloads left the account menu for the Settings page, 3r8; its row is spoken as its name, then the number)
  tapNav('Settings'); await sleep(2500); let dl = null;
  for (let i = 0; i < 5 && !dl; i++) { v = await dumpSure(); dl = v.find((x) => /^Downloads\b.*\d+ coming in$/.test(label(x)) || /^\d+ coming in$/.test(label(x))); if (!dl) { sh('input swipe 540 1500 540 800 400'); await sleep(900); } }
  shot(S('5-settings-downloads'));
  check('1o8: Settings says the downloads coming in', !!dl, dl ? label(dl) : v.map(label).filter((t) => /Download/.test(t)).join(' | ') || `playlist ${!!pl}, save ${!!save}`); }
await fetch(`${MOCK}/__profile?name=fast`);
// 2i6 (owner, 19 Dec: "…"): the web Home's grid of random picks, square covers with the words under them
key('KEYCODE_BACK'); await sleep(800); tapNav('Home'); await sleep(3000);
{ let head = null, tiles = [];
  for (let i = 0; i < 10 && !head; i++) { const v = await dumpSure(); head = v.find((x) => /^Random picks/.test(label(x))); if (!head) { sh('input swipe 540 1700 540 700 450'); await sleep(900); } }
  if (head) { sh('input swipe 540 1500 540 900 400'); await sleep(1200); const v = await dumpSure(); tiles = v.filter((x) => /^(Random song|Mood|Mix|Artist mix|Album|Playlist|Radio station|Quick pick|Random album|Artist): /i.test(label(x))); }
  shot(S('6-home-random-picks'));
  const fullest = (ts) => ts.reduce((best, t) => { const r = ts.filter((x) => Math.abs(x.cy - t.cy) < 150); return r.length > best.length ? r : best; }, []);
  const row = fullest(tiles);
  // (one row that slides since 4b1: a wider screen shows more than three)
  check('2i6: Home has the Random picks cards, three or more in sight', !!head && row.length >= 3, head ? `${row.length} in a row: ` + tiles.slice(0, 6).map(label).join(' | ') : 'no Random picks heading after 10 swipes');
  for (const [w, d] of [[360, 450], [320, 400]]) {   // 1080 px wide at these densities = 384 / 432... set the size to the narrow phones
    sh(`wm size ${w * 3}x${Math.round(w * 3 * 2.22)}`); sh('wm density 480'); await sleep(2500);
    let v = await dumpSure(); let h2 = null; for (let i = 0; i < 12 && !h2; i++) { v = await dumpSure(); h2 = v.find((x) => /^Random picks/.test(label(x))); if (!h2) { sh('input swipe 540 1500 540 700 450'); await sleep(800); } }
    if (h2) { sh('input swipe 540 1300 540 800 400'); await sleep(1200); v = await dumpSure(); }
    shot(S(`6-home-random-picks-${w}`));
    const t2 = v.filter((x) => /^(Random song|Mood|Mix|Artist mix|Album|Playlist|Radio station|Quick pick|Random album|Artist): /i.test(label(x)));
    const r2 = fullest(t2);
    check(`2i6: three or more in sight at ${w} dp too`, r2.length >= 3, `${r2.length}: ` + r2.map(label).join(' | '));
  }
  sh('wm size reset'); sh('wm density reset'); await sleep(1500); }
done();
