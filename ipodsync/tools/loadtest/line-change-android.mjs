// Emulator walk (4q2): the phone on lines as Wi-Fi, 5G, 4G and a weak signal are, and a change of network, through slow-line.mjs between it and the mock. Counted at
// each step: bytes, requests, new connections. The numbers are a model's: they guard, they are no results. Started as the other walks (run-android.ps1 -Driver); standalone:
//   node line-change-android.mjs --port 8296 [--shots <dir>] [--adb <adb.exe>]
// "Another network": what was open hears nothing any more and nobody says so, the hardest kind; Android itself sees no change.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs, drag } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { slowLine } from './slow-line.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), BEHIND = PORT + 3, SHOTS = arg('shots', '.'), PKG = 'app.flacie', DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const results = [], check = (name, ok, detail = '') => { results.push(!!ok); console.error(`[line] ${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(BEHIND), '--host', '127.0.0.1', '--items', '2000', '--wavsec', '180'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${BEHIND}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
const line = await slowLine(BEHIND, { name: 'wifi', port: PORT });
const said = (what) => { const c = line.counted(), k = {}; for (const p of c.paths) { const n = p.split('?')[0].replace(/[0-9a-f]{32}/gi, '*'); k[n] = (k[n] ?? 0) + 1; }
  console.error(`[line] ${what}: ${Math.round(c.down / 1024)} KB down, ${Math.round(c.up / 1024)} up, ${c.requests} requests, ${c.connections} new lines; ${Object.entries(k).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, n]) => `${p} ${n}`).join(', ')}`); line.reset(); return c; };
async function skipLands(limitMs) {
  const was = mediaSession().description, t0 = Date.now(); key('KEYCODE_MEDIA_NEXT');
  while (Date.now() - t0 < limitMs) { const m = mediaSession(); if (m.state === 3 && m.description && m.description !== was) return Date.now() - t0; await sleep(100); }
  return -1;
}
/** How long the player was not playing in the next [ms]. */
async function silence(ms) { const t0 = Date.now(); let quiet = 0, at = t0; while (Date.now() - t0 < ms) { await sleep(300); const on = mediaSession().state === 3, now = Date.now(); if (!on) quiet += now - at; at = now; } return quiet; }

/** A song far down the list, of which the phone holds nothing: where to tap for it. */
async function farSong() {
  for (let i = 0; i < 8; i++) { const ui = dump(); if (ui?.some((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1800)) break;
    const lib = ui?.find((n) => label(n).toLowerCase() === 'library' && n.cy >= 1900); if (lib) { tapNode(lib); await sleep(2000); } await openSongs(); await sleep(1500); }
  for (let i = 0; i < 5; i++) { drag(500, 1600, 500, 800); await sleep(700); }
  await sleep(1500); return (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1700).at(-1);
}
async function tapPlays(row, limitMs) {
  const was = mediaSession().description, t0 = Date.now(); tapAt(500, row.cy);
  while (Date.now() - t0 < limitMs) { const m = mediaSession(); if (m.state === 3 && m.description && m.description !== was) return Date.now() - t0; await sleep(100); }
  return -1;
}
/** The kind of network Android sends by, from its own words. */
const network = () => { const t = sh('dumpsys connectivity', { quiet: true }) ?? '', id = /Active default network: (\d+)/.exec(t)?.[1]; return id ? new RegExp(`NetworkAgentInfo\\{network\\{${id}\\}[^\\n]*?(WIFI|MOBILE|CELLULAR)`).exec(t)?.[1] ?? 'unread' : 'none'; };
async function until(kind, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (kind.test(network())) return true; await sleep(200); } return false; }

try {
  requireEmulator(); await requireMock(`http://127.0.0.1:${BEHIND}`); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  const launch = () => sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); launch();
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  if (!ui) throw new Error('no login screen');
  tapNode(find(ui, 'Sign in with Jellyfin'));
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
  const field = ui?.find((n) => /EditText/.test(n.cls));
  for (let i = 0; i < 4; i++) {
    tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
    for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
    typeText(DEVICE_MOCK); await sleep(1000);
    if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
  }
  key('KEYCODE_BACK'); await sleep(800);
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
  tapNode(find(ui, 'Sign in with Quick Connect'));
  const gone = await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  check('Quick Connect sign-in completes', !!gone); await sleep(15000); said('first start, whole library');

  // a song plays from the list
  for (let i = 0; i < 8; i++) {
    ui = dump(); if (ui?.some((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1800)) break;
    const lib = ui?.find((n) => label(n).toLowerCase() === 'library' && n.cy >= 1900); if (lib) { tapNode(lib); await sleep(2000); }
    await openSongs(); await sleep(1500);
  }
  let played = false;
  for (let i = 0; i < 5 && !played; i++) {
    const row = (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1800)[0];
    if (row) { tapAt(500, row.cy); for (let k = 0; k < 100; k++) { if (mediaSession().state === 3) { played = true; break; } await sleep(150); } }
    else await sleep(1500);
  }
  check('a song plays', played, mediaSession().description); await sleep(8000); said('a song started');
  for (const [name, most] of [['wifi', 10_000], ['5g', 10_000], ['4g', 15_000], ['weak', 40_000]]) {
    line.use(name); await sleep(2000); line.reset();
    const took = []; for (let i = 0; i < 2; i++) { took.push(await skipLands(most)); await sleep(6000); }
    check(`${name}: Next plays within ${most / 1000} s`, took.every((x) => x >= 0), took.join(', ') + ' ms'); said(`${name}, two songs further`);
  }
  // the phone moves to another network in the middle of a song, and Next is pressed at that moment
  line.use('4g'); await sleep(10_000); line.reset(); line.move('4g');
  const q = await silence(20_000); check('another network: the song plays on', q < 1500, `${q} ms of silence in 20 s`); said('after the change');
  line.move('4g'); const ms = await skipLands(30_000); check('another network and Next at once: plays within 20 s', ms >= 0 && ms < 20_000, ms + ' ms'); await sleep(8000); said('after the change and Next');
  // The same with Android's own word of it, and a song the phone holds nothing of. First without that word (what was open is dead, Android sees no change): the song may
  // wait out one time limit of 12 s. Then from Wi-Fi to mobile data and back, all that was open dead: the ready connections are given up at Android's word, so no wait.
  { const row = await farSong(); line.reset(); const open = line.counted().open; line.move('4g'); const alone = await tapPlays(row, 40_000); console.error(`[line] all open lines dead, no word from Android: a song of the list after ${alone} ms (${open} were open)`); check('all open lines dead, no word: the song comes', alone >= 0, alone + ' ms'); await sleep(8000); }
  for (const [say, cmd, kind] of [['Wi-Fi to mobile data', 'svc wifi disable', /MOBILE|CELLULAR/], ['mobile data to Wi-Fi', 'svc wifi enable', /WIFI/]]) {
    const row = await farSong(), from = network(); await sleep(3000); line.reset(); const open = line.counted().open;
    line.move('4g'); sh(cmd); const came = await until(kind, 30_000); check(`${say}: Android changed over`, came, `${from} to ${network()}`);
    await sleep(500); const took = await tapPlays(row, 40_000); check(`${say}: a song of the list plays within 5 s`, took >= 0 && took < 5000, `${took} ms (${open} lines were open)`);
    const gap = await silence(15_000); check(`${say}: and plays on`, gap < 1500, `${gap} ms of silence in 15 s`); said(say);
  }
  // no signal for 15 s
  line.signal(false); const g = silence(25_000); setTimeout(() => line.signal(true), 15_000); const quiet = await g; check('no signal for 15 s in a song: heard to the end', quiet < 1500, `${quiet} ms of silence`);
  // started again with the library saved
  sh(`am force-stop ${PKG}`); await sleep(1000); line.use('4g'); line.reset(); launch(); await waitUi((n) => n.some((x) => label(x).toLowerCase() === 'library'), 60_000, 1000); await sleep(12_000); const c = said('started again, library saved');
  const reads = c.paths.filter((p) => p.startsWith('GET /DisplayPreferences')).length, writes = c.paths.filter((p) => p.startsWith('POST /DisplayPreferences')).length; check('the account is read at most twice at a start', reads <= 2, `${reads} read, ${writes} written`);
  const crash = sh('logcat -b crash -d', { quiet: true }).split('\n').filter((l) => /app\.flacie|com\.ipodemu/.test(l)); check('no crash', !crash.length, crash.slice(0, 2).join(' / '));
} catch (e) { check('the walk came to its end', false, String(e?.stack ?? e).slice(0, 400)); shot(path.join(SHOTS, '99-failed.png')); }
sh('svc wifi enable', { quiet: true }); await line.close();
console.error(`line-change: ${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
