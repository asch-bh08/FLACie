// The second set of wrong-size checks (4t2): touch targets, covers, text sizes, text cut or overlapping, gaps between equal siblings, and the hard states a page
// has to stand (long names, huge numbers, bigger text, the other look). Only true faults, never taste. collectMore() runs in the page; moreFaults() and roleFaults()
// are plain sums on what it wrote down. test/judge.test.mjs shows each on a made-up wrong page and on a right one.
export const MORE = {
  tap: 44,          // small-target  a button or link a finger cannot surely hit: under this many px each way on a touch size, with another one inside those px (unseen edges that take the tap count)
  cover: 2,         // cover-size    covers in one row or grid: this many px off the usual one;  cover-shape: width and height differ by more
  row: 240,         // cover-blurry  /art without s=full is a picture this many px wide (MediaEndpoints) ...
  stretch: 1.4,     //               ... shown wider than this times its own width
  text: 0.5,        // text-token, text-role: px two text sizes may differ by
  gap: 4,           // uneven-rows   as uneven-gap
};
const TOKENS = ['display', 'title', 'section', 'item', 'body', 'meta', 'label', 'lyrics'];

/** Runs in the page. */
export function collectMore({ np, touch, tokens }) {
  const root = np ? (document.querySelector('.ls') || document.body) : (document.querySelector('main.content:not(.kept-page)') || document.body), vw = document.documentElement.clientWidth, vh = innerHeight;
  const styles = new Map(), css = (e) => { if (!styles.has(e)) styles.set(e, getComputedStyle(e)); return styles.get(e); };
  const faint = new Map(), dim = (e) => { if (!e || e === document) return false; if (!faint.has(e)) faint.set(e, parseFloat(css(e).opacity) < 0.05 || dim(e.parentElement)); return faint.get(e); };
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width >= 4 && r.height >= 4 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !css(e).clipPath.startsWith('inset(50%') && !dim(e); };
  const skip = (e) => !!e.closest('svg, .m-ghost, .kept-page, .toast');
  const classes = (e) => (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter((c) => c && !/^(on|active|open|now|paused|playing|lit|current|sel|selected)$/.test(c));
  const sel = (e) => [e.tagName.toLowerCase(), ...classes(e).slice(0, 2)].join('.');
  const text = (e) => (e.getAttribute('aria-label') || e.getAttribute('title') || (e.innerText || '').trim().split('\n')[0] || e.closest('a[href], button')?.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 32);
  const name = (e) => (sel(e) + (text(e) ? ` "${text(e)}"` : '')).replace(/\d{2,}/g, '#');
  const seen = (e) => !skip(e) && shown(e) && e.getBoundingClientRect().top < vh * 4;
  const all = [...root.querySelectorAll('*')].filter(seen);
  const up = new Map(), floats = (e) => { if (!e || e === root || e === document.body) return false; if (!up.has(e)) up.set(e, /absolute|fixed|sticky/.test(css(e).position) || floats(e.parentElement)); return up.get(e); };

  // ---- what a finger presses ----
  const targets = [];
  const PRESS = 'button, a[href], input:not([type=hidden]):not([type=range]), select, [role=button]', press = touch ? [...(np ? root : document.body).querySelectorAll(PRESS)].filter(seen) : [];
  if (touch) for (const e of (np ? all : [...document.body.querySelectorAll('*')].filter(seen))) {   // (the player bar and the tabs stand outside the page)
    if (!e.matches(PRESS) || e.matches('.bar-progress')) continue;
    if (e.tagName === 'A' && css(e).display === 'inline') continue;   // a link inside running text
    const r = (e.tagName === 'INPUT' && e.closest('label') || e).getBoundingClientRect(); let w = r.width, h = r.height;
    for (const p of ['::before', '::after']) { const s = getComputedStyle(e, p); if (s.content !== 'none' && s.position === 'absolute' && s.pointerEvents !== 'none') { w = Math.max(w, parseFloat(s.width) || 0); h = Math.max(h, parseFloat(s.height) || 0); } }
    if (w >= 43.5 && h >= 43.5) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if ([[-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5]].every(([a, b]) => e.contains(document.elementFromPoint(x + a, y + b)))) continue;
    // smaller is only wrong where the finger may meet something else: another button in the 44 px round its middle (the same rule as the phone app's check; a letter of an A-Z rail
    // is slid along, not hit)
    const near = { l: Math.min(r.left, x - 22), t: Math.min(r.top, y - 22), r: Math.max(r.right, x + 22), b: Math.max(r.bottom, y + 22) };
    const crowd = press.some((o) => { if (o === e || o.contains(e) || e.contains(o)) return false; const q = o.getBoundingClientRect(); return Math.min(near.r, q.right) - Math.max(near.l, q.left) > 2 && Math.min(near.b, q.bottom) - Math.max(near.t, q.top) > 2; });
    if (!crowd || text(e).length <= 2 && [...e.parentElement.children].filter((c) => c.tagName === e.tagName && text(c).length <= 2).length >= 10) continue;
    targets.push({ n: name(e), w, h });
  }

  // ---- covers: which stand in one row or grid ----
  const COVER = '.cover, img[src*="/art/"]', found = all.filter((e) => e.matches(COVER) && !e.parentElement.closest('.cover') && !e.closest('[aria-hidden=true]') && !/absolute|fixed/.test(css(e).position));   // (a picture laid behind the page is a backdrop: any shape, soft on purpose)
  const lists = new Map(), covers = found.map((e) => {
    let cell = e, list = null;
    for (let p = e.parentElement; p && p !== root.parentElement; cell = p, p = p.parentElement) {
      if ([...p.children].filter((c) => c !== cell && found.some((f) => c === f || c.contains(f))).length) { list = p; break; }
    }
    if (list && !lists.has(list)) lists.set(list, lists.size);
    const img = e.matches('img') ? e : [...e.querySelectorAll('img')].filter((i) => !i.matches('.cover-under, .cover-logo')).at(-1), r = e.getBoundingClientRect(), src = img?.getAttribute('src') ?? '';
    return { n: name(e), list: list ? lists.get(list) : -1, sig: `${sel(cell)}>${sel(e)}`, w: r.width, h: r.height, art: src.includes('/art/'), full: src.includes('s=full') || src.includes('fmt=svg'), natural: src.includes('/art/') || /\.svg|^data:image\/svg/.test(src) ? 0 : img?.naturalWidth ?? 0 };
  });

  // ---- words: their size, where they are drawn, and whether something cuts them ----
  const words = [], clipped = [];
  for (const e of all) {
    const nodes = [...e.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()); if (!nodes.length || e.matches('option')) continue;
    const rects = nodes.flatMap((n) => { const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()]; }).filter((r) => r.width > 2 && r.height > 2); if (!rects.length) continue;
    const s = css(e), role = e.matches('h1, h2, h3') || classes(e).some((c) => /(^|-)(title|sub|meta|kicker)$/.test(c)) ? sel(e) : '';
    // where it is seen: each line no higher than its line height (a tight heading's letters have more room in the sum than on the screen), and only what no box hides
    const lh = parseFloat(s.lineHeight), seenAt = rects.map((r) => { const t = lh > 0 && r.height > lh ? (r.height - lh) / 2 : 0; return [r.left, r.top + t, r.right, r.bottom - t]; });
    for (let p = e; p && p !== document.body; p = p.parentElement) { const c = css(p); if (c.display === 'inline' || c.overflowX === 'visible' && c.overflowY === 'visible') continue; const b = p.getBoundingClientRect(); for (const q of seenAt) { q[0] = Math.max(q[0], b.left); q[1] = Math.max(q[1], b.top); q[2] = Math.min(q[2], b.right); q[3] = Math.min(q[3], b.bottom); } }
    words.push({ n: name(e), el: e, role, head: e.matches('h1, h2') && !np, fs: parseFloat(s.fontSize), free: !floats(e), rects: seenAt });
    // cut: a box round the words hides what reaches past it (not one that scrolls, rolls or ends in an ellipsis: cut-off says that one)
    let x = true, y = true;
    for (let p = e; p && p !== document.body && (x || y); p = p.parentElement) {
      const c = css(p); if (c.animationName !== 'none' || /marquee|roll/.test(String(p.className))) break;
      if (/(auto|scroll)/.test(c.overflowX)) x = false; if (/(auto|scroll)/.test(c.overflowY)) y = false;
      if (c.textOverflow === 'ellipsis') x = false;
      const hx = x && /hidden|clip/.test(c.overflowX), hy = y && /hidden|clip/.test(c.overflowY); if (!hx && !hy || c.display === 'inline') continue;
      const b = p.getBoundingClientRect(); if (b.width < 8 || b.height < 8) break;
      // (words wholly outside the box are a carousel's next page or a line kept out of sight on purpose: only what shows in part counts)
      const cut = rects.some((r) => r.right > b.left + 2 && r.left < b.right - 2 && r.bottom > b.top + 2 && r.top < b.bottom - 2)
        && rects.some((r) => hx && (r.right > b.right + 2 || r.left < b.left - 2) || hy && (r.bottom > b.bottom + Math.max(3, r.height * .25) || r.top < b.top - Math.max(3, r.height * .25)));
      if (cut) { clipped.push({ n: name(e), by: sel(p) }); break; }
    }
  }
  // two lines of words drawn over one another (not the ones laid over the page on purpose)
  const overlaps = [], free = words.filter((w) => w.free).slice(0, 600);
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
    const a = free[i], b = free[j]; if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    let at = null;
    for (const p of a.rects) { for (const q of b.rects) { const w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]), h = Math.min(p[3], q[3]) - Math.max(p[1], q[1]); if (w > 3 && h > Math.max(4, .3 * Math.min(p[3] - p[1], q[3] - q[1]))) { at = [Math.max(p[0], q[0]) + w / 2, Math.max(p[1], q[1]) + h / 2]; break; } } if (at) break; }
    if (!at) continue;
    const top = document.elementFromPoint(at[0], at[1]); if (top && !a.el.contains(top) && !b.el.contains(top) && !top.contains(a.el) && !top.contains(b.el)) continue;   // both are under something else
    overlaps.push({ a: a.n, b: b.n });
  }

  // ---- equal siblings: four or more of one class in one box ----
  const runs = [];
  for (const p of all) {
    if (p.children.length < 4) continue;
    const by = new Map(); for (const c of p.children) { if (!classes(c).length || /absolute|fixed|sticky/.test(css(c).position) || !shown(c)) continue; const k = sel(c); by.set(k, [...(by.get(k) ?? []), c]); }
    for (const [k, list] of by) if (list.length >= 4 && list.length === p.children.length) runs.push({ n: sel(p), of: k, ctrl: list.some((c) => c.matches('button, a[href], input') || c.querySelector('button, a[href], input')), boxes: list.map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }) });
  }
  const v = css(document.documentElement);
  return { vw, targets, covers, words: words.map(({ el, rects, free: f, ...w }) => w), clipped, overlaps, runs, tokens: Object.fromEntries(tokens.map((t) => [t, parseFloat(v.getPropertyValue(`--k-type-${t}`)) || 0])) };
}

const r0 = Math.round;
/** The value most of them have; null when none has a majority. */
const usual = (a, near = 0.5) => { let best = null, n = 0; for (const x of a) { const k = a.filter((y) => Math.abs(y - x) <= near).length; if (k > n) { n = k; best = x; } } return n * 2 > a.length ? best : null; };

export function moreFaults(d, L = MORE) {
  const out = [], say = (kind, detail) => out.push({ kind, detail });
  for (const t of d.targets) if (t.w >= 35.5 && t.h >= 35.5 || d.vw >= 600) say('small-target', `${t.n} is ${r0(t.w)}x${r0(t.h)}, a finger needs ${L.tap}`);   // (under 36 at phone widths: small-tap says it)

  const groups = new Map(); for (const c of d.covers) if (c.list >= 0) { const k = `${c.list}|${c.sig}`; groups.set(k, [...(groups.get(k) ?? []), c]); }
  for (const g of groups.values()) {
    const w = usual(g.map((c) => c.w), L.cover), h = usual(g.map((c) => c.h), L.cover); if (w === null || h === null) continue;
    const odd = g.find((c) => Math.abs(c.w - w) > L.cover || Math.abs(c.h - h) > L.cover);
    if (odd) say('cover-size', `${odd.n} is ${r0(odd.w)}x${r0(odd.h)}, the others beside it ${r0(w)}x${r0(h)}`);
  }
  for (const c of d.covers) {
    if (Math.abs(c.w - c.h) > L.cover) say('cover-shape', `${c.n} is ${r0(c.w)}x${r0(c.h)}, not square`);
    const from = c.art ? (c.full ? 0 : L.row) : c.natural > 1 ? c.natural : 0;
    if (from && c.w > from * L.stretch) say('cover-blurry', `${c.n} is ${r0(c.w)}px wide, drawn from a picture of ${from}px`);
  }

  const tokens = Object.values(d.tokens).filter(Boolean);
  if (tokens.length) for (const w of d.words) if (w.head && !tokens.some((t) => Math.abs(t - w.fs) <= L.text)) say('text-token', `${w.n} is ${r0(w.fs)}px, none of the app's text sizes`);
  for (const c of d.clipped) say('text-clipped', `${c.n} is cut by ${c.by}`);
  for (const o of d.overlaps) say('text-overlap', `${o.a} / ${o.b}`);

  for (const run of d.runs) {
    const rows = []; for (const b of run.boxes) { const row = rows.find((r) => Math.abs(r.y - b[1]) < Math.max(4, b[3] / 2)); if (row) { row.boxes.push(b); row.end = Math.max(row.end, b[1] + b[3]); } else rows.push({ y: b[1], end: b[1] + b[3], boxes: [b] }); }
    const off = (gaps) => { const want = gaps.length >= 3 && !gaps.some((x) => x < 0) ? usual(gaps, L.gap) : null, i = want === null ? -1 : gaps.findIndex((x) => Math.abs(x - want) > L.gap); return i < 0 ? null : [gaps[i], want]; };
    // (a row of buttons and a column of them: sizes.mjs; here only what it does not see, the rows of a grid and things that are no buttons)
    if (!run.ctrl) for (const row of rows) { const s = [...row.boxes].sort((a, b) => a[0] - b[0]), bad = off(s.slice(1).map((b, i) => b[0] - s[i][0] - s[i][2])); if (bad) { say('uneven-rows', `${run.n}: two ${run.of} are ${r0(bad[0])}px apart, the others ${r0(bad[1])}px`); break; } }
    const grid = rows.some((r) => r.boxes.length > 1);
    if (grid || !run.ctrl) { const bad = off(rows.slice(1).map((r, i) => r.y - rows[i].end)); if (bad) say('uneven-rows', `${run.n}: two rows of ${run.of} are ${r0(bad[0])}px apart, the others ${r0(bad[1])}px`); }
  }
  return out;
}

/** The same role (h2, .card-title ...) at one screen size is one text size on every page. seen: [{ page, state, size, w, h, role, fs, n }] -> faults with those places. */
export function roleFaults(seen, L = MORE) {
  const by = new Map(), out = [];
  for (const s of seen) { const k = `${s.size}|${s.role}`; by.set(k, [...(by.get(k) ?? []), s]); }
  for (const list of by.values()) {
    const pages = new Map(); for (const s of list) pages.set(`${s.page}|${r0(s.fs * 2)}`, s);   // one say per page, so a page with many rows does not outvote the others
    const one = [...pages.values()], want = usual(one.map((s) => s.fs), L.text); if (want === null) continue;
    for (const s of one) if (Math.abs(s.fs - want) > L.text) out.push({ ...s, kind: 'text-role', detail: `${s.role} is ${r0(s.fs)}px here, ${r0(want)}px elsewhere` });
  }
  return out;
}
export const tokenNames = TOKENS;

// ---- the hard states ----
/** What a state is judged by: what breaks when a page is filled or grown; what may rightly change with it is left out (sizes; a 40-letter word on two lines). */
export const STATE_KINDS = new Set(['sideways', 'pokes-out', 'cut-off', 'bar-overlap', 'text-clipped', 'text-overlap', 'cover-shape']);

/** Runs in the page: puts it into a hard state and remembers how to get back. 'long': very long names and huge numbers. 'big': all text 1.3 times. 'look': light and compact. */
export function harden({ state, np }) {
  const root = np ? (document.querySelector('.ls') || document.body) : (document.querySelector('main.content:not(.kept-page)') || document.body), undo = [];
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim());
  if (state === 'look') {
    const r = document.documentElement, theme = r.dataset.theme, compact = r.classList.contains('pref-compact'); r.dataset.theme = 'light'; r.classList.add('pref-compact');
    undo.push(() => { r.dataset.theme = theme; r.classList.toggle('pref-compact', compact); });
  } else if (state === 'big') {
    const all = [...root.querySelectorAll('*')].filter((e) => !e.closest('svg') && (own(e).length || e.matches('input, select, textarea'))).map((e) => [e, parseFloat(getComputedStyle(e).fontSize), e.style.getPropertyValue('font-size'), e.style.getPropertyPriority('font-size')]);
    for (const [e, size, was, how] of all) { e.style.setProperty('font-size', `${size * 1.3}px`, 'important'); undo.push(() => e.style.setProperty('font-size', was, how)); }
  } else {
    const LONG = ['The Exceedingly Long Name of a Remastered Anniversary Edition with Every Bonus Track', 'Donaudampfschifffahrtsgesellschaftskapitaen']; let i = 0;
    for (const e of root.querySelectorAll('h1, h2, h3, [class*=title], [class*=name], [class*=artist], [class*=album], [class*=sub], [class*=meta]')) if (!e.matches('button, dt, a.btn')) for (const n of own(e)) {   // (a button's or a line's own label is no name from the library: Rename grew to a song's name, 28 Dec)
      const was = n.nodeValue, num = /^\s*\d{1,6}(\s+\p{L}+)?\s*$/u.exec(was);
      if (!num && was.trim().length < 3) continue;
      n.nodeValue = num ? `1234567${num[1] ?? ''}` : LONG[i++ % 2]; undo.push(() => { n.nodeValue = was; });
    }
  }
  window.__fitUndo = undo;
}
export function soften() { for (const u of window.__fitUndo ?? []) u(); delete window.__fitUndo; }
