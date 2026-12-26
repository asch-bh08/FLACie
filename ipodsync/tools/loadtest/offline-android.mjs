// Download quality (owner, 16 Dec, 1q9), on the emulator: "Space saver" picked in Settings, a song saved offline is fetched as a small Opus copy from the
// mock's conversion, says so in Offline music, and plays from the phone with the server gone.
// Started by run-android.ps1 -Driver offline-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs, drag } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/offline');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const startMock = () => spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
let mock = startMock();
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`offline: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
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
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}

const snapAt = (name) => shot(path.join(SHOTS, name + '.png'));
const scrollTo = async (re) => { for (let i = 0; i < 14; i++) { const u = await dumpSure(); const n = u.find((x) => re.test(label(x)) && x.cy > 300 && x.cy < 1950); if (n) return n; drag(540, 1600, 540, 900); await sleep(900); } return null; };
// a song's menu is short, Save offline is behind More for this song (4d7); the last row of a menu stands lower than a page's
const inMenu = async (re) => { for (let i = 0; i < 6; i++) { const n = (await dumpSure()).find((x) => re.test(label(x)) && x.cy > 300 && x.cy < 2330); if (n) return n; drag(540, 1700, 540, 1100); await sleep(900); } return null; };
const saveRow = async () => { const m = await inMenu(/^More for this song/); if (m) { tapNode(m); await sleep(1500); } return inMenu(/^Save offline/); };
tapNav('Settings'); await sleep(2500);
let row = await scrollTo(/^Download quality/);
check('Settings has Download quality', !!row); snapAt('1-settings'); if (!row) done();
tapNode(row); await sleep(1500); snapAt('2-choices');
{ const u = await dumpSure(); const c = u.find((x) => label(x) === 'Space saver'); check('the choices, smallest first', !!c && has(u, 'Ultra space saver')); if (c) tapNode(c); await sleep(1500); snapAt('3-picked'); }
tapNav('Library'); await sleep(1800);
await openSongs();
{ const u = await dumpSure(); const more = u.find((x) => /^More/.test(x.desc || '') && x.cy > 1100 && x.cy < 1900); check('a song has a More', !!more); if (more) tapNode(more); await sleep(1500); }
{ const s = await saveRow(); check('Save offline', !!s); if (s) tapNode(s); await sleep(1500); }
// 2e1 (owner, 18 Dec: "…"): it asks, Space saver (picked in Settings) is the one ticked
{ const u = await dumpSure(); snapAt('3b-asks');
  // 2e3 (owner, 18 Dec: "…", the DJ panel): the steps as a pill bar, 64 (Space saver, picked in Settings) filled
  const on = u.filter((x) => (x.selected || x.checked) && /^(32|64|96|128|192|320|Original)$/.test(label(x)));
  const save = u.find((x) => label(x) === 'Save 1 song');
  // the dump doesn't carry a Compose pill's picked state, so check what a person reads: the seven steps, and the picked one's name and specs under them
  const steps = ['32','64','96','128','192','320','Original'].filter((l) => u.some((x) => label(x) === l));
  check('saving asks which quality, the last pick marked', steps.length === 7 && has(u, 'Space saver') && has(u, 'Opus 64 kbps · 48 kHz stereo · about 2 MB a song') && !!save, steps.join(' ') + ' | picked: ' + on.map(label).join(' | '));
  if (save) tapNode(save); await sleep(6000); }
const files = sh(`ls -l /sdcard/Android/data/${PKG}/files/offline`, { quiet: true }) || '';
console.log('FLACieDiag files: ' + files.replace(/\s+/g, ' '));
const size = Math.max(0, ...files.split('\n').map((l) => Number(l.trim().split(/\s+/)[4]) || 0));
check('a small copy is on the phone', size > 300_000 && size < 4_000_000, size + ' bytes');
// every song already on the phone is checked when the app starts (owner, 18 Dec, 2g2): spoil the copy as a server error page would, start the app
// again, and the check finds it and fetches it again
{ const name = files.split('\n').map((l) => l.trim().split(/\s+/).pop()).find((n) => n && !/\.part$/.test(n) && /\./.test(n));
  sh(`am force-stop ${PKG}`); await sleep(800);
  sh(`sh -c 'echo "<!DOCTYPE html><title>404</title>" > /sdcard/Android/data/${PKG}/files/offline/${name}'`, { quiet: true });
  const spoilt = Number((sh(`stat -c %s /sdcard/Android/data/${PKG}/files/offline/${name}`, { quiet: true }) || '0').trim());
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(4000);
  let again = 0;
  for (let i = 0; i < 60; i++) { again = Number((sh(`stat -c %s /sdcard/Android/data/${PKG}/files/offline/${name}`, { quiet: true }) || '0').trim()); if (again > 300_000) break; await sleep(1000); }
  check('a spoilt copy is found when the app starts and fetched again', spoilt < 1000 && again > 300_000, `${name}: ${spoilt} -> ${again} bytes`);
  tapNav('Settings'); await sleep(2000);
  const o = await scrollTo(/^Offline music/); if (o) tapNode(o); await sleep(2500);
  const u = await dumpSure(); snapAt('2c-checked');
  check('Offline music says what the check found', has(u, 'Checked 1 song on this phone: 0 fine, 1 fetched again'));
  key('KEYCODE_BACK'); await sleep(1200); }
// a second song beside it, that nothing is wrong with
{ tapNav('Library'); await sleep(1800); await openSongs(); const u = await dumpSure(); const m = u.filter((x) => /^More/.test(x.desc || '') && x.cy > 700 && x.cy < 1900).at(-1); if (m) tapNode(m); await sleep(1500);
  const o = await saveRow(); if (o) tapNode(o); await sleep(1500); const b = (await dumpSure()).find((x) => label(x) === 'Save 1 song'); if (b) tapNode(b); await sleep(6000); }
// (1h7, 25 Dec) a copy that stops early, found while the server is away: it stays on the phone and goes only when the new one is whole
{ const dir = `/sdcard/Android/data/${PKG}/files/offline`, list = () => (sh(`ls -l ${dir}`, { quiet: true }) || '').split('\n').map((l) => l.trim().split(/\s+/)).filter((c) => /\.\w+$/.test(c.at(-1) ?? '') && !/\.part$/.test(c.at(-1))).map((c) => ({ name: c.at(-1), size: Number(c[4]) })), born = (n) => (sh(`stat -c %Y ${dir}/${n}`, { quiet: true }) || '').trim();
  const [whole, good] = list(); check('two songs are saved', !!good, list().map((f) => f.name).join(', ')); const since = good && born(good.name); sh(`am force-stop ${PKG}`); mock.kill('SIGKILL'); await sleep(800);
  sh(`sh -c 'head -c 262144 ${dir}/${whole.name} > ${dir}/cut && cat ${dir}/cut > ${dir}/${whole.name}; rm ${dir}/cut'`, { quiet: true });
  // the check runs once for each version of the app: its own note goes, as if this were a new one
  sh(`su 0 rm -f /data/data/${PKG}/files/offline-checked.txt`, { quiet: true });
  const noted = (sh(`su 0 ls /data/data/${PKG}/files`, { quiet: true }) || ''); const can = /offline/.test(noted) && !/offline-checked/.test(noted);
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(15000);
  const kept = list().find((f) => f.name === whole.name);
  if (!can) console.log('NOTE this build does not let the check run a second time (no root on this phone): the copy that stops early was not tried');
  else {
    check('a copy that stops early stays while the server is away', kept?.size === 262144, `${kept?.size} bytes`);
    // and it plays, as far as it goes: its title is read from the app's own list, by the file's name
    let title = null; try { title = JSON.parse(sh(`su 0 cat /data/data/${PKG}/files/offline.json`, { quiet: true })).e.find((e) => whole.name.startsWith(e.k.replace(/[^\p{L}\p{N}_-]/gu, '_').slice(0, 80) + '.')).ti; } catch { }
    tapNav('Library'); await sleep(1800); await openSongs();
    const row = (await dumpSure()).find((x) => label(x) === title && x.cy > 700 && x.cy < 1900); if (row) tapAt(500, row.cy);
    let played = false; for (let i = 0; row && i < 40 && !played; i++) { const s = mediaSession(); played = s.state === 3 && (s.description || '').includes(title); if (!played) await sleep(250); }
    check('the copy that stops early plays with the server away', played, `${title}: ${row ? mediaSession().description : 'no row'}`);
    key('KEYCODE_MEDIA_PAUSE'); await sleep(800);
    mock = startMock(); let now = null; for (let i = 0; i < 120; i++) { now = list(); if (now.find((f) => f.name === whole.name)?.size === whole.size) break; await sleep(1000); }
    check('the new copy takes its place once the server is back, and nothing is left over', now.length === 2 && now.find((f) => f.name === whole.name)?.size === whole.size, now.map((f) => `${f.name} ${f.size}`).join(', '));
  }
  check('the song that was fine is the very same file', !!good && list().find((f) => f.name === good.name)?.size === good.size && born(good.name) === since);
  if (!can) { mock = startMock(); sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(6000); } }
tapNav('Settings'); await sleep(2000);
row = await scrollTo(/^Offline music/); if (row) tapNode(row); await sleep(2500);
// the Offline page's Download quality is the same panel (2e3)
{ const q = await scrollTo(/^Download quality/); if (q) tapNode(q); await sleep(1500); const u = await dumpSure(); snapAt('3c-setting');
  const on = u.filter((x) => (x.selected || x.checked) && /^(32|64|96|128|192|320|Original)$/.test(label(x)));
  const steps = ['32','64','96','128','192','320','Original'].filter((l) => u.some((x) => label(x) === l));
  check('the Download quality setting is the same panel', steps.length === 7 && has(u, 'Space saver') && has(u, 'Opus 64 kbps · 48 kHz stereo · about 2 MB a song'), steps.join(' '));
  key('KEYCODE_BACK'); await sleep(1500); }
{ let u = await dumpSure(); if (!u.some((x) => /Opus 64/.test(label(x)))) { await scrollTo(/Opus 64/); u = await dumpSure(); }
  const r = u.find((x) => /Opus 64/.test(label(x))); check('its row says Opus 64', !!r); snapAt('4-offline-music');
  mock.kill('SIGKILL'); await sleep(1500);
  if (r) { tapAt(400, r.cy); for (let i = 0; i < 40; i++) { if (mediaSession().state === 3) break; await sleep(250); }
    check('it plays with the server gone', mediaSession().state === 3); await sleep(1500); snapAt('5-playing'); } }
done();
