// "While you were away": first on Home. What was finished, by whom, where it is, and how it looked before and after.
import { $, EASE, ago, btn, calm, clock, el, icon, iconBtn, text, title } from './ui.js';
import { short } from './links.js';

const src = (id) => `/hub/api/change/${id}`, plain = (n) => { const t = n.replace(/-+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const hours = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim()), many = (n, a, b) => `${n} ${n === 1 ? a : b}`;

// Before and after on top of each other, with a line you drag. The big one can also show them next to each other.
const at = new Map(); // where each line was left, so a redraw does not move it
export function compare(p, big) {
  const img = (id, alt) => el('img', { src: src(id), alt, loading: big ? 'eager' : 'lazy', decoding: 'async', draggable: false });
  if (!p.before || !p.after) { const b = el(big ? 'div' : 'button', { className: `cmp one ${p.kind}`, ...(!big && { type: 'button', 'aria-label': `See ${plain(p.name)} in full size`, onclick: (e) => full(p, e.currentTarget) }) }, img(p.after ?? p.before, `${plain(p.name)}, ${p.after ? 'after' : 'before'}`), el('span', { className: 'lab r' }, p.after ? 'Now' : 'Before')); return b; }
  const root = el('div', { className: `cmp ${p.kind}` }, img(p.before, `${plain(p.name)}, before`), el('div', { className: 'aft' }, img(p.after, `${plain(p.name)}, after`)), el('i', { className: 'cut' }), el('span', { className: 'lab l' }, 'Before'), el('span', { className: 'lab r' }, 'After'));
  const s = el('input', { type: 'range', min: 0, max: 100, value: 50, step: 0.5, 'aria-label': 'Slide between before and after' }), set = () => { root.style.setProperty('--x', `${s.value}%`); root.classList.toggle('new', s.value < 12); root.classList.toggle('was', s.value > 88); at.set(p.after, s.value); }; if (at.has(p.after)) s.value = at.get(p.after); s.addEventListener('input', set); set(); root.append(s);
  if (!big) root.append(iconBtn('expand', 'See it in full size', (e) => full(p, e.currentTarget.parentElement)));
  return root;
}
function full(p, from) {
  const d = $('#cmpbig'), box = el('div', { className: 'cbig' }), two = p.before && p.after; let side = innerWidth > innerHeight && p.kind === 'phone';
  const draw = () => box.replaceChildren(...(two && side ? [el('div', { className: 'pair' }, ...['before', 'after'].map((k) => el('figure', {}, el('img', { src: src(p[k]), alt: `${plain(p.name)}, ${k}` }), el('figcaption', {}, k === 'before' ? 'Before' : 'After'))))] : [compare(p, true)]));
  const b = btn(null, '', () => { side = !side; text(b, side ? 'Slide' : 'Side by side'); draw(); }); text(b, side ? 'Slide' : 'Side by side'); draw();
  d.replaceChildren(el('div', { className: 'mtop' }, iconBtn('close', 'Close', () => d.close()), el('b', {}, `${plain(p.name)}, ${p.kind === 'phone' ? 'phone' : 'web'}`), two && b), box); d.showModal();
  if (from && !calm()) { const a = from.getBoundingClientRect(); d.animate([{ opacity: 0, transform: `translate(${a.left}px,${a.top}px) scale(${Math.max(0.1, a.width / innerWidth)})` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE }); }
}

export function report({ api, toast, name, colour, picksLeft, goList, drawn }) {
  const root = $('#away'); let n = null, back = 0, on = false, open = new Set(), busy = false, key = '', shows = false, used = 0, wait = null;
  for (const e of ['pointerdown', 'input', 'wheel', 'touchmove']) root.addEventListener(e, () => { used = Date.now(); }, { passive: true }); // you are looking at it: it waits with new things
  async function load() {
    clearTimeout(wait); if (!on || busy) return; if (key && Date.now() - used < 60_000) { wait = setTimeout(load, 20_000); return; } busy = true; const r = await api(`report${back ? `?back=${back}` : ''}`); busy = false;
    if (r.error) { if (back) { back = 0; return load(); } root.hidden = true; return; } draw(r);
  }
  const line = (x) => el('li', {}, x.by && el('b', {}, `${name(x.by)} `), x.text, el('time', { dateTime: new Date(x.at).toISOString() }, clock(x.at)));
  function item(x) {
    const li = el('li', {}, el('span', { className: 'tk' }, el('i'), el('i')), el('div', {}, el('b', {}, short(x.name, 140)), el('p', { className: 'soft' }, x.where && el('span', {}, x.where), el('time', { dateTime: new Date(x.at).toISOString() }, clock(x.at)))));
    if (x.pics.some((p) => p.after)) li.lastChild.append(btn('eye', 'Before and after', () => { location.hash = `review/${x.id}`; }, 'quiet seeit')); return li;
  }
  function fold(id, head, body) { const d = el('details', { open: open.has(id) }, el('summary', {}, el('span', {}, head), icon('chevron-down')), body); d.addEventListener('toggle', () => (d.open ? open.add(id) : open.delete(id))); return d; }
  function draw(r) {
    const some = r.done.length + r.betas.length + r.deploys.length + r.dropped.length + r.problems.length, k = JSON.stringify([r, picksLeft(), Math.floor(Date.now() / 3e5)].map((x) => (x?.to && x.now ? { ...x, to: 0, use: x.use.map((u) => [u.id, u.week, Math.floor(u.minutes / 5)]) } : x)));
    root.hidden = !some && r.now && !r.older; const had = some > 0 && r.now; if (shows !== had) { shows = had; drawn(); } if (root.hidden || k === key) return; key = k;
    const by = new Map(r.use.map((u) => [u.id, []])); for (const x of r.done) { const w = by.has(x.by) ? x.by : null; by.set(w, [...(by.get(w) ?? []), x]); }
    const h = el('h2', { className: 'display' }), wait = picksLeft(); title(h, r.now ? 'While you were away' : 'An earlier report');
    const facts = [[r.done.length, 'finished'], [r.betas.length, r.betas.length === 1 ? 'beta' : 'betas'], [r.live, 'live on the web'], [r.problems.length, r.problems.length === 1 ? 'problem' : 'problems']].filter(([v], i) => v || !i);
    root.replaceChildren(el('div', { className: 'ahead' }, el('div', {}, h, el('p', { className: 'soft' }, r.now ? `Since ${clock(r.from)}` : `${clock(r.from)} to ${clock(r.to)}`)), r.now && some > 0 && btn('check', 'Seen', async () => { const x = await api('seen', { at: r.to }); if (x.error) return toast(x.error, true); back = 0; key = ''; toast('A new report starts now.'); load(); }, 'main')),
      el('div', { className: 'facts' }, ...facts.map(([v, w]) => el('div', {}, el('b', {}, String(v)), w))),
      ...(r.now && wait ? [el('button', { type: 'button', className: 'btn topicks', onclick: () => { location.hash = 'picks'; } }, icon('check'), wait === 1 ? 'One thing for you to pick' : `${wait} things for you to pick`)] : []),
      ...(r.betas.length || r.deploys.length ? [el('p', { className: 'outs' }, ...r.betas.map((b) => el('span', { className: 'chip' }, b)), ...r.deploys.map((b) => el('span', { className: 'chip' }, short(b, 30))))] : []),
      ...[...by].filter(([id, l]) => l.length || r.use.find((u) => u.id === id)?.minutes).map(([id, l]) => {
        const u = r.use.find((x) => x.id === id), e = el('section', { className: 'aacc' }, el('div', { className: 'ahd' }, el('h3', {}, id ? name(id) : 'Others'), u && el('p', { className: 'soft' }, [u.minutes && `Worked ${hours(u.minutes)}`, u.week && `used ${u.week}% of its week`].filter(Boolean).join(', '))),
          l.length ? el('ul', { className: 'adone' }, ...l.sort((a, b) => b.at - a.at).map(item)) : el('p', { className: 'soft' }, 'Nothing finished yet.')); if (id) e.style.setProperty('--c', colour(id)); return e;
      }),
      ...(r.dropped.length ? [fold('d', `${many(r.dropped.length, 'item', 'items')} dropped`, el('ul', { className: 'alog' }, ...r.dropped.map((t) => el('li', {}, t))))] : []),
      ...(r.problems.length ? [fold('p', many(r.problems.length, 'problem', 'problems'), el('ul', { className: 'alog' }, ...r.problems.map(line)))] : []),
      ...(r.limits.length ? [fold('l', 'Limits', el('ul', { className: 'alog' }, ...r.limits.map(line)))] : []),
      el('div', { className: 'row' }, btn('lines', 'See the list', goList), r.older && btn('back', 'An earlier one', () => { back++; key = ''; load(); }), !r.now && btn(null, 'The newest', () => { back = 0; key = ''; load(); })));
  }
  return { stamp: () => n, done: () => shows, show(v) { on = v; if (v) load(); else if (!v) busy = false; }, fresh(x) { if (x !== n) { n = x; load(); } }, again: load, clear() { on = false; n = null; key = ''; back = 0; shows = false; root.replaceChildren(); root.hidden = true; } };
}
