// 4d5 (23 Dec): the name on the sign-in screen, on every step, with the keyboard open, at each kind of screen: whole, over nothing, and nothing pushed off.
// Clears the app and never signs in, so it needs no library.   run-android.ps1 -Apk <apk> -Driver signin-steps-android.mjs -Shots <folder>
import path from 'node:path';
import { requireEmulator, sh, sleep, setAdb, dump, find, has, label, tapNode, tapAt, key, shot, waitUi } from './adbui.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
setAdb(arg('adb', '')); requireEmulator();
const PKG = 'app.flacie', SHOTS = arg('shots', '.'); let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const reset = () => sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true });
process.on('exit', () => { try { reset(); } catch { } });
const field = (u) => u?.find((x) => /EditText/.test(x.cls)), keyboard = () => /mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }));

function look(name, W, H, u) {
  shot(path.join(SHOTS, `signin-${name.replace(/\W+/g, '-')}.png`));
  const n = u?.find((x) => label(x) === 'FLACie'); if (!n) { check(`${name}: the name is there`, false, (u ?? []).map(label).filter(Boolean).slice(0, 8).join(' | ')); return; }
  const inside = (x) => x.x1 >= 0 && x.y1 >= 0 && x.x2 <= W && x.y2 <= H && x.w > 0 && x.h > 0;
  const over = u.filter((x) => x !== n && label(x) && x.x1 < n.x2 && x.x2 > n.x1 && x.y1 < n.y2 && x.y2 > n.y1 && !(x.x1 <= n.x1 && x.x2 >= n.x2 && x.y1 <= n.y1 && x.y2 >= n.y2));
  check(`${name}: the name is whole and over nothing`, inside(n) && !over.length, `${n.x1},${n.y1} ${n.w}x${n.h}${over.length ? ' over ' + over.map(label).join(' | ') : ''}`);
  const off = u.filter((x) => (x.clickable || /EditText/.test(x.cls)) && !inside(x));
  check(`${name}: no button is pushed off the screen`, !off.length, off.map((x) => `${label(x)} ${x.x1},${x.y1}-${x.x2},${x.y2}`).join('; '));
}

try {
  for (const [name, size, dens, font] of [['usual', '', '', 1], ['small big text', '1080x1920', 540, 1.3], ['sideways', '2400x1080', 420, 1], ['tablet', '1640x2360', 320, 1]]) {
    reset(); if (size) sh(`wm size ${size}; wm density ${dens}`, { quiet: true }); sh(`settings put system font_scale ${font}`, { quiet: true });
    sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true }); await sleep(2500);
    const [W, H] = (size || /(\d+x\d+)/.exec(sh('wm size', { quiet: true }))[1]).split('x').map(Number);
    sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
    let u = await waitUi((x) => has(x, 'Sign in with Jellyfin'), 120000, 1500); if (!u) { check(`${name}: the sign-in screen comes`, false); continue; }
    await sleep(1500); look(`${name} start`, W, H, dump() ?? u);
    for (const [step, btn] of [['Jellyfin', /^Sign in with Jellyfin$/], ['NAS', /^Sign in with a NAS$/]]) {
      let b = null; for (let i = 0; i < 4 && !(b = find(dump(), btn)); i++) { sh(`input swipe ${W / 2} ${Math.round(H * .8)} ${W / 2} ${Math.round(H * .5)} 300`); await sleep(900); }
      if (!b) { check(`${name}: ${step} can be reached`, false); continue; }
      tapNode(b); u = await waitUi((x) => field(x), 20000, 1000); if (!u) { check(`${name}: ${step} opens`, false); break; }
      if (keyboard()) { key('KEYCODE_BACK'); await sleep(1000); } look(`${name} ${step}`, W, H, dump() ?? u);
      const f = field(dump() ?? u); tapAt(f.cx, f.cy); for (let i = 0; i < 10 && !keyboard(); i++) await sleep(500); await sleep(1200);
      u = dump(); shot(path.join(SHOTS, `signin-${name.replace(/\W+/g, '-')}-${step}-keyboard.png`));
      // the keyboard's top edge: Android's own window list
      const top = Number(/InputMethod[\s\S]{0,4000}?touchable region=SkRegion\(\(\d+,(\d+)/.exec(sh('dumpsys window windows', { quiet: true }))?.[1] ?? NaN), g = field(u);
      check(`${name} ${step}: with the keyboard open the box typed in is above it`, keyboard() && !!g && g.cy < top, `box at ${g?.cy}, keyboard from ${top}`);
      const t = u?.find((x) => label(x) === 'FLACie'); check(`${name} ${step}: and the name does not cover it`, !!g && (!t || t.y2 <= g.y1 || t.y1 >= g.y2 || t.x1 >= g.x2 || t.x2 <= g.x1));
      for (let i = 0; i < 4 && !find(dump(), /^Sign in with Jellyfin$/); i++) { key('KEYCODE_BACK'); await sleep(1000); }
    }
  }
} catch (e) { bad++; console.log('FAILED: ' + (e.stack ?? e)); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
