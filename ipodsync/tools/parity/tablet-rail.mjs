// Tablet navigation check (NavRailRule, 29 Nov): an upright tablet (768x1024 dp) gets the bottom tab bar, a tablet on its side (1024x768 dp)
// keeps the side rail. Sign-in copied from walk-1129.mjs. Run through tools/loadtest/run-android.ps1 -Driver ..\parity\tablet-rail.mjs
// (it boots the AVD and installs the APK). Shots + tablet-rail.json in --shots; exit 0 only when both sizes are right.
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
const log = (...a) => console.log(`[tablet ${new Date().toTimeString().slice(0, 8)}]`, ...a);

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

// ---- where the five tabs sit: a row along the bottom = tab bar, a column down the left = rail ----
const TABS = ['Home', 'Search', 'Library', 'Devices', 'Settings'];
function navKind(nodes, W, H) {
  // the tab words are drawn in capitals (HOME): match either way
  const hits = TABS.map((t) => nodes.filter((n) => label(n).toLowerCase() === t.toLowerCase()).sort((a, b) => b.cy - a.cy)[0]).filter(Boolean);
  if (hits.length < 4) return { kind: 'unknown', hits: hits.length };
  const xs = hits.map((n) => n.cx), ys = hits.map((n) => n.cy);
  const spreadX = Math.max(...xs) - Math.min(...xs), spreadY = Math.max(...ys) - Math.min(...ys);
  if (spreadY < 40 && Math.min(...ys) > H * 0.8) return { kind: 'bottom-bar', y: Math.round(ys[0]), spreadX };
  if (spreadX < 40 && Math.max(...xs) < W * 0.15) return { kind: 'rail', x: Math.round(xs[0]), spreadY };
  return { kind: 'other', xs, ys };
}
const CASES = [{ id: 'tab768x1024', w: 1536, h: 2048, want: 'bottom-bar' }, { id: 'tab1024x768', w: 2048, h: 1536, want: 'rail' }];
const out = {};
let ok = true;
for (const c of CASES) {
  sh(`wm size ${c.w}x${c.h}`); sh('wm density 320'); await sleep(4000);
  // Home, whatever was open
  { const u = dump(); const h = u && u.filter((n) => label(n).toLowerCase() === 'home').sort((a, b) => b.cy - a.cy)[0]; if (h) { tapNode(h); await sleep(2500); } }
  const nodes = dump() || [];
  const got = /Override size: (\d+)x(\d+)/.exec(sh('wm size', { quiet: true }));
  const W = got ? +got[1] : c.w, H = got ? +got[2] : c.h;
  const r = navKind(nodes, W, H);
  shot(path.join(SHOTS, `${c.id}-home.png`));
  out[c.id] = { screen: `${W}x${H}`, want: c.want, ...r };
  if (r.kind !== c.want) ok = false;
  log(`${c.id} (${W}x${H} px, density 320): ${r.kind} (want ${c.want})`);
}
fs.writeFileSync(path.join(SHOTS, 'tablet-rail.json'), JSON.stringify(out, null, 1));
resetScreen();
log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
