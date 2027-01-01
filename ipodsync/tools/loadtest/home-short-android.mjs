// Home as picked on 22 Dec (4b1), on a real phone screen: one tap on the big cover plays, two spin the half circle, nothing touches the cover, Shuffle and the
// Show all beside the name (4y8), two short songs, then the row of picks. Pictures in --shots, also at 360x800, 320 wide, big text and unfolded.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, drag, label, tapNode, shot, key, mediaSession } from './adbui.mjs';
import { PKG, seedProfile, signIn, dismissGuide } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.'), LISTS = ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus', 'Two songs', 'Nothing yet'], SHORT = { 'Two songs': 2, 'Nothing yet': 0 };
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', '--covers', '--played', '30', '--wavsec', '180'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); requireEmulator(); await requireMock(MOCK);
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: LISTS.map((n, k) => ({ id: 'home' + k, n, m: Date.now(), jf: null,
  tracks: Array.from({ length: SHORT[n] ?? 12 }, (_, i) => items[(40 + k * 13 + i * 3) % items.length]).map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist })) })) });

let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const pic = (n) => shot(path.join(SHOTS, `${n}.png`));
const look = async () => { for (let i = 0; i < 6; i++) { const u = dump(); if (u?.length) return u; await sleep(800); } return []; };
const big = (u) => u.find((x) => /^(Play|Pause) /.test(x.desc || '') && x.h < x.w + 12 && x.h >= x.w * .5 && x.w > 180 && x.cy < 1500);   // (on the smallest phone the bar lies over the grown cover's foot: what is seen of it is not square, 4v0)
const ring = (u, m) => u.filter((x) => /^Playlist .*, /.test(x.desc || '') && x.w < m.w * .8);
const all = (u) => u.find((x) => /^Show (all \d+|less)$/.test(label(x)));
const by = (u, w) => u.find((x) => label(x) === w);
const playing = () => mediaSession().state === 3;
const gap = (m, x) => Math.max(Math.abs(x.cx - m.cx) - (x.w + m.w) / 2, Math.abs(x.cy - m.cy) - (x.h + m.h) / 2);
// 4v0: the half circle grew, and the two upper covers put a corner behind the big one, never more than a fifth of them; everything else keeps [room] px clear
const behind = (m, x) => Math.max(0, (x.w + m.w) / 2 - Math.abs(x.cx - m.cx)) * Math.max(0, (x.h + m.h) / 2 - Math.abs(x.cy - m.cy)) / (x.w * x.h);
const clear = (m, x, room) => !!x && (/^Playlist .*, /.test(x.desc || '') ? behind(m, x) <= .2 : gap(m, x) >= room);
const twice = (m) => sh(`input tap ${m.cx} ${m.cy} & sleep 0.14; input tap ${m.cx} ${m.cy}; wait`);

/** 4f0: beside the half circle whole rows of songs end level with its icons, for a pick of many songs, of two, of none, and for a song with nothing after it. */
async function level(W, d) {
  const word = /^(Shuffle|Play next|Album|See all|Back)$/;
  const read = (v) => { const b = big(v), end = by(v, 'Random picks')?.y1 ?? 1e9, acts = v.filter((x) => b && word.test(label(x)) && x.y1 > b.y2 && x.x2 < W / 2 + 20 && x.y1 < b.y2 + 400), rows = v.filter((x) => b && x.clickable && x.x1 > W / 2 - 40 && x.w > W * .35 && x.y1 > b.y1 - 200 && x.y1 < end && x.h >= 40 * d && x.h < 90 * d).sort((a, z) => a.y1 - z.y1);
    return { b, acts, rows, foot: Math.max(...acts.map((x) => x.y2)) - 9 * d,   /* (the icon's own foot is 13 dp up in its button, and the words stand on it: their box goes 4 dp under it) */ head: v.find((x) => x.x1 > W / 2 - 40 && /^More (like this|from your library)$/i.test(label(x))) }; };
  // 4i0: it is the words that end on one line, not the boxes round them
  const words = (v, row) => Math.max(...v.filter((y) => y.text && y.x1 >= row.x1 && y.y1 >= row.y1 && y.y2 <= row.y2).map((y) => y.y2));
  const see = async (name, more) => { const v = await look(), r = read(v), last = r.rows.at(-1); pic(`level-${name}`); const off = last ? (words(v, last) - r.foot) / d : NaN;
    check(`level, ${name}: the last song ends with the buttons`, r.acts.length >= 3 && r.rows.length >= 2 && Math.abs(off) <= 4, `${off.toFixed(1)} dp, ${r.rows.length} rows of ${r.rows.map((x) => Math.round(x.h / d)).join(', ')} dp`);
    check(`level, ${name}: ${more ? 'songs that go with it follow, under their own words' : 'its own songs fill it'}`, !!r.head === more, r.head ? label(r.head) : 'none'); return r; };
  const to = async (name) => { for (let i = 0; i < 8; i++) { const v = await look(), b = big(v); if (b && b.desc.endsWith(' ' + name)) return true; const r = ring(v, b ?? { w: W }), t = r.find((x) => x.desc.startsWith(`Playlist ${name},`)) ?? r.sort((a, z) => z.x1 - a.x1)[0]; if (!t) return false; tapNode(t); await sleep(2500); } return false; };
  check('level: a playlist of 12 is picked', await to('Morning run')); await see('many', false);
  check('level: an empty playlist is picked', await to('Nothing yet')); await see('empty', true);
  check('level: a playlist of two is picked', await to('Two songs')); const two = await see('few', true);
  // the second of two songs: nothing of the list comes after it; then one of the songs that go with it, which plays with the rest of them after it
  if (two.rows[1]) { tapNode(two.rows[1]); await sleep(6000); const v = await look(), r = read(v); pic('level-last-playing'); const off = r.rows.length ? (words(v, r.rows.at(-1)) - r.foot) / d : NaN; check('level, the last song of a list playing', playing() && Math.abs(off) <= 4, `${off.toFixed(1)} dp, ${r.rows.length} rows, ${r.head ? label(r.head) : 'what is next'}`); }
  await to('Two songs'); const again = read(await look()), third = again.rows[2], names = (v, x) => v && v.filter((y) => y.text && y.x1 >= x.x1 && y.y1 >= x.y1 && y.y2 <= x.y2).map((y) => y.text);
  if (third) { const name = names(await look(), third)?.[0]; tapNode(third); await sleep(6000); const v = await look(), r = read(v); pic('level-more-playing'); check('level: a song that goes with it plays, the rest of them after it', playing() && !!name && (mediaSession().description ?? '').startsWith(name + ',') && !!r.b?.desc.endsWith(' Two songs') && r.rows.length === again.rows.length, `${name} -> ${mediaSession().description}; ${r.b?.desc}, ${r.rows.length} rows`);
    if (r.rows[0]) { const x = r.rows[0]; const at = `${x.cx} ${x.cy}`, isMenu = (y) => /^(Play next|Add to queue|Add to playlist|Go to album)/.test(label(y)) && y.x1 !== r.acts[1]?.x1;
      // held until the menu is there, as a finger is: on a busy emulator a hold of a set 0.9 s reached the app as down and up in one go, a tap, and played the song (24 Dec)
      sh(`input motionevent DOWN ${at}`); let m = []; for (let i = 0; i < 5 && !m.some(isMenu); i++) { await sleep(1000); m = await look(); } sh(`input motionevent UP ${at}`); pic('level-held'); check('level: a held row opens its menu', m.some(isMenu)); key('BACK'); await sleep(1000); } }
}

await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); await sleep(5000);
let u = await look(), m = big(u); pic('home'); check('the big cover is there', !!m, u.map(label).filter(Boolean).slice(0, 14).join(' | ')); if (!m) process.exit(1);
{ const r = by(u, 'Random picks'), first = r && u.filter((x) => /^(Album|Playlist|Mood|Mix|Artist mix|Quick pick|Radio station): /.test(x.desc || '') && x.cy > r.cy).sort((a, b) => a.cx - b.cx)[0]; check('the row of picks starts at its first tile, whole', !!first && first.cx - first.w / 2 >= 8 && first.w > 200, `${first && Math.round(first.cx - first.w / 2)}, ${first?.w} px`); }
const dp = Number((String(sh('wm density')).match(/(\d+)\s*$/) || [0, 420])[1]) / 160;
// 4j5 (25 Dec): the greeting is said inside the search box for a few seconds as the app opens, then the week, then it is the search box again. Nothing on the page
// stands lower for it. Read from pictures, not from the screen reader's list: that list waits until nothing moves any more, and the greeting had gone by then (three
// tries, nothing seen, 25 Dec). A picture with the greeting has other words in the box and the same page under it.
// The box is found by its field's name: its grey words are not in the list, and the tab named Search was taken for it (run 51828045083).
const HI = /^Good (morning|afternoon|evening)/, HELLO_PY = `
import sys, json
from PIL import Image, ImageChops
after = Image.open(sys.argv[1]).convert('L'); x1, x2, y1, y2, p1, p2 = map(int, sys.argv[2:8]); out = []
part = lambda im, b: sum(im.crop(b).point(lambda v: 255 if v > 40 else 0).histogram()[255:]) / ((b[2] - b[0]) * (b[3] - b[1]))
for n in sys.argv[8:]:
    im = Image.open(n).convert('L')
    if im.size != after.size: continue
    d = ImageChops.difference(im, after); ink = im.crop((x1, y1, x2, y2)).point(lambda v: 255 if v > 215 else 0).getbbox()
    out.append({'n': n, 'box': round(part(d, (x1, y1, x2, y2)), 4), 'page': round(part(d, (0, p1, after.size[0], p2)), 4), 'end': ink[2] + x1 if ink else 0, 'high': ink[3] - ink[1] if ink else 0})
print(json.dumps(out))`;
/** Starts the app anew and photographs it: the greeting's white words stand in the box for a while, the page under it as it is without them. [week]: the week's line after it. */
async function hello(name, d, week = false, turn = 0) {
  sh(`am force-stop ${PKG}`); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); const t0 = Date.now(), shots = [];
  while (Date.now() - t0 < 20000) { const n = path.join(SHOTS, `hello-${name}-${String(Date.now() - t0).padStart(5, '0')}.png`); shot(n); shots.push(n); await sleep(100); }
  await sleep(6000); const v = await look(), b = big(v), end = path.join(SHOTS, `hello-${name}-after.png`); shot(end);
  const h = v.filter((x) => x.desc === 'Search' && x.cy < 400 * d).sort((a, z) => a.cy - z.cy)[0], me = v.find((x) => /^Account/.test(x.desc)), edge = Math.round((v.find((x) => /^What's this song/.test(label(x)))?.x1 ?? (me?.x1 ?? 0) - 8 * d));
  check(`${name}: the search box and the big cover are there after it`, !!h && !!b && !!me && !v.some((x) => HI.test(label(x)))); if (!h || !b || !me) return v;
  const got = JSON.parse(execFileSync('python', ['-I', '-c', HELLO_PY, end, h.x1, edge, Math.round(h.cy - 20 * d), Math.round(h.cy + 20 * d), Math.round(h.cy + 28 * d), b.y2, ...shots, end].map(String), { encoding: 'utf8' }));
  const last = got.at(-1), said = got.filter((x) => x.box > .01 && x.page < .02 && x.high > 0), all = got.map((x) => `${path.basename(x.n, '.png').split('-').at(-1)} ${x.box}/${x.page}/${x.end}`).join(', ');
  // (the emulator stood still for seconds just while it was said, 3439 to 9643 ms on 26 Dec: opened once more, nothing was seen either way)
  if (!said.length && turn < 2) return hello(name, d, week, turn + 1);
  check(`${name}: the greeting is said when the app opens, and nothing on the page moves for it`, said.length > 0, all);
  check(`${name}: ...inside the search box, whole`, said.length > 0 && said.every((x) => x.end < edge - 4), said.map((x) => x.end).join(', ') + ` of ${edge}`);
  check(`${name}: ...then it is the search box again`, last.high === 0 && got.at(-2).box < .01, `${got.at(-2).box}`);
  if (week && said.length < 3) console.log(`(${name}: only ${said.length} picture(s) while it was said, a slow emulator: the week after it is not judged)`); else if (week) check(`${name}: ...and the week after the greeting`, said.some((x) => Math.abs(x.end - said[0].end) > 6 * d), said.map((x) => `${x.end}/${x.high}`).join(', '));
  for (const x of got) if (x !== last && !said.includes(x)) fs.rmSync(x.n, { force: true });
  return v;
}
u = await hello('phone', dp); m = big(u); if (!m) process.exit(1);
check('no DJ button floats over Home (4k8)', !u.some((x) => /^Ask the DJ how$/.test(label(x))));
check('no Play and no Spin button', !u.some((x) => /^(Play|Spin|Spinning)$/.test(label(x)) && x.cy < 1500));
check('nothing covers the big cover but the corners of the upper two', ring(u, m).length >= 3 && [...ring(u, m), all(u), by(u, 'Shuffle')].every((x) => clear(m, x, 7 * dp)), `${ring(u, m).map((x) => `${Math.round(gap(m, x) / dp)} dp ${Math.round(behind(m, x) * 100)}%`).join(', ')}`);
{ const l = all(u), s = by(u, 'Shuffle'); check('Shuffle and Show all at the right of the name, one line', !!l && !!s && l.cx > s.cx && s.cx > m.cx && Math.abs(l.cy - s.cy) < 8); }
// (on the first screen: whole above the tabs at the foot; the grown half circle put it lower, 4v0)
{ const r = by(u, 'Random picks'), foot = Math.min(...u.filter((x) => /^(Home|Library|Devices|Settings)$/.test(label(x)) && x.cy > 1900).map((x) => x.y1)); check('the row of picks is on the first screen', !!r && Number.isFinite(foot) && r.y2 <= foot, `to ${r?.y2}, tabs from ${foot}`); }

// two taps: another list, and nothing plays
check('nothing plays before they are given', !playing());
// (a slow emulator gives the two taps too far apart or as one, and the app rightly plays or pauses then: paused, and given again; an app that never spins fails all four)
u = await look(); m = big(u); let was = m?.desc;
for (let i = 0; i < 4 && m; i++) { was = m.desc; twice(m); await sleep(4500); u = await look(); m = big(u); if (!playing() && m && m.desc !== was && !/^(Pause|Play) Song /.test(m.desc)) break; console.log(`two taps, try ${i + 1}: ${was} -> ${m?.desc}, ${playing() ? 'playing' : 'quiet'}`); if (i < 3) { if (playing()) key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); u = await look(); m = big(u); } }
pic('spun'); check('two taps spin it to another one', !!m && m.desc !== was, `${was} -> ${m?.desc}`); check('...and nothing plays from it', !playing());
// one tap: what is on the cover plays
if (m) { tapNode(m); const t0 = Date.now(); while (!playing() && Date.now() - t0 < 9000) await sleep(150); check('one tap plays what is on it', playing(), `${Date.now() - t0} ms, with adb`); }
await sleep(4000); u = await look(); m = big(u); pic('home-playing'); check('the cover says Pause now', /^Pause /.test(m?.desc || ''), m?.desc);
if (m) { tapNode(m); await sleep(1500); check('a tap pauses', !playing()); tapNode(m); await sleep(1500); check('and plays on', playing()); }
// --resize 30: only this, the size changed again and again with a song on and a pick in the middle. A fold opening once in a while stopped the app ("Placement happened before lookahead", 24 Dec)
{ const i = process.argv.indexOf('--resize'), n = i > 0 ? Number(process.argv[i + 1]) : 0; if (n) {
  const sizes = [['1080x2400', 480, 1], ['720x1280', 360, 1], ['1080x2400', 420, 1.5], ['1812x2176', 420, 1], ['2400x1080', 420, 1], ['1080x2400', 420, 1]]; let bad = 0;
  for (let k = 0; k < n; k++) { const [size, dens, scale] = sizes[k % sizes.length]; sh(`wm size ${size}`); sh(`wm density ${dens}`); sh(`settings put system font_scale ${scale}`); await sleep(k % 3 ? 1500 : 3500);
    if ((await look()).some((x) => /^FLACie hit an error/.test(label(x)))) { bad++; pic(`error-${k}`); console.log(`stopped at change ${k}: ${size}, ${dens}, text ${scale}`); sh(`am force-stop ${PKG}`); sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`, { quiet: true }); await sleep(6000); const b = big(await look()); if (b) { tapNode(b); await sleep(2500); } }
    else if (k % 4 === 1) { const v = await look(), b = big(v), t = b && ring(v, b)[k % 3]; if (t) { tapNode(t); await sleep(700); } } }
  sh('wm size reset'); sh('wm density reset'); sh('settings put system font_scale 1'); check(`${n} changes of size and the app never stopped`, !bad, `${bad} times`); process.exit(ok ? 0 : 1); } }
// Show all lengthens the list in place; further down the half circle is a small row of covers, whose middle one goes back up (4y8)
// (two taps may have dealt a list of two songs, which rightly has no Show all: another one of the half circle first)
const whole = async () => { for (let k = 0; k < 4; k++) { const v = await look(), b = big(v); if (all(v) || !b) break; const t = ring(v, b)[k]; if (t) { tapNode(t); await sleep(2500); } } };
await whole();
{ const l = all(await look()); if (l) tapNode(l); await sleep(2500); let s = await look(); pic('list'); check('Show all makes the list whole in place', label(all(s) ?? {}) === 'Show less' && !!by(s, 'Shuffle') && !by(s, 'Up next'));
  drag(500, 1700, 500, 500); await sleep(800); drag(500, 1700, 500, 700); await sleep(2000); s = await look(); pic('list-down'); const up = s.find((x) => /^Back up to /.test(label(x))); check('further down the covers stand small on top', !!up && up.cy < 400, up ? label(up) : 'none');
  // another one of the row: its name heads the list, under the row and not behind it (31 Dec)
  // (a playlist of twelve where the row has one: its songs can be told, 4y8)
  const beside = up ? s.filter((x) => label(x) && x !== up && Math.abs(x.cy - up.cy) < 12 && x.cx > up.cx) : [], listOf = (x) => LISTS.findIndex((n) => !SHORT[n] && n !== 'Nothing yet' && label(x).includes(n));
  const next = beside.find((x) => listOf(x) >= 0) ?? beside[0]; let back = up;
  if (next) { const name = label(next); tapNode(next); await sleep(2500); s = await look(); pic('list-next'); back = s.find((x) => /^Back up to /.test(label(x))); const head = back && s.find((x) => label(x) === name && x.cy > back.cy + 30);
    check('one picked in the row: its name stands under the row', !!head && head.cy - head.h / 2 >= back.cy + back.h / 2, head ? `${Math.round(head.cy - head.h / 2 - back.cy - back.h / 2)} px under it` : `${name}: not seen`); } else check('one picked in the row: its name stands under the row', false, 'no other cover in the row');
    { const k = listOf(next); if (k < 0) console.log(`(no whole playlist in the row to tell its songs by: ${name})`); else { const own = new Set(Array.from({ length: 12 }, (_, i) => items[(40 + k * 13 + i * 3) % items.length].Name)), every = new Set(items.map((x) => x.Name));
      const foot = back ? back.cy + back.h / 2 : 0, bar = s.find((x) => /Open Now Playing$/.test(x.desc || '') && x.cy > foot);   // (the player bar says a song too: what plays, not the list's)
      const titles = s.filter((x) => every.has(x.text) && x.cy > foot && (!bar || x.cy < bar.y1)).sort((a, z) => a.cy - z.cy).map((x) => x.text);
      check(`one picked in the row: the songs under its name are ${LISTS[k]}'s`, titles.length >= 2 && titles.every((t) => own.has(t)), titles.join(' | ')); } }
  if (back) tapNode(back); await sleep(2500); s = await look(); check('the middle one goes back up', !!big(s)); const less = all(s); if (less) tapNode(less); await sleep(1500); check('Show less makes it short again', /^Show all \d+$/.test(label(all(await look()) ?? {}))); }
// a pick from the row comes to the middle
{ u = await look(); const r = by(u, 'Random picks'), p = r && u.find((x) => /^(Album|Playlist|Mood|Mix|Artist mix|Quick pick|Radio station): /.test(x.desc || '') && !/, [012] songs?$/.test(x.desc) && x.cy > r.cy); if (p) { tapNode(p); await sleep(3000); const name = p.desc.replace(/^[^:]+: /, '').split(',')[0]; const n = big(await look()); pic('picked'); check('a pick from the row is on the big cover', (n?.desc || '').includes(name), `${p.desc} -> ${n?.desc}`); } else check('a pick from the row is on the big cover', false, 'no pick seen'); }

await whole();   // (the pick of the row may be a list of two songs as well: the sizes are measured with Show all there)
for (const [size, dens, scale, name] of [['1080x2400', 480, 1, '360x800'], ['720x1280', 360, 1, '320-wide'], ['1080x2400', 420, 1.5, 'big-text'], ['1812x2176', 420, 1, 'unfolded']]) {
  sh(`wm size ${size}`); sh(`wm density ${dens}`); sh(`settings put system font_scale ${scale}`); await sleep(5000); for (let i = 0; i < 3; i++) drag(300, 500, 300, 1100); await sleep(1500);
  let v = await look(); if (!by(v, 'Shuffle')) { drag(300, 800, 300, 560); await sleep(1500); v = await look(); }   // (a small phone: the two buttons stand under the bar until the page is moved a little)
  const b = big(v), W = Number(size.split('x')[0]), d = dens / 160; pic(name); const l = all(v), s = by(v, 'Shuffle');
  check(`${name}: whole, nothing touching`, !!b && !!l && !!s && [l, s, ...ring(v, b)].every((x) => clear(b, x, 7 * d) && x.cx - x.w / 2 >= 0 && x.cx + x.w / 2 <= W), b ? `${[l, s, ...ring(v, b)].map((x) => x ? Math.round(gap(b, x) / d) : '?').join(', ')} dp` : 'no big cover');
  // 4e8: an unfolded phone or a tablet, as the web: the icons in one row under the half circle (Play is on the big cover, 4m3), and the name with more songs beside it
  if (name === 'unfolded') { const w = ['Shuffle', 'Play next', 'Album', 'See all', 'Back'].map((t) => v.find((x) => label(x) === t && b && x.cy > b.cy && x.cx < W / 2 + 20 && x.cy < b.cy + 900)).filter(Boolean);
    check('unfolded: a row of buttons under the half circle', w.length >= 3 && Math.max(...w.map((x) => x.cy + x.h / 2)) - Math.min(...w.map((x) => x.cy + x.h / 2)) < 60 && !v.some((x) => /^(Play|Pause)$/.test(label(x)) && x.cy > b.cy && x.cx < W / 2 + 20 && x.cy < b.cy + 900 * d / 2.6), w.map((x) => `${label(x)} ${Math.round(x.cx)},${Math.round(x.cy)}`).join(' | '));
    const next = w.find((x) => label(x) === 'Play next'); if (next) { tapNode(next); await sleep(2000); pic('unfolded-next'); check(`unfolded: ${label(next)} does something and Home stays`, !!big(await look())); }
    // 4y8: its name stands in the column beside, over its songs, with Show all on its line (it stood under the cover before, 4i5)
    { const n = b && v.find((x) => x.text && b.desc.endsWith(' ' + x.text) && x.x1 > W / 2 - 40); check('unfolded: the name stands over its songs, Show all beside it', !!n && !!l && l.x1 >= n.x2 && Math.abs(l.cy - n.cy) < 60 * d, n ? `${n.text} at ${n.x1}-${n.x2}, ${n.y1}-${n.y2}` : 'not there'); }
    // 4h5: the top right greets and says how the week went; the picked one's songs start under it
    const hi = v.find((x) => /Good (morning|afternoon|evening)/.test(label(x))); check('unfolded: the top right greets, over the picked one', !!hi && hi.cx > W / 2 && /this week/.test(label(hi)) && hi.h < 130 * d, hi ? `${label(hi)}, ${Math.round(hi.h / d)} dp high` : 'not there');
    // (nothing plays under it: a song that ends puts what plays back in the middle, and the picked playlist was gone from under the check, 25 Dec)
    if (playing()) key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); await level(W, d); }
}
// 4j5 on every width and with big text; songs were played by now, so the week has something to say
for (const [size, dens, scale, name] of [['1080x2400', 480, 1, '360'], ['720x1280', 360, 1, '320'], ['720x1280', 360, 1.5, '320-big'], ['1080x2400', 420, 2, 'biggest-text']]) {
  sh(`wm size ${size}`); sh(`wm density ${dens}`); sh(`settings put system font_scale ${scale}`); await sleep(3000); await hello(name, dens / 160, name === '360'); }
sh('wm size reset'); sh('wm density reset'); sh('settings put system font_scale 1'); sh(`am force-stop ${PKG}`);
console.log(ok ? 'home-short: all passed' : 'home-short: FAILED'); process.exit(ok ? 0 : 1);
