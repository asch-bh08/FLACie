// Review: one change at a time, big, with what it is, where it is, and an answer. It never moves on by itself: new pictures join the end.
import { $, btn, calm, clock, day, el, icon, iconBtn, text, title } from './ui.js';
import { compare } from './report.js';

const SAID = { good: 'Good', change: 'Change it', old: 'Put the old one back', gone: 'Removed' }, KEEP = 'hub-review';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
// Under a change's name: where it is, as far as the list says.
export const whereWords = (x) => (x.done ? x.where || 'Finished' : 'Not finished yet');
// "playlist-1440" on the web: the Playlist page, PC size.
export function place(p) {
  let n = p.name.replace(/-+/g, ' ').trim(), size = ''; const w = /\s(\d{3,4})(?:x\d{3,4})?$/.exec(n);
  if (w) { n = n.slice(0, w.index); size = Number(w[1]) < 600 ? 'phone size' : Number(w[1]) < 1000 ? 'tablet size' : 'PC size'; }
  const s = /\s(phone|mobile|narrow|pc|desktop|wide|tablet)$/i.exec(n); if (s) { n = n.slice(0, s.index); size ||= /phone|mobile|narrow/i.test(s[1]) ? 'phone size' : /tablet/i.test(s[1]) ? 'tablet size' : 'PC size'; }
  return { screen: n.charAt(0).toUpperCase() + n.slice(1), on: p.kind === 'phone' ? 'Phone app' : size ? `Website, ${size}` : 'Website' };
}

/** Which version a picture shows and when it was taken, for the line under the name (4h0). */
export const taken = (i) => `${i.taken ? 'taken' : 'came in'} ${day(i.taken ?? i.got)}, ${new Date(i.taken ?? i.got).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${i.v ? `, version ${i.v}` : ', version not known'}`;
/** The changes to go through: only what waits (4l3; the Hub stays open on a phone for days, so the answered ones piled up). stay: the one on screen, kept until you leave it. */
export const inLine = (list, had = [], stay = null) => { const l = list.filter((x) => x.waiting || x.id === stay).map((x) => x.id); return [...had.filter((id) => l.includes(id)), ...l.filter((id) => !had.includes(id))]; };
/** The ones you answered, the last answer first. The same rule: what is on screen stays, and nothing changes places while you look. */
export const lookedAt = (list, had = [], stay = null) => { const l = list.filter((x) => !x.waiting || x.id === stay).sort((a, b) => (b.answer?.at ?? 0) - (a.answer?.at ?? 0)).map((x) => x.id); return [...had.filter((id) => l.includes(id)), ...l.filter((id) => !had.includes(id))]; };

export function review({ api, toast, name, colour, accounts }) {
  const root = $('#review'); let list = null, shown = false, order = [], at = null, old = false, n = 0, drawn = '', busy = false, want = null; const notes = read(`${KEEP}-notes`, {});
  const find = (id) => list?.find((x) => x.id === id), waiting = () => (list ?? []).filter((x) => x.waiting).length;
  // The order is made once. What comes in later goes to the end, so nothing jumps while you look.
  function line() {
    if (old) { order = lookedAt(list, order, at); if (!order.includes(at)) { at = order[0] ?? null; n = 0; } return; }
    order = order.length ? inLine([...list].sort((a, b) => a.at - b.at), order, at) : inLine([...list].sort((a, b) => b.done - a.done || b.at - a.at));
    if (!order.includes(at)) { const was = read(`${KEEP}-at`, null); at = find(was?.id)?.waiting ? was.id : order.find((id) => find(id).waiting) ?? order[0] ?? null; n = at === was?.id ? was.n : 0; }
  }
  function go(id, k = 0, dir = 1) {
    at = id; n = k; write(`${KEEP}-at`, { id, n }); draw(true);
    if (!calm()) $('.rvpic', root)?.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  // New or Looked at: two lists apart, each with its number.
  function which(v) { if (v === old && at !== OTHER) return; old = v; order = []; at = null; n = 0; drawn = ''; draw(true); }
  const lists = () => el('div', { className: 'rvwhich', role: 'group', 'aria-label': 'Which changes to see' }, ...[[false, 'New'], [true, 'Looked at']].map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(old === v), onclick: () => which(v) }, el('b', {}, t), el('span', {}))));
  function marks() {
    const i = order.indexOf(at), k = waiting(), b = [...root.querySelectorAll('.rvwhich span')]; if (b.length) { text(b[0], String(k)); text(b[1], String(list.length - k)); }
    const l = $('.rvleft', root); if (!l) return; text(l, `${i + 1} of ${order.length}`); const [prev, nxt] = root.querySelectorAll('.rvtop .icon'); prev.disabled = i === 0; nxt.disabled = i === order.length - 1;
  }
  const step = (d) => { const i = order.indexOf(at) + d; if (order[i]) go(order[i], 0, d); };
  const next = () => { if (old) return draw(true); const i = order.indexOf(at), l = [...order.slice(i + 1), ...order.slice(0, i)], id = l.find((x) => find(x)?.waiting && x !== at); if (id) go(id); else { at = null; drawn = ''; draw(true); } };
  // ---------- what you write, your screenshots and who it goes to: kept on this device until it is sent
  const OTHER = 'other', draft = (id) => { const d = notes[id]; return typeof d === 'string' ? { t: d, pics: [] } : { t: '', pics: [], ...d }; };
  function keep(id, more) { const d = { ...draft(id), ...more }; if (d.t || d.pics.length || d.to) notes[id] = d; else delete notes[id]; write(`${KEEP}-notes`, notes); }
  // Made smaller here first: a full PC screen stays easy to read at this size.
  async function shrink(file) {
    const b = await createImageBitmap(file);
    for (const [most, q] of [[1920, 0.86], [1600, 0.78], [1280, 0.7]]) {
      const k = Math.min(1, most / Math.max(b.width, b.height)), c = el('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) }); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
      const u = c.toDataURL('image/jpeg', q).split(',')[1]; if (u.length < 1_700_000) return u;
    }
    throw new Error('big');
  }
  async function add(files, key) {
    for (const f of [...files].filter((x) => x.type.startsWith('image/'))) {
      if (draft(key).pics.length >= 6) { toast('Up to 6 screenshots at a time.', true); break; }
      let data; try { data = await shrink(f); } catch { toast('That picture could not be opened.', true); continue; }
      const r = await api('review-pic', { data }); if (r.error) { toast(r.error, true); continue; } keep(key, { pics: [...draft(key).pics, r.id] }); thumbs(key);
    }
  }
  function thumbs(key) {
    const box = $('.rvshots', root); if (!box || (at === OTHER ? OTHER : at) !== key) return;
    box.replaceChildren(...draft(key).pics.map((id, k) => el('div', {}, el('img', { src: `/hub/api/review-pic/${id}`, alt: `Your screenshot ${k + 1}` }), iconBtn('close', `Take screenshot ${k + 1} out`, () => { keep(key, { pics: draft(key).pics.filter((x) => x !== id) }); thumbs(key); }))));
  }
  addEventListener('paste', (e) => { const f = shown && !document.querySelector('dialog[open]') ? [...(e.clipboardData?.files ?? [])] : []; if (f.length && at) { e.preventDefault(); add(f, at); } });
  root.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); root.classList.add('drop'); } });
  root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('drop'); });
  root.addEventListener('drop', (e) => { root.classList.remove('drop'); if (e.dataTransfer.files.length && at) { e.preventDefault(); add(e.dataTransfer.files, at); } });
  // The box itself. by: who made it, chosen unless you choose somebody else.
  function compose(key, by, words) {
    const d = draft(key), box = el('textarea', { rows: 3, maxLength: 4000, value: d.t, placeholder: words, 'aria-label': words }); box.addEventListener('input', () => keep(key, { t: box.value }));
    const o = (v, t) => el('option', { value: v, selected: (d.to ?? (by ? `${by}|` : '')) === v }, t), to = el('select', { 'aria-label': 'Who it goes to' }, !by && o('', 'Choose who it goes to'), ...accounts().flatMap((a) => [o(`${a.id}|`, `${name(a.id)}${a.id === by ? ', who made it' : ''}`), ...(a.helpers ?? []).filter((h) => !h.done).map((h) => o(`${a.id}|${h.id}`, `\u00a0\u00a0\u00a0${h.code ?? 'Helper'}: ${h.name}`))]));
    to.addEventListener('change', () => keep(key, { to: to.value || undefined }));
    const file = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true }); file.addEventListener('change', () => { add(file.files, key); file.value = ''; });
    return [el('label', { className: 'rvto' }, el('span', {}, 'Goes to'), to), box, el('div', { className: 'rvshots' }), btn('image', 'Add screenshots', () => file.click(), 'quiet rvadd'), el('p', { className: 'soft rvtip' }, 'Or paste them, or drop them anywhere here.'), file];
  }
  async function post(key, body) {
    if (busy) return false; const d = draft(key), [to, helper] = ($('.rvto select', root)?.value ?? '').split('|');
    busy = true; const r = await api('review', { note: d.t.trim(), shots: d.pics, ...(to && { to }), ...(helper && { helper }), ...body }); busy = false;
    if (r.error) { toast(r.error, true); return false; } delete notes[key]; write(`${KEEP}-notes`, notes); return true;
  }
  async function say(x, what) {
    const d = draft(x.id), p = x.pics[Math.min(n, x.pics.length - 1)];
    if (what === 'change' && !d.t.trim() && !d.pics.length) { toast('Write what you would change, then press Change it.'); $('textarea', root).focus(); return; }
    if (!await post(x.id, { id: x.id, what, pic: { kind: p.kind, name: p.name }, seen: x.at })) return;
    toast(['good', 'gone'].includes(what) && !d.t.trim() && !d.pics.length ? (what === 'good' ? 'Marked as good.' : 'Removed. It is under Looked at if you want it back.') : 'Saved. It is sent in a minute.');
    x.waiting = false; x.answer = { what, note: d.t.trim(), shots: d.pics.length, at: Date.now(), sent: false }; badge(); next();
  }
  let from = null; // the change you were on before "Say something else"
  function other() { from = at; at = OTHER; draw(true); $('textarea', root).focus({ preventScroll: true }); }
  function drawOther() {
    const h = el('h2', { className: 'display' }); title(h, 'Say something else'); const back = () => { at = from; drawn = ''; draw(true); };
    root.replaceChildren(el('div', { className: 'rvtop' }, iconBtn('back', 'Back to the pictures', back), el('span')), el('div', { className: 'rvhead' }, h, el('p', { className: 'soft' }, 'Anything at all: what bugs you, what you want, with screenshots. It goes straight to the chat you choose.')),
      el('div', { className: 'rvsay' }, ...compose(OTHER, null, 'What is on your mind?'), btn('up', 'Send', async () => { if (!($('.rvto select', root).value)) return toast('Choose who it goes to.', true); if (await post(OTHER, { id: null, what: 'say' })) { toast('Sent in a minute.'); back(); } }, 'main'))); thumbs(OTHER);
  }
  function draw(force) {
    if (!list || !shown) return; if (at === OTHER) { if (force || !$('.rvsay', root)) drawOther(); return; } line(); const x = find(at);
    if (!x) { drawn = ''; root.replaceChildren(el('div', { className: 'rvtop' }, lists()), el('p', { className: 'empty' }, old ? 'Nothing looked at yet. What you answer goes here.' : 'Nothing new to look at. New before and after pictures show up here by themselves.'), btn('say', 'Say something else', other)); return marks(); }
    marks();
    n = Math.min(n, x.pics.length - 1); const key = JSON.stringify([x, n, old]); if (!force && key === drawn) return;
    // Only this change's own news may redraw it, and never while a finger is on the picture or in the box.
    if (!force && drawn && (root.contains(document.activeElement) && /TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName))) { const s = $('.rvnew', root); if (s && JSON.parse(drawn)[0].at !== x.at) s.hidden = false; return; }
    drawn = key; const p = x.pics[n], w = place(p), h = el('h2', { className: 'display' }); title(h, w.screen);
    const fresh = btn('up', 'There is a newer picture: show it', () => go(at, n)); fresh.classList.add('rvnew'); fresh.hidden = true;
    const by = x.by && el('span', { className: 'rvby' }, el('i'), name(x.by)); if (by) by.style.setProperty('--c', colour(x.by));
    root.replaceChildren(
      el('div', { className: 'rvtop' }, lists(), iconBtn('back', 'The one before', () => step(-1)), el('p', { className: 'soft rvleft', role: 'status' }), iconBtn('back', 'The next one', () => step(1), 'flip')),
      el('div', { className: 'rvhead' }, el('span', { className: `rvon ${p.kind}` }, icon(p.kind === 'phone' ? 'phone' : 'globe'), w.on), h, el('p', { className: 'rvfor' }, el('b', {}, 'What for: '), x.name ?? `item ${x.id}`),
        el('p', { className: 'soft' }, whereWords(x), by), el('p', { className: 'soft rvwhen' }, `Now: ${taken(p.info.after)}.${p.info.before ? ` Before: ${taken(p.info.before)}.` : ' No picture from before was sent.'}`),
        p.changed && el('p', { className: 'note rvold' }, icon('info'), el('span', {}, `This page was changed after the picture, ${clock(p.changed)}. ${p.asked ? 'A new picture is asked for.' : 'A new picture will be asked for.'}`))),
      el('div', { className: `rvpic ${p.kind}` }, compare(p), x.pics.length > 1 && el('div', { className: 'rvtabs', role: 'group', 'aria-label': 'Pictures of this change' }, ...x.pics.map((q, k) => { const o = place(q); return el('button', { type: 'button', 'aria-pressed': String(k === n), onclick: () => go(at, k, k < n ? -1 : 1) }, el('b', {}, o.screen), el('span', {}, o.on)); }))),
      el('div', { className: 'rvsay' }, fresh, x.answer && el('p', { className: 'rvsaid' }, icon(x.waiting ? 'info' : 'check'), el('span', {}, x.waiting ? `New pictures since you said "${SAID[x.answer.what]}"` : `You said: ${SAID[x.answer.what]}`, x.answer.note && el('q', {}, x.answer.note), x.answer.shots > 0 && el('small', {}, `with ${x.answer.shots} screenshot${x.answer.shots === 1 ? '' : 's'}`), x.answer.why && el('small', {}, x.answer.why), !['good', 'gone'].includes(x.answer.what) && el('small', {}, x.answer.sent ? 'Sent' : 'On its way'))),
        ...compose(x.id, x.by, 'What would you change?'), el('div', { className: 'rvkeys' }, btn('check', 'Good', () => say(x, 'good'), 'main'), btn('pencil', 'Change it', () => say(x, 'change')), btn('back', 'Old one back', () => say(x, 'old')), x.answer?.what === 'gone' && !x.waiting ? btn('up', 'Put it back', async () => { if (await post(x.id, { id: x.id, what: 'back' })) toast('Back under New.'); }) : btn('close', 'Remove', () => say(x, 'gone')), !old && btn(null, 'Later', () => { order = [...order.filter((id) => id !== at), at]; const t = order.find((id) => find(id)?.waiting && id !== at); if (t) go(t); else toast('That was the last one.'); }, 'quiet')), btn('say', 'Say something else', other, 'quiet')));
    thumbs(x.id);
    marks();
    const tab = $('.rvtabs [aria-pressed=true]', root); if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 40;
  }
  // Opened from somewhere else at one change: that one first.
  function open() { if (list && shown && want) { const id = want; want = null; if (find(id)) { old = !find(id).waiting; order = []; at = id; n = 0; line(); if (!order.includes(id)) order.unshift(id); return go(id); } } draw(); }
  function badge() {
    const k = waiting(); for (const b of document.querySelectorAll('.rvb')) { b.hidden = !k; text(b, String(k)); }
    const c = $('#looks'); c.hidden = !k; if (k) { title($('h2', c), k === 1 ? 'One change to look at' : `${k} changes to look at`); text($('p', c), list.filter((x) => x.waiting && x.name).slice(0, 3).map((x) => x.name.split(/[:(;]/)[0].trim()).join(' \u00b7 ')); }
  }
  return {
    show(on, id) { shown = on; if (!on) return; if (id) { want = id; history.replaceState(null, '', '#review'); } open(); }, take(v) { list = v; badge(); open(); },
    clear() { list = null; order = []; at = null; old = false; drawn = ''; root.replaceChildren(); for (const b of document.querySelectorAll('.rvb')) b.hidden = true; $('#looks').hidden = true; },
  };
}
