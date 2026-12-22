// Review: one change at a time, big, with what it is, where it is, and an answer. It never moves on by itself: new pictures join the end.
import { $, btn, calm, el, icon, iconBtn, text, title } from './ui.js';
import { compare } from './report.js';

const SAID = { good: 'Good', change: 'Change it', old: 'Put the old one back' }, KEEP = 'hub-review';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
// "playlist-1440" on the web: the Playlist page, PC size.
export function place(p) {
  let n = p.name.replace(/-+/g, ' ').trim(), size = ''; const w = /\s(\d{3,4})(?:x\d{3,4})?$/.exec(n);
  if (w) { n = n.slice(0, w.index); size = Number(w[1]) < 600 ? 'phone size' : Number(w[1]) < 1000 ? 'tablet size' : 'PC size'; }
  const s = /\s(phone|mobile|narrow|pc|desktop|wide|tablet)$/i.exec(n); if (s) { n = n.slice(0, s.index); size ||= /phone|mobile|narrow/i.test(s[1]) ? 'phone size' : /tablet/i.test(s[1]) ? 'tablet size' : 'PC size'; }
  return { screen: n.charAt(0).toUpperCase() + n.slice(1), on: p.kind === 'phone' ? 'Phone app' : size ? `Website, ${size}` : 'Website' };
}

export function review({ api, toast, name, colour }) {
  const root = $('#review'); let list = null, shown = false, order = [], at = null, n = 0, drawn = '', busy = false, want = null; const notes = read(`${KEEP}-notes`, {});
  const find = (id) => list?.find((x) => x.id === id), waiting = () => (list ?? []).filter((x) => x.waiting).length;
  // The order is made once. What comes in later goes to the end, so nothing jumps while you look.
  function line() {
    if (!order.length) order = [...list].sort((a, b) => b.waiting - a.waiting || b.done - a.done || b.at - a.at).map((x) => x.id);
    else { order = order.filter((id) => find(id)); for (const x of [...list].sort((a, b) => a.at - b.at)) if (!order.includes(x.id)) order.push(x.id); }
    if (!find(at)) { const was = read(`${KEEP}-at`, null); at = find(was?.id)?.waiting ? was.id : order.find((id) => find(id).waiting) ?? order[0] ?? null; n = at === was?.id ? was.n : 0; }
  }
  function go(id, k = 0, dir = 1) {
    at = id; n = k; write(`${KEEP}-at`, { id, n }); draw(true);
    if (!calm()) $('.rvpic', root)?.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  const step = (d) => { const i = order.indexOf(at) + d; if (order[i]) go(order[i], 0, d); };
  const next = () => { const i = order.indexOf(at), l = [...order.slice(i + 1), ...order.slice(0, i)], id = l.find((x) => find(x)?.waiting && x !== at); if (id) go(id); else { drawn = ''; draw(true); } };
  async function say(x, what) {
    const box = $('textarea', root), note = box.value.trim(), p = x.pics[Math.min(n, x.pics.length - 1)];
    if (what === 'change' && !note) { toast('Write what you would change, then press Change it.'); box.focus(); return; }
    if (busy) return; busy = true; const r = await api('review', { id: x.id, what, note, pic: { kind: p.kind, name: p.name }, seen: x.at }); busy = false;
    if (r.error) return toast(r.error, true);
    delete notes[x.id]; write(`${KEEP}-notes`, notes); toast(what === 'good' && !note ? 'Marked as good.' : 'Saved. It goes to the chat that made it.');
    x.waiting = false; x.answer = { what, note, at: Date.now(), sent: false }; badge(); next();
  }
  function draw(force) {
    if (!list || !shown) return; line(); const x = find(at), left = waiting();
    if (!x) { drawn = ''; return root.replaceChildren(el('p', { className: 'empty' }, 'Nothing to look at yet. Before and after pictures show up here as the chats finish things.')); }
    text($('.rvleft', root) ?? el('i'), left ? `${left} to look at` : 'All looked at');
    n = Math.min(n, x.pics.length - 1); const key = JSON.stringify([x, n]); if (!force && key === drawn) return;
    // Only this change's own news may redraw it, and never while a finger is on the picture or in the box.
    if (!force && drawn && (root.contains(document.activeElement) && /TEXTAREA|INPUT/.test(document.activeElement.tagName))) { const s = $('.rvnew', root); if (s && JSON.parse(drawn)[0].at !== x.at) s.hidden = false; return; }
    drawn = key; const p = x.pics[n], w = place(p), h = el('h2', { className: 'display' }), i = order.indexOf(at); title(h, w.screen);
    const box = el('textarea', { rows: 3, maxLength: 1000, value: notes[x.id] ?? '', placeholder: 'What would you change?', 'aria-label': 'What would you change?' });
    box.addEventListener('input', () => { if (box.value) notes[x.id] = box.value; else delete notes[x.id]; write(`${KEEP}-notes`, notes); });
    const fresh = btn('up', 'There is a newer picture: show it', () => go(at, n)); fresh.classList.add('rvnew'); fresh.hidden = true;
    const by = x.by && el('span', { className: 'rvby' }, el('i'), name(x.by)); if (by) by.style.setProperty('--c', colour(x.by));
    root.replaceChildren(
      el('div', { className: 'rvtop' }, iconBtn('back', 'The one before', () => step(-1)), el('p', { className: 'soft rvleft', role: 'status' }, left ? `${left} to look at` : 'All looked at'), iconBtn('back', 'The next one', () => step(1), 'flip')),
      el('div', { className: 'rvhead' }, el('span', { className: `rvon ${p.kind}` }, icon(p.kind === 'phone' ? 'phone' : 'globe'), w.on), h, el('p', { className: 'rvfor' }, el('b', {}, 'What for: '), x.name ?? `item ${x.id}`),
        el('p', { className: 'soft' }, x.where ?? 'Still being worked on', by)),
      el('div', { className: `rvpic ${p.kind}` }, compare(p), x.pics.length > 1 && el('div', { className: 'rvtabs', role: 'group', 'aria-label': 'Pictures of this change' }, ...x.pics.map((q, k) => { const o = place(q); return el('button', { type: 'button', 'aria-pressed': String(k === n), onclick: () => go(at, k, k < n ? -1 : 1) }, el('b', {}, o.screen), el('span', {}, o.on)); }))),
      el('div', { className: 'rvsay' }, fresh, x.answer && el('p', { className: 'rvsaid' }, icon(x.waiting ? 'info' : 'check'), el('span', {}, x.waiting ? `New pictures since you said "${SAID[x.answer.what]}"` : `You said: ${SAID[x.answer.what]}`, x.answer.note && el('q', {}, x.answer.note))),
        box, el('div', { className: 'rvkeys' }, btn('check', 'Good', () => say(x, 'good'), 'main'), btn('pencil', 'Change it', () => say(x, 'change')), btn('back', 'Old one back', () => say(x, 'old')), btn(null, 'Later', () => { order = [...order.filter((id) => id !== at), at]; const t = order.find((id) => find(id)?.waiting && id !== at); if (t) go(t); else toast('That was the last one.'); }, 'quiet'))));
    [...root.querySelectorAll('.flip')].at(0).disabled = i === order.length - 1; root.querySelector('.rvtop .icon').disabled = i === 0;
    const tab = $('.rvtabs [aria-pressed=true]', root); if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 40;
  }
  // Opened from somewhere else at one change: that one first.
  function open() { if (list && shown && want) { line(); const id = want; want = null; if (find(id)) return go(id); } draw(); }
  function badge() {
    const k = waiting(); for (const b of document.querySelectorAll('.rvb')) { b.hidden = !k; text(b, String(k)); }
    const c = $('#looks'); c.hidden = !k; if (k) { title($('h2', c), k === 1 ? 'One change to look at' : `${k} changes to look at`); text($('p', c), list.filter((x) => x.waiting && x.name).slice(0, 3).map((x) => x.name.split(/[:(;]/)[0].trim()).join(' \u00b7 ')); }
  }
  return {
    show(on, id) { shown = on; if (!on) return; if (id) { want = id; history.replaceState(null, '', '#review'); } open(); }, take(v) { list = v; badge(); open(); },
    clear() { list = null; order = []; at = null; drawn = ''; root.replaceChildren(); for (const b of document.querySelectorAll('.rvb')) b.hidden = true; $('#looks').hidden = true; },
  };
}
