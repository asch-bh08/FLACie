// Now Playing on the phone beside the website at the same size (4d4, 26 Dec): one song with a drawn album cover, its five pages read and photographed:
// where the top bar, the cover, the title, the seek bar, the buttons and the tabs are (in dp from the page's top, under the clock), and the colours at the
// page's quiet edge, of the play button and of its neighbour. The buttons must stand still from page to page. The website's side of it, with the same cover:
//   node squad/shots/web-shot.mjs --page /songs --size 411x864 --cover-of <the id this prints> --click "..." --rects "..."
//   node squad/test/check.mjs --walk "np-twin-android.mjs"
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, tapNode, tapAt, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn, dismissGuide, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.');
setAdb(arg('adb', '')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--covers', '--album-art', '0', '--wavsec', '600', '--loud', '1'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__lyrics?on=1&many=1`);
let bad = 0, n = 0; const check = (name, yes, info = '') => { n++; if (!yes) bad++; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const done = () => { console.log(`np-twin: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };
const DP = Number(/(\d+)\s*$/.exec(sh('wm density', { quiet: true }).trim())?.[1] ?? 420) / 160;
const inset = (type) => { const m = new RegExp(`type=${type}[^\\n]*?frame=\\[\\d+,(\\d+)\\]\\[\\d+,(\\d+)\\]`).exec(sh('dumpsys window', { quiet: true })); return m ? Number(m[2]) - Number(m[1]) : 0; };
const UP = inset('statusBars') || 63, DOWN = inset('navigationBars') || 63;
const pause = async () => { for (let i = 0; i < 4 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };

/** The parts of the page by their names: [left, top, width, height] in dp, the top counted from under the clock. */
const PARTS = { close: /^Close Now Playing$/, settings: /^Settings$/, shuffle: /^Shuffle/, previous: /^Previous$/, next: /^Next$/, repeat: /^Repeat/, seek: /^Seek/, heart: /^(Add to|Remove from) liked songs/, lyrics: /^Lyrics$/, visuals: /^Visualisers$/, info: /^Song info$/, more: /^More options$/ };
const dp = (x) => [x.x1, x.y1 - UP, x.w, x.h].map((v) => Math.round(v / DP));
function parts(u, title) {
  const out = {}, low = (re) => u.filter((x) => re.test(label(x))).sort((a, b) => b.cy - a.cy)[0];
  for (const [k, re] of Object.entries(PARTS)) { const x = low(re); if (x) out[k] = dp(x); }
  const plays = u.filter((x) => /^(Play|Pause)$/.test(label(x))).sort((a, b) => b.w - a.w), cover = plays.find((x) => Math.abs(x.w / x.h - 1) < .04 && x.w > 200 * DP), play = plays.find((x) => x !== cover);
  if (cover) out.cover = dp(cover); if (play) out.play = dp(play);
  const t = u.find((x) => label(x) === title); if (t) out.title = dp(t);
  const nextUp = u.find((x) => /^(Up next|UP NEXT)/i.test(label(x))); if (nextUp) out.upnext = dp(nextUp);
  return { out, play, prev: low(PARTS.previous) };
}
function pixels() {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4, px = (x, y) => { const o = at + (Math.round(y) * w + Math.round(x)) * 4; return [b[o], b[o + 1], b[o + 2]]; };
  return { h, px, edge: (f) => px(8, UP + (h - UP - DOWN) * f) };
}

await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); tapNav('Library'); await sleep(1500); await openSongs();
const song = (x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1850;
const row = (await waitUi((u) => u.some(song), 40000, 1000))?.find(song); if (!row) { check('a song in the list', false); done(); }
const title = label(row);
tapNode(row); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(250); await sleep(6000); await pause();
const bar = (await waitUi((u) => u.some((x) => /\. Open Now Playing/.test(label(x))), 20000, 700))?.find((x) => /\. Open Now Playing/.test(label(x))); if (!bar) { check('the bar', false); done(); }
const foot = (re) => (dump() ?? []).find((x) => re.test(label(x)) && x.cy > 1500);
for (let i = 0; i < 3 && !foot(/^Lyrics$/); i++) { tapAt(Math.round(bar.x1 + bar.w * .1), bar.cy); await waitUi((u) => u.some((x) => /^Lyrics$/.test(label(x)) && x.cy > 1500), 8000, 500); }
const ok = (dump() ?? []).find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(900); }
await sleep(1500);

const stats = await (await fetch(`${MOCK}/__stats`)).json().catch(() => ({}));
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=400`, { headers: { authorization: 'MediaBrowser Token="mock-token"' } })).json().catch(() => ({}))).Items ?? [];
const it = items.find((x) => x.Name === title); console.log(`NUMBER song ${title} id ${it?.Id} album ${it?.AlbumId} first asked ${stats.streamOrder?.[0] ?? '?'}; page ${Math.round(1080 / DP)} dp wide, bars ${Math.round(UP / DP)} and ${Math.round(DOWN / DP)} dp`);

const pages = {};
for (const [name, button] of [['cover', null], ['lyrics', /^Lyrics$/], ['visuals', /^Visualisers$/], ['info', /^Song info$/]]) {
  if (button) { const b = foot(button); if (!b) { check(`the ${name} button`, false); continue; } tapNode(b); await sleep(2500); }
  const u = dump() ?? [], { out, play, prev } = parts(u, title), s = pixels(); pages[name] = out;
  shot(path.join(SHOTS, `twin-${name}.png`));
  { const all = Object.entries(out).map(([k, v]) => `${k} ${v.join(',')}`); for (let i = 0; i < all.length; i += 6) console.log(`NUMBER ${name}: ${all.slice(i, i + 6).join(' | ')}`); }   // (NUMBER: read from the run's public page, at most 160 letters a line)
  console.log(`NUMBER ${name} colours: edge ${[.02, .25, .5, .75, .97].map((f) => s.edge(f).join(',')).join(' ')}${play ? `, play ${s.px(play.x1 + play.w * .15, play.cy).join(',')}` : ''}${prev ? `, previous ${s.px(prev.x1 + prev.w * .12, prev.cy).join(',')}` : ''}`);
}
const near = (a, b, d) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= d);
for (const k of ['close', 'settings', 'lyrics', 'visuals', 'info', 'more']) check(`${k} stands still on every page`, Object.values(pages).every((p) => near(p[k], pages.cover[k], 1)), Object.values(pages).map((p) => p[k]?.join(',') ?? 'none').join(' / '));
for (const [name, p] of Object.entries(pages)) check(`${name}: the next song's line is between the play controls and the row of buttons (4s5)`, p.upnext && p.lyrics && p.play && p.upnext[1] + p.upnext[3] <= p.lyrics[1] && p.upnext[1] >= p.play[1] + p.play[3], `${p.play}, ${p.upnext}, ${p.lyrics}`);
for (const k of ['shuffle', 'previous', 'play', 'next', 'repeat']) check(`${k} stands still on Lyrics, Visualisers and Info`, near(pages.lyrics?.[k], pages.visuals?.[k], 1) && near(pages.lyrics?.[k], pages.info?.[k], 1), Object.values(pages).map((p) => p[k]?.join(',') ?? 'none').join(' / '));
done();
