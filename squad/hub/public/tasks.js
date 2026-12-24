// Tasks: every open ask with how far it is, per part of the list, the whole on top (4h2). Counted on the PC from each checklist (board-read.mjs), never here.
import { $, btn, el, icon, title } from './ui.js';
import { howFar } from './links.js';

/** What still stands open in a checklist: [["Offline", "phone"], ...]. */
export const missing = (list) => (list ?? []).filter(([, w, p]) => !w || !p).map(([name, w, p]) => [name, !w && !p ? 'web and phone' : w ? 'phone' : 'web']);
/** A part's line: how many of its asks are done, how many still open, and how far that is with the work that is under way. */
export const partWords = (g, at) => (at === null ? `${g.items.length} open` : `${at}% \u00b7 ${g.done} of ${g.done + g.items.length} done, ${g.items.length} open`);
/** Who has it, in words. */
export function holder(i, state, called) {
  const on = (state?.accounts ?? []).filter((a) => a.item === i.id), g = (state?.grabs ?? []).find((x) => x.item === i.id);
  if (on.length) return on.map((a) => `${called(a)}${['working', 'idle'].includes(a.state) && !a.offline ? ' is on it' : ' has it, not working now'}`).join(', ');
  return g ? 'Left by its account, the next free one takes it' : i.started ? 'Started, nobody is on it now' : 'Nobody has it yet';
}
export function tasks({ state, board, counted, called, colour, open, can }) {
  const root = $('#tasks'), wide = new Map(), more = new Set(); let on = false, key = '';
  const bar = (at) => { const i = el('i'); i.style.transform = `scaleX(${at / 100})`; return el('span', { className: 'far' }, el('span', { className: 'bar' }, i)); };
  const fold = (id, open, change, head, body) => { const d = el('details', { open }, el('summary', {}, ...head), body); d.dataset.id = id; d.addEventListener('toggle', () => change(d.open)); return d; };
  function item(i) {
    const at = i.far, guide = at === undefined, l = i.list ?? [], left = missing(l), who = holder(i, state(), called), a = (state()?.accounts ?? []).find((x) => x.item === i.id), chip = el('span', { className: 'chip' }, i.id); if (a) chip.style.setProperty('--c', colour(a.id));
    const body = el('div', { className: 'tmore' }, el('p', { className: 'soft' }, `${who}.`),
      el('p', { className: 'soft' }, guide ? 'A guide or a decision, not work to finish: it is not counted.' : !l.length ? 'No checklist yet, so it counts as 0%. It gets one when somebody starts it.' : left.length ? `${l.length - left.length} of ${l.length} parts are proven on web and phone.` : 'Every part is proven. It only has to be ticked off.'),
      l.length > 0 && el('ul', {}, ...l.map((p) => { const [m] = missing([p]); return el('li', {}, m ? el('i') : icon('check'), el('span', {}, p[0], m && el('small', {}, `Missing: ${m[1]}`))); })), a && can() && btn('say', 'Open the chat', () => open(a.id)));
    return fold(i.id, more.has(i.id), (v) => (v ? more.add(i.id) : more.delete(i.id)), [chip, el('span', {}, i.name), el('b', {}, guide ? 'Guide' : `${at}%`), !guide && bar(at)], body);
  }
  function draw() {
    if (!on) return; const s = state(), b = board(), k = JSON.stringify([b?.groups, s?.open, s?.goal, s?.grabs, (s?.accounts ?? []).map((a) => [a.id, a.label, a.item, a.state, a.offline]), can()]); if (k === key) return; key = k;
    if (!b || !s) return root.replaceChildren(el('p', { className: 'empty' }, 'The tasks show up when the PC with the list is on.'));
    const groups = b.groups.filter((g) => g.items.length), h = el('h2', { className: 'display' }), all = s.goal ? howFar(s.goal) : null; title(h, all === null ? `${s.open} still open` : `${all}% of everything`);
    root.replaceChildren(el('div', { className: 'lsum' }, h, el('p', { className: 'soft' }, `${counted(s)}.`), all !== null && bar(all)),
      ...groups.map((g) => { const at = g.done === undefined ? null : howFar({ done: g.done, open: g.items.length, far: g.far });
        // (only the first part stands open: all of them made a page of twenty screens, and no part could be compared with another)
        return fold(g.name, wide.get(g.name) ?? g === groups[0], (v) => wide.set(g.name, v), [el('span', {}, g.name), el('small', {}, partWords(g, at)), icon('chevron-down'), at !== null && bar(at)], el('div', { className: 'items' }, ...g.items.map(item))); }),
      ...(groups.length ? [] : [el('p', { className: 'empty' }, 'Nothing is open.')]));
  }
  return { show(v) { on = v; draw(); }, fresh: draw, clear() { key = ''; root.replaceChildren(); } };
}
