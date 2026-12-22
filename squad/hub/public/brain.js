// The Brain page: the map of notes, search, a reader with links both ways, and writing.
import { $, ago, btn, calm, clock, el, icon, iconBtn, text } from './ui.js';
import { Graph } from './graph.js';
import { render } from './md.js';
import { resolver } from './links.js';
import { editor, name, pathFor, switcher } from './write.js';

const KINDS = [
  ['Rules', '#f4efe6', (p) => /^(CLAUDE|docs\/RULES)/i.test(p)], ['Mine', '#6db3ff', (p) => p.startsWith('docs/private/notes/')], ['Handoffs', '#e8774f', (p) => /handoff/i.test(p)], ['Plans', '#b48cf2', (p) => /plan|prompt|queue|board/i.test(p) && p.startsWith('docs/')],
  ['Squad', '#ffc857', (p) => /^squad\/|^docs\/waves\//.test(p)], ['Notes', '#4fc3b8', () => true],
];
const kind = (p) => KINDS.find((k) => k[2](p)), colour = (p) => kind(p)[1];

export const noteKind = (p) => { const [label, tint] = kind(p); return { kind: label, colour: tint }; };

// The flat map: only when the 3D brain cannot run.
export function brain({ api, goTo, can, toast, loaded, marks = () => {} }) {
  let index = null, loading = null, wanted = 0, find = () => null, open = null, shown = false, timer = null, working = new Map(), seen = '', only = null, among = null;
  const graph = new Graph($('#graph'), { colour, pick: (p) => goTo(p), calm });
  const near = new Graph($('#near'), { colour, pick: (p) => goTo(p), calm, small: true });
  const map = $('#nearbox');
  const list = () => index?.notes ?? [];
  const create = (title) => { const p = pathFor(title ?? ''), old = p && list().find((n) => n.path.toLowerCase() === p.toLowerCase()); if (old) return goTo(old.path); graph.choose(null); $('#rbody').hidden = true; open = null; write.open({ title: title ?? '' }); };
  const write = editor({ api, notes: list, find: () => find, toast, done: (path) => { $('#rbody').hidden = false; if (path && path !== open) { open = null; goTo(path); if (shown) read(path); } else if (open) read(open); else { $('#reader').hidden = true; goTo(null); } } });
  const jump = switcher({ list, colour, goTo, create: (t) => { goTo(null); setTimeout(() => create(t), 60); }, can });

  // Tap a group to see only that one; tap it again for everything.
  $('#legend').append(...KINDS.map(([n, c]) => {
    const b = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { only = only === n ? null : n; for (const x of $('#legend').children) x.setAttribute('aria-pressed', String(x === b && !!only)); $('#legend').classList.toggle('some', !!only); graph.hide(only ? (p) => kind(p)[0] !== only : () => false, only); search(); } }, el('i'), n);
    b.style.setProperty('--c', c); return b;
  }));
  $('#refit').addEventListener('click', () => graph.reset());
  $('#shut').addEventListener('click', () => { if (write.on) { write.hide(); $('#rbody').hidden = false; if (open) return read(open); $('#reader').hidden = true; } goTo(null); });
  $('#newnote').addEventListener('click', () => create()); $('#tojump').addEventListener('click', jump);
  $('#redit').addEventListener('click', () => { if (note) { $('#rbody').hidden = true; write.open({ ...note, warn: note.moved ? 'This note changed on the PC since you opened it. Saving again replaces that version with yours.' : '' }); } });
  let note = null;
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open && shown && !write.on && !$('dialog[open]')) goTo(null);
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k' && !$('#app').hidden) { e.preventDefault(); (index ? Promise.resolve() : load()).then(jump); }
  });
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 180); });

  async function load() {
    if (loading) return loading;
    loading = (async () => { const r = await api('notes'); if (!r.error) { index = r; find = resolver(r.notes.map((n) => n.path)); graph.set(r.notes); loaded?.(); glow(); await search(true); } })();
    await loading; loading = null;
  }
  const row = (n, bit) => {
    const b = el('button', { type: 'button', onclick: () => goTo(n.path) }, el('i'), el('b', {}, n.title, n.private && icon('lock')), el('small', { className: n.saving === 'failed' ? 'fail' : '' }, n.saving === 'pending' ? 'Saving on the PC' : n.saving === 'failed' ? 'Not saved. Tap to see why.' : bit || `${name(n.path)}${n.at ? `, ${ago(n.at)}` : ''}`));
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') graph.hover2?.(n.path); }); b.addEventListener('pointerleave', () => graph.hover2?.(null));
    b.firstChild.style.setProperty('--c', colour(n.path)); return el('li', {}, b);
  };
  async function search(quiet) {
    const q = $('#q').value.trim(), fits = (n) => (!only || kind(n.path)[0] === only) && (!among || among.ids.has(n.path)), part = among?.name ?? only;
    if (!index) return;
    if (!q) {
      if (quiet !== true || graph.found) { graph.find(null); marks(null); }
      const all = index.notes.filter(fits); $('#notes').replaceChildren(...all.map((n) => row(n)));
      return text($('#count'), index.notes.length ? `${all.length} note${all.length === 1 ? '' : 's'}${part ? ` in ${part}` : ''}, newest first${index.left && !part ? `. ${index.left} more did not fit` : ''}` : 'The notes show up when their PC is on.');
    }
    const r = await api(`notes/search?q=${encodeURIComponent(q)}`);
    if (r.error || q !== $('#q').value.trim()) return;
    const by = new Map(index.notes.map((n) => [n.path, n])), hits = r.hits.filter((h) => by.has(h.path) && fits(by.get(h.path)));
    if (!open) graph.find(hits.map((h) => h.path)); else graph.found = new Set(hits.map((h) => h.path)); marks(r.hits.map((h) => h.path));
    $('#notes').replaceChildren(...hits.map((h) => row(by.get(h.path), h.bit)));
    text($('#count'), hits.length ? `${hits.length} found` : 'Nothing found. Try another word.');
  }
  const pills = (label, paths) => paths.length > 0 && el('div', {}, el('p', { className: 'cap' }, label), el('div', { className: 'links' }, ...paths.map((p) => btn(null, index.notes.find((n) => n.path === p)?.title ?? name(p), () => goTo(p)))));
  const words = (md, from) => render(md, { find, from, open: goTo, create: can() ? (n) => pathFor(n) && !n.includes('/') && (() => create(n)) : null });
  async function read(path, quiet) {
    const again = path === open && quiet; open = path; hush(); if (!again) graph.choose(path);
    if (!path) { if (!write.on) { $('#reader').hidden = true; $('#rbody').replaceChildren(); } near.show(false); note = null; return; }
    if (!index) await load();
    const n = await api(`note?path=${encodeURIComponent(path)}`);
    if (open !== path || write.on) return;
    if (!again) graph.choose(path);
    note = n.edit && can() ? n : null; $('#redit').hidden = !note;
    text($('#rpath'), path);
    const box = $('#rbody'), meta = index?.notes.find((x) => x.path === path), top = box.scrollTop; box.hidden = false;
    if (n.error) box.replaceChildren(el('p', {}, n.error));
    else {
      const blocks = words(n.md, path);
      if (/^H[2-4]$/.test(blocks[0]?.tagName) && blocks[0].textContent.replace(/[`*_]/g, '').slice(0, 200) === n.title) blocks.shift(); // the title is already on top
      const back = index.notes.filter((x) => x.links.includes(path)).map((x) => x.path), out = meta?.links ?? [], ring = new Set([path, ...back, ...out]);
      const state = n.saving === 'pending' ? el('p', { className: 'note saving' }, icon('wave'), 'Saving on the PC') : n.saving === 'failed' && el('div', { className: 'note bad' }, icon('warn'), el('div', {}, el('b', {}, 'Not saved.'), ` ${n.out} Your text is still here.`, el('div', { className: 'row' }, btn('pencil', 'Edit it again', () => $('#redit').click(), 'main'), btn(null, 'Throw it away', async () => { const r = await api('note-forget', { path }); if (r.error) toast(r.error, true); else goTo(null); }))));
      map.hidden = ring.size < 2;
      const foot = el('div', { className: 'rfoot' }, pills(`Linked from ${back.length}`, back), pills('Links to', out));
      box.replaceChildren(el('div', { className: 'rhead' }, el('h2', {}, n.title), el('p', { className: 'soft' }, `${n.at ? `Changed ${clock(n.at)}, ${ago(n.at)}. ` : ''}${n.cut ? 'This note is long, so the end is left out here.' : ''}`)), ...(state ? [state] : []), map, ...blocks, foot);
      near.nodes = []; near.moved = false; near.set([meta, ...[...ring].filter((p) => p !== path).slice(0, 24).map((p) => index.notes.find((x) => x.path === p))].filter(Boolean)); near.choose(path);
    }
    $('#reader').hidden = false; near.show(shown && ringed()); box.scrollTop = again ? top : 0; if (!again) box.focus({ preventScroll: true });
  }
  const ringed = () => !map.hidden && map.isConnected;

  // Rest the mouse on a link: a look at that note, without leaving this one.
  const peek = $('#peek'); let peekTimer = null, peekOn = null;
  function hush() { clearTimeout(peekTimer); peekOn = null; peek.hidden = true; }
  $('#rbody').addEventListener('pointerover', (e) => {
    const b = e.target.closest?.('.nlink[data-to]'); if (e.pointerType !== 'mouse' || !b || b === peekOn) return;
    clearTimeout(peekTimer); peekOn = b;
    peekTimer = setTimeout(async () => {
      const n = await api(`note?path=${encodeURIComponent(b.dataset.to)}`); if (peekOn !== b || n.error || !b.isConnected) return;
      const parts = words(n.md.slice(0, 1500), n.path).slice(0, 8); if (/^H\d$/.test(parts[0]?.tagName)) parts.shift();
      peek.replaceChildren(el('h3', {}, n.title), ...parts); peek.hidden = false;
      const r = b.getBoundingClientRect(), w = peek.offsetWidth, h = peek.offsetHeight, x = Math.max(12, Math.min(innerWidth - w - 12, r.left)), y = r.bottom + h + 12 < innerHeight ? r.bottom + 8 : Math.max(12, r.top - h - 8);
      peek.style.left = `${x}px`; peek.style.top = `${y}px`;
    }, 260);
  });
  $('#rbody').addEventListener('pointerout', (e) => { if (peekOn && !peekOn.contains(e.relatedTarget)) hush(); });
  $('#rbody').addEventListener('scroll', hush, { passive: true });

  // A note an account is reading or changing right now glows in that account's colour.
  function glow() { const m = new Map(); for (const [c, words] of working) for (const w of words) { const p = find(w); if (p) m.set(p, c); } graph.agents(m); }
  async function refresh() {
    await load(); const m = JSON.stringify(list().filter((n) => n.path === open).map((n) => [n.at, n.saving, n.size]));
    if (open && !write.on && m !== seen) await read(open, true); seen = m;
  }
  return {
    async show(on, path) {
      shown = on; graph.show(on && !$('#flat').hidden); near.show(on && !!open && ringed()); $('#newnote').hidden = !can(); if (!on) { hush(); return; }
      if (write.on && path && path !== open) { write.hide(); $('#rbody').hidden = false; }
      if (!index || index.at !== wanted) await load();
      if (shown && path !== open) await read(path);
    },
    fresh(at) { wanted = at; if (shown && index && index.at !== at) refresh(); },
    working(l) { working = new Map(l.map(([c, feed]) => [c, feed.slice(-3).flatMap((f) => f.text.match(/[\w./-]+\.md\b/gi) ?? [])])); glow(); },
    now: () => (index?.notes ?? []).map((n) => ({ ...n, ...noteKind(n.path) })),
    // The brain shows one group, or one note and its links: the list does too.
    only(name, ids) { among = name === null ? null : { name, ids: new Set(ids) }; search(true); },
    flat(on) { $('#flat').hidden = !on; graph.show(on && shown); },
    clear() { index = null; among = null; open = null; note = null; write.hide(); $('#notes').replaceChildren(); $('#reader').hidden = true; $('#rbody').replaceChildren(); graph.set([]); near.set([]); },
  };
}
