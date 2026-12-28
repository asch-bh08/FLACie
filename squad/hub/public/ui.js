// Small helpers every page part uses. Outside text always goes in as text, never as HTML.
export const $ = (s, el = document) => el.querySelector(s);
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
const NS = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
export const icon = (n) => svg('svg', { 'aria-hidden': 'true', class: 'ic' }, svg('use', { href: `#i-${n}` }));
export const text = (e, t) => { if (e.textContent !== t) e.textContent = t; };
export const iconBtn = (n, label, onclick, cls = '') => el('button', { type: 'button', className: `icon ${cls}`, 'aria-label': label, title: label, onclick }, icon(n));
export const btn = (n, label, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, onclick }, n && icon(n), label);
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'cubic-bezier(.16,1,.3,1)';
export const clock = (t) => { const d = new Date(t), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString('en-GB', { ...(today ? {} : { weekday: 'short' }), hour: '2-digit', minute: '2-digit' }); };
export const day = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short' });
export const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 2880 ? '1 day ago' : `${Math.floor(m / 1440)} days ago`; };
export const left = (t) => { const m = Math.ceil((Date.parse(t) - Date.now()) / 60000); return m <= 0 ? 'any minute' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`; };

// An account whose week is used up starts again when the week does: `resetsAt` is only when its runner looks again (4t0).
export const weekOut = (a) => (a.state === 'limit' && a.usage?.weekly === 100 && Date.parse(a.usage.weekResetsAt ?? '') > Date.now() ? a.usage.weekResetsAt : null);
export const dayTime = (t) => { const d = new Date(t), f = (o) => d.toLocaleString('en-GB', o); return `${f({ weekday: 'long' })} ${f({ day: 'numeric', month: 'long' })} at ${f({ hour: '2-digit', minute: '2-digit' })}`; };
export const atLimit = (a) => { const w = weekOut(a); return w ? `Its week is used up and starts again ${dayTime(w)}` : a.usage?.resetsAt ? `At its limit, back in ${left(a.usage.resetsAt)}` : 'At its limit'; };
// An account's next reset in words. A time that has passed says nothing (the numbers are old), unless it is what the account waits for.
export const resets = (state, at) => (!at || (state !== 'limit' && Date.parse(at) <= Date.now()) ? '' : state === 'limit' ? `Back in ${left(at)}` : `The 5 hours start again in ${left(at)}`);

// FLACie's title: serif, the last word in italics.
export function title(e, t) {
  if (e.dataset.t === t) return;
  e.dataset.t = t;
  const at = t.lastIndexOf(' ');
  e.replaceChildren(at < 0 ? '' : t.slice(0, at + 1), el('i', {}, t.slice(at + 1)));
}

// A ring made of two turning halves, so only transforms move.
export function ring(cls = '') {
  const half = (side) => { const s = el('span', { className: `half ${side}` }, el('i')); return s; };
  const r = half('r'), l = half('l'), mid = el('div', { className: 'mid' }), root = el('div', { className: `ring ${cls}` }, r, l, mid);
  return { root, mid, set(p) {
    const v = Math.max(0, Math.min(1, p || 0));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      r.firstChild.style.transform = `rotate(${Math.min(v, 0.5) * 360 - 180}deg)`;
      l.firstChild.style.transform = `rotate(${Math.max(v - 0.5, 0) * 360 - 180}deg)`;
    }));
  } };
}

// No screenshot yet: a cover drawn from the account's name, in its own colours.
export function cover(id) {
  let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 2 ** 32; };
  const cx = 250 + rnd() * 110, cy = 40 + rnd() * 90, s = svg('svg', { viewBox: '0 0 400 260', preserveAspectRatio: 'xMidYMid slice', class: 'gen', 'aria-hidden': 'true' });
  for (let i = 13; i > 0; i--) s.append(svg('circle', { cx, cy, r: 18 + i * 21, fill: 'none', stroke: 'currentColor', 'stroke-width': 1 + rnd() * 6, opacity: (0.06 + rnd() * 0.3).toFixed(2) }));
  s.append(svg('circle', { cx, cy, r: 17, fill: 'currentColor', opacity: 0.9 }), svg('circle', { cx, cy, r: 4, fill: '#101416' }));
  let x = 22; while (x < 200) { const n = 10 + rnd() * 54; s.append(svg('rect', { x, y: 88 - n / 2, width: 5, height: n, rx: 2.5, fill: 'currentColor', opacity: 0.55 })); x += 13; }
  return s;
}

/** May the page load itself anew now (4o3)? Never while words or a picture not sent yet are in it, something is open, recording or playing, or it was just touched; at once when nobody looks at it. */
export const mayReload = ({ typed, pictures, busy, hidden, quiet }) => !typed && !pictures && !busy && (hidden || quiet >= 15_000);
