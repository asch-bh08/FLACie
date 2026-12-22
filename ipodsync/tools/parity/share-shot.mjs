// One shot of Settings > Library with the "Share my playlists" switch (29 Nov). Sign-in as tablet-rail.mjs. Run through
// tools/loadtest/run-android.ps1 -Driver ..\parity\share-shot.mjs; writes <shots>/share-switch.png, exit 0 when the switch was on screen.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { requireEmulator, sh, adb, sleep, setAdb, dump, has, tapNode, tapAt, typeText, key, waitUi, label, shot } from '../loadtest/adbui.mjs';
import { requireMock } from '../loadtest/require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
setAdb(arg('adb'));
const PORT = Number(arg('port', 8313)), SHOTS = arg('shots', path.join(here, '.shots'));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, ACT = `${PKG}/com.ipodemu.ui.MainActivity`;
const log = (...a) => console.log(`[share ${new Date().toTimeString().slice(0, 8)}]`, ...a);

requireEmulator();
{ const s = adb(['get-serialno']).trim(); const mine = process.env.ANDROID_SERIAL || 'emulator-5554'; if (s !== mine) { console.error('REFUSING: the target is ' + s + ', not ' + mine); process.exit(3); } }

const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '400'], { stdio: 'ignore', windowsHide: true });
const resetScreen = () => { try { sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); } catch { } };
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } resetScreen(); });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK);
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

// ---- sign in at a plain phone size (as walk-1129.mjs) ----
sh('wm size 1080x2400'); sh('wm density 420'); await sleep(2000);
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${ACT}`, { quiet: true });
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { shot(path.join(SHOTS, 'signin-failed.png')); console.log('no sign-in screen'); process.exit(1); }
tapNode(ui.find((n) => label(n).includes('Sign in with Jellyfin')));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui.find((n) => /EditText/.test(n.cls)), addr = `http://10.0.2.2:${PORT}`;
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  for (const part of addr.match(/.{1,4}/g)) { typeText(part); await sleep(350); }
  await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === addr)) break;
}
key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(ui.find((n) => label(n).includes('Sign in with Quick Connect')));
if (!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500)) {
  shot(path.join(SHOTS, 'signin-failed.png')); console.log('sign-in failed'); process.exit(1);
}
await sleep(6000);
{ const u = dump(); const g = u && u.find((n) => label(n) === 'Got it'); if (g) { tapNode(g); await sleep(800); } }
log('signed in');

// ---- Settings tab, then its Library section, scrolled to the switch ----
const tapLow = (re) => { const u = dump(); const n = u && u.filter((x) => re.test(label(x))).sort((a, b) => b.cy - a.cy)[0]; if (n) tapNode(n); return !!n; };
tapLow(/^settings$/i); await sleep(2500);
// the section's chip (not the LIBRARY tab at the bottom)
{ const u = dump(); const n = u && u.filter((x) => label(x) === 'Library' && x.cy < 2000).sort((a, b) => a.cy - b.cy)[0]; if (n) { tapNode(n); await sleep(2000); } }
let found = false;
for (let i = 0; i < 12 && !found; i++) {
  const u = dump();
  const n = u && u.find((x) => label(x).startsWith('Share my playlists'));
  if (n && n.cy > 300 && n.cy < 1900) { found = true; break; }
  sh('input swipe 540 1600 540 1000 300'); await sleep(1200);
}
shot(path.join(SHOTS, 'share-switch.png'));
log(found ? 'switch on screen' : 'switch NOT found');
process.exit(found ? 0 : 1);
