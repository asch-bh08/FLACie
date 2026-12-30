// Retro in the phone app (3t9; ui/RetroActivity.kt): the iPods' own systems, and that what is set on one is the app's own: EQ, sleep timer, stars, On-The-Go.
// The page is asked over the WebView's own debugging socket (an emulator's Android lets that through for every app), so rows, places and answers are read, not
// guessed from pictures. Also: offline, a small phone with big text, a tablet, and the work of opening and of a step of the wheel. PASS/FAIL lines and a total.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, label, tapNode, tapAt, shot, waitUi, key, dump, mediaSession, lineState } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';
import { releasedApk } from './released-apk.mjs';
import { vuGaps, vuWrong } from './vu-gaps.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/retro'); setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
// --beside b149.115 (4p2): the released app first, on the same emulator, for its numbers beside this build's; only this build's answers count
if (arg('beside', '') && !arg('apk', '')) {
  await releasedApk(arg('beside', '')); let failed = 0;
  for (const [name, apk] of [['before', '/tmp/beside/old.apk'], ['after', `/tmp/apk/${fs.readdirSync('/tmp/apk').find((f) => f.endsWith('.apk'))}`]]) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--apk', apk, '--shots', path.join(SHOTS, name)], { encoding: 'utf8', timeout: 900000, maxBuffer: 64 << 20 });
    for (const l of `${r.stdout}${r.stderr}`.split('\n').filter(Boolean)) console.log(name === 'before' ? `NUMBER before ${l.replace(/^(PASS|FAIL) /, '')}` : l.startsWith('MEASURE') ? `NUMBER after ${l}` : l); if (name === 'after' && r.status !== 0) failed = 1; }
  process.exit(failed);
}
const MOCK = `http://127.0.0.1:${PORT}`, mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--wavsec', '180', '--items', '400', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`); await fetch(`${MOCK}/__lyrics?on=1`);
/** Three parts, each on an emulator of its own at the same time: --only app (what is set on an iPod is the app's), hands (words, wheel, touch), words (the lyrics against the song's clock, 4p2), fits (menus, offline, sizes), looks (every scene and iPod opened, whole and photographed, 4h4). Without it all of them. */
const ONLY = arg('only', ''), part = (n) => !ONLY || ONLY.split(',').includes(n); if (ONLY.split(',').some((x) => !['', 'app', 'hands', 'fits', 'looks', 'words'].includes(x))) { console.log('FAIL --only takes app, hands, fits, looks or words'); process.exit(1); }
const LINES = fs.readFileSync(path.join(here, 'mock.mjs'), 'utf8').match(/const LYRICS = \[([\s\S]*?)\];/)[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
const results = [], check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info !== '' ? `  (${String(info).slice(0, 260)})` : ''}`); return ok; };
const PUT = ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0', 'svc wifi enable', 'svc data enable']; process.on('exit', () => { for (const c of PUT) sh(c, { quiet: true }); });
const done = () => { const f = results.filter((r) => !r).length; console.log(`retro: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => shot(path.join(SHOTS, n + '.png'));

// ---- the page, over its debugging socket
const DEV = 9339 + Number(process.env.FLACIE_PORT_SHIFT || 0);   // (several emulators on one PC)
let ws, id = 0; const waits = new Map();
const cmd = (method, params = {}) => new Promise((ok, no) => { const n = ++id, t = setTimeout(() => { waits.delete(n); no(new Error(`${method}: no answer`)); }, 60_000); waits.set(n, (m) => { clearTimeout(t); m.error ? no(new Error(m.error.message)) : ok(m.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (code) => { const r = await cmd('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'the page threw'); return r.result.value; };
async function attach() {
  for (let i = 0; i < 40; i++) {
    const pid = sh(`pidof ${PKG}`, { quiet: true }).trim().split(/\s+/)[0];
    if (pid) try {
      adb(['forward', `tcp:${DEV}`, `localabstract:webview_devtools_remote_${pid}`], { quiet: true });
      const page = (await (await fetch(`http://127.0.0.1:${DEV}/json/list`, { signal: AbortSignal.timeout(4000) })).json()).find((p) => /appassets/.test(p.url));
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
const model = async (m, touch, look = 0) => { await js(`localStorage.setItem('flacie.ipod', JSON.stringify({ model: '${m}', look: ${look}, scene: 0, panel: false })); location.reload()`).catch(() => { }); await sleep(1500);
  const ok = await until(`${q('ipod')}?.dataset.model === '${m}' && ${touch ? q('ios-home') : `(${q('ipod-list')} || ${q('ipod-np')})`}`, 90_000); await js(`${q('ipod-keys')}?.focus()`);
  // (with a song in hand an iPod opens on Now Playing, as it should; the walk waited 90 s for the list and said ten whole iPods were not there. Menu goes to it, 24 Dec)
  if (ok && !touch) { for (let i = 0; i < 4 && !await js(`return !!${q('ipod-list')}`); i++) { await press('Escape', 900); } if (!await until(q('ipod-list'), 5000)) return false; } await sleep(900); return ok; };
/** A finger on the page: down at the first place, through the rest, up. Places are [x, y] in the page's own points. */
const finger = async (places, wait = 12) => { const [f, ...rest] = places, p = ([x, y]) => [{ x, y }]; await cmd('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p(f) }); for (const r of rest) { await sleep(wait); await cmd('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: p(r) }); } await cmd('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
// (the app's own measure: this Android's WebView is older than Chromium 128 and gives a box inside a zoomed one unzoomed, so the walk pressed beside the wheel, 24 Dec)
const box = (id) => js(`const e = ${q(id)}; return e ? flacie.ipodBox(e) : null`);
/** Pressed in an element, so far across and down it. */
const pressIn = async (id, fx, fy) => { const b = await box(id); if (!b) throw new Error(`no ${id} to press`); await finger([[b[0] + b[2] * fx, b[1] + b[3] * fy]]); };
const turn = (b, from, to, n) => Array.from({ length: n }, (_, i) => { const a = (from + (to - from) * i / (n - 1)) * Math.PI / 180; return [b[0] + b[2] / 2 + b[2] * .4 * Math.cos(a), b[1] + b[3] / 2 + b[3] * .4 * Math.sin(a)]; });
/** What is not whole on the screen: the player itself and its corner buttons, and the words of the rows outside the player's own screen. */
const outside = () => js(`const out = [], W = innerWidth, H = innerHeight; for (const s of ['ipod', 'ipod-gear', 'ipod-lcd', 'ipod-touch-screen']) { const e = document.querySelector('[data-testid="' + s + '"]'); if (!e) continue; const r = (([left, top, width, height]) => ({ left, top, width, right: left + width, bottom: top + height }))(flacie.ipodBox(e)); if (r.width && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.push(s + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ' of ' + W + 'x' + H); }
  if (document.documentElement.scrollWidth > W + 1) out.push('scrolls sideways'); return out.join('; ')`);
const work = async () => { const m = Object.fromEntries((await cmd('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return (m.ScriptDuration + m.LayoutDuration + m.RecalcStyleDuration) * 1000; };

requireEmulator(); await requireMock(MOCK); if (part('hands')) sh('settings put global animator_duration_scale 1');   // (GitHub's emulator starts with motion off, and a long name stands still then, as it should)
 sh('settings put secure immersive_mode_confirmations confirmed', { quiet: true });   // (Android's own "Viewing full screen" note lay over the pictures)
if (arg('apk', '')) { const a = arg('adb', 'adb'); try { execFileSync(a, ['uninstall', PKG]); } catch { } execFileSync(a, ['install', '-r', arg('apk', '')]); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000); }
if (!check('signed in', await signIn(`http://10.0.2.2:${PORT}`))) process.exit(1);
await dismissGuide();
adb(['root'], { quiet: true }); await sleep(4000); adb(['wait-for-device'], { quiet: true });
// a song first, so the iPods have something playing, then Retro as a person opens it
tapNav('Library'); await sleep(2500);
{ const n = await waitUi((v) => v.some((x) => /^Songs/.test(label(x))), 20_000, 900), s = n?.find((x) => /^Songs/.test(label(x))); if (s) { tapNode(s); await sleep(3500);
    // (a song by its name, and heard: the middle of the screen was no song in beta 111, and its empty players were timed against ones that played, 24 Dec)
    const plays = () => /state=PlaybackState \{state=(PLAYING|3)/.test(String(sh('dumpsys media_session', { quiet: true })));
    for (let k = 0; k < 4 && !plays(); k++) { const h = +sh('wm size').match(/(\d+)x(\d+)/)[2], l = (await waitUi((v) => v.some((x) => /^Song \d+$/.test(label(x))), 10_000, 900))?.filter((x) => /^Song \d+$/.test(label(x)) && x.cy > h * .3 && x.cy < h * .7); if (l?.length) tapNode(l[0]); await sleep(4000); }
    check('a song plays', plays()); } }
key('KEYCODE_BACK'); await sleep(1200);
async function openRetro() {
  tapNav('Library'); await sleep(2000);
  let tile = null; for (let i = 0; i < 7 && !tile; i++) { const n = await dumpSure(); tile = n?.find((x) => /^Retro\b/.test(label(x))); if (!tile) { sh('input swipe 500 1500 500 700 400'); await sleep(1300); } }
  check('Retro is in the Library', !!tile); if (tile) tapNode(tile);
  const t = Date.now(); if (!await attach()) { check('the Retro page can be asked', false, 'no debugging socket'); S('no-socket'); done(); }
  await cmd('Performance.enable'); check('an iPod is there', await until(`${q('ipod')}`, 90_000), `${((Date.now() - t) / 1000).toFixed(1)} s after the tap`);
}
let t0 = Date.now(); await openRetro(); S('opened');

try {
  if (part('looks')) {
  // every other player with its song, its Play pressed twice, then every iPod: the pictures are for looking at, before and after
  for (const [k, scene] of ['car', 'hifi', 'boombox', 'minidisc', 'discman'].entries()) {
    const from = Date.now(); await js(`localStorage.setItem('flacie.ipod', JSON.stringify({ model: 'classic6', look: 0, scene: ${k + 1}, panel: false })); location.reload()`).catch(() => { }); await sleep(1500);
    check(`${scene}: opens`, await until(`document.querySelector('[data-testid=retro][data-scene=${scene}] [data-ctl=play]')`, 90_000), `${Date.now() - from} ms with the page's own start`);
    // drawn, not only there: the emulator has no graphics card, and a picture 2.5 s later still showed the scene before (24 Dec). Twelve frames come only after the first was drawn
    const frames = (n) => js(`await new Promise((ok) => { let n = 0; const f = () => ++n > ${n} ? ok() : requestAnimationFrame(f); f(); })`); await frames(3); const drawn = Date.now() - from; await frames(12); console.log(`MEASURE ${scene}: drawn ${drawn} ms after the page's own start, then ${Math.round((Date.now() - from - drawn) / 12)} ms a frame, ${JSON.parse(await app('state')).pl ? 'a song playing' : 'no song playing'}`); await sleep(2500);
    const cut = await js(`const u = ${q('retro-unit')}, b = u.getBoundingClientRect(); return b.width > 100 && document.documentElement.scrollWidth <= innerWidth + 1 ? '' : [b.left, b.right, innerWidth, document.documentElement.scrollWidth].join()`); check(`${scene}: nothing beside the screen`, cut === '', cut); S(`look-${scene}`);
    const on = async () => JSON.parse(await app('state')).pl, was = await on(), press1 = () => js(`document.querySelector('[data-testid=retro] [data-ctl=play]').click()`), turned = async (to) => { for (let i = 0; i < 30; i++) { if (!!await on() === to) return true; await sleep(200); } return false; };
    await press1(); const a = await turned(!was); await press1(); check(`${scene}: Play stops and starts the app's song`, a && await turned(!!was), `it was ${was ? 'playing' : 'paused'}`);
  }
  // (the whole player, as Retro opens by itself; the pictures were of Wheel only, 24 Dec)
  for (const m of ['ipod1', 'ipod3', 'ipod4', 'mini', 'nano1', 'nano2', 'nano3', 'nano5', 'video5', 'classic6', 'touch1']) { check(`${m}: opens, whole on the screen`, await model(m, m === 'touch1', 1) && await outside() === '', await outside()); S(`look-${m}`); }
  }
  if (part('words')) {
  // 4p2: the lyrics on the iPod came after the voice. When each line comes is held against where the app says the song is; the mock's lines are 2.5 s apart, the first at 0.5 s
  const playing = () => until(`JSON.parse(window.flacieAndroid.call('state', '')).pl`, 15_000);
  // (from the menus by its own row Now Playing: the middle button pressed down through them picks another song on its way, and that one was never moved, 27 Dec)
  const wordsPage = async () => { await js(`${q('ipod-keys')}?.focus()`); if (!await js(`return !!${q('ipod-np')} || !!${q('ipod-lyrics')}`)) { await home(); if ((await rows()).some((x) => /^Now Playing/.test(x))) await open('Now Playing'); }
    // a song just skipped to has its lyrics still on the way (LRCLIB is asked over the open internet before the server's own are taken): the middle button passes the words by until they are
    // there, and sixteen presses were over before that, "no words page; at 16 s" (52131544031). So they are waited for first, and how long that took is said
    const t0 = Date.now(), have = await until(`document.querySelector('[data-testid=ipod-np]')?.dataset.words === '1' || !!document.querySelector('[data-testid=ipod-lyrics]')`, 45_000); console.log(`NUMBER Retro's lyrics were there after ${Date.now() - t0} ms${have ? '' : ': never came'}`);
    for (let i = 0; i < 16; i++) { if (await js(`return !!${q('ipod-lyrics')}`)) return true; await press('Enter', 900); } return false; };
  const middle = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  /** How far off its turn each line came, in ms (over 0: late; a quarter second early is meant, as on Now Playing), from this moment of the song on. */
  const late = async (what, from) => {
    await app('seek', String(from)); await sleep(1200); check(`${what}: the lyrics are on the iPod, the song plays`, await wordsPage() && await playing()); await app('seek', String(from)); await sleep(900);
    const r = await js(`const lines = ${JSON.stringify(LINES)}, out = [], pos = () => window.flacie.clock()[0] * 1000, end = performance.now() + 13000, hops = [], told = () => JSON.parse(window.flacieAndroid.call('state', '')).pos; let was = null, frames = 0, lastAt = performance.now(), lastPos = pos(), start = lastAt;
      while (performance.now() < end) { frames++; const nowAt = performance.now(), nowPos = pos(), hop = (nowPos - lastPos) - (nowAt - lastAt); if (Math.abs(hop) > 400) hops.push(Math.round(nowAt - start) + ' ms in: ' + Math.round(lastPos) + ' to ' + Math.round(nowPos) + ', the app says ' + told()); lastAt = nowAt; lastPos = nowPos; const said = document.querySelector('[data-testid=ipod-lyrics] .on')?.textContent.trim() ?? null; if (said !== was) { const i = lines.indexOf(said); if (was !== null && i >= 0) out.push(Math.round(pos() - 500 - i * 2500)); was = said; } await new Promise((ok) => requestAnimationFrame(ok)); } return [out, frames, hops]`);
    console.log(`NUMBER ${what}: ${r[0].join(' ')} ms after their turn, middle ${middle(r[0])}, ${Math.round(r[1] / 13)} frames a second${r[2].length ? `; the song's place jumped: ${r[2].slice(0, 4).join(' | ')}` : ''}`); if (!r[0].length) { console.log(`THE LINE: ${await lineState(PORT)}`); console.log(`THE APP: ${(sh("logcat -d -v time | grep -iE 'FLACie|ExoPlayer|HttpDataSource|IOException|timeout|ConnectivityService' | tail -90", { quiet: true }) || '').slice(0, 14000)}`); } if (!r[0].length) console.log(`NUMBER ${what}, on the screen: ${await js(`const w = document.querySelector('[data-testid=ipod-lyrics]'), s = JSON.parse(window.flacieAndroid.call('state', '')); return (w ? w.className + ': ' + w.textContent.trim().replace(/\\s+/g, ' ').slice(0, 70) : 'no words page') + '; at ' + Math.round(window.flacie.clock()[0]) + ' s, the app ' + s.pos + ' ' + s.pl`)}`); return r[0]; };
  const inStep = async (what, from) => { const l = await late(what, from), m = middle(l); check(`${what}: each line comes with the voice`, l.length >= 3 && m < 150 && m > -450, `${l} ms`); return m; };
  await model('classic6'); await js(`${q('ipod-keys')}?.focus()`); if (!JSON.parse(await app('state')).pl) await app('play');
  const own = await inStep('Retro', 0); S('words'); await inStep('Retro after a jump', 9000);
  { const was = JSON.parse(await app('state')).p; await press('ArrowRight', 2500); check('the next song plays', JSON.parse(await app('state')).p !== was); await inStep('Retro after a skip', 0); }
  const song = JSON.parse(await app('state')).p;
  // moved by hand on Now Playing, half a second later: Retro shows them as much later
  const at = (n, re) => (n || []).filter((x) => (re.test(x.text) || re.test(x.desc)) && x.w > 4 && x.h > 4).pop(), front = () => /RetroActivity/.test(String(sh('dumpsys activity activities | grep -m1 -i ResumedActivity', { quiet: true })));
  for (let i = 0; i < 12 && front(); i++) { key('KEYCODE_BACK'); await sleep(900); }
  for (let i = 0; i < 5 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); }
  // a swipe as long as the screen allows: fixed places lay below the edge of a small screen, so the menu never moved (27 Dec)
  const swipeUp = (n) => { const w = Math.max(...(n ?? []).map((x) => x.x2), 300), h = Math.max(...(n ?? []).map((x) => x.y2), 600); sh(`input swipe ${w >> 1} ${Math.round(h * .85)} ${w >> 1} ${Math.round(h * .55)} 400`); };
  const to = async (re, there) => { const is = typeof there === 'function' ? there : (v) => !!at(v, there); for (let i = 0; i < 8; i++) { const n = dump(); if (n && is(n)) return true; const x = at(n, re); if (x) { if (/Open Now/.test(re.source)) tapAt(x.x1 + Math.round(x.w * .2), x.cy); else tapNode(x); } else if (i) { swipeUp(n); await sleep(900); if (at(dump(), re)) continue; } if (await waitUi(is, 6000, 700)) return true; } return false; };
  const moved = await to(/Open Now Playing/, /^(Close Now Playing|Collapse|Close player)$/) && await to(/^More( options)?$/, /^Play next$/) && await to(/^Player options/, (v) => !!at(v, /^Back$/) && !!at(v, /^Drag to close$/) && !!at(v, /^(Up next|Volume|Speed|Sleep timer|Lyrics timing)/)) && await to(/^Lyrics timing/, /^Close lyrics timing/);
  if (moved) for (let i = 0; i < 5; i++) { const e = at(dump(), /^Lyrics early/); if (e) tapNode(e); await sleep(900); }
  const by = label(at(dump(), /^Shown .* s later$/) ?? { text: '' }); check('moved by hand on Now Playing', by === 'Shown 0.5 s later', by || (dump() ?? []).map(label).filter(Boolean).slice(0, 14).join(' | ')); S('moved');
  for (let i = 0; i < 4 && !at(dump(), /^Library$/); i++) { key('KEYCODE_BACK'); await sleep(1200); }
  await openRetro(); await model('classic6'); await app('play'); { const l = await late('Retro, moved half a second later', 0), m = middle(l); const now = JSON.parse(await app('state')).p; check('it is still the song that was moved', now === song, `${song} then ${now}`); check('Retro moves with it', l.length >= 3 && Math.abs(m - own - 500) < 250, `${l} ms, ${own} before`); }
  }
  if (part('fits')) {
  for (const [m, has] of [['ipod4', /^Settings/], ['video5', /^Extras/], ['classic6', /^Music/], ['nano4', /^Music/]]) {
    check(`${m} opens on its own menu`, await model(m) && (await rows()).some((x) => has.test(x)), (await rows()).join(' | ')); check(`${m}: whole on the screen`, await outside() === '', await outside()); S(m);
  }
  // the menus of 2005 run across the whole screen, those of 2007 across half of it with a cover beside them
  { const w = async (m) => { await model(m); await home(); const l = await js(`return ${q('ipod-list')}.getBoundingClientRect().width / ${q('ipod-lcd')}.getBoundingClientRect().width`); return [+l.toFixed(2), !!await box('ipod-pane')]; };
    const a = await w('video5'), b = await w('classic6'); check('2005: menus as wide as the screen; 2007: half of it, a cover beside them', a[0] > .9 && !a[1] && Math.abs(b[0] - .5) < .06 && b[1], `${a} and ${b}`); }
  }
  if (part('app')) {
  await model('classic6');
  await home(); await open('Settings', 'EQ', 'Rock'); await sleep(500); check("the EQ picked on the iPod is the app's", await app('eq') === '5,2,-2,2,5' && await ticked() === 'Rock', `${await app('eq')} ${await ticked()}`);
  await app('eq', '8,3,0,0,0'); await sleep(400); await home(); await open('Settings'); check('an EQ set in the app shows on the iPod', (await js(`return ${ALL}.map((r) => r.textContent).join('|')`)).includes('Bass boost')); await app('eq', '0,0,0,0,0');
  await home(); await open('Extras', 'Sleep Timer', '30 Minutes'); await sleep(1200); let st = JSON.parse(await app('state')); check("the sleep timer set on the iPod is the app's", st.sm === 'min' && st.sl > 28 * 60_000 && st.sl <= 30 * 60_000, `${st.sm} ${st.sl}`);
  await app('sleep', 'off'); t0 = Date.now(); while (await ticked() !== 'Off' && Date.now() - t0 < 10_000) await sleep(200); check('switched off in the app, it is off on the iPod', await ticked() === 'Off', `${await ticked()} after ${Date.now() - t0} ms, the app says ${JSON.parse(await app('state')).sm}`);
  await home(); await open('Music', 'Songs'); await toSong(); const first = await at(); await press('Enter', 2500); check('a song picked on the iPod plays in the app', await until(`JSON.parse(window.flacieAndroid.call('state', '')).pl`, 15_000), first);
  for (let i = 0; i < 6 && !await js(`return !!${q('ipod-rating')}`); i++) await press('Enter', 600);
  for (let i = 0; i < 5; i++) await press('ArrowUp', 120); for (let i = 0; i < 4; i++) await press('ArrowDown', 200);
  await sleep(700); st = JSON.parse(await app('state')); const stars = JSON.parse(await app('lists')).stars ?? []; check("stars given on the iPod are the app's", stars.some((x) => x.p === st.p && x.r === 4), `${st.p?.slice(-40)} in ${JSON.stringify(stars).slice(0, 200)}`); S('stars');
  }
  if (part('hands')) {
  await model('classic6'); await home(); await open('Music', 'Songs'); await toSong(); await press('Enter', 2500); check('a song picked with the middle button plays', await until(`JSON.parse(window.flacieAndroid.call('state', '')).pl`, 15_000));
  // the words of the song that plays, by the middle button; a name too long for the screen scrolls inside it
  { let w = ''; for (let i = 0; i < 14 && !w; i++) { await press('Enter', 900); w = await js(`return ${q('ipod-lyrics')}?.textContent.trim() ?? ''`); } check('the lyrics are on the iPod', w.length > 10, w.slice(0, 60)); S('lyrics'); await press('Escape', 600); }
  { await home(); const m = await js(`const e = document.querySelector('[data-testid=ipod-row].sel .lcd-label'); e.textContent = 'A Remarkably Long Song Title That Never Fits On An iPod Screen'; await new Promise((r) => setTimeout(r, 1500));
      const run = e.getAnimations({ subtree: true }).find((a) => a.animationName?.includes('ipod-mq')), b = e.getBoundingClientRect(), s = ${q('ipod-lcd')}.getBoundingClientRect(); return [run?.playState ?? 'none', b.left >= s.left - 1.5 && b.right <= s.right + 1.5]`);
    check('a long name scrolls inside the screen', m[0] === 'running' && m[1], m); await model('classic6'); }
  // the wheel under a real finger: a fast spin shows the letter it is at and gets far, a slow turn goes row by row
  { await home(); await open('Music', 'Songs'); await js(`window.seen = []; window.big = []; new MutationObserver(() => { const r = document.querySelector('[data-testid=ipod-row].sel .lcd-label')?.textContent.trim(), l = ${q('ipod-letter')}?.textContent.trim(); if (r && seen.at(-1) !== r) seen.push(r); if (l && big.at(-1) !== l) big.push(l); }).observe(${q('ipod-lcd')}, { subtree: true, childList: true, attributes: true, characterData: true })`);
    const b = await box('ipod-wheel'); await finger(turn(b, 0, 2160, 60)); await sleep(500); const fast = await js('const r = [seen.length, big.join("")]; window.seen = []; return r'); S('spun');
    check('a fast spin runs by letters', fast[0] > 5 && /^[A-Z#]+$/.test(fast[1]), fast); await sleep(1500);
    await js('window.seen = []'); await finger(turn(b, 180, 90, 24), 60); await sleep(500); const slow = await js('return seen'); check('a slow turn goes row by row', slow.length >= 2 && slow.length <= 12, slow.slice(0, 5).join(' | ')); }
  }
  if (part('app')) {
  await model('classic6'); await home(); await open('Music', 'Songs'); await toSong(); const cb = await box('ipod-center'), c = [cb[0] + cb[2] / 2, cb[1] + cb[3] / 2];
  await cmd('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c[0], y: c[1] }] }); // (held until its small menu is there; its rows have a name of their own: the walk looked for them in the list behind it and never chose one, 24 Dec)
  const heldRows = () => js(`return [...document.querySelectorAll('[data-testid=ipod-held-row]')].map((r) => (r.classList.contains('sel') ? '*' : '') + r.textContent.trim())`);
  let menu = []; for (let i = 0; i < 30 && !menu.length; i++) { await sleep(200); menu = await heldRows(); } await cmd('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(400);
  check('the middle button held opens its small menu, and letting go leaves it', menu.some((x) => /Add to On-The-Go/.test(x)) && (await heldRows()).length === menu.length, menu.join(' | ')); S('held');
  for (let i = 0; i < 6 && !(await heldRows()).includes('*Add to On-The-Go'); i++) await press('ArrowDown', 250); await press('Enter', 900);
  check("a song held on the iPod is on the app's On-The-Go playlist", (JSON.parse(await app('lists')).pl ?? []).some((p) => p.n === 'On-The-Go' && p.p.length === 1), JSON.stringify(JSON.parse(await app('lists')).pl).slice(0, 160));
  await model('classic6'); await home(); await open('Music', 'Playlists', 'Recently played'); check("the last played songs are the app's", (await rows()).length > 0 && !/^(No|Empty)/i.test((await rows())[0]), (await rows()).slice(0, 3).join(' | ')); S('played');

  }
  if (part('hands')) {
  await model('classic6'); await home(); await open('Music', 'Songs'); const w0 = await work(); for (let i = 0; i < 40; i++) await press('ArrowDown', 20); await sleep(500); const each = (await work() - w0) / 40; check('a step of the wheel is light', each < 50, `${each.toFixed(1)} ms of work a step on this emulator`);

  // the touch iPods: the letters go where they are pressed
  check('touch1 opens on its home screen', await model('touch1', true)); S('touch1'); check('touch1: whole on the screen', await outside() === '', await outside());

  { await js(`document.querySelector('.ios-home .ios-app[data-app="music"]').click()`); await sleep(1200); await js(`document.querySelector('[data-tab="Songs"]').click()`); await until(q('ios-az'), 20_000); await sleep(800);
    const top = () => js(`const l = ${q('ios-list')}, y = l.getBoundingClientRect().top; return [...l.querySelectorAll('.ios-row:not(.shuf)')].find((x) => x.getBoundingClientRect().bottom > y + 6)?.querySelector('b').textContent.trim() ?? ''`);
    const was = await top(); await pressIn('ios-az', .5, 18.5 / 27); await sleep(1500); const now = await top(); check('touch1: S pressed goes to S', /^S/.test(now) && was !== now, `${was} to ${now}`); S('touch1-letters');
    await js(`[...document.querySelectorAll('[data-testid=ios-row]:not(.shuf)')].find((r) => { const b = r.getBoundingClientRect(); return b.top > ${q('ios-list')}.getBoundingClientRect().top + 60; }).click()`); check('touch1: a song pressed plays', await until(q('ios-vol'), 20_000)); await sleep(1500);
    await pressIn('ios-vol', .5, .5); await sleep(900); const v = await js(`return parseFloat(${q('ios-vol')}.querySelector('u').style.left)`); check('touch1: the volume pressed in the middle is half', Math.abs(v - 50) < 4, `${v}, the app ${await app('volume')}`);
    if (!await box('ios-scrub')) { await pressIn('ios-np-art', .4, .5); await sleep(1200); } await pressIn('ios-scrub', .5, .5); await sleep(1500); const p = JSON.parse(await app('state')), far = p.pos / p.dur; check('touch1: the song bar pressed in the middle is halfway', far > .45 && far < .58, far.toFixed(2)); S('touch1-now'); }

  }
  if (part('fits')) {
  // offline: the library, the words and the settings are the phone's own
  sh('svc wifi disable', { quiet: true }); sh('svc data disable', { quiet: true }); await sleep(2500);
  check('offline: the iPod still opens', await model('classic6')); await home(); await open('Music', 'Songs'); check('offline: the songs are there', (await rows()).length > 3, (await rows()).length); S('offline'); sh('svc wifi enable', { quiet: true }); sh('svc data enable', { quiet: true }); await sleep(3000);

  for (const [name, size, density, font] of [['small, big text', '720x1280', 320, 1.3], ['tablet', '1600x2560', 320, 1]]) {
    sh(`wm size ${size}`); sh(`wm density ${density}`); sh(`settings put system font_scale ${font}`); await sleep(6000);
    if (!await until(`${q('ipod')}`, 5000).catch(() => false)) await attach();
    for (const m of ['classic6', 'ipod4']) { check(`${name}, ${m}: opens`, await model(m)); check(`${name}, ${m}: whole on the screen`, await outside() === '', await outside()); S(`${name.split(',')[0]}-${m}`); }
    // the Desk (4p3): upright it has no room for the meter and puts it away whole
    check(`${name}, the Desk: opens`, await model('classic6', false, 2)); const away = await js(`const p = ${q('desk-preamp')}; return !p || !p.getClientRects().length`), out = await outside(); check(`${name}, the Desk: whole on the screen, no piece of the meter`, away && out === '', `${away} ${out}`); S(`${name.split(',')[0]}-desk`);
  }
  // on its side a tablet has the whole desk: the meter's numbers stand clear of the line, by the measure the web's spec uses
  // (at 1280 wide the open panel leaves the desk too narrow for the meter, which goes whole; at 1706 it stands)
  sh('wm size 2560x1600'); await sleep(6000); if (!await until(`${q('ipod')}`, 5000).catch(() => false)) await attach();
  check('small tablet on its side: the Desk opens', await model('classic6', false, 2)); { const m = await js(`const p = ${q('desk-preamp')}; return p && p.getClientRects().length ? (${vuGaps})(p) : null`), out = await outside(); check('small tablet on its side: the meter is away, or its numbers stand clear', (!m || vuWrong(m) === '') && out === '', `${m ? vuWrong(m) : 'away'} ${out}`); S('side-desk-small'); }
  // (Retro's page keeps its old size through a new density; another letter size opens it afresh: only then is it as wide as such a tablet, 27 Dec)
  sh('wm density 240'); await sleep(2500); sh('settings put system font_scale 1.15'); for (let i = 0; i < 12; i++) { await sleep(2500); if (!await until(`${q('ipod')}`, 5000).catch(() => false)) await attach().catch(() => { }); if (await js('return innerWidth > 1500').catch(() => false)) break; }   // (it was measured before the screen had its new size, 27 Dec)
  for (const font of [1, 1.3]) {
    sh(`settings put system font_scale ${font}`); await sleep(4000); if (!await until(`${q('ipod')}`, 5000).catch(() => false)) await attach();
    check(`tablet on its side, text ${font}: the Desk opens`, await model('classic6', false, 2)); await js(`document.querySelector('[data-testid=desk-preamp] [data-meter=vu]')?.click()`); await sleep(1200);
    const m = await js(`const p = ${q('desk-preamp')}; return p && p.getClientRects().length ? (${vuGaps})(p) : null`); check(`tablet on its side, text ${font}: the VU meter's numbers stand clear of the line`, m && vuWrong(m) === '', m ? vuWrong(m) || `nearest ${Math.min(...m.near.map((n) => n.gap)).toFixed(1)}, ${m.wide} wide` : `no meter at ${await js('return innerWidth + "x" + innerHeight')}`); S(`side-desk-${font}`);
  }
  }
} catch (e) { check('the walk came to its end', false, e.message); S('stopped'); }
done();
