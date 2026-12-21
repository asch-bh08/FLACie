// The Brain page: the map of notes, search, and a reader with links both ways.
import { $, ago, btn, calm, clock, el, text } from './ui.js';
import { Graph } from './graph.js';
import { render } from './md.js';
import { resolver } from './links.js';

const KINDS = [
  ['Rules', '#f4efe6', (p) => /^(CLAUDE|docs\/RULES)/i.test(p)], ['Handoffs', '#e8774f', (p) => /handoff/i.test(p)], ['Plans', '#b48cf2', (p) => /plan|prompt|queue|board/i.test(p) && p.startsWith('docs/')],
  ['Squad', '#ffc857', (p) => /^squad\/|^docs\/waves\//.test(p)], ['Notes', '#4fc3b8', () => true],
];
const kind = (p) => KINDS.find((k) => k[2](p));
const name = (p) => p.split('/').pop().replace(/\.md$/i, '');

export function brain({ api, goTo }) {
  let index = null, loading = null, wanted = 0, find = () => null, open = null, shown = false, timer = null, working = new Map();
  const graph = new Graph($('#graph'), { colour: (p) => kind(p)[1], pick: (p) => goTo(p), calm });
  $('#legend').append(...KINDS.map(([n, c]) => { const s = el('span', {}, el('i'), n); s.style.setProperty('--c', c); return s; }));
  $('#refit').addEventListener('click', () => graph.reset());
  $('#shut').addEventListener('click', () => goTo(null));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && shown && !$('#big').open) goTo(null); });
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 180); });

  async function load() {
    if (loading) return loading;
    loading = (async () => { const r = await api('notes'); if (!r.error) { index = r; find = resolver(r.notes.map((n) => n.path)); graph.set(r.notes); glow(); await search(); } })();
    await loading; loading = null;
  }
  const row = (n, bit) => {
    const b = el('button', { type: 'button', onclick: () => goTo(n.path) }, el('i'), el('b', {}, n.title), el('small', {}, bit || `${name(n.path)}${n.at ? `, ${ago(n.at)}` : ''}`));
    b.firstChild.style.setProperty('--c', kind(n.path)[1]); return el('li', {}, b);
  };
  async function search() {
    const q = $('#q').value.trim();
    if (!index) return;
    if (!q) {
      graph.find(null); $('#notes').replaceChildren(...index.notes.map((n) => row(n)));
      return text($('#count'), index.notes.length ? `${index.notes.length} notes, newest first${index.left ? `. ${index.left} more did not fit` : ''}` : 'The notes show up when their PC is on.');
    }
    const r = await api(`notes/search?q=${encodeURIComponent(q)}`);
    if (r.error || q !== $('#q').value.trim()) return;
    const by = new Map(index.notes.map((n) => [n.path, n])), hits = r.hits.filter((h) => by.has(h.path));
    graph.find(hits.map((h) => h.path)); $('#notes').replaceChildren(...hits.map((h) => row(by.get(h.path), h.bit)));
    text($('#count'), hits.length ? `${hits.length} found` : 'Nothing found. Try another word.');
  }
  const pills = (label, paths) => paths.length > 0 && el('div', {}, el('p', { className: 'cap' }, label), el('div', { className: 'links' }, ...paths.map((p) => btn(null, index.notes.find((n) => n.path === p)?.title ?? name(p), () => goTo(p)))));
  async function read(path) {
    open = path; graph.choose(path);
    if (!path) { $('#reader').hidden = true; $('#rbody').replaceChildren(); return; }
    if (!index) await load();
    const n = await api(`note?path=${encodeURIComponent(path)}`);
    if (open !== path) return;
    text($('#rpath'), path);
    const box = $('#rbody'), meta = index?.notes.find((x) => x.path === path);
    if (n.error) box.replaceChildren(el('p', {}, n.error));
    else {
      const blocks = render(n.md, { find, from: path, open: goTo });
      if (/^H[2-4]$/.test(blocks[0]?.tagName) && blocks[0].textContent.replace(/[`*_]/g, '').slice(0, 200) === n.title) blocks.shift(); // the title is already on top
      const back = index.notes.filter((x) => x.links.includes(path)).map((x) => x.path);
      const foot = el('div', { className: 'rfoot' }, pills(`Linked from ${back.length}`, back), pills('Links to', meta?.links ?? []));
      box.replaceChildren(el('div', { className: 'rhead' }, el('h2', {}, n.title), el('p', { className: 'soft' }, `${n.at ? `Changed ${clock(n.at)}, ${ago(n.at)}. ` : ''}${n.cut ? 'This note is long, so the end is left out here.' : ''}`)), ...blocks, foot);
    }
    $('#reader').hidden = false; box.scrollTop = 0; box.focus({ preventScroll: true });
  }
  // A note an account is reading or changing right now glows in that account's colour.
  function glow() { const m = new Map(); for (const [c, words] of working) for (const w of words) { const p = find(w); if (p) m.set(p, c); } graph.agents(m); }
  return {
    async show(on, path) { shown = on; graph.show(on); if (on && (!index || index.at !== wanted)) await load(); if (on && shown && path !== open) await read(path); },
    fresh(at) { wanted = at; if (shown && index && index.at !== at) load(); },
    working(list) { working = new Map(list.map(([c, feed]) => [c, feed.slice(-3).flatMap((f) => f.text.match(/[\w./-]+\.md\b/gi) ?? [])])); glow(); },
    clear() { index = null; open = null; $('#notes').replaceChildren(); $('#reader').hidden = true; $('#rbody').replaceChildren(); graph.set([]); },
  };
}
