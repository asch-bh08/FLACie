// Search held in the phone's tabs asks the DJ (4d1, 23 Dec; Modern.kt, DjHelperUi.kt): the question box opens, the page stays, a short press still goes to
// Search, and no button of the DJ's own stands on a page (4k8, 25 Dec); Settings asks it too. At the usual size, on a small phone with big text and on a wide screen (4j1: with no button none lies over a Play; Home pictured at each). Prints PASS/FAIL lines and a total.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, label, tapNode, shot, waitUi, key } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, dumpSure, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/dj-hold');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { sh('wm size reset', { quiet: true }); const f = results.filter((r) => !r[1]).length; console.log(`dj-hold: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => path.join(SHOTS, n + '.png');

requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));
process.on('exit', () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); });
await dismissGuide();
const is = (re) => (x) => re.test(x.desc || '') || re.test(label(x));
const box = is(/^Ask the DJ how to do something/), shut = is(/^Close the DJ helper/), button = is(/^Ask the DJ how$/), search = is(/^Search your music$/);   // (the Search page's own title)
const tab = (n, w) => n.filter((x) => label(x) === w).sort((a, b) => b.cy - a.cy)[0];
const hold = async (at, ms = 1000) => { sh(`input swipe ${at.cx} ${at.cy} ${at.cx} ${at.cy} ${ms}`); return waitUi((n) => n.some(box), 9000, 700); };
// (Back only when a keyboard is up: this emulator may have none, and then it means the page)
const keysAway = async () => { if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }))) { key('KEYCODE_BACK'); await sleep(900); } };
// where the keyboard begins (0: none is up). The box was "on the screen" in every run while the keyboard lay over it: only the pictures said so (24 Dec)
const keysTop = () => { const m = /type=ime[^\n]*?frame=\[\d+,(\d+)\]\[\d+,\d+\][^\n]*?visible=true/.exec(sh('dumpsys window', { quiet: true })); return m ? Number(m[1]) : 0; };
const clear = async (name, pic) => {
  let top = 0, b = null;
  for (let i = 0; i < 10; i++) { top = keysTop(); b = ((await dumpSure()) ?? []).find(box); if (top && b && b.cy + b.h / 2 <= top) break; await sleep(900); }
  shot(S(pic)); check(`${name}: the keyboard is up and the box stands clear above it`, !!top && !!b && b.cy + b.h / 2 <= top, `keyboard from ${top}, box to ${b ? b.cy + b.h / 2 : 'none'}`);
};
const close = async () => { let n = await dumpSure(); const x = n.find(shut); if (x) tapNode(x); n = await waitUi((v) => !v.some(box), 6000, 700); return !!n; };

// no button of its own on any page (4k8), so none over a Play button at any place of Home either (4j1)
const screen = () => [...sh('wm size', { quiet: true }).matchAll(/(\d+)x(\d+)/g)].at(-1)?.slice(1).map(Number) ?? [1080, 2400];
// a tab by its name: the lowest one, or in a wide screen's rail the leftmost (tapNav of the sign-in looks only at the usual size's foot)
const go = async (t) => { const [w, h] = screen(), n = (await dumpSure()).filter((x) => label(x) === t).sort((a, b) => w > h ? a.cx - b.cx : b.cy - a.cy)[0]; if (n) { tapNode(n); await sleep(2500); } return !!n; };
const noButton = async (name, pic) => {
  const on = [], lost = [];
  for (const t of ['Home', 'Library', 'Devices', 'Settings']) {
    if (!await go(t)) { lost.push(t); continue; }
    for (let i = 0; i < (t === 'Home' ? 3 : 1); i++) {
      const n = await dumpSure(); if (n.some(button) || n.some(shut)) on.push(`${t} ${i}`);
      if (t !== 'Home') continue;
      const [w, h] = screen(); shot(S(`${pic}-home-${i}`)); if (!i) check(`${name}: Home was read, a Play button on it`, n.some(is(/^(Play|Pause)( |$)/)), n.map(label).filter(Boolean).slice(0, 14).join(' | '));
      sh(`input swipe ${w >> 1} ${h * .65 | 0} ${w >> 1} ${h * .35 | 0} 400`); await sleep(1200);
    }
  }
  check(`${name}: no DJ button on any page`, !lost.length && !on.length, lost.length ? `no tab ${lost.join()}` : on.join());
  await go('Library');
};
for (const [name, size, density, font] of [['usual', null, 0, 1], ['small, big text', '720x1280', 320, 1.3]]) {
  if (size) { sh(`wm size ${size}`); sh(`wm density ${density}`); sh(`settings put system font_scale ${font}`); await sleep(4000); }
  const [w, h] = (size ?? '1080x2400').split('x').map(Number);
  await noButton(name, size ? 'small' : 'usual');
  let n = await dumpSure(); const s = tab(n, 'Search');
  if (!s) { check(`${name}: Search is in the tabs`, false, n.map(label).filter(Boolean).slice(-10).join(' | ')); continue; }
  n = await hold(s);
  const b = n?.find(box);
  check(`${name}: Search held opens the question box`, !!b);
  check(`${name}: ...all on the screen`, !!b && b.cx - b.w / 2 >= 0 && b.cx + b.w / 2 <= w && b.cy > 0 && b.cy < h, b ? `${b.cx},${b.cy} ${b.w}x${b.h}` : '');
  await clear(name, `hold-${size ? 'small' : 'usual'}`);
  // asked, closed and held again: an empty box, never the last question (4k8)
  if (!size) {
    // (full or empty is told by its hint: the tree gives the box's name but not always what stands in it. The word was in the picture three times over, 26 Dec)
    const hint = (v) => v.some((x) => label(x) === 'How do I…'), there = (v) => v.some(box) && !hint(v); sh('input text timer'); let typed = !!await waitUi(there, 8000, 700);
    if (!typed) { const f = (await waitUi((v) => v.some(box), 4000, 700))?.find(box); if (f) { sh(`input tap ${f.cx} ${f.cy}`); await sleep(1200); sh('input text timer'); typed = !!await waitUi(there, 8000, 700); } }   // (a busy emulator loses the first letters, 26 Dec)
    if (!typed) { sh('input keyevent KEYCODE_T KEYCODE_I KEYCODE_M KEYCODE_E KEYCODE_R'); typed = !!await waitUi(there, 9000, 700); if (!typed) shot(S('typed-nothing')); }
    await keysAway(); await close(); n = await hold(s);
    check(`${name}: held again, the box is empty`, typed && !!n && hint(n), typed ? '' : 'nothing was typed');
  }
  await keysAway();
  check(`${name}: closed again`, await close());
}
// a wide screen (an open Fold): Search is in the rail at the side, and the box opens beside it (23 Dec)
sh('wm size 2208x1840'); sh('wm density 420'); await sleep(5000);
await noButton('wide', 'wide');
{
  let n = await dumpSure(); const s = n.filter((x) => label(x) === 'Search').sort((a, b) => a.cx - b.cx)[0];
  n = s && await hold(s); const b = n?.find(box);
  check('wide: Search in the rail held opens the box beside it', !!b && s.cx < 260 && b.cx - b.w / 2 > s.cx && b.cx - b.w / 2 < 480 && Math.abs(b.cy - s.cy) < 260, b ? `Search ${s.cx},${s.cy} box ${b.cx},${b.cy} ${b.w}x${b.h}` : 'no box');
  await clear('wide', 'hold-wide'); await keysAway(); check('wide: closed again', await close());
}
// back at the usual size: Settings asks it too, and nothing stays on a page afterwards (4k8)
for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); await sleep(4000);
{
  await go('Settings'); let n = await dumpSure();
  const s = tab(n, 'Search'); n = s && await hold(s); shot(S('hold-settings')); check('Search held on Settings asks', !!n);
  // Back closes the box and stays on the page
  await keysAway(); key('KEYCODE_BACK'); n = await waitUi((v) => !v.some(box), 6000, 700); check('Back closes the box, the page stays', !!n && !!tab(n, 'Search') && !n.some(search));
  n = await dumpSure(); check('closed, nothing stays on the page', !n.some(box) && !n.some(shut) && !n.some(button));
  // its row in Settings, for who can't hold one: it opens the same box
  let row = null; for (let i = 0; i < 25 && !row; i++) { n = await dumpSure(); row = n.find((x) => label(x).startsWith('Ask the DJ how') && x.cy > 300 && x.cy < 1950); if (!row) { sh('input swipe 540 1500 540 900 400'); await sleep(900); } }
  if (row) { shot(S('settings-row')); tapNode(row); n = await waitUi((v) => v.some(box), 9000, 700); } check('its row in Settings opens the box', !!row && !!n?.some(box), row ? '' : 'no such row'); shot(S('settings-asked'));
  await keysAway(); await close();
  if (s) tapNode(s); n = await waitUi((v) => v.some(search), 9000, 700); check('a short press goes to Search', !!n && !n.some(box), (n ?? await dumpSure()).map(label).filter(Boolean).slice(0, 8).join(' | '));
}
// the first time after signing in it is said, once: how to ask (it was said behind the sign-in page, seen by nobody, 25 Dec). Read from pictures: the screen
// reader's list waits until a page is still, and the tip is there for 9 seconds. No covers here, so its near-white card is the only one of its colour
{
  const card = () => { const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4; let n = 0, all = 0;
    for (let y = h * .72 | 0; y < h * .9; y += 6) for (let x = w * .3 | 0; x < w * .85; x += 6) { const o = at + (y * w + x) * 4; all++; if (Math.abs(b[o] - 0xF4) < 3 && Math.abs(b[o + 1] - 0xF2) < 3 && Math.abs(b[o + 2] - 0xF6) < 3) n++; } return n / all; };
  let seen = 0; const ok = await signIn(DEVICE_MOCK, async () => { const t0 = Date.now(); while (Date.now() - t0 < 20000 && !seen) { if (card() > .12) { seen = Date.now() - t0; await sleep(500); shot(S('tip')); } else await sleep(200); } });
  check('signed in anew: a tip says that holding Search asks the DJ', ok && !!seen, `${seen} ms`);
  await sleep(10000); shot(S('tip-gone')); check('...and goes by itself', card() < .05);
}
done();
