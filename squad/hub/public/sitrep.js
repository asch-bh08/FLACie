// Sit rep: everything new since a beta, to be read on a phone (4l6). The words come from a file of facts, the pictures are of the newest build.
import { $, clock, day, el, icon, title } from './ui.js';

export const STATE = { yours: 'In your hands', waiting: 'Built, waits for the release', part: 'Partly there', no: 'Not done' }, SAYS = { better: 'Better', worse: 'Worse', same: 'The same' };
/** "Website and phone", "Phone": where a thing is. */
export const places = (w) => { const t = w.map((x) => ({ web: 'website', phone: 'phone' })[x]).filter(Boolean).join(' and '); return t && t[0].toUpperCase() + t.slice(1); };
const src = (p, side) => `/hub/api/sitrep-pic/${p.kind}-${p.name}-${side}?v=${p[side]}`;
export function sitrep() {
  const root = $('#report'); let on = false, d = null, key = '';
  const big = el('dialog', { className: 'sitbig', onclick: () => big.close() }); document.body.append(big);
  const shot = (p, side, name) => el('figure', {}, el('button', { type: 'button', 'aria-label': `${name}, ${side === 'before' ? 'before' : 'now'}: see it large`, onclick: () => { big.replaceChildren(el('img', { src: src(p, side), alt: name })); big.showModal(); } }, el('img', { src: src(p, side), loading: 'lazy', alt: `${name}, ${side === 'before' ? 'before' : 'now'}`, onload: (e) => e.target.closest('.sitpair')?.classList.toggle('wide', e.target.naturalWidth > e.target.naturalHeight * 1.15) })), el('figcaption', {}, side === 'before' ? 'Before' : 'Now'));
  const pair = (p, name) => el('div', { className: `sitpair${p.before ? '' : ' one'}` }, p.before && shot(p, 'before', name), shot(p, 'after', name), el('p', { className: 'soft' }, [p.kind === 'web' ? 'Website' : 'Phone', p.say].filter(Boolean).join('. ')));
  const thing = (x) => el('li', {}, el('div', { className: 'sithead' }, el('h3', {}, x.name), x.state && el('span', { className: `pill st-${x.state}` }, STATE[x.state])), x.text && el('p', {}, x.text), x.where.length > 0 && el('p', { className: 'soft sitwhere' }, places(x.where)), ...x.pics.map((p) => pair(p, x.name)));
  const part = (id, name, l) => { if (!l.length) return null; const h = el('h2', { className: 'section' }); title(h, name); return el('section', { id: `sit-${id}` }, h, ...l); };
  const things = (id, name, l, cls = '') => part(id, name, l.length ? [el('ul', { className: `sitlist ${cls}` }, ...l.map(thing))] : []);
  const group = (g) => el('div', { className: 'sitnum' }, el('h3', {}, g.name), el('ul', {}, ...g.rows.map((r) => el('li', { className: r.says ?? '' }, el('div', {}, el('b', {}, r.what), r.says && el('span', { className: `pill ${r.says}` }, SAYS[r.says])), el('p', {}, el('span', {}, el('small', {}, 'Before'), r.before ?? 'Not measured'), el('span', {}, el('small', {}, 'Now'), r.after ?? 'Not measured'))))), g.on && el('p', { className: 'soft' }, `Measured on: ${g.on}`));
  function draw() {
    if (!on) return; const k = JSON.stringify(d); if (k === key) return; key = k; const f = d?.facts; if (!f) return root.replaceChildren(el('p', { className: 'empty' }, 'No sit rep yet.'));
    const h = el('h2', { className: 'display' }); title(h, f.title); const all = [['big', 'The big asks', f.big], ['numbers', 'Benchmarks', f.numbers], ['features', 'New features', f.features], ['looks', 'What looks different', f.looks], ['repaired', 'What was repaired', f.repaired], ['left', 'What is left', f.left]];
    const jump = (id, name) => el('button', { type: 'button', className: 'btn', onclick: () => $(`#sit-${id}`)?.scrollIntoView({ block: 'start' }) }, name);
    root.replaceChildren(...[el('div', { className: 'lsum' }, h, f.about && el('p', {}, f.about), el('p', { className: 'soft' }, `Written ${day(d.at)}, ${clock(d.at).split(' ').at(-1)}.${f.shot ? ` ${f.shot}` : ''}`)),
      el('div', { className: 'sitgo' }, ...all.filter(([, , l]) => l.length).map(([id, name]) => jump(id, name))),
      things('big', 'The big asks', f.big, 'cards'), part('numbers', 'Benchmarks', f.numbers.map(group)), things('features', 'New features', f.features), things('looks', 'What looks different', f.looks), things('repaired', 'What was repaired', f.repaired, 'plain'), things('left', 'What is left', f.left, 'plain'),
      el('button', { type: 'button', className: 'btn', onclick: () => scrollTo(0, 0) }, icon('up'), 'Back to the top')].filter(Boolean));
  }
  return { show(v) { on = v; draw(); }, take(v) { d = v; draw(); }, clear() { d = null; key = ''; root.replaceChildren(); } };
}
