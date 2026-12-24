// Progress: the measured numbers before and after, per version of the website and the beta (4h3). All of it comes from the benchmark files in the repo.
import { $, el, icon, title } from './ui.js';

const KINDS = { start: 'Start', open: 'Opening a page', scroll: 'Scrolling', memory: 'Memory', tests: 'Tests passed', size: 'Size problems', other: 'Also measured' }, SAYS = { better: 'Better', worse: 'Worse', same: 'No clear difference' };
/** One version's numbers by kind. A kind nobody measured is there too, empty: it is said, not left out. */
export const byKind = (rows) => Object.keys(KINDS).map((k) => [KINDS[k], rows.filter((r) => r.kind === k)]).filter(([name, l]) => l.length || name !== KINDS.other);
export const tally = (rows) => ['better', 'worse', 'same'].map((k) => [k, rows.filter((r) => r.says === k).length]).filter(([, n]) => n);
/** Every number that got worse, the newest first, with its version: it stands on top, not under ten other tables. */
export const gotWorse = (versions) => versions.flatMap((v) => v.rows.filter((r) => r.says === 'worse').map((r) => ({ ...r, from: versionName(v) }))).reverse();
/** The website and the beta in turns, the newest first: the beta's numbers came after every one of the website's. */
export const inTurns = (versions) => { const of = (app) => versions.filter((v) => v.app === app).reverse(), [w, p] = [of('web'), of('phone')]; return Array.from({ length: Math.max(w.length, p.length) }, (_, i) => [w[i], p[i]]).flat().filter(Boolean); };
export const versionName = (v) => `${v.app === 'web' ? 'Website' : 'Beta'}, ${v.name}`;
export function progress() {
  const root = $('#progress'), shut = new Set(), more = new Set(); let on = false, d = null, key = '';
  const fold = (id, open, set, head, ...body) => { const x = el('details', { open }, el('summary', {}, ...head, icon('chevron-down')), ...body); x.addEventListener('toggle', () => set(x.open)); return x; };
  const row = (r) => el('li', { className: r.says ?? '' }, el('div', {}, el('b', {}, r.what), r.says && el('span', { className: 'pill' }, r.by ?? SAYS[r.says])),
    el('p', { className: 'nums' }, el('span', {}, el('small', {}, r.was ? `Before (${r.was})` : 'Before'), r.before ?? 'Not measured'), el('span', {}, el('small', {}, 'After'), r.after ?? 'Not measured')),
    el('p', { className: 'soft' }, [r.from, r.on, /^(web|phone)$/i.test(r.part ?? '') ? null : r.part].filter(Boolean).join('. ')), r.why && el('p', { className: 'soft' }, `What it was: ${r.why}`));
  function version(v) {
    const id = `${v.app} ${v.name}`, h = el('h2', { className: 'section' }), how = [...new Set(v.rows.map((r) => r.how).filter(Boolean))]; title(h, versionName(v));
    return el('section', {}, h, el('div', { className: 'outs2' }, ...tally(v.rows).map(([k, n]) => el('span', { className: `pill ${k}` }, k === 'same' ? `${n} no clear difference` : `${n} ${k}`))),
      ...byKind(v.rows).map(([name, l]) => (l.length ? fold(`${id} ${name}`, !shut.has(`${id} ${name}`), (o) => (o ? shut.delete(`${id} ${name}`) : shut.add(`${id} ${name}`)), [el('span', {}, name)], el('ul', { className: 'prows' }, ...l.map(row))) : el('p', { className: 'pnone' }, el('span', {}, name), el('b', {}, 'Not measured')))),
      how.length > 0 && fold(`${id} how`, more.has(id), (o) => (o ? more.add(id) : more.delete(id)), [el('span', {}, 'How it was measured')], el('div', { className: 'phow' }, ...how.map((t) => el('p', { className: 'soft' }, t)))));
  }
  const worse = (l) => { const h = el('h2', { className: 'section' }); title(h, 'What got worse'); return el('section', {}, h, el('ul', { className: 'prows' }, ...l.map(row))); };
  function draw() {
    if (!on) return; const k = JSON.stringify(d); if (k === key) return; key = k; if (!d?.versions.length) return root.replaceChildren(el('p', { className: 'empty' }, 'The numbers show up when the PC with the list is on.'));
    const all = d.versions.flatMap((v) => v.rows), h = el('h2', { className: 'display' }), n = Object.fromEntries(tally(all)); title(h, `${n.better ?? 0} better, ${n.worse ?? 0} worse`); const bad = gotWorse(d.versions), split = ['web', 'phone'].map((app) => { const t = Object.fromEntries(tally(d.versions.filter((v) => v.app === app).flatMap((v) => v.rows))); return `${app === 'web' ? 'Website' : 'Beta'}: ${t.better ?? 0} better, ${t.worse ?? 0} worse`; });
    root.replaceChildren(el('div', { className: 'lsum' }, h, el('p', { className: 'soft' }, `${split.join('. ')}. Compare only numbers from the same device.`)), ...(bad.length ? [worse(bad)] : []), ...inTurns(d.versions).map(version),
      ...(d.tools.length ? [el('section', {}, el('h2', { className: 'section' }, 'Making ', el('i', {}, 'the app')), el('ul', { className: 'prows ptools' }, ...d.tools.map((t) => el('li', {}, el('div', {}, el('b', {}, t.built)), el('p', { className: 'nums' }, el('span', {}, el('small', {}, 'Before'), t.before ?? 'Not measured'), el('span', {}, el('small', {}, 'After'), t.after ?? 'Not measured')), el('p', { className: 'soft' }, [t.day, t.waste].filter(Boolean).join('. ')))))) ] : []));
  }
  return { show(v) { on = v; draw(); }, take(v) { d = v; draw(); }, clear() { d = null; key = ''; root.replaceChildren(); } };
}
