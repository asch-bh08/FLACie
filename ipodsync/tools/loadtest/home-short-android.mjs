// Home as picked on 22 Dec (4b1), on a real phone screen: one tap on the big cover plays, two spin the half circle, nothing touches the cover, Shuffle and the
// song list beside the name, two short songs, then the row of picks. Pictures in --shots, also at 360x800, 320 wide, big text and unfolded.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, label, tapNode, shot, key, mediaSession } from './adbui.mjs';
import { PKG, seedProfile, signIn, dismissGuide } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.'), LISTS = ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'];
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', '--covers', '--played', '30', '--wavsec', '180'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); requireEmulator(); await requireMock(MOCK);
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: LISTS.map((n, k) => ({ id: 'home' + k, n, m: Date.now(), jf: null,
  tracks: Array.from({ length: 12 }, (_, i) => items[(40 + k * 13 + i * 3) % items.length]).map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist })) })) });

let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const pic = (n) => shot(path.join(SHOTS, `${n}.png`));
const look = async () => { for (let i = 0; i < 6; i++) { const u = dump(); if (u?.length) return u; await sleep(800); } return []; };
const big = (u) => u.find((x) => /^(Play|Pause) /.test(x.desc || '') && Math.abs(x.w - x.h) < 12 && x.w > 180 && x.cy < 1500);
const ring = (u, m) => u.filter((x) => /^Playlist .*, /.test(x.desc || '') && x.w < m.w * .8);
const by = (u, w) => u.find((x) => label(x) === w);
const playing = () => mediaSession().state === 3;
const gap = (m, x) => Math.max(Math.abs(x.cx - m.cx) - (x.w + m.w) / 2, Math.abs(x.cy - m.cy) - (x.h + m.h) / 2);
const twice = (m) => sh(`input tap ${m.cx} ${m.cy} & sleep 0.14; input tap ${m.cx} ${m.cy}; wait`);

await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); await sleep(5000);
let u = await look(), m = big(u); pic('home'); check('the big cover is there', !!m, u.map(label).filter(Boolean).slice(0, 14).join(' | ')); if (!m) process.exit(1);
{ const r = by(u, 'Random picks'), first = r && u.filter((x) => /^(Album|Playlist|Mood|Mix|Artist mix|Quick pick|Radio station): /.test(x.desc || '') && x.cy > r.cy).sort((a, b) => a.cx - b.cx)[0]; check('the row of picks starts at its first tile, whole', !!first && first.cx - first.w / 2 >= 8 && first.w > 200, `${first && Math.round(first.cx - first.w / 2)}, ${first?.w} px`); }
const dp = Number((String(sh('wm density')).match(/(\d+)\s*$/) || [0, 420])[1]) / 160;
check('no Play and no Spin button', !u.some((x) => /^(Play|Spin|Spinning)$/.test(label(x)) && x.cy < 1500));
check('nothing touches the big cover', ring(u, m).length >= 3 && [...ring(u, m), by(u, 'Its songs'), by(u, 'Shuffle')].every((x) => x && gap(m, x) >= 7 * dp), `${ring(u, m).map((x) => Math.round(gap(m, x) / dp)).join(', ')} dp`);
{ const l = by(u, 'Its songs'), s = by(u, 'Shuffle'); check('the list at the left, Shuffle at the right, one line', !!l && !!s && l.cx < m.cx && s.cx > m.cx && Math.abs(l.cy - s.cy) < 8); }
check('the row of picks is on the first screen', !!by(u, 'Random picks') && by(u, 'Random picks').cy < 1750, `at ${by(u, 'Random picks')?.cy}`);

// two taps: another list, and nothing plays
check('nothing plays before they are given', !playing());
const was = m.desc; twice(m); await sleep(4500); u = await look(); m = big(u); pic('spun'); check('two taps spin it to another one', !!m && m.desc !== was, `${was} -> ${m?.desc}`); check('...and nothing plays from it', !playing());
// one tap: what is on the cover plays
if (m) { tapNode(m); const t0 = Date.now(); while (!playing() && Date.now() - t0 < 9000) await sleep(150); check('one tap plays what is on it', playing(), `${Date.now() - t0} ms, with adb`); }
await sleep(4000); u = await look(); m = big(u); pic('home-playing'); check('the cover says Pause now', /^Pause /.test(m?.desc || ''), m?.desc);
if (m) { tapNode(m); await sleep(1500); check('a tap pauses', !playing()); tapNode(m); await sleep(1500); check('and plays on', playing()); }
// the list, and the way out of it
{ const l = by(await look(), 'Its songs'); if (l) tapNode(l); await sleep(2000); const s = await look(); pic('list'); check('the list opens what is next', !!by(s, 'Up next') && !!by(s, 'Open the player')); key('BACK'); await sleep(1200); check('Back closes it', !by(await look(), 'Open the player')); }
// a pick from the row comes to the middle
{ u = await look(); const r = by(u, 'Random picks'), p = r && u.find((x) => /^(Album|Playlist|Mood|Mix|Artist mix|Quick pick|Radio station): /.test(x.desc || '') && x.cy > r.cy); if (p) { tapNode(p); await sleep(3000); const name = p.desc.replace(/^[^:]+: /, '').split(',')[0]; const n = big(await look()); pic('picked'); check('a pick from the row is on the big cover', (n?.desc || '').includes(name), `${p.desc} -> ${n?.desc}`); } else check('a pick from the row is on the big cover', false, 'no pick seen'); }

for (const [size, dens, scale, name] of [['1080x2400', 480, 1, '360x800'], ['720x1280', 360, 1, '320-wide'], ['1080x2400', 420, 1.5, 'big-text'], ['1812x2176', 420, 1, 'unfolded']]) {
  sh(`wm size ${size}`); sh(`wm density ${dens}`); sh(`settings put system font_scale ${scale}`); await sleep(5000); for (let i = 0; i < 3; i++) sh('input swipe 300 500 300 1100 150'); await sleep(1500);
  const v = await look(), b = big(v), W = Number(size.split('x')[0]), d = dens / 160; pic(name); const l = by(v, 'Its songs'), s = by(v, 'Shuffle');
  check(`${name}: whole, nothing touching`, !!b && !!l && !!s && [l, s, ...ring(v, b)].every((x) => gap(b, x) >= 7 * d && x.cx - x.w / 2 >= 0 && x.cx + x.w / 2 <= W), b ? `${[l, s, ...ring(v, b)].map((x) => x ? Math.round(gap(b, x) / d) : '?').join(', ')} dp` : 'no big cover');
  { const dj = by(v, 'Ask the DJ how'), on = dj && [l, s].filter((x) => x && Math.abs(x.cx - dj.cx) < (x.w + dj.w) / 2 && Math.abs(x.cy - dj.cy) < (x.h + dj.h) / 2); check(`${name}: the DJ button lies on neither the list nor Shuffle`, !dj || !on.length, dj ? `DJ at ${dj.cx},${dj.cy}, Shuffle at ${s?.cx},${s?.cy}` : 'no DJ button'); }
  // 4e8: an unfolded phone or a tablet, as the web: the buttons in one row under the half circle, Play too, and the name with more songs beside it
  if (name === 'unfolded') { const w = ['Shuffle', 'Play', 'Pause', 'Previous', 'Next', 'Play next', 'Album', 'See all', 'Playing now', 'Open player'].map((t) => v.find((x) => label(x) === t && b && x.cy > b.cy && x.cx < W / 2 + 20 && x.cy < b.cy + 900)).filter(Boolean);
    check('unfolded: a row of buttons under the half circle', w.length >= 4 && Math.max(...w.map((x) => x.cy + x.h / 2)) - Math.min(...w.map((x) => x.cy + x.h / 2)) < 60 && w.some((x) => /^(Play|Pause)$/.test(label(x))), w.map((x) => `${label(x)} ${Math.round(x.cx)},${Math.round(x.cy)}`).join(' | '));
    const next = w.find((x) => /^(Play next|Next)$/.test(label(x))); if (next) { tapNode(next); await sleep(2000); pic('unfolded-next'); check(`unfolded: ${label(next)} does something and Home stays`, !!big(await look())); } }
}
sh('wm size reset'); sh('wm density reset'); sh('settings put system font_scale 1'); sh(`am force-stop ${PKG}`);
console.log(ok ? 'home-short: all passed' : 'home-short: FAILED'); process.exit(ok ? 0 : 1);
