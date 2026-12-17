// The buttons half of the parity check (ONE APP: "it must not look like a different app"): what buttons each screen has on the web and on the
// phone, and where they differ. Shared by run.mjs (web, compare, page) and phone.mjs (emulator); also reads an old walk.json offline.
//
// A button is kept as { kind, name, form, words, row, idx, size, role, x, y, w, h } in css px / dp:
//   kind  the one name both apps use for it (KINDS below: "More options" and "More" are both More); unknown names are dropped
//   form  'icon' (no words drawn) or 'word' (words drawn, with or without an icon)
//   row   buttons side by side (their heights overlap by half) share a row; idx = place in it from the left
//   size  small / medium / large against the row's middle width (each app may size to fit its screen: only the ORDER of sizes is compared)
//   role  accent / tint / plain, from the pixels: the colours follow the album cover on purpose, so raw colours are never compared
import fs from 'node:fs';
import zlib from 'node:zlib';
import { SCREENS } from './common.mjs';

// ---------- the button kinds ----------
// first match wins, on the name in lower case (aria-label / content description, else the words)
export const KINDS = [
  ['Tab: Home', /^home$/], ['Tab: Search', /^search$/], ['Tab: Library', /^library$/], ['Tab: Devices', /^devices$/], ['Tab: Settings', /^settings$/],
  ['Search', /^search$/], ['Settings', /^settings$/],
  ['Play all', /^play all\b/],
  ['Resume', /^resume\b/],
  ['Play', /^(play|pause)$|^play (album|artist|genre|playlist|favourites|liked songs|song)$/],
  ['Shuffle all', /^shuffle all\b/],
  ['Shuffle', /^shuffle\b/],
  ['Repeat', /^repeat\b/],
  ['Previous', /^(previous|prev|skip back|previous song)$/],
  ['Next', /^(next|skip|skip forward|next song)$/],
  ['Add to liked songs', /^(add to liked songs|remove from liked songs|like|favou?rite|unfavou?rite|love|loved)$/],
  ['Share', /^share\b/],
  ['Edit', /^edit\b/],
  ['Download', /^(download|downloaded|remove download|downloading…?)$/],
  ['Full screen', /^(full ?screen|open full screen|full screen player)$/],
  ['Close', /^(close|exit car mode|back to the cover|✕|×)$/],
  ['Done', /^done$/],
  ['Collapse', /^(close now playing|collapse|minimi[sz]e|hide now playing)$/],
  ['More (song)', /^more (options )?for /],
  ['More', /^(more|more options|more player options|options menu|⋯|…)$/],
  ['Lyrics', /^lyrics$/],
  ['Info', /^(info|song info|track info|about this song)$/],
  ['Up next', /^(up next|queue)$/],
  ['Options', /^(options|sound|equali[sz]er|eq)$/],
  ['Back', /^(back|go back)$/],
  ['Account', /^account: /],
  ['Menu', /^menu$/],
  ['Search field', /^search songs/],
  ['Clear all', /^clear all$/],
  ['Select', /^select$/],
  ['Sort', /^(a-z|sort\b)/],
  ['Car mode', /^car mode$/],
  ['Devices', /^(devices|send to)$/],
  ['Play next', /^play next$/], ['Add to queue', /^add to queue$/], ['Add to playlist', /^add to playlist/],
  ['Go to artist', /^go to artist$/], ['Go to album', /^go to album$/],
  ['Retro', /^retro$/],
];
export const TABS = KINDS.filter(([k]) => k.startsWith('Tab: ')).map(([k]) => k);
export function kindOf(name) {
  const n = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n) return null;
  // (a tab is told by where it is, not by its name: kindOf never gives one)
  for (const [k, re] of KINDS) if (!k.startsWith('Tab: ') && re.test(n)) return k;
  return null;
}

/** The screens the buttons are read on: the parity screens, plus the ones only the button check needs. */
export const BUTTON_SCREENS = [
  ...SCREENS,
  ...[['genre', 'Genre'], ['home-shelves', 'Home: the shelves (scrolled)'], ['song-menu', 'Song menu'], ['np-more', 'Now Playing: More'],
    ['graph', 'Graph full screen'], ['car', 'Car mode'],
    // owner, 12 Dec ~23:15: "each menu each popup each options": every menu, pop-up and settings part, for the web/phone picker
    ['search-empty', 'Search: before typing'], ['search-suggest', 'Search: suggestions while typing'], ['filters', 'Search: filters'],
    ['recognise', "What's this song?"], ['account-menu', 'Account menu'], ['side-menu', 'Main menu'],
    ['playlists', 'Library: playlists'], ['library-albums', 'Library: albums'], ['library-artists', 'Library: artists'], ['library-genres', 'Library: genres'],
    ['album-menu', 'Album: ⋯ menu'], ['playlist-menu', 'Playlist: ⋯ menu'], ['add-to-playlist', 'Add to playlist'], ['queue-menu', 'Up next: a song ⋯ menu'],
    ['np-rate', 'Now Playing: rate'], ['np-speed', 'Now Playing: speed'], ['np-sleep', 'Now Playing: sleep timer'], ['eq', 'Equaliser'],
    ['dj-panel', 'DJ panel'], ['jam', 'Jam'], ['import', 'Import music'], ['audio-test', 'Audio test'],
    ['settings-2', 'Settings, part 2'], ['settings-3', 'Settings, part 3'], ['settings-4', 'Settings, part 4'], ['settings-5', 'Settings, part 5']].map(([id, name]) => ({ id, name })),
];
/** The sizes the button check runs at unless --sizes says otherwise: the three of the 29 Nov phone walk. */
export const BUTTON_SIZES = 'p390x844,fold-inner,tab768x1024';
/** Album-like pages: their header row must be the same (Play widest, Shuffle, Share; + Edit on a playlist). */
export const HEADER_PAGES = { album: ['Play', 'Shuffle', 'Share'], artist: ['Play', 'Shuffle', 'Share'], genre: ['Play', 'Shuffle', 'Share'],
  playlist: ['Play', 'Shuffle', 'Share', 'Edit'], favourites: ['Play', 'Shuffle', 'Share'] };
/** Kinds that must look the same (icon or words) wherever they are, on one platform. */
export const SAME_FORM = ['Close', 'Shuffle', 'Repeat', 'Full screen', 'More', 'Info'];
const NP = /^np/;

// ---------- pixels (PNG decode with no npm package: 8-bit RGB/RGBA, as screencap and Chromium write them) ----------
export function readPng(src) {
  try {
    const b = Buffer.isBuffer(src) ? src : fs.readFileSync(src); let p = 8, w = 0, h = 0, ch = 4; const idat = [];
    while (p < b.length) {
      const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
      if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3; if (d[8] !== 8 || d[12]) return null; }
      else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
      p += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(w * h * ch), st = w * ch;
    for (let y = 0; y < h; y++) {
      const ft = raw[y * (st + 1)], src2 = raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1)), o = y * st;
      for (let x = 0; x < st; x++) {
        const a = x >= ch ? px[o + x - ch] : 0, up = y ? px[o - st + x] : 0, c = y && x >= ch ? px[o - st + x - ch] : 0;
        let pr = 0;
        if (ft === 4) { const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c); pr = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
        px[o + x] = (src2[x] + [0, a, up, (a + up) >> 1, pr][ft]) & 255;
      }
    }
    return { w, h, ch, px };
  } catch { return null; }
}
// the most common colour in a set of points (16 levels a channel, so anti-aliasing and noise do not split it)
function modal(img, pts) {
  const m = new Map();
  for (const [x, y] of pts) {
    if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
    const i = (Math.round(y) * img.w + Math.round(x)) * img.ch, r = img.px[i], g = img.px[i + 1], b = img.px[i + 2];
    const k = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4), e = m.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b; m.set(k, e);
  }
  let best = null; for (const e of m.values()) if (!best || e.n > best.n) best = e;
  return best && [best.r / best.n, best.g / best.n, best.b / best.n];
}
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  return { s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l };
}
/** accent (a strong, bright fill: the Play button) / tint (a coloured fill: the cover's tint) / plain (no fill of its own, or grey). Box in image px. */
export function roleAt(img, x1, y1, x2, y2) {
  if (!img) return null;
  const w = x2 - x1, h = y2 - y1; if (w < 4 || h < 4) return null;
  // the fill: a grid inside the box away from the rounded corners; the icon or words in the middle are outvoted by the fill around them
  const inside = []; for (let i = 1; i < 10; i++) for (let j = 1; j < 6; j++) inside.push([x1 + w * (0.08 + 0.84 * i / 10), y1 + h * (0.1 + 0.8 * j / 6)]);
  // what is around it: a thin frame just outside
  const out = [], o = Math.max(3, Math.round(h * 0.08));
  for (let i = 0; i <= 12; i++) { out.push([x1 + w * i / 12, y1 - o], [x1 + w * i / 12, y2 + o]); }
  for (let j = 0; j <= 6; j++) { out.push([x1 - o, y1 + h * j / 6], [x2 + o, y1 + h * j / 6]); }
  const fill = modal(img, inside), bg = modal(img, out);
  if (!fill) return null;
  const dist = bg ? Math.abs(fill[0] - bg[0]) + Math.abs(fill[1] - bg[1]) + Math.abs(fill[2] - bg[2]) : 999;
  if (dist < 24) return 'plain';
  // judged against what is around it, not by hue: a grey cover gives a grey accent, and that is still the one that stands out
  const f = hsl(fill), b = bg ? hsl(bg) : { s: 0, l: 0 };
  if ((f.s >= 0.45 && f.l >= 0.4) || Math.abs(f.l - b.l) >= 0.25) return 'accent';
  return 'tint';
}

const caseOf = (words) => {
  const t = String(words || '').replace(/[^A-Za-z]/g, '');
  if (t.length < 2) return null;
  return t === t.toUpperCase() ? 'UPPER' : t === t.toLowerCase() ? 'lower' : 'Sentence';
};
const formOf = (words) => (/[A-Za-z]{2,}/.test(words || '') ? 'word' : 'icon');

// ---------- rows, places and size classes (the same on both sides) ----------
export function layout(list, W, H) {
  const tabs = list.filter((b) => b.tab), rest = list.filter((b) => !b.tab).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const rows = [];
  for (const b of rest) {
    const r = rows.find((r) => r.some((c) => Math.min(c.y + c.h, b.y + b.h) - Math.max(c.y, b.y) >= Math.min(c.h, b.h) * 0.5));
    if (r) r.push(b); else rows.push([b]);
  }
  rows.forEach((r, ri) => {
    r.sort((a, b) => a.x - b.x);
    const ws = r.map((b) => b.w).sort((a, b) => a - b), mid = ws[Math.floor(ws.length / 2)];
    r.forEach((b, i) => { b.row = ri; b.idx = i; b.size = r.length < 2 ? 'medium' : b.w >= mid * 1.3 ? 'large' : b.w <= mid * 0.77 ? 'small' : 'medium'; });
  });
  tabs.sort((a, b) => a.y - b.y || a.x - b.x).forEach((b, i) => { b.row = 'tabs'; b.idx = i; b.size = 'medium'; });
  return { buttons: [...rows.flat(), ...tabs], W, H };
}

// ---------- web: runs inside the page (no closures); gives raw boxes, the role is read from the screenshot in node ----------
export const WEB_COLLECT = () => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const tr = (t, s) => (s === 'uppercase' ? t.toUpperCase() : s === 'lowercase' ? t.toLowerCase() : s === 'capitalize' ? t.replace(/\b\w/g, (c) => c.toUpperCase()) : t);
  // the words really drawn: text a screen reader alone gets (clipped to 1px) is not words on the button
  const drawn = (e) => {
    let s = ''; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      const t = n.textContent.trim(); if (!t) continue;
      const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(), ps = getComputedStyle(n.parentElement);
      if (b.width < 3 || b.height < 3 || ps.visibility === 'hidden' || +ps.opacity === 0 || ps.display === 'none') continue;
      let hidden = false; for (let p = n.parentElement; p && p !== e.parentElement; p = p.parentElement) { const q = p.getBoundingClientRect(); if (q.width <= 1 || q.height <= 1) { hidden = true; break; } }
      if (!hidden) s += ' ' + tr(t, ps.textTransform);
    }
    return s.trim().replace(/\s+/g, ' ');
  };
  const onTop = (e, r) => {
    for (const [fx, fy] of [[.5, .5], [.25, .5], [.75, .5], [.5, .25], [.5, .75]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy; if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
      const h = document.elementFromPoint(x, y); if (h && (h === e || e.contains(h))) return true;
    }
    return false;
  };
  const out = [];
  for (const e of document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=menuitem], summary')) {
    const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
    const r = e.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;
    // on screen (the phone's tree only has what is on screen too) and not under something else (a page under the player)
    if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw || !onTop(e, r)) continue;
    // a scrim, a whole card or the player's cover is not a button (the phone side drops anything over 100 dp tall too)
    if (r.width * r.height > vw * vh * 0.4 || r.height > 100) continue;
    const words = drawn(e);
    const name = (e.getAttribute('aria-label') || words || e.getAttribute('title') || '').trim();
    out.push({ name, words, x: r.left, y: r.top, w: r.width, h: r.height, tab: !!e.closest('nav.rail .rail-main, [role=tablist].tabs-main') });
  }
  // (only a title that shows: the page's title under the full-screen player does not)
  const t = [...document.querySelectorAll('.topbar .frame-title')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 4 && getComputedStyle(e).visibility !== 'hidden' && onTop(e, r); });
  return { list: out, title: t ? t.innerText.trim() : null, W: vw, H: vh };
};
/** raw web list + its screenshot (PNG buffer at dpr) -> buttons */
export function fromWeb(raw, png, dpr) {
  const img = png ? readPng(png) : null;
  const list = [];
  for (const b of raw.list) {
    const kind = b.tab ? (TABS.find((k) => k.slice(5).toLowerCase() === b.name.toLowerCase()) ?? null) : kindOf(b.name);
    if (!kind || kind.startsWith('Tab: ') !== !!b.tab) continue;
    list.push({ kind, name: b.name, form: formOf(b.words), words: b.words || '', tab: b.tab, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h),
      role: roleAt(img, b.x * dpr, b.y * dpr, (b.x + b.w) * dpr, (b.y + b.h) * dpr) });
  }
  return { ...layout(dedupe(list), raw.W, raw.H), title: raw.title };
}
const dedupe = (list) => list.filter((b, i) => !list.some((c, j) => j < i && c.kind === b.kind && Math.abs(c.x - b.x) < 3 && Math.abs(c.y - b.y) < 3));

// ---------- phone: a uiautomator tree (live) or the labels of a walk.json (offline) ----------
/** "Play [32,1037,332,1149]" -> node */
export const parseLabel = (s, i) => { const m = /^(.*) \[(-?\d+),(-?\d+),(-?\d+),(-?\d+)\]$/.exec(s); return m && { label: m[1], x1: +m[2], y1: +m[3], x2: +m[4], y2: +m[5], i }; };
// a full-screen layer drawn over the page (the player, car mode) starts at its own close button: everything before it in the tree is under it
const LAYER = ['Collapse', 'Close'];
/**
 * nodes: [{ label, x1, y1, x2, y2, i, text?, clickable? }] in tree order (px at `scale` px per dp), W/H the screen in px, img the screenshot.
 * Live nodes say which are clickable and which carry words (text); a walk.json only has the labels, so there a button is the largest node of its
 * name no taller than 100 dp, and it has words when a line of the same name (under 24 dp tall) sits inside it.
 */
export function fromPhone(nodes, { W, H, img, scale = 2, screen }) {
  const live = nodes.some((n) => n.clickable !== undefined);
  nodes = nodes.filter((n) => n.x2 > n.x1 && n.y2 > n.y1 && (n.x2 - n.x1) * (n.y2 - n.y1) < W * H * 0.9);
  // the layer on top
  const start = nodes.findIndex((n) => (kindOf(n.label) === 'Collapse' || /^exit car mode$/i.test(n.label)) && (n.y2 - n.y1) <= 100 * scale);
  if (start > 0) nodes = nodes.slice(start);
  const inside = (a, b) => a.x1 >= b.x1 - 2 && a.x2 <= b.x2 + 2 && a.y1 >= b.y1 - 2 && a.y2 <= b.y2 + 2;
  const isTab = (n) => { const name = n.label.toLowerCase(); return TABS.some((k) => k.slice(5).toLowerCase() === name) && ((n.y1 + n.y2) / 2 > H * 0.85 || n.x2 <= W * 0.14); };
  const list = [];
  for (const n of nodes) {
    if (live && !n.clickable) continue;
    const h = n.y2 - n.y1, w = n.x2 - n.x1;
    // (offline there is no "clickable": a lone line of words under 40 dp is a heading or a label, not a button; every phone button is 48 dp)
    if (h > 100 * scale || h < (live ? 16 : 40) * scale) continue;
    const tab = isTab(n);
    const kind = tab ? TABS.find((k) => k.slice(5).toLowerCase() === n.label.toLowerCase()) : kindOf(n.label);
    if (!kind) continue;
    // offline: of a nest of same-named nodes the button is the smallest one 40 dp tall or more (inside it: its words; around it: a bar or a card)
    if (!live && nodes.some((o) => o !== n && o.label === n.label && inside(o, n) && (o.y2 - o.y1) >= 40 * scale && (o.x2 - o.x1) * (o.y2 - o.y1) < w * h)) continue;
    if (list.some((b) => b.n.label === n.label && b.n.x1 === n.x1 && b.n.y1 === n.y1 && b.n.x2 === n.x2 && b.n.y2 === n.y2)) continue;
    const wordsNode = live
      ? nodes.find((o) => o !== n && o.text && /[A-Za-z]{2,}/.test(o.text) && inside(o, n) && nodes.indexOf(o) > nodes.indexOf(n))
      : nodes.find((o) => o !== n && o.label.toLowerCase() === n.label.toLowerCase() && inside(o, n) && (o.y2 - o.y1) <= 24 * scale && (o.y2 - o.y1) < h * 0.6);
    const words = live ? (n.text || wordsNode?.text || '') : (wordsNode?.label || '');
    // (offline: a wide line with no words of its own is a heading or the search bar, not a button)
    if (!live && !words && w > W * 0.6) continue;
    list.push({ n, kind, name: n.label, form: formOf(words), words, tab, x: Math.round(n.x1 / scale), y: Math.round(n.y1 / scale), w: Math.round(w / scale), h: Math.round(h / scale),
      role: roleAt(img, n.x1, n.y1, n.x2, n.y2) });
  }
  // the top bar's title: words between back and the account at the top (none on the player, which has its own head)
  let title = null;
  if (!NP.test(screen) && screen !== 'car' && screen !== 'graph') {
    const back = list.find((b) => b.kind === 'Back'), acc = list.find((b) => b.kind === 'Account');
    // (a tab root has no back: the band under the status bar)
    const band = back?.n ?? acc?.n ?? { y1: H * 0.05, y2: H * 0.13 };
    {
      const t = nodes.find((o) => !kindOf(o.label) && o.label.length > 1 && (o.y1 + o.y2) / 2 > band.y1 && (o.y1 + o.y2) / 2 < band.y2 && (o.y2 - o.y1) >= 14 * scale
        && o.x1 >= (back ? back.n.x2 - 4 : 0) && o.x2 <= (acc ? acc.n.x1 + 4 : W));
      title = t?.label ?? null;
    }
  }
  return { ...layout(list.map(({ n, ...b }) => b), Math.round(W / scale), Math.round(H / scale)), title };
}

/** walk.json (from walk-1129.mjs: { "<size>-<screen>": { error, labels: ["name [x1,y1,x2,y2]"] } }) + its PNGs -> { size: { screen: result } } */
export function fromWalk(dir, sizes, screens) {
  const walk = JSON.parse(fs.readFileSync(`${dir}/walk.json`, 'utf8')), out = {};
  for (const size of sizes) for (const scr of screens) {
    const e = walk[`${size.id}-${scr.id}`]; if (!e) continue;
    const png = `${dir}/${size.id}-${scr.id}.png`, img = fs.existsSync(png) ? readPng(png) : null;
    const nodes = e.labels.map(parseLabel).filter(Boolean);
    const W = img?.w ?? size.w * 2, H = img?.h ?? size.h * 2;
    (out[size.id] ??= {})[scr.id] = e.error ? { error: e.error, buttons: [], title: null } : fromPhone(nodes, { W, H, img, screen: scr.id });
  }
  return out;
}

// ---------- the flags ----------
const rowsOf = (r) => { const m = new Map(); for (const b of r.buttons) if (b.row !== 'tabs') { if (!m.has(b.row)) m.set(b.row, []); m.get(b.row).push(b); } return [...m.values()].map((x) => x.sort((a, b) => a.idx - b.idx)); };
const kinds = (r) => new Set(r.buttons.map((b) => b.kind));
const forms = (r, k) => new Set(r.buttons.filter((b) => b.kind === k).map((b) => b.form));
const fmtRow = (row) => row.map((b) => b.kind).join(', ');
// widths compared with some slack: two buttons within 12% are the same size
const bigger = (a, b) => (a.w > b.w * 1.12 ? 1 : b.w > a.w * 1.12 ? -1 : 0);
// the album-like header: the first row with Play and Shuffle that is not the mini player at the bottom
const headerRow = (r) => rowsOf(r).find((row) => row.some((b) => b.kind === 'Play') && row.some((b) => b.kind === 'Shuffle') && row[0].y < r.H * 0.85);

/** web vs phone on one screen at one size */
export function compareSides(web, phone) {
  const f = [], add = (kind, text) => f.push({ kind, text });
  const kw = kinds(web), kp = kinds(phone);
  const onlyW = [...kw].filter((k) => !kp.has(k)), onlyP = [...kp].filter((k) => !kw.has(k));
  if (onlyW.length) add('missing', 'only on the web: ' + onlyW.join(', '));
  if (onlyP.length) add('missing', 'only on the phone: ' + onlyP.join(', '));
  for (const k of [...kw].filter((k) => kp.has(k))) {
    const a = forms(web, k), b = forms(phone, k);
    if (![...a].some((x) => b.has(x))) add('form', `${k}: ${[...a].join('/')} on the web, ${[...b].join('/')} on the phone`);
  }
  // the case of the words: phone tabs in capitals and web tabs in sentence case read as two apps
  // (the tabs as one flag: they are one bar)
  const cases = new Map();
  for (const b of web.buttons) {
    const c = caseOf(b.words); if (!c) continue;
    const p = phone.buttons.find((x) => x.kind === b.kind && caseOf(x.words)); if (!p || caseOf(p.words) === c) continue;
    const k = b.tab ? 'tabs' : b.kind, e = cases.get(k) ?? { w: [], p: [] }; e.w.push(b.words); e.p.push(p.words); cases.set(k, e);
  }
  for (const [k, e] of cases) add('case', `${k}: "${e.w.join(' / ')}" on the web, "${e.p.join(' / ')}" on the phone`);
  // rows: each phone row against the web row sharing most kinds with it
  const wr = rowsOf(web);
  for (const pr of rowsOf(phone)) {
    if (pr.length < 2) continue;
    const pk = pr.map((b) => b.kind);
    let best = null, n = 1; for (const r of wr) { const c = r.filter((b) => pk.includes(b.kind)).length; if (c > n) { best = r; n = c; } }
    if (!best) continue;
    const ws = best.filter((b) => pk.includes(b.kind)), ps = pr.filter((b) => ws.some((x) => x.kind === b.kind));
    const sw = ws.map((b) => b.kind).join(', '), sp = ps.map((b) => b.kind).join(', ');
    if (sw !== sp) add('order', `row order: ${fmtRow(best)} on the web, ${fmtRow(pr)} on the phone`);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ws.find((b) => b.kind === ps[i].kind), c = ws.find((b) => b.kind === ps[j].kind);
      if (a && c && bigger(a, c) * bigger(ps[i], ps[j]) < 0) add('size', `${ps[i].kind} / ${ps[j].kind}: ${bigger(a, c) > 0 ? ps[i].kind : ps[j].kind} is wider on the web, ${bigger(ps[i], ps[j]) > 0 ? ps[i].kind : ps[j].kind} on the phone`);
    }
    for (const p of ps) { const w = ws.find((b) => b.kind === p.kind); if (w?.role && p.role && w.role !== p.role) add('colour', `${p.kind}: ${w.role} on the web, ${p.role} on the phone`); }
  }
  if (!!web.title !== !!phone.title) add('title', web.title ? `top-bar title "${web.title}" on the web, none on the phone` : `top-bar title "${phone.title}" on the phone, none on the web`);
  return f;
}

/** one platform, one size, across its screens: the album-like headers and the kinds that must keep one form */
export function compareScreens(res) {
  const f = [], add = (screen, kind, text) => f.push({ screen, kind, text });
  // a screen that was not reached is not judged (what is read there is some other screen)
  res = Object.fromEntries(Object.entries(res ?? {}).filter(([, r]) => !r.error));
  const heads = {};
  for (const [scr, want] of Object.entries(HEADER_PAGES)) {
    const r = res[scr]; if (!r || r.error) continue;
    const row = headerRow(r);
    // (none on screen: cut off at this size, nothing to judge)
    if (!row) continue;
    heads[scr] = { row, r };
    const got = row.map((b) => b.kind);
    const miss = want.filter((k) => !got.includes(k)), extra = got.filter((k) => !want.includes(k));
    if (miss.length || extra.length) add(scr, 'header', `header row ${got.join(', ')}: ${[miss.length ? 'no ' + miss.join(', ') : '', extra.length ? 'extra ' + extra.join(', ') : ''].filter(Boolean).join('; ')}`);
    else if (got.join() !== want.join()) add(scr, 'header', `header row in the order ${got.join(', ')} (want ${want.join(', ')})`);
    const play = row.find((b) => b.kind === 'Play');
    if (play && row.some((b) => b !== play && b.w >= play.w * 0.98)) add(scr, 'size', `header: Play is not the widest (${row.map((b) => `${b.kind} ${b.w}`).join(', ')})`);
  }
  // each header against the album's (or the first one there is): the same forms, roles and inset (an inset row is a card)
  const refId = heads.album ? 'album' : Object.keys(heads)[0];
  if (refId) {
    const ref = heads[refId];
    for (const [scr, h] of Object.entries(heads)) {
      if (scr === refId) continue;
      for (const b of h.row) { const a = ref.row.find((x) => x.kind === b.kind); if (!a) continue;
        if (a.form !== b.form) add(scr, 'header', `header ${b.kind}: ${b.form} here, ${a.form} on the ${refId}`);
        if (a.role && b.role && a.role !== b.role) add(scr, 'colour', `header ${b.kind}: ${b.role} here, ${a.role} on the ${refId}`); }
      const inset = (x) => x.row[0].x, span = (x) => x.row.at(-1).x + x.row.at(-1).w - x.row[0].x;
      if (Math.abs(inset(h) - inset(ref)) > 12 || Math.abs(span(h) - span(ref)) > 24) add(scr, 'header', `header row drawn at ${inset(h)}–${inset(h) + span(h)} (a card?), the ${refId}'s at ${inset(ref)}–${inset(ref) + span(ref)}`);
    }
  }
  for (const k of SAME_FORM) {
    const by = { icon: new Set(), word: new Set() };
    for (const [scr, r] of Object.entries(res)) for (const b of r.buttons ?? []) if (b.kind === k) by[b.form].add(scr);
    if (by.icon.size && by.word.size) add('*', 'same-form', `${k} is an icon on ${[...by.icon].join(', ')} but has words on ${[...by.word].join(', ')}`);
  }
  return f;
}

/** everything: { web: {size: {screen: r}}, phone: {...} } -> flat flag list */
export function allFlags(web, phone, sizes, screens) {
  const out = [];
  for (const size of sizes) {
    const w = web?.[size.id] ?? {}, p = phone?.[size.id] ?? {};
    for (const scr of screens) {
      const a = w[scr.id], b = p[scr.id];
      if (!a || !b || a.error || b.error) continue;
      for (const f of compareSides(a, b)) out.push({ scope: 'web vs phone', size: size.id, screen: scr.id, ...f });
    }
    for (const [side, res] of [['web', w], ['phone', p]]) for (const f of compareScreens(res)) out.push({ scope: side, size: size.id, ...f });
  }
  return out;
}

// ---------- the page section ----------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const chip = (b) => `<span class="bt ${b.form} ${b.role ?? ''} ${b.size}" title="${esc(`${b.name} · ${b.form} · ${b.size} · ${b.role ?? '?'} · ${b.w}×${b.h}`)}">${esc(b.kind.replace('Tab: ', ''))}${b.form === 'word' && b.words ? ` <q>${esc(b.words.slice(0, 24))}</q>` : ''}</span>`;
const rowsHtml = (r) => {
  if (!r) return '<p class="mut">no data</p>';
  if (r.error) return `<p class="err">${esc(r.error)}</p>`;
  const rows = rowsOf(r).map((row) => `<div class="brow">${row.map(chip).join('')}</div>`);
  const tabs = r.buttons.filter((b) => b.tab); if (tabs.length) rows.push(`<div class="brow tabs">${tabs.map(chip).join('')}</div>`);
  return `<p class="mut">title: ${r.title ? esc(r.title) : '<i>none</i>'}</p>${rows.join('')}`;
};
export const SECTION_CSS = `.bt{display:inline-block;margin:2px 4px 2px 0;padding:1px 6px;border:1px solid var(--line);border-radius:10px;font-size:12px}
.bt.word{font-weight:600}.bt.icon{font-style:italic}.bt.accent{border-color:#e8774f;box-shadow:inset 3px 0 #e8774f}.bt.tint{box-shadow:inset 3px 0 #3d7a85}
.bt.large{font-size:14px}.bt.small{font-size:11px;opacity:.85}.bt q{color:var(--mut);font-weight:400}.brow{margin:2px 0}.brow.tabs{opacity:.8}
.bflags li{color:var(--bad)}.bk{display:inline-block;min-width:70px;color:var(--mut)}`;
/** buttons = { web: {at, sizes}, phone: {at, source, sizes}, flags } -> the "Buttons" section */
export function sectionHtml(buttons, SIZES) {
  if (!buttons) return '';
  const flags = buttons.flags ?? [];
  const sizeIds = [...new Set([...Object.keys(buttons.web?.sizes ?? {}), ...Object.keys(buttons.phone?.sizes ?? {})])];
  const sizes = SIZES.filter((s) => sizeIds.includes(s.id));
  // the same flag at several sizes is listed once, with its sizes
  const grouped = new Map();
  for (const f of flags) { const k = `${f.scope}|${f.screen}|${f.kind}|${f.text}`; if (!grouped.has(k)) grouped.set(k, { ...f, sizes: [] }); grouped.get(k).sizes.push(f.size); }
  const g = [...grouped.values()];
  const list = (fs) => `<ul class="bflags">${fs.map((f) => `<li><span class="bk">${esc(f.kind)}</span> ${esc(f.scope)}: ${esc(f.text)} <small>(${esc(f.sizes.join(', '))})</small></li>`).join('')}</ul>`;
  const screenIds = BUTTON_SCREENS.filter((s) => sizes.some((z) => buttons.web?.sizes?.[z.id]?.[s.id] || buttons.phone?.sizes?.[z.id]?.[s.id]));
  const per = screenIds.map((scr) => {
    const fs = g.filter((f) => f.screen === scr.id);
    return `<section class="bscr" id="b-${scr.id}"><h3>${esc(scr.name)} <small>${fs.length} flag${fs.length === 1 ? '' : 's'}</small></h3>${fs.length ? list(fs) : ''}
<table><thead><tr><th>Size</th><th>Web</th><th>Phone</th></tr></thead><tbody>${sizes.map((z) => `<tr><th>${esc(z.name)}</th><td>${rowsHtml(buttons.web?.sizes?.[z.id]?.[scr.id])}</td><td>${rowsHtml(buttons.phone?.sizes?.[z.id]?.[scr.id])}</td></tr>`).join('')}</tbody></table></section>`;
  }).join('\n');
  const across = g.filter((f) => f.screen === '*');
  return `<section id="buttons"><h2>Buttons <small>${g.length} flag${g.length === 1 ? '' : 's'} (${flags.length} counting each size)</small></h2>
<p class="mut">Web read ${esc(buttons.web?.at ?? 'never')} · phone read ${esc(buttons.phone?.at ?? 'never')}${buttons.phone?.source ? ` from ${esc(buttons.phone.source)}` : ''}. Each button by its kind:
<b>bold</b> = has words (the words in grey), <i>italic</i> = icon only; an orange edge = accent, a teal edge = tint; bigger/smaller type = wider/narrower than the row's middle.
Flags: a kind on one side only, icon on one and words on the other, the words' case, the order in a row, which of two is wider, the colour role, a top-bar title on one side only;
and on each platform: the album-like headers (Play widest, Shuffle, Share; + Edit on a playlist) and ${SAME_FORM.join(' / ')} keeping one form everywhere.</p>
${across.length ? `<h3>Across pages</h3>${list(across)}` : ''}
<nav>${screenIds.map((s) => `<a href="#b-${s.id}">${esc(s.name)}</a>`).join(' ')}</nav>
${per}</section>`;
}
