// The moving parts (owner's picks, 17 Dec: 1w6, 1x3, 1y4, 2a1), recorded on the emulator for a look: each part is a short screen recording cut into a sheet of
// frames, SHOTS/<name>.png. Checks only what can be checked by words (the tabs change, the chip pulled down is the bar again, the search still answers).
// Started by run-android.ps1 -Driver lively-android.mjs -Motion (without -Motion the app switches its animations off). --only a,b runs just those parts.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, tapNode, shot, adb, typeText } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, launch, seedProfile, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/lively'), ONLY = arg('only', '').split(',').filter(Boolean);
const ADB = arg('adb', '') || path.join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk/platform-tools/adb.exe'); setAdb(ADB);
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '400', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const S = (n) => path.join(SHOTS, n + '.png');
/** Records the screen while [act] runs and cuts it into a sheet: [fps] frames a second from [from], six across. */
async function reel(name, act, { secs = 4, fps = 12, from = 0.6, rows = 4 } = {}) {
  const p = spawn(ADB, ['shell', 'screenrecord', '--size', '360x800', '--bit-rate', '6000000', '--time-limit', String(secs), '/sdcard/r.mp4'], { stdio: 'ignore', windowsHide: true });
  const over = new Promise((r) => p.on('exit', r));
  await sleep(900); await act(); await over; await sleep(300);
  const mp4 = path.join(SHOTS, name + '.mp4'); adb(['pull', '/sdcard/r.mp4', mp4], { quiet: true });
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(from), '-i', mp4, '-vf', `fps=${fps},scale=240:-1,tile=8x${rows}:padding=4`, '-frames:v', '1', S(name)], { encoding: 'utf8' });
  if (r.status) console.log('  ' + (r.stderr || '').slice(0, 200));
}
const want = (n) => { if (ONLY.length && !ONLY.includes(n)) return false; sh('cmd statusbar collapse', { quiet: true }); launch(); sh('sleep 1.5'); return true; };
const node = async (re, f = () => true) => (await dumpSure()).find((x) => re.test(label(x)) && f(x));

const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE_MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [],
  playlists: ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'].map((n, k) => ({ id: 'dial' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 12 }, (_, i) => song(40 + k * 12 + i)) })) });

requireEmulator(); await requireMock(MOCK);
if (!ONLY.length || arg('signin', '')) { check('signed in', await signIn(DEVICE_MOCK)); tapNav('Home'); await sleep(3000); await dismissGuide(); }
const top = async () => { for (let i = 0; i < 2; i++) { sh('input swipe 540 900 540 1700 150'); await sleep(800); } };
sh('cmd statusbar collapse', { quiet: true });
const size = sh('wm size').match(/(\d+)x(\d+)\s*$/) ?? [0, 1080, 2400];

if (want('dial')) { tapNav('Settings'); await sleep(1200); await reel('dial', async () => { tapNav('Home'); }, { secs: 6, from: 2 }); }
if (want('shelf')) { tapNav('Home'); await sleep(1000); sh('input swipe 540 1700 540 900 300'); await sleep(900); shot(S('home'));
  await reel('shelf', async () => { sh('input swipe 900 1300 250 1300 900'); await sleep(300); sh('input swipe 250 1300 900 1300 900'); }, { secs: 5 }); await top(); }
if (want('tabs')) { tapNav('Home'); await sleep(900); const nav = await dumpSure(); const at = (n) => nav.find((x) => label(x).toLowerCase() === n && x.cy > 1900);
  const lib = at('library'), home = at('home'), set = at('settings');
  await reel('tabs', async () => { if (lib) tapNode(lib); await sleep(1200); if (home) tapNode(home); await sleep(900); if (set) tapNode(set); }, { secs: 6, rows: 6 });
  check('the tabs end on Settings', !!(await node(/settings/i))); }
if (want('songs')) { tapNav('Library'); await sleep(1200); let s = await node(/^Songs$/); for (let i = 0; i < 5 && !s; i++) { sh('input swipe 540 1600 540 900 300'); await sleep(900); s = await node(/^Songs$/); }   /* (below the first screen since 3r8) */
  if (s) { tapNode(s); await sleep(1800); shot(S('songs')); }
  await reel('rows', async () => { sh('input swipe 540 1600 540 500 500'); await sleep(200); sh('input swipe 540 1600 540 700 900'); }, { secs: 5, fps: 14 });
  sh('input keyevent 4'); await sleep(900); }
if (want('page')) { tapNav('Library'); await sleep(1200); const a = await node(/^Albums$/); if (a) { tapNode(a); await sleep(2200); } shot(S('albums'));
  const al = (await dumpSure()).find((x) => / Album \d/.test(label(x)) && x.cy > 500 && x.cy < 1800);
  if (al) { await reel('press', async () => { sh(`input swipe ${al.cx} ${al.cy} ${al.cx + 4} ${al.cy} 450`); }, { secs: 4, fps: 14 }); sh('input keyevent 4'); await sleep(900);
    const b = (await dumpSure()).find((x) => / Album \d/.test(label(x)) && x.cy > 500 && x.cy < 1800);
    if (b) await reel('page', async () => { tapNode(b); }, { secs: 5, from: 1, fps: 14 }); shot(S('page-open'));
    await reel('pagescroll', async () => { sh('input swipe 540 1600 540 900 900'); }, { secs: 4 }); shot(S('page-down')); sh('input keyevent 4'); await sleep(900); }
  sh('input keyevent 4'); await sleep(900); }
if (want('search')) { sh('input keyevent 4'); await sleep(600); launch(); await sleep(1500); const tab = (await dumpSure()).find((x) => label(x) === 'Search' && x.cy > 1900); if (tab) tapNode(tab); await sleep(2000); const f = (await dumpSure()).find((x) => /Songs, albums, artists/.test(label(x)) || (x.cy > 100 && x.cy < 500 && x.w > 600)); if (f) tapNode(f); await sleep(900); sh('input keyevent 123'); for (let i = 0; i < 16; i++) sh('input keyevent 67');
  typeText('Song 1'); await sleep(2500); { const all = await node(/^All results/); if (all) { tapNode(all); await sleep(2000); } } sh('input keyevent 4'); await sleep(900); shot(S('search')); await reel('sift', async () => { typeText('2'); await sleep(2200); sh('input keyevent 67'); }, { secs: 7, rows: 6 });
  check('the search still answers', !!(await node(/Song 1/))); sh('input keyevent 4'); await sleep(500); sh('input keyevent 4'); await sleep(900); }
if (want('chip')) { tapNav('Home'); await sleep(1000); await top(); const pl = await node(/^Play /, (x) => x.cy > 500 && x.cy < 2000);   /* (the big cover's middle is at 834 since the half circle of 4b1: from 900 down nothing was pressed, nothing played, and there was no bar) */ shot(S('home-2')); if (pl && !(await dumpSure()).some((x) => /^(Next|.*Open Now Playing.*)$/.test(x.desc || ''))) { await reel('sparks', async () => { tapNode(pl); }, { fps: 16 }); await sleep(2500); }
  // (the bar by its own words: Home's big cover has a Next of its own under it while a song plays, and low on the page it was taken for the bar's, so the swipe never touched the bar; 25 Dec)
  const next = async () => (await dumpSure()).find((x) => /\. Open Now Playing$/.test(x.desc || '') && x.cy > 1600); const mini = await next(); const chipUp = !!(await dumpSure()).find((x) => x.cy < 420 && /Open Now Playing/i.test(x.desc || ''));
  if (mini || chipUp) { if (mini) { shot(S('chip-before')); await reel('chip-swipe', async () => { sh(`input swipe 250 ${mini.cy} 1000 ${mini.cy} 450`);   /* (450 ms: at 140 GitHub's emulator passed one or two moves on, the bar had come a quarter of the way and sprang back, as it should; the film shows it, 28 Dec) */ }, { secs: 5, rows: 6 }); await sleep(600); } shot(S('chip-up')); check('swiped away it is the chip', !(await next()));
    const pull = async (name, far) => { const chip = { cx: Number(size[1]) - 230, cy: 220 };
      const c = (await dumpSure()).find((x) => x.cy < 420 && /playing|paused/i.test(x.desc || '')); if (c) { chip.cx = c.cx; chip.cy = c.cy; } console.log('  chip', c?.desc, chip.cx, chip.cy);
      // one `input swipe`, whose moves come from one program: as `input motionevent` calls, one program each, the first move came so late on GitHub's emulator that the
      // press counted as a hold, the hold's menu opened and the next pull was on top of it (23 Dec). Slow, so letting go is no throw
      await reel(name, async () => { sh(`input swipe ${chip.cx} ${chip.cy} ${Math.round(chip.cx - far / 8)} ${chip.cy + far} 1500`); }, { secs: 5, rows: 6 }); await sleep(800); };
    await pull('chip-short', 240); check('let go early it is still the chip', !(await next()) && !(await node(/^Repeat$/)), (await node(/^Repeat$/)) ? 'the hold\'s menu is open: the press counted as a hold' : '');
    await pull('chip-down', 1100); check('pulled down it is the bar again', !!(await next())); } else check('the bar is there', false, pl ? `pressed ${label(pl)}` : 'no Play to press on Home'); }
if (want('np')) { const n2 = (await dumpSure()).find((x) => /\. Open Now Playing$/.test(x.desc || '') && x.cy > 1600), bar = n2 && { cx: 280, cy: n2.cy }; if (bar) { await reel('np', async () => { tapNode(bar); }, { fps: 14 }); await sleep(800); shot(S('np')); sh('input keyevent 4'); await sleep(900); } }
// 8F, the wait: signed in afresh at a server that keeps its songs back until this walk has looked, the songs' page has the circle of covers, and as the songs come it throws
// them into their places (8 s for every answer was over before a slow emulator had the page open; 25 Dec)
if (want('wait')) { await fetch(`${MOCK}/__songshold?hold=1`); const inn = await signIn(DEVICE_MOCK).catch(() => false); tapNav('Library'); await sleep(900); let s = await node(/^Songs$/);
  for (let i = 0; i < 4 && !s; i++) { sh('input swipe 540 1600 540 900 300'); await sleep(700); s = await node(/^Songs$/); }
  if (s) tapNode(s); await sleep(500);
  // (after ten seconds the page says in words that the server is slow; its Try again asks anew, and the circle is back)
  if (await node(/taking a long time/i)) { const t = await node(/^Try again$/); check('8F: a slow server is said on the songs page, with Try again', !!t); if (t) { tapNode(t); await sleep(700); } }
  const waits = !!(await node(/^Loading your (library|music)/i)); shot(S('wait-still')); check('8F: the songs page waits with the circle of covers', inn && waits);
  await reel('wait', async () => { await fetch(`${MOCK}/__songshold?hold=0`); }, { secs: 14, fps: 6, rows: 10 }); await fetch(`${MOCK}/__songshold?hold=0`);
  check('8F: and then the songs are there', !!(await node(/^Song \d+/)) && !(await node(/^Loading your (library|music)/i)));
  // a word that matches nothing keeps the search box, with Clear filters under it (the box went away with the songs, and there was no way back; 25 Dec)
  const box = await node(/^Search songs/); if (box) { tapNode(box); await sleep(900); typeText('zzqx'); await sleep(1800); }
  const clear = await node(/^Clear filters$/); shot(S('none')); check('Songs: a word that matches nothing keeps its box, with Clear filters', !!clear && !!(await node(/zzqx/)));
  if (clear) { tapNode(clear); await sleep(1500); check('Clear filters brings the songs back', !!(await node(/^Song \d+/))); } }
const alive = sh(`pidof ${PKG}`, { quiet: true }).trim(); check('the app is still running', !!alive);
const f = results.filter((r) => !r[1]).length; console.log(`lively: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
