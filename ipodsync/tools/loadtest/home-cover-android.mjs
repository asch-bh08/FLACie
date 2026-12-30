// The cover behind the top of Home (22 Dec, 3z7), on a real phone screen: it is there, it fades to the page's colour with no line at its foot, it follows
// the chosen cover and the song, it scrolls away with the page. Read from the pixels at the screen's left edge, where nothing else is drawn. Pictures in --shots.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, tapNode, key, shot } from './adbui.mjs';
import { PKG, seedProfile, signIn, dismissGuide } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.');
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', '--covers', '--played', '30', '--wavsec', '180'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); requireEmulator(); await requireMock(MOCK);
// playlists, so Home has its half circle
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'].map((n, k) => ({ id: 'home' + k, n, m: Date.now(), jf: null,
  tracks: Array.from({ length: 12 }, (_, i) => items[(40 + k * 13 + i * 3) % items.length]).map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist })) })) });

let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const pic = (n) => shot(path.join(SHOTS, `${n}.png`));
/** The screen as raw pixels: [x, y] -> [r, g, b]. */
function pixels() {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4;
  return { w, h, px: (x, y) => { const o = at + (y * w + x) * 4; return [b[o], b[o + 1], b[o + 2]]; } };
}
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
/**
 * The left edge, where nothing is drawn but the page and the cover. [grain]: how much one pixel differs from the next near the top (a picture has grain, a plain
 * wash of colour has none; a smooth portrait has none either, so only the first check, on a cover known to have grain, asks for it). [seen]: the picture is there: its colour is not the page's. [jump]: the biggest step round the picture's foot, down to well under it (the steps above it are the picture's own). [dp]: the screen's scale.
 */
function edge(dp = 2.625) {
  const s = pixels(), w = s.w / dp, foot = Math.round((48 + (w >= 600 ? s.h / dp * .9 : Math.min(640, w * 1.22))) * dp), row = (y) => { const t = [0, 0, 0]; for (let x = 1; x < 6; x++) s.px(x, y).forEach((v, i) => { t[i] += v / 5; }); return t; };   // (five pixels: since 4v0 the side covers of the half circle begin at the sixth, and their foot was read as a line, 29 Dec)
  let grain = 0, k = 0; for (let y = 150; y < 420; y += 3) { grain += far(s.px(3, y), s.px(5, y + 1)); k++; }
  let jump = 0, where = 0; for (let y = Math.round(foot * .88); y < Math.min(s.h * .82, foot * 1.15); y += 4) { const d = far(row(y), row(y + 4)); if (d > jump) { jump = d; where = y; } }
  const foot1 = row(Math.min(Math.round(s.h * .82), foot + 40)), top1 = row(300);
  return { seen: far(top1, foot1) > 12, grain: grain / k, jump: Math.round(jump), where, foot: row(Math.min(Math.round(s.h * .82), foot + 40)).map(Math.round), at: row(300).map(Math.round) };
}
await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); await sleep(5000);

const see = (name, dp) => { const e = edge(dp); pic(name); return e; }, plain = (c) => Math.max(...c) < 48;
const rest = see('phone');
check('the cover itself is behind the top of Home', rest.grain > 1, `grain ${rest.grain.toFixed(1)}`);
check('it goes out into the page with no line', rest.jump <= 12, `biggest step ${rest.jump} at y ${rest.where}`);
check('under it is the plain page colour', plain(rest.foot), `${rest.foot}`);

// another cover picked on the half circle: Home takes that one's picture
const dial = (dump() || []).filter((x) => /Late night|Sunday|Road trip|Focus/.test(label(x)) && x.cy < 1100).sort((a, b) => b.cx - a.cx)[0];
if (dial) { tapNode(dial); await sleep(3500); } const other = see('picked'); check('another cover picked: its picture takes over', !!dial && other.seen && far(other.at, rest.at) > 6, `${rest.at} then ${other.at}`);

// a song playing: its cover takes over
const play = (dump() || []).find((x) => /^Play /.test(x.desc || '') && x.w > 200 && x.cy < 1300); if (play) tapNode(play); await sleep(5000);
const on = see('playing'); check('with a song playing it is still one smooth fade', !!play && on.seen && on.jump <= 12, `grain ${on.grain.toFixed(1)}, step ${on.jump} at ${on.where}`);

// it goes with the page: a little scrolled it is higher up, well down there is none
sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
for (let i = 0; i < 6; i++) { sh('input swipe 1040 1600 1040 800 350'); await sleep(250); sh('input swipe 1040 800 1040 1600 350'); await sleep(250); }
const gfx = String(sh(`dumpsys gfxinfo ${PKG}`)); console.log('scrolling:', ['Total frames rendered', 'Janky frames', '50th percentile', '90th percentile', '95th percentile'].map((k) => (gfx.match(new RegExp(`^\\s*${k}: .*`, 'm')) || [''])[0].trim()).join(', '));
// a swipe that reaches a busy app as a tap opens a card (26 Dec: the rest was measured on a station's page): back to Home first
// (a small phone's first screen shows none of the rows: its own Search box, the big cover's Shuffle and the radio line count too; a screen that could not be read is no reason for Back, which left the app, 26 Dec)
const onHome = () => { for (let i = 0; i < 4; i++) { const u = dump() || []; if (u.length > 4) return u.some((x) => /New picks|Mixes for|Random picks|See all|Search songs|^Shuffle$|^Quick picks$|^Your playlists$/.test(label(x) || '')); } return false; };
const homeAgain = async () => { for (let i = 0; i < 3 && !onHome(); i++) { sh('input keyevent KEYCODE_BACK'); await sleep(2000); } return onHome(); };
await sleep(1500); await homeAgain(); sh('input swipe 1066 1500 1066 1200 600'); await sleep(1500); see('scrolled');
for (let i = 0; i < 4; i++) sh('input swipe 1066 1600 1066 700 900'); await sleep(1500); const still = onHome(), down = see('down'); check('still on Home after scrolling down', still); check('well down the page there is no picture', down.grain < 1, `grain ${down.grain.toFixed(1)}`);
for (let i = 0; i < 9; i++) sh('input swipe 1066 600 1066 1600 900'); await sleep(2500); const up = onHome(), back = see('back'); check('still on Home at the top again', up); check('back at the top it is back', back.seen && far(back.at, on.at) <= 12, `${on.at} then ${back.at}`);

// a small phone, and an unfolded one
for (const [size, dens, name] of [['720x1280', 360, 'small'], ['1812x2176', 420, 'unfolded']]) {
  sh(`wm size ${size}`); sh(`wm density ${dens}`); await sleep(5000); check(`${name}: on Home`, await homeAgain()); const e = see(name, dens / 160); check(`${name}: the cover, one smooth fade`, e.seen && e.jump <= 12, `grain ${e.grain.toFixed(1)}, page ${e.foot}, step ${e.jump} at ${e.where}`);
}
sh('wm size reset'); sh('wm density reset'); sh(`am force-stop ${PKG}`);
console.log(ok ? 'home-cover: all passed' : 'home-cover: FAILED'); process.exit(ok ? 0 : 1);
