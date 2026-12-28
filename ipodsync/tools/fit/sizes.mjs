// The wrong-size checks of the fit check (4t2, 27 Dec): collect() runs in the page and writes down its boxes; sizeFaults() is plain sums on those boxes, so the phone's walk
// (loadtest/fit-android.mjs) and the unit tests (test/sizes.test.mjs) use the same ones. The kinds and their limits: LIMITS.
export const LIMITS = {
  gap: 4,             // uneven-gap    3 or more of a kind side by side or stacked: a gap this many px off the usual one of that row
  size: 2,            // unequal       of a kind in one row: this many px higher or lower than most (icon buttons and covers: wider too)
  spread: 1.25,       // spread-row    3 or more icon buttons whose gaps are more than this many buttons wide ...
  spreadPx: 56,       //               ... and this many px
  cover: 0.72,        // small-cover   on a page that fits the window, the main picture is less than this share of the side it could have ...
  band: 48,           //               ... while a band this high stands empty in its column
  margin: 8,          // uneven-margin the page's own margin left and right differ by more than this
};

/** Runs in the page: { groups, pics, words, leaves, area, fits, tokens }. */
export function collect({ np }) {
  const root = np ? (document.querySelector('.ls') || document.body) : (document.querySelector('main.content:not(.kept-page)') || document.body), vh = innerHeight, vw = document.documentElement.clientWidth;
  const C = 'button, a[href], input:not([type=hidden]), select, [role=button]', P = 'img, canvas, picture, video, [class*=cover], [class*=art]', styles = new Map(), css = (e) => { if (!styles.has(e)) styles.set(e, getComputedStyle(e)); return styles.get(e); };
  const faint = new Map(), dim = (e) => { if (!e || e === document) return false; if (!faint.has(e)) faint.set(e, parseFloat(css(e).opacity) < 0.05 || dim(e.parentElement)); return faint.get(e); };
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width >= 4 && r.height >= 4 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !css(e).clipPath.startsWith('inset(50%') && !dim(e); };
  const classes = (e) => (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter((c) => c && !/^(on|active|open|now|paused|playing)$/.test(c));
  const text = (e) => (e.getAttribute('aria-label') || e.getAttribute('title') || (e.innerText || '').trim().split('\n')[0] || '').trim().replace(/\s+/g, ' ').slice(0, 32);
  const sel = (e) => [e.tagName.toLowerCase(), ...classes(e).slice(0, 2)].join('.'), name = (e) => (sel(e) + (text(e) ? ` "${text(e)}"` : '')).replace(/\d{2,}/g, '#');
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const side = new Map(), sideways = (e) => { if (!e || e === document.body) return false; if (!side.has(e)) { const s = css(e); side.set(e, /(auto|scroll|hidden|clip)/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 || sideways(e.parentElement)); } return side.get(e); };
  const pinned = new Map(), fixed = (e) => { if (!e || e === root) return false; if (!pinned.has(e)) pinned.set(e, /fixed|sticky/.test(css(e).position) || fixed(e.parentElement)); return pinned.get(e); };
  const flat = (e) => [...e.children].flatMap((c) => (css(c).display === 'contents' ? flat(c) : [c]));
  // (a card that is only a wider place to press, with nothing painted, has no edge to see: what is in it counts)
  const seen = (e) => { const c = css(e); return !/^rgba\(.*, 0\)$|^transparent$/.test(c.backgroundColor) || c.backgroundImage !== 'none' || (parseFloat(c.borderTopWidth) > 0 && c.borderTopStyle !== 'none') || c.boxShadow !== 'none'; };
  const groups = [], pics = [], words = [], leaves = [];
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (e.closest('svg, .m-ghost, .kept-page') || !shown(e)) continue;
    const b = box(e); if (b.y > vh * 4) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()), ctrl = e.matches(C), pic = e.matches(P) && b.w > 24 && Math.abs(b.w / b.h - 1) < 0.25 && !ctrl;
    if (own || ctrl && (seen(e) || !e.children.length) || pic || e.matches('svg, canvas, input')) leaves.push({ ...b, ctrl, side: sideways(e.parentElement), fixed: fixed(e), n: name(e) });
    if (pic) pics.push({ n: name(e), ...b, side: sideways(e.parentElement) });
    if (own) words.push({ n: name(e), sel: sel(e), fs: parseFloat(css(e).fontSize), ...b, in: ctrl || !!e.closest(C) });
    if (e.children.length < 3 && !(e.children.length && css(e.children[0]).display === 'contents')) continue;
    const kids = flat(e).filter((k) => !k.matches('svg, svg *') && shown(k) && !/absolute|fixed/.test(css(k).position)); if (kids.length < 3) continue;
    const units = kids.map((k) => {
      const cs = k.matches(C) ? [k] : [...k.querySelectorAll(C)].filter(shown); if (!cs.length) return { other: true, ...box(k) };
      const m = cs.length === 1 ? cs[0] : k, t = (m.innerText || '').trim();
      return { n: name(m), holds: cs.length > 1, kind: [m.tagName.toLowerCase(), classes(m)[0] ?? '', k === m ? '' : classes(k)[0] ?? ''].join('.'), sel: sel(m), row: box(k), ...box(m), icon: !t && cs.length === 1 && !m.matches('input, select'), pic: !!m.querySelector('img, [class*=cover], [class*=art]') };
    });
    if (units.filter((u) => !u.other).length >= 3) groups.push({ n: name(e).replace(/ ".*/, ''), sel: sel(e), disp: css(e).display, gap: css(e).columnGap, wrap: css(e).flexWrap, side: sideways(e), ...b, units });
  }
  const v = css(document.documentElement), px = (n) => parseFloat(v.getPropertyValue(n)) || 0;
  return { vw, vh, np, fits: np || document.scrollingElement.scrollHeight <= vh + 1, area: box(root), groups, pics, words, leaves, tokens: { play: px('--t-play-w'), title: px('--k-type-title'), label: px('--k-type-label') } };
}

const mid = (a) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)], r0 = Math.round;
/** The size most of them have (within half a px); null when there is no such size: then none of them is the odd one. */
const usual = (a) => { const n = a.map((x) => a.filter((y) => Math.abs(y - x) <= 0.5).length), m = Math.max(...n); return m * 2 > a.length || (m > 1 && n.filter((k) => k === m).length === m) ? a[n.indexOf(m)] : null; };
/** The units of a group in the lines they stand in, left to right; something that is not a button ends a line's run. */
export function rowsOf(units) {
  const rows = []; let last = null;
  for (const u of units) {
    if (u.other) { last = null; continue; }
    const p = last?.at(-1); if (p && u.x >= p.x + p.w - 1 && Math.min(u.y + u.h, p.y + p.h) - Math.max(u.y, p.y) > Math.min(u.h, p.h) / 2) last.push(u); else rows.push(last = [u]);
  }
  return rows;
}
const gapsX = (row) => row.slice(1).map((u, i) => u.x - row[i].x - row[i].w), oneKind = (row) => row.every((u) => u.kind === row[0].kind);

/** The one main button of a row (Play on the car page): a class of its own and in no direction smaller, so on purpose. */
const mainOne = (u, row) => row.every((o) => o === u || o.sel !== u.sel && u.w > o.w - 1 && u.h > o.h - 1);

/** Boxes in, wrong sizes out: [{ kind, detail, fix? }]. fix: what --fix may try (fix.mjs); without one it is a choice of look, only reported. */
export function sizeFaults(b, L = LIMITS) {
  const out = [], say = (kind, detail, fix) => out.push({ kind, detail, fix });
  for (const g of b.groups) {
    const rows = rowsOf(g.units);
    for (const row of rows) {
      if (row.length < 3) continue; const gaps = gapsX(row);
      if (oneKind(row)) {
        const want = usual(gaps), i = want === null ? -1 : gaps.findIndex((x) => Math.abs(x - want) > L.gap);
        if (i >= 0) say('uneven-gap', `${g.n}: ${row[i].n} | ${row[i + 1].n} are ${r0(gaps[i])}px apart, the others in the row ${r0(want)}px`, { what: 'gap', group: g.sel, unit: row[0].sel, want });
        for (const d of row.every((u) => u.icon || u.pic) ? ['h', 'w'] : ['h']) {
          const w = usual(row.map((u) => u[d])), odd = w === null ? null : row.find((u) => Math.abs(u[d] - w) > L.size && !mainOne(u, row));
          if (odd) say('unequal', `${g.n}: ${odd.n} is ${r0(odd[d])}px ${d === 'h' ? 'high' : 'wide'}, the others in the row ${r0(w)}px`, { what: d === 'h' ? 'height' : 'width', group: g.sel, unit: odd.sel, want: w, own: !row.some((u) => u !== odd && u.sel === odd.sel) });
        }
      }
      const g0 = mid(gaps), w0 = mid(row.map((u) => u.w)); if (!g.side && row.every((u) => u.icon) && g0 > L.spreadPx && g0 > L.spread * w0) say('spread-row', `${g.n}: ${row.length} buttons ${r0(w0)}px wide stand ${r0(g0)}px apart over ${r0(row.at(-1).x + row.at(-1).w - row[0].x)}px, expected together (gaps up to ${r0(Math.max(L.spreadPx, L.spread * w0))}px)`);
    }
    // one under the other: the rows they stand in, whose words may be longer (Manage and Add on the account page)
    const col = g.units.filter((u) => !u.other); if (rows.length >= 3 && rows.every((r) => r.length === 1) && col.length === g.units.length && oneKind(col)) {
      const at = (u) => u.row ?? u, gaps = col.slice(1).map((u, i) => at(u).y - at(col[i]).y - at(col[i]).h), want = gaps.some((x) => x < 0) ? null : usual(gaps), i = want === null ? -1 : gaps.findIndex((x) => Math.abs(x - want) > L.gap);   // under 0: laid over each other on purpose
      if (i >= 0) say('uneven-gap', `${g.n}: ${col[i].n} | ${col[i + 1].n} are ${r0(gaps[i])}px apart, the others in the column ${r0(want)}px`, { what: 'gap', group: g.sel, unit: col[0].sel, want });
    }
  }
  const main = b.np && b.fits ? mainPicture(b) : null;   // elsewhere a cover's size follows its grid, not the empty room
  if (main) {
    if (main.band >= L.band && main.w < L.cover * main.could) say('small-cover', `${main.n} is ${r0(main.w)}px while ${r0(main.band)}px stand empty ${main.where} it, expected about ${r0(main.could)}px`);
  }
  const m = margins(b); if (m && Math.abs(m.left - m.right) > L.margin) say('uneven-margin', `the page's margin is ${r0(m.left)}px left (${m.l}) and ${r0(m.right)}px right (${m.r})`);
  return out;
}
/** The page's main picture: the biggest square one inside the window, and the side it could have with the empty bands of its column. */
export function mainPicture(b) {
  const inside = b.pics.filter((p) => !p.side && p.y > -1 && p.y + p.h < b.vh + 1 && p.x > -1 && p.x + p.w < b.vw + 1), p = inside.sort((x, y) => y.w * y.h - x.w * x.h)[0]; if (!p) return null;
  const ls = b.leaves.filter((l) => l.x < p.x + p.w && l.x + l.w > p.x && l.y < b.vh && l.y + l.h > 0 && l.h < b.vh * 0.9).map((l) => [Math.max(0, l.y), Math.min(b.vh, l.y + l.h)]).sort((x, y) => x[0] - y[0]);
  let at = 0, band = 0, room = 0, where = 'under'; for (const [t, e] of [...ls, [b.vh, b.vh]]) { const d = t - at; if (d >= LIMITS.band) { room += d - 24; if (d > band) { band = d; where = t <= p.y + 1 ? 'over' : 'under'; } } at = Math.max(at, e); }
  const left = Math.max(0, ...b.leaves.filter((l) => l.x + l.w <= p.x + 1 && l.y < p.y + p.h && l.y + l.h > p.y).map((l) => l.x + l.w)), right = Math.min(b.vw, ...b.leaves.filter((l) => l.x >= p.x + p.w - 1 && l.y < p.y + p.h && l.y + l.h > p.y).map((l) => l.x));
  return { ...p, band, where, could: Math.min(p.h + room, Math.max(p.w, right - left - 32)) };
}
/** What stands furthest left and right on the page (not what scrolls sideways or stays put), when it is a page that uses its width. */
export function margins(b) {
  const ls = b.leaves.filter((l) => !l.side && !l.fixed && l.x > b.area.x - 1 && l.x + l.w < b.area.x + b.area.w + 1); if (ls.length < 4) return null;
  const l = ls.reduce((p, q) => (q.x < p.x ? q : p)), r = ls.reduce((p, q) => (q.x + q.w > p.x + p.w ? q : p)); if (r.x + r.w - l.x < 0.8 * b.area.w) return null;
  return { left: l.x - b.area.x, right: b.area.x + b.area.w - r.x - r.w, l: l.n, r: r.n };
}
