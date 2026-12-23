// Retro in the phone app (3t9; ui/RetroActivity.kt): the iPods' own systems, and that what is set on one is the app's own: EQ, sleep timer, stars, On-The-Go.
// The page is asked over the WebView's own debugging socket (an emulator's Android lets that through for every app), so rows, places and answers are read, not
// guessed from pictures. Also: offline, a small phone with big text, a tablet, and the work of opening and of a step of the wheel. PASS/FAIL lines and a total.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, label, tapNode, tapAt, shot, waitUi, key } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/retro'); setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--wavsec', '180', '--items', '400', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
const results = [], check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info !== '' ? `  (${String(info).slice(0, 260)})` : ''}`); };
const PUT = ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0', 'svc wifi enable', 'svc data enable']; process.on('exit', () => { for (const c of PUT) sh(c, { quiet: true }); });
const done = () => { const f = results.filter((r) => !r).length; console.log(`retro: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => shot(path.join(SHOTS, n + '.png'));

// ---- the page, over its debugging socket
let ws, id = 0; const waits = new Map();
const cmd = (method, params = {}) => new Promise((ok, no) => { const n = ++id, t = setTimeout(() => { waits.delete(n); no(new Error(`${method}: no answer`)); }, 60_000); waits.set(n, (m) => { clearTimeout(t); m.error ? no(new Error(m.error.message)) : ok(m.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (code) => { const r = await cmd('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'the page threw'); return r.result.value; };
async function attach() {
  for (let i = 0; i < 40; i++) {
    const pid = sh(`pidof ${PKG}`, { quiet: true }).trim().split(/\s+/)[0];
    if (pid) try {
      adb(['forward', 'tcp:9339', `localabstract:webview_devtools_remote_${pid}`], { quiet: true });
      const page = (await (await fetch('http://127.0.0.1:9339/json/list', { signal: AbortSignal.timeout(4000) })).json()).find((p) => /appassets/.test(p.url));
      if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); ws.onmessage = (e) => { const m = JSON.parse(e.data), w = waits.get(m.id); if (w) { waits.delete(m.id); w(m); } }; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no socket')); }); return true; }
    } catch { }
    await sleep(1000);
  }
  return false;
}
const until = async (code, ms = 60_000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await js(`return !!(${code})`)) return true; } catch { } await sleep(300); } return false; };
const KEYS = { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
const press = async (k, wait = 350) => { for (const type of ['rawKeyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: KEYS[k], ...(k === 'Enter' && type === 'rawKeyDown' ? { type: 'keyDown', text: '\r' } : {}) }); await sleep(wait); };
const q = (id) => `document.querySelector('[data-testid="${id}"]')`, ALL = `[...document.querySelectorAll('[data-testid=ipod-row]')]`;
const rows = () => js(`return ${ALL}.map((r) => (r.querySelector('.lcd-label') ?? r).textContent.trim())`);
const at = () => js(`return document.querySelector('[data-testid=ipod-row].sel .lcd-label')?.textContent.trim() ?? ''`);
const ticked = () => js(`return ${ALL}.filter((r) => r.querySelector('.lcd-tick > *')).map((r) => r.querySelector('.lcd-label').textContent.trim()).join()`);
const step = async (k) => { const was = await at(); await press(k, 60); for (let i = 0; i < 8 && await at() === was; i++) await sleep(60); return await at() !== was; };
const toRow = async (name) => { if ((await at()).startsWith(name)) return true; for (const k of ['ArrowUp', 'ArrowDown']) for (let i = 0; i < 40 && await step(k); i++) if ((await at()).startsWith(name)) return true; return false; };
const open = async (...names) => { for (const n of names) { if (!await toRow(n)) throw new Error(`no row "${n}" in ${(await rows()).slice(0, 12).join(' | ')}`); await press('Enter', 700); } };
/** Onto the first real song: the list starts with Shuffle, which is no song to rate or to put on a list. */
const toSong = async () => { for (let i = 0; i < 6 && /^Shuffle/.test(await at()); i++) await step('ArrowDown'); };
const home = async () => { for (let i = 0; i < 7; i++) { const r = await rows(); if (r.some((x) => /^Extras/.test(x)) && r.some((x) => /^Settings/.test(x))) return; await press('Escape', 500); } };
const app = (name, a = '') => js(`return window.flacieAndroid.call(${JSON.stringify(name)}, ${JSON.stringify(a)})`);
const model = async (m, touch) => { await js(`localStorage.setItem('flacie.ipod', JSON.stringify({ model: '${m}', look: 0, scene: 0, panel: false })); location.reload()`).catch(() => { }); await sleep(1500);
  const ok = await until(`${q('ipod')}?.dataset.model === '${m}' && ${q(touch ? 'ios-home' : 'ipod-list')}`, 90_000); await js(`${q('ipod-keys')}?.focus()`); await sleep(900); return ok; };
/** What is not whole on the screen: the player itself and its corner buttons, and the words of the rows outside the player's own screen. */
const outside = () => js(`const out = [], W = innerWidth, H = innerHeight; for (const s of ['ipod', 'ipod-gear', 'ipod-lcd', 'ipod-touch-screen']) { const e = document.querySelector('[data-testid="' + s + '"]'); if (!e) continue; const r = e.getBoundingClientRect(); if (r.width && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.push(s + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ' of ' + W + 'x' + H); }
  if (document.documentElement.scrollWidth > W + 1) out.push('scrolls sideways'); return out.join('; ')`);
const work = async () => { const m = Object.fromEntries((await cmd('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return (m.ScriptDuration + m.LayoutDuration + m.RecalcStyleDuration) * 1000; };

requireEmulator(); await requireMock(MOCK); sh('settings put secure immersive_mode_confirmations confirmed', { quiet: true });   // (Android's own "Viewing full screen" note lay over the pictures)
check('signed in', await signIn(`http://10.0.2.2:${PORT}`)); await dismissGuide();
adb(['root'], { quiet: true }); await sleep(4000); adb(['wait-for-device'], { quiet: true });
// a song first, so the iPods have something playing, then Retro as a person opens it
tapNav('Library'); await sleep(2500);
{ const n = await waitUi((v) => v.some((x) => /^Songs/.test(label(x))), 20_000, 900), s = n?.find((x) => /^Songs/.test(label(x))); if (s) { tapNode(s); await sleep(3500); const w = sh('wm size').match(/(\d+)x(\d+)/); tapAt(+w[1] * .4, +w[2] * .5); await sleep(3500); } }
key('KEYCODE_BACK'); await sleep(1200); tapNav('Library'); await sleep(2000);
{ let tile = null; for (let i = 0; i < 7 && !tile; i++) { const n = await dumpSure(); tile = n?.find((x) => /^Retro\b/.test(label(x))); if (!tile) { sh('input swipe 500 1500 500 700 400'); await sleep(1300); } }
  check('Retro is in the Library', !!tile); if (tile) tapNode(tile); }
let t0 = Date.now();
if (!await attach()) { check('the Retro page can be asked', false, 'no debugging socket'); S('no-socket'); done(); }
await cmd('Performance.enable'); check('an iPod is there', await until(`${q('ipod')}`, 90_000), `${((Date.now() - t0) / 1000).toFixed(1)} s after the tap`); S('opened');

try {
  for (const [m, has] of [['ipod4', /^Settings/], ['video5', /^Extras/], ['classic6', /^Music/], ['nano4', /^Music/]]) {
    check(`${m} opens on its own menu`, await model(m) && (await rows()).some((x) => has.test(x)), (await rows()).join(' | ')); check(`${m}: whole on the screen`, await outside() === '', await outside()); S(m);
  }
  await model('classic6');
  await home(); await open('Settings', 'EQ', 'Rock'); await sleep(500); check("the EQ picked on the iPod is the app's", await app('eq') === '5,2,-2,2,5' && await ticked() === 'Rock', `${await app('eq')} ${await ticked()}`);
  await app('eq', '8,3,0,0,0'); await sleep(400); await home(); await open('Settings'); check('an EQ set in the app shows on the iPod', (await js(`return ${ALL}.map((r) => r.textContent).join('|')`)).includes('Bass boost')); await app('eq', '0,0,0,0,0');
  await home(); await open('Extras', 'Sleep Timer', '30 Minutes'); await sleep(1200); let st = JSON.parse(await app('state')); check("the sleep timer set on the iPod is the app's", st.sm === 'min' && st.sl > 28 * 60_000 && st.sl <= 30 * 60_000, `${st.sm} ${st.sl}`);
  await app('sleep', 'off'); t0 = Date.now(); while (await ticked() !== 'Off' && Date.now() - t0 < 10_000) await sleep(200); check('switched off in the app, it is off on the iPod', await ticked() === 'Off', `${await ticked()} after ${Date.now() - t0} ms, the app says ${JSON.parse(await app('state')).sm}`);
  await home(); await open('Music', 'Songs'); await toSong(); const first = await at(); await press('Enter', 2500); check('a song picked on the iPod plays in the app', await until(`JSON.parse(window.flacieAndroid.call('state', '')).pl`, 15_000), first);
  for (let i = 0; i < 6 && !await js(`return !!${q('ipod-rating')}`); i++) await press('Enter', 600);
  for (let i = 0; i < 5; i++) await press('ArrowUp', 120); for (let i = 0; i < 4; i++) await press('ArrowDown', 200);
  await sleep(700); st = JSON.parse(await app('state')); const stars = JSON.parse(await app('lists')).stars ?? []; check("stars given on the iPod are the app's", stars.some((x) => x.p === st.p && x.r === 4), `${st.p?.slice(-40)} in ${JSON.stringify(stars).slice(0, 200)}`); S('stars');
  await home(); await open('Music', 'Songs'); await toSong(); const c = await js(`const r = ${q('ipod-center')}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
  await cmd('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c[0], y: c[1] }] }); await sleep(1300); await cmd('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(700);
  if ((await rows()).some((x) => /^Add to On-The-Go/.test(x))) await open('Add to On-The-Go'); await sleep(800); check("a song held on the iPod is on the app's On-The-Go playlist", (JSON.parse(await app('lists')).pl ?? []).some((p) => p.n === 'On-The-Go' && p.p.length === 1), JSON.stringify(JSON.parse(await app('lists')).pl).slice(0, 160));
  await model('classic6'); await home(); await open('Music', 'Playlists', 'Recently played'); check("the last played songs are the app's", (await rows()).length > 0 && !/^(No|Empty)/i.test((await rows())[0]), (await rows()).slice(0, 3).join(' | ')); S('played');

  await home(); await open('Music', 'Songs'); const w0 = await work(); for (let i = 0; i < 40; i++) await press('ArrowDown', 20); await sleep(500); const each = (await work() - w0) / 40; check('a step of the wheel is light', each < 50, `${each.toFixed(1)} ms of work a step on this emulator`);

  // the touch iPods: the letters go where they are pressed
  check('touch1 opens on its home screen', await model('touch1', true)); S('touch1'); check('touch1: whole on the screen', await outside() === '', await outside());

  // offline: the library, the words and the settings are the phone's own
  sh('svc wifi disable', { quiet: true }); sh('svc data disable', { quiet: true }); await sleep(2500);
  check('offline: the iPod still opens', await model('classic6')); await home(); await open('Music', 'Songs'); check('offline: the songs are there', (await rows()).length > 3, (await rows()).length); S('offline'); sh('svc wifi enable', { quiet: true }); sh('svc data enable', { quiet: true }); await sleep(3000);

  for (const [name, size, density, font] of [['small, big text', '720x1280', 320, 1.3], ['tablet', '1600x2560', 320, 1]]) {
    sh(`wm size ${size}`); sh(`wm density ${density}`); sh(`settings put system font_scale ${font}`); await sleep(6000);
    if (!await until(`${q('ipod')}`, 5000).catch(() => false)) await attach();
    for (const m of ['classic6', 'ipod4']) { check(`${name}, ${m}: opens`, await model(m)); check(`${name}, ${m}: whole on the screen`, await outside() === '', await outside()); S(`${name.split(',')[0]}-${m}`); }
  }
} catch (e) { check('the walk came to its end', false, e.message); S('stopped'); }
done();
