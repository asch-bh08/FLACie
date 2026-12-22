// Writing notes, and the quick switcher. Notes written here stay on the PC, in a folder git ignores.
import { $, btn, el, icon, text } from './ui.js';
import { render } from './md.js';

export const name = (p) => p.split('/').pop().replace(/\.md$/i, '');
// A title as a file name: plain letters, numbers, spaces and dashes.
export const pathFor = (t) => { const n = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s_-]+/, '').slice(0, 80).trim(); return n ? `docs/private/notes/${n}.md` : null; };

// The notes that fit what was typed: names first, then titles and folders.
export function match(notes, q, max = 8) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return notes.map((n) => {
    const a = name(n.path).toLowerCase(), b = `${n.title} ${n.path}`.toLowerCase();
    if (!words.every((w) => a.includes(w) || b.includes(w))) return null;
    return { n, s: words.reduce((s, w) => s + (a.startsWith(w) ? 4 : a.includes(w) ? 2 : 0), 0) };
  }).filter(Boolean).sort((x, y) => y.s - x.s).slice(0, max).map((x) => x.n);
}
// A list steered with the arrow keys while the typing stays in the box.
function picker(ul) {
  let rows = [], at = 0;
  const mark = () => rows.forEach((r, i) => { r.b.setAttribute('aria-selected', String(i === at)); if (i === at) r.b.scrollIntoView({ block: 'nearest' }); });
  return {
    set(list) { rows = list.map((r) => ({ ...r, b: el('button', { type: 'button', role: 'option', onpointerdown: (e) => e.preventDefault(), onclick: r.go }, r.dot && el('i'), el('span', {}, el('b', {}, r.title), r.sub && el('small', {}, r.sub))) })); rows.forEach((r) => r.dot && r.b.firstChild.style.setProperty('--c', r.dot)); at = 0; ul.replaceChildren(...rows.map((r) => el('li', { role: 'none' }, r.b))); ul.hidden = !rows.length; mark(); },
    key(e) {
      if (!rows.length) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length; mark(); } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) rows[at].go(); else return false;
      e.preventDefault(); return true;
    },
    get open() { return rows.length > 0; },
  };
}

export function switcher({ list, colour, goTo, create, can }) {
  const d = $('#jump'), q = $('#jumpq'), pick = picker($('#jumplist'));
  const go = (f) => { d.close(); f(); };
  const draw = () => {
    const t = q.value.trim(), hits = match(list(), t, 12), rows = hits.map((n) => ({ title: n.title, sub: name(n.path), dot: colour(n.path), go: () => go(() => goTo(n.path)) }));
    const p = t && pathFor(t); if (can() && p && !list().some((n) => n.path.toLowerCase() === p.toLowerCase())) rows.push({ title: `Write "${name(p)}"`, sub: 'A new note', dot: 'var(--ink)', go: () => go(() => create(t)) });
    pick.set(rows); text($('#jumpnone'), rows.length ? '' : 'No note by that name.');
  };
  q.addEventListener('input', draw); q.addEventListener('keydown', (e) => pick.key(e));
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  return () => { if (d.open) return d.close(); q.value = ''; draw(); d.showModal(); q.focus(); };
}

export function editor({ api, notes, find, done, toast }) {
  const f = $('#write'), t = $('#words'), title = $('#wname'), oops = $('#woops'), look = $('#look'), sug = $('#sug'), pick = picker(sug);
  let now = null, timer = null;
  const key = () => `hub-draft:${now.path ?? 'new'}`;
  const store = (v) => { try { v === null ? sessionStorage.removeItem(key()) : sessionStorage.setItem(key(), v); } catch { /* private window */ } };
  const preview = () => look.replaceChildren(...render(t.value, { find: find(), from: now?.path ?? 'docs/private/notes/x.md', open() {} }));
  const side = (v) => { f.dataset.side = v; for (const b of document.querySelectorAll('[data-side-go]')) b.setAttribute('aria-pressed', String(b.dataset.sideGo === v)); if (v === 'look') preview(); };
  // [[ and a few letters: the names that fit
  function hint() {
    const at = t.selectionStart, m = /\[\[([^[\]\n]{0,60})$/.exec(t.value.slice(0, at));
    if (!m || t.selectionEnd !== at) return pick.set([]);
    const all = notes(), twins = new Map(); for (const n of all) twins.set(name(n.path), (twins.get(name(n.path)) ?? 0) + 1);
    const put = (w) => { const a = at - m[1].length, rest = t.value.slice(at).startsWith(']]') ? 2 : 0; t.setRangeText(`${w}]]`, a, at + rest, 'end'); pick.set([]); t.focus(); typed(); };
    const rows = match(all, m[1], 6).map((n) => ({ title: name(n.path), sub: n.title === name(n.path) ? '' : n.title, go: () => put(twins.get(name(n.path)) > 1 ? n.path : name(n.path)) }));
    const own = m[1].trim(); if (own && pathFor(own) && !all.some((n) => name(n.path).toLowerCase() === own.toLowerCase())) rows.push({ title: own, sub: 'A new note', go: () => put(own) });
    pick.set(rows);
  }
  function typed() { hint(); store(t.value); clearTimeout(timer); timer = setTimeout(() => { if (now) preview(); }, 160); }
  t.addEventListener('input', typed); t.addEventListener('click', hint);
  t.addEventListener('keydown', (e) => {
    if (pick.open && (e.key === 'Tab' ? pick.key({ key: 'Enter', preventDefault: () => e.preventDefault() }) : pick.key(e))) return;
    if (e.key === 'Escape' && pick.open) { e.stopPropagation(); pick.set([]); }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) { e.preventDefault(); f.requestSubmit(); }
  });
  for (const b of document.querySelectorAll('[data-side-go]')) b.addEventListener('click', () => side(b.dataset.sideGo));
  $('#wcancel').addEventListener('click', () => { store(null); close(); });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); text(oops, '');
    const path = now.path ?? pathFor(title.value), b = $('.main', f);
    if (!path) { text(oops, 'Give the note a name first.'); return title.focus(); }
    b.disabled = true; const r = await api('note-save', { path, text: t.value, base: now.base }); b.disabled = false;
    if (r.error) return text(oops, r.error); // everything typed stays right here
    store(null); close(path); toast('Saving. The PC keeps it in a few seconds.');
  });
  function close(path) { now = null; clearTimeout(timer); f.hidden = true; $('#reader').classList.remove('editing'); $('#mind').classList.remove('editing'); done(path); }
  return {
    get on() { return !!now; },
    hide() { if (now) { now = null; f.hidden = true; $('#reader').classList.remove('editing'); $('#mind').classList.remove('editing'); } },
    // {path, md, base, warn} for one that exists; {title} for a new one
    open(n) {
      now = { path: n.path ?? null, base: n.base ?? '' }; let old = null; try { old = sessionStorage.getItem(key()); } catch { /* private window */ }
      title.value = n.path ? name(n.path) : n.title ?? ''; title.readOnly = !!n.path;
      t.value = old ?? n.md ?? (n.title ? `# ${n.title}\n\n` : ''); text(oops, n.warn ?? (old !== null && old !== n.md && n.path ? 'This is what you were writing last time.' : ''));
      f.hidden = false; $('#reader').hidden = false; $('#reader').classList.add('editing'); $('#mind').classList.add('editing'); text($('#rpath'), n.path ?? 'New note');
      pick.set([]); side('words'); preview(); if (n.path || n.title) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } else title.focus();
    },
  };
}
