// Picks: big, clear choices with the live mockup inside. One tap picks; notes save themselves and show on every device.
import { $, EASE, ago, btn, calm, el, icon, iconBtn, text, title } from './ui.js';
import { thumb, viewer } from './views.js';
import { openPicks } from './links.js';

const PLACES = ['Home', 'Now Playing', 'Search', 'Library', 'Playlists', 'Radio', 'The DJ', 'Settings', 'The phone app', 'The Hub'];
const label = (p, c) => (c === 'none' ? 'None of these' : c === 'mix' ? 'A mix' : `${c}. ${p.options.find((o) => o.key === c)?.name ?? ''}`);

export function picks({ api, act, toast, covered }) {
  let list = null, shown = false; const cards = new Map(), typed = new Map(), wide = new Set(); // typed: pick id -> notes not saved yet

  // ---------- notes: kept in the Hub a moment after the last letter
  const timers = new Map();
  const notesOf = (p) => ({ ...p.notes, ...typed.get(p.id) });
  function type(p, key, v, state) {
    typed.set(p.id, { ...typed.get(p.id), [key]: v }); text(state, 'Saving');
    clearTimeout(timers.get(p.id)); timers.set(p.id, setTimeout(() => flush(p.id, state), 600)); redo(p.id);
  }
  async function flush(id, state) {
    clearTimeout(timers.get(id)); timers.delete(id); const notes = typed.get(id); if (!notes) return true;
    const r = await api('pick-draft', { id, notes }); if (r.error) { if (state) text(state, 'Not saved yet'); toast(r.error, true); timers.set(id, setTimeout(() => flush(id, state), 15000)); return false; }
    const now = typed.get(id), p = list?.find((x) => x.id === id); if (p) p.notes = Object.fromEntries(Object.entries({ ...p.notes, ...notes }).filter(([, v]) => v));
    if (now && Object.entries(now).every(([k, v]) => notes[k] === v)) typed.delete(id); if (state) text(state, 'Saved'); return true;
  }
  addEventListener('pagehide', () => { for (const [id, notes] of typed) fetch('/hub/api/pick-draft', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Hub': '1' }, body: JSON.stringify({ id, notes }) }).catch(() => {}); });
  function box(p, key, words, state) {
    const t = el('textarea', { rows: 2, maxLength: 1000, value: notesOf(p)[key] ?? '', placeholder: words, 'aria-label': words }); t.dataset.k = key;
    t.addEventListener('input', () => type(p, key, t.value, state)); return t;
  }
  // The one note the accounts get, put together as the Hub does it.
  const whole = (p) => { const n = notesOf(p); return [n[''], ...p.options.map((o) => n[o.key]?.trim() && `On ${o.key}: ${n[o.key].trim()}`)].map((x) => (x || '').trim()).filter(Boolean).join('\n'); };

  async function choose(p, choice) {
    if (choice === 'mix' && !whole(p)) { toast('Write what to mix, then tap Mix.'); const t = $('.whole textarea', cards.get(p.id).root); t.focus(); return false; }
    clearTimeout(timers.get(p.id)); timers.delete(p.id); const sent = typed.get(p.id);
    const r = await api('pick', { id: p.id, choice, ...(sent && { notes: sent }) });
    if (r.error) { toast(r.error, true); return false; }
    if (typed.get(p.id) === sent) typed.delete(p.id); wide.delete(p.id); toast(`Saved: ${label(p, choice)}`); return true;
  }

  // ---------- one pick, open
  function full(p) {
    const saved = el('span', { className: 'soft', role: 'status' }), row = el('div', { className: 'opts' }), many = p.options.length > 1;
    const open = (n, from) => viewer(p.options.map((o) => ({ id: o.mock, part: o.part, title: `${o.key}. ${o.name}` })), n, { from, foot: (i) => { const o = p.options[i]; return [el('p', {}, el('b', {}, `${o.key}. ${o.name}`), o.what && el('span', {}, o.what)), btn('check', p.answer?.choice === o.key ? 'Picked' : 'Pick this', async () => { if (await choose(p, o.key)) $('#mock').close(); }, 'main')]; } });
    row.append(...p.options.map((o, n) => {
      const on = p.answer?.choice === o.key, note = box(p, o.key, `What would you change on ${o.key}?`, saved); note.hidden = !note.value;
      const more = btn('pencil', 'Add a note', () => { note.hidden = !note.hidden; if (!note.hidden) note.focus(); }, 'quiet');
      const pic = el('button', { type: 'button', className: 'shot', 'aria-label': `See ${o.key} in full size`, onclick: (e) => open(n, e.currentTarget) }, o.mock ? thumb({ id: o.mock, part: o.part, title: o.name }) : el('div', { className: 'thumb none' }, el('b', {}, o.key), el('small', {}, o.soon ? 'The picture is on its way' : 'No picture')));
      const tags = [p.recommend === o.key && el('span', { className: 'rec' }, 'Recommended'), on && el('span', { className: 'mine' }, icon('check'), 'Your pick')].filter(Boolean);
      return el('div', { className: `opt ${on ? 'on' : ''}` }, pic, el('div', { className: 'owords' }, tags.length > 0 && el('div', { className: 'tags' }, ...tags), el('h3', {}, el('span', {}, o.key), o.name), o.what && !o.mock && el('p', {}, o.what)), // the labels and arrows are on the picture
        el('div', { className: 'okeys' }, btn('check', on ? 'Picked' : 'Pick this', () => choose(p, o.key), on ? '' : 'main'), more), note);
    }));
    const slide = (d) => row.scrollBy({ left: d * (row.firstChild.offsetWidth + 14), behavior: calm() ? 'auto' : 'smooth' });
    const again = btn('up', 'Send the new note', () => choose(p, p.answer.choice)); again.className = 'btn main again';
    const other = (c, words) => btn(null, words, () => choose(p, c), p.answer?.choice === c ? 'sel' : '');
    return el('div', { className: 'full' }, p.question && el('p', { className: 'ask' }, p.question), p.made && el('p', { className: 'soft' }, `Round ${p.round}, drawn ${new Date(p.made).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`),
      p.state === 'built' && el('p', { className: 'note' }, icon('info'), 'This is built already. If you change it, it goes back to the accounts.'),
      many && el('div', { className: 'slide' }, el('span', { className: 'cap' }, `${p.options.length} options`), iconBtn('back', 'The option before', () => slide(-1)), iconBtn('back', 'The next option', () => slide(1), 'flip')), row,
      el('div', { className: 'whole' }, box(p, '', 'What would you change?', saved), el('div', { className: 'row' }, other('none', 'None of these'), many && other('mix', 'Mix'), p.answer && again), saved));
  }
  // The button that sends a changed note shows only when there is something new to send.
  function redo(id) { const p = list?.find((x) => x.id === id), b = cards.get(id)?.root.querySelector('.again'); if (b) b.hidden = !p.answer || whole(p).replace(/\s+/g, ' ') === p.answer.note.replace(/\s+/g, ' '); }
  const status = (p) => (p.sending === 'saved' ? (p.why ? `Saved here. Not sent yet: ${p.why}. It keeps trying.` : 'Saved. On its way to the accounts.') : p.state === 'built' ? 'Built' : p.again ? 'Sent back to the accounts' : 'Sent to the accounts');
  function draw(p) {
    const small = p.state !== 'waiting' && !wide.has(p.id), turn = () => { wide.has(p.id) ? wide.delete(p.id) : wide.add(p.id); show(); };
    const h = el('h2'); title(h, p.title);
    return el('article', { className: `pick ${small ? 'closed' : ''}` }, el('div', { className: 'phead' }, el('div', {}, p.item && el('span', { className: 'chip' }, p.item), h), p.state !== 'waiting' && btn(small ? 'pencil' : 'close', small ? 'Change' : 'Close', turn)),
      p.answer && el('div', { className: 'said' }, el('b', {}, label(p, p.answer.choice)), p.answer.note && el('p', {}, p.answer.note), el('span', { className: `pill ${p.sending === 'saved' ? '' : 'live2'}` }, status(p)), p.answer.at && el('span', { className: 'soft' }, ago(new Date(p.answer.at).toISOString()))), !small && full(p));
  }
  function show() {
    if (!list || !shown) return;
    const order = { waiting: 0, picked: 1, built: 2 }, f = document.activeElement, was = f?.dataset?.k !== undefined && f.closest('.pick') ? { id: f.closest('.pick').dataset.id, k: f.dataset.k, a: f.selectionStart, b: f.selectionEnd } : null; let back = null;
    for (const [id, c] of cards) if (!list.some((p) => p.id === id)) { c.root.remove(); cards.delete(id); }
    for (const p of [...list].sort((a, b) => order[a.state] - order[b.state])) {
      const { notes, ...rest } = p, key = JSON.stringify([rest, wide.has(p.id)]), old = cards.get(p.id), place = $(`#picks [data-of=${p.state}]`);
      if (old?.key !== key) {
        const root = draw(p); root.dataset.id = p.id; const at = old?.root.querySelector('.opts')?.scrollLeft; cards.set(p.id, { key, root, state: p.state });
        if (old && old.state === p.state) { old.root.replaceWith(root); if (at) root.querySelector('.opts')?.scrollTo({ left: at, behavior: 'instant' }); } else { old?.root.remove(); place.append(root); if (old && !calm()) root.animate([{ opacity: 0, transform: 'translateY(-24px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: EASE }); }
        if (was?.id === p.id) back = root;
      } else for (const t of old.root.querySelectorAll('textarea')) { const v = notesOf(p)[t.dataset.k] ?? ''; if (t !== document.activeElement && t.value !== v) { t.value = v; if (v) t.hidden = false; } }
      redo(p.id);
    }
    requestAnimationFrame(() => { for (const o of document.querySelectorAll('#picks .opts')) { const s = o.previousElementSibling; if (s?.className === 'slide') for (const b of s.querySelectorAll('button')) b.hidden = o.scrollWidth <= o.clientWidth + 2; } });
    if (back) { const t = [...back.querySelectorAll('textarea')].find((x) => x.dataset.k === was.k); if (t) { t.hidden = false; t.focus({ preventScroll: true }); t.setSelectionRange(was.a, was.b); } }
    for (const s of ['waiting', 'picked', 'built']) $(`#picks [data-head=${s}]`).hidden = !list.some((p) => p.state === s) || s === 'waiting';
    const n = waiting(); title($('#pcount'), n ? `${n} to pick` : 'Nothing to pick'); text($('#pmore'), n ? 'Tap a picture to see it in full size. You can change a pick at any time.' : 'New choices show up here when the accounts have some.');
  }
  const waiting = () => (list ?? []).filter((p) => p.state === 'waiting').length;
  function badge() {
    const n = waiting(); for (const b of document.querySelectorAll('.badge:not(.rvb)')) { b.hidden = !n; text(b, String(n)); }
    const c = $('#yours'); c.hidden = !n || !!covered?.(); if (n) { title($('h2', c), n === 1 ? 'One thing to pick' : `${n} things to pick`); text($('p', c), list.filter((p) => p.state === 'waiting').slice(0, 3).map((p) => p.title.replace(/[?.!]+$/, '')).join(' \u00b7 ')); }
  }

  // ---------- "Change something": a page or feature, and what to change. It goes on the list like anything else.
  const d = $('#change'); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  function change(where = '') {
    const w = el('input', { value: where, maxLength: 80, placeholder: 'Which page or feature?', 'aria-label': 'Which page or feature?', autocomplete: 'off' }), t = el('textarea', { rows: 3, maxLength: 400, placeholder: 'What would you change?', 'aria-label': 'What would you change?' });
    let old = ''; try { old = sessionStorage.getItem('hub-change') ?? ''; } catch { /* private window */ } t.value = old; t.addEventListener('input', () => { try { sessionStorage.setItem('hub-change', t.value); } catch { /* private window */ } });
    d.replaceChildren(el('div', { className: 'shead' }, el('h2', { className: 'section' }, 'Change ', el('i', {}, 'something')), iconBtn('close', 'Close', () => d.close(), 'plain')),
      el('form', { className: 'chg', onsubmit: async (e) => { e.preventDefault(); if (!t.value.trim()) return t.focus(); if (await act('board', { op: 'add', text: `${w.value.trim() ? `${w.value.trim()}: ` : ''}${t.value.trim()}` }, 'Added to the list.')) { try { sessionStorage.removeItem('hub-change'); } catch { /* private window */ } d.close(); } } }, w,
        el('div', { className: 'chips' }, ...PLACES.map((x) => el('button', { type: 'button', onclick: () => { w.value = x; t.focus(); } }, x))), t, el('p', { className: 'soft' }, 'Short task names are in the public repo; keep private things in Chat or Notes.'), el('button', { className: 'btn main' }, 'Add to the list')));
    d.showModal(); (where ? t : w).focus();
  }
  for (const b of document.querySelectorAll('[data-change]')) b.addEventListener('click', () => change());
  return {
    show(on) { shown = on; if (on) show(); }, change, waiting, badge() { if (list) badge(); },
    take(v) { list = openPicks(v); for (const p of list) for (const o of p.options) o.part ??= ''; badge(); show(); },
    clear() { list = null; typed.clear(); for (const c of cards.values()) c.root.remove(); cards.clear(); for (const b of document.querySelectorAll('.badge:not(.rvb)')) b.hidden = true; $('#yours').hidden = true; },
  };
}
