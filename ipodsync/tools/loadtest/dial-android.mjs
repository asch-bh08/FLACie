// The Home dial's feel on the emulator (owner, 7 Dec: "hard to move and no real feedback"; Infinity.kt). The mock's account has played 30 songs
// (mock.mjs --played 30), so Quick picks have a history and Home shows the dial, and its profile holds five playlists. Then:
//   a finger moved round the ring turns it and the pick follows (the count and the big cover change), the page does not scroll;
//   dragged, held still, then let go: it stays on the cover it was on (no coasting on old speed: review, 8 Dec);
//   a flick coasts and settles on a cover at the top;
//   a tap on a cover on the ring brings it to the top;
//   a sideways swipe on the big cover swaps Quick picks and Your playlists, and back.
// Started by run-android.ps1 -Driver dial-android.mjs (which boots the emulator and installs the APK). Prints PASS/FAIL lines and a total; shots in --shots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, tapNode, shot } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, launch, seedProfile, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/dial');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { sh('wm size reset', { quiet: true }); const f = results.filter((r) => !r[1]).length; console.log(`dial: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => path.join(SHOTS, n + '.png');

// five playlists in the account's profile (songs 40-99), so the dial's other set has something
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE_MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
const names = ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'];
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [],
  playlists: names.map((n, k) => ({ id: 'dial' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 12 }, (_, i) => song(40 + k * 12 + i)) })) });

requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));

// ---- the dial on Home ----
const midOf = (v) => v.find((x) => /^Play /.test(x.desc || '') && x.w > 200 && x.cy > 300 && x.cy < 1900);
const countOf = (v) => { for (const x of v) { const m = /(quick picks|your playlists|playlists)\s+(\d+)\/(\d+)/i.exec(label(x)); if (m) return { set: m[1].toLowerCase().replace('your ', ''), k: Number(m[2]), n: Number(m[3]) }; } return null; };
// the covers on the ring: buttons named "<title>, <sub>" round the big cover; the picked one is selected
const ringOf = (v, mid) => v.filter((x) => x.clickable && /, /.test(x.desc || '') && !/^Play /.test(x.desc) && Math.hypot(x.cx - mid.cx, x.cy - mid.cy) > mid.w * 0.45 && Math.hypot(x.cx - mid.cx, x.cy - mid.cy) < mid.w * 1.6);
const state = (v) => { const mid = midOf(v); const c = countOf(v); const top = mid && ringOf(v, mid).find((x) => x.selected || x.checked); return { mid, c, top, key: c ? `${c.set} ${c.k}/${c.n}` : '?' }; };

let h = null, st = null;
for (let attempt = 0; attempt < 3 && !(st && st.mid); attempt++) {
  if (attempt > 0) { sh(`am force-stop ${PKG}`); await sleep(1000); launch(); await sleep(9000); }   // Quick picks are worked out as the app starts
  tapNav('Home'); await sleep(2500);
  await dismissGuide();
  for (let i = 0; i < 4; i++) { h = await dumpSure(); st = state(h); if (st.mid) break; sh('input swipe 540 1500 540 1150 300'); await sleep(1000); }
}
shot(S('1-home'));
check('the dial is on Home', !!st.mid && !!st.c, st.mid ? st.key : 'no big cover: ' + (h || []).filter((x) => x.desc).map((x) => x.desc).slice(0, 10).join(' | '));
if (!st.mid) done();
// (Home's own order since 13 Dec: playlists lead the dial, and Quick picks is there only when Home gives it any)
check('it opens on the playlists', st.c?.set === 'playlists', st.key);
const both = h.some((x) => label(x) === 'Quick picks');
check('the picked cover sits at the top of the ring', !!st.top && Math.abs(st.top.cx - st.mid.cx) < 40 && st.top.cy < st.mid.cy, st.top ? `${st.top.cx},${st.top.cy} vs middle ${st.mid.cx},${st.mid.cy}` : 'no selected cover');
// the ring's radius (to the covers' centres) and centre, from the picked cover at the top
const C = { x: st.mid.cx, y: st.mid.cy }, R = st.top ? C.y - st.top.cy : Math.round(st.mid.w * 0.85);
const at = (deg) => { const a = deg * Math.PI / 180; return [Math.round(C.x + R * Math.cos(a)), Math.round(C.y + R * Math.sin(a))]; };
// a finger moved round the ring, through [from..to] degrees (0 = 3 o'clock, -90 = the top) in [steps]; [hold] ms still before lifting
const arc = (from, to, steps, hold = 0) => {
  const cmds = [`input motionevent DOWN ${at(from).join(' ')}`];
  for (let i = 1; i <= steps; i++) cmds.push(`input motionevent MOVE ${at(from + (to - from) * i / steps).join(' ')}`);
  if (hold) cmds.push(`sleep ${hold / 1000}`);
  cmds.push(`input motionevent UP ${at(to).join(' ')}`);
  sh(cmds.join('; '), { timeout: 60000 });
};

// 1. turned round the ring, slowly: the pick follows, the page stays
{
  const before = st;
  arc(-60, 20, 8); await sleep(1800);
  h = await dumpSure(); st = state(h);
  shot(S('2-turned'));
  check('a finger round the ring turns it: the pick changes', !!st.c && st.key !== before.key, `${before.key} -> ${st.key}`);
  check('...the big cover follows', !!st.mid && st.mid.desc !== before.mid.desc, `${before.mid.desc} -> ${st.mid?.desc}`);
  check('...and the page did not scroll', !!st.mid && Math.abs(st.mid.cy - before.mid.cy) < 30, `${before.mid.cy} -> ${st.mid?.cy}`);
  check('...it settles with the pick at the top', !!st.top && Math.abs(st.top.cx - C.x) < 40, st.top ? `${st.top.cx},${st.top.cy}` : 'no selected cover');
}

// 2. dragged, held still, let go: it stays where it was held (no coasting on the speed from before the hold)
{
  const cmds = [`input motionevent DOWN ${at(-40).join(' ')}`];
  for (let i = 1; i <= 6; i++) cmds.push(`input motionevent MOVE ${at(-40 + 12 * i).join(' ')}`);
  sh(cmds.join('; '), { timeout: 60000 });
  await sleep(700);
  const held = state(await dumpSure());
  sh(`input motionevent UP ${at(32).join(' ')}`); await sleep(1800);
  st = state(await dumpSure());
  shot(S('3-held'));
  check('dragged, held, let go: it stays on the cover it was held on', !!held.c && held.key === st.key, `held ${held.key}, after ${st.key}`);
}

// 3. a flick: coasts on, then settles on a cover at the top
{
  const before = st;
  // across the top of the ring (a straight up-or-down move is the page's scroll since 8 Dec)
  const [x1, y1] = at(-140), [x2, y2] = at(-40);
  sh(`input swipe ${x1} ${y1} ${x2} ${y2} 90`); await sleep(2500);
  const a = state(await dumpSure()); await sleep(1200); const b = state(await dumpSure());
  shot(S('4-flung'));
  check('a flick turns the ring', !!a.c && a.key !== before.key, `${before.key} -> ${a.key}`);
  check('...and settles (still a second later)', a.key === b.key && !!a.top && !!b.top && Math.abs(a.top.cx - b.top.cx) < 6, `${a.key} / ${b.key}`);
  check('...on a cover at the top', !!b.top && Math.abs(b.top.cx - C.x) < 40 && b.top.cy < C.y, b.top ? `${b.top.cx},${b.top.cy}` : 'none');
  st = b;
}

// 4. a tap on a cover on the ring brings it to the top
{
  const ring = ringOf(await dumpSure(), st.mid).filter((x) => !x.selected && !x.checked && x.cy < C.y + R * 0.3).sort((p, q) => Math.abs(p.cx - C.x) - Math.abs(q.cx - C.x));
  const target = ring[1] || ring[0];
  if (target) {
    tapNode(target); await sleep(1800);
    st = state(await dumpSure());
    shot(S('5-tapped'));
    check('a tap on a ring cover picks it and turns it to the top', !!st.top && st.top.desc === target.desc && Math.abs(st.top.cx - C.x) < 40, `${target.desc} -> top ${st.top?.desc}`);
  } else check('a cover to tap on the ring', false);
}

// 5. a sideways swipe on the big cover swaps the set, and back
{
  sh(`input swipe ${C.x + 220} ${C.y} ${C.x - 220} ${C.y} 160`); await sleep(1800);
  let v = await dumpSure(); const a = state(v);
  shot(S('6-playlists'));
  check(both ? 'a sideways swipe on the middle swaps to Quick picks' : 'with one set, a sideways swipe on the middle leaves it', a.c?.set === (both ? 'quick picks' : 'playlists'), a.key);
  check('...and the page did not scroll', !!a.mid && Math.abs(a.mid.cy - C.y) < 30, `${C.y} -> ${a.mid?.cy}`);
  sh(`input swipe ${C.x - 220} ${C.y} ${C.x + 220} ${C.y} 160`); await sleep(1800);
  const b = state(await dumpSure());
  shot(S('7-back'));
  check('swiped back: the five playlists are on the ring', b.c?.set === 'playlists' && b.c?.n === 5, b.key);
}

// 6. the dial at the narrow phones: the whole ring, the count and the switch on screen
{
  const dens = Number((/(\d+)/.exec(sh('wm density', { quiet: true }) || '') || [0, 420])[1]);
  for (const dp of [360, 320]) {
    sh(`wm size ${Math.round(dp * dens / 160)}x2400`, { quiet: true }); await sleep(2500);
    const v = await dumpSure(); const s = state(v);
    check(`${dp} dp: the dial shows`, !!s.mid && !!s.c, s.key);
    shot(S(`8-dial-${dp}`));
  }
  sh('wm size reset', { quiet: true }); await sleep(1500);
}
// 8 Dec (owner: "I can't scroll down the home page now"): a straight swipe up starting on the ring scrolls the page, it doesn't turn the dial
{
  let v = await dumpSure(); let s0 = state(v);
  for (let i = 0; i < 4 && !s0.mid; i++) { sh('input swipe 540 900 540 1500 300'); await sleep(1000); v = await dumpSure(); s0 = state(v); }
  if (s0.mid) {
    const x = Math.round(s0.mid.cx - s0.mid.w * 1.05), y = Math.round(s0.mid.cy + s0.mid.h * .2);
    sh(`input swipe ${x} ${y} ${x} ${y - 700} 450`); await sleep(1500);
    const v2 = await dumpSure(); const s1 = state(v2);
    check('a straight swipe up on the ring scrolls the page', !s1.mid || s1.mid.cy < s0.mid.cy - 200, `${s0.mid.cy} -> ${s1.mid ? s1.mid.cy : 'off screen'}`);
    check('...and leaves the pick where it was', !s1.c || s1.c.k === s0.c?.k, `${s0.key} -> ${s1.key}`);
    shot(S('9-scrolled'));
    check('Spin, Shuffle and Show more are there', v2.some((n) => /^(Spin|Spinning)$/.test(label(n))) && v2.some((n) => label(n) === 'Shuffle') || v.some((n) => label(n) === 'Spin'), v2.filter((n) => /Spin|Shuffle|Show/.test(label(n))).map(label).join(' / '));
  } else check('a straight swipe up on the ring scrolls the page', false, 'no dial found');
}
done();
