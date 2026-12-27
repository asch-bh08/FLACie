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
  const root = np ? (document.querySelector('.ls') || document.body) : (document.querySelector('main.content') || document.body), vh = innerHeight, vw = document.documentElement.clientWidth;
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
  const groups = [], pics = [], words = [], leaves = [];
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (e.closest('svg, .m-ghost, .kept-page') || !shown(e)) continue;
    const b = box(e); if (b.y > vh * 4) continue;
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()), ctrl = e.matches(C), pic = e.matches(P) && b.w > 24 && Math.abs(b.w / b.h - 1) < 0.25 && !ctrl;
    if (own || ctrl || pic || e.matches('svg, canvas, input')) leaves.push({ ...b, ctrl, side: sideways(e.parentElement), fixed: fixed(e), n: name(e) });
    if (pic) pics.push({ n: name(e), ...b, side: sideways(e.parentElement) });
    if (own) words.push({ n: name(e), sel: sel(e), fs: parseFloat(css(e).fontSize), ...b, in: ctrl || !!e.closest(C) });
    if (e.children.length < 3 && !(e.children.length && css(e.children[0]).display === 'contents')) continue;
    const kids = flat(e).filter((k) => !k.matches('svg, svg *') && shown(k) && !/absolute|fixed/.test(css(k).position)); if (kids.length < 3) continue;
    const units = kids.map((k) => {
      const cs = k.matches(C) ? [k] : [...k.querySelectorAll(C)].filter(shown); if (!cs.length) return { other: true, ...box(k) };
      const m = cs.length === 1 ? cs[0] : k, t = (m.innerText || '').trim();
      return { n: name(m), kind: [m.tagName.toLowerCase(), classes(m)[0] ?? '', k === m ? '' : classes(k)[0] ?? ''].join('.'), sel: sel(m), ...box(m), icon: !t && cs.length === 1 && !m.matches('input, select'), pic: !!m.querySelector('img, [class*=cover], [class*=art]') };
    });
    if (units.filter((u) => !u.other).length >= 3) groups.push({ n: name(e).replace(/ ".*/, ''), sel: sel(e), disp: css(e).display, gap: css(e).columnGap, wrap: css(e).flexWrap, side: sideways(e), ...b, units });
  }
  const v = css(document.documentElement), px = (n) => parseFloat(v.getPropertyValue(n)) || 0;
  return { vw, vh, np, fits: np || document.scrollingElement.scrollHeight <= vh + 1, area: box(root), groups, pics, words, leaves, tokens: { play: px('--t-play-w'), title: px('--k-type-title'), label: px('--k-type-label') } };
}
