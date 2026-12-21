// The Hub page. Everything from accounts or the list is put in as text, never as HTML.
const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
const NS = 'http://www.w3.org/2000/svg';
const icon = (n) => { const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); u.setAttribute('href', `#i-${n}`); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; };
const text = (e, t) => { if (e.textContent !== t) e.textContent = t; };
const iconBtn = (n, label, onclick, cls = '') => el('button', { type: 'button', className: `icon ${cls}`, 'aria-label': label, title: label, onclick }, icon(n));
const btn = (n, label, onclick, cls = '') => el('button', { type: 'button', className: `btn ${cls}`, onclick }, n && icon(n), label);

let me = {}, state = null, board = null, seq = 0, source = null, poll = null, who = null, hold = false;

// ---------- talking to the server
async function api(path, body) {
  let r;
  try {
    r = await fetch(`/hub/api/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub': '1' }, body: JSON.stringify(body) } : {});
  } catch { return { error: 'No connection. Try again.' }; }
  const j = await r.json().catch(() => ({ error: 'Something went wrong here.' }));
  if (r.status === 401 && !['login', 'code'].includes(path)) boot();
  return j;
}
let toastTimer;
function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = bad ? 'on bad' : 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 2500 + msg.length * 40);
}
async function act(path, body, ok) {
  const r = await api(path, body);
  if (r.error) toast(r.error, true); else if (r.notes?.length) toast(r.notes.join(' ')); else if (ok) toast(ok);
  return !r.error;
}

// ---------- sign in
async function boot() {
  source?.close(); source = null; clearInterval(poll); poll = null;
  me = await api('me');
  if (me.error) { toast(me.error, true); return setTimeout(boot, 5000); }
  $('#signin').hidden = me.signedIn; $('#app').hidden = !me.signedIn;
  if (!me.signedIn) return showStep(me);
  $('#readonly').hidden = me.control;
  for (const e of document.querySelectorAll('.ctl')) e.hidden = !me.control;
  for (const b of document.querySelectorAll('[data-mode]')) b.disabled = !me.control;
  $('#cards').replaceChildren(); cards.clear(); seq = 0; $('#feed').replaceChildren();
  follow();
}
function showStep(s) {
  $('#f-pass').hidden = !!s.step; $('#f-code').hidden = !s.step; $('#enrol').hidden = s.step !== 'enrol';
  if (s.step === 'enrol') {
    text($('#secret'), s.secret.match(/.{4}/g).join(' '));
    if (s.link.startsWith('otpauth://')) $('#otp').href = s.link;
    $('#qr').replaceChildren(...(s.qr ? [drawQr(s.qr)] : []));
  }
  $(s.step ? '#f-code input' : '#f-pass input').focus();
}
function drawQr(rows) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', `0 0 ${rows.length} ${rows.length}`); s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Code to scan');
  p.setAttribute('d', rows.flatMap((r, y) => [...r].map((c, x) => (c === '1' ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  s.append(p); return s;
}
async function submit(form, path, body) {
  const b = $('.main', form); b.disabled = true; text($('#oops'), '');
  const r = await api(path, body); b.disabled = false;
  if (r.error) { text($('#oops'), r.error); if (r.restart) showStep({}); return null; }
  return r;
}
$('#f-pass').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  const r = await submit(f, 'login', { user: f.user.value, password: f.password.value });
  f.password.value = ''; if (r) showStep(r);
});
$('#f-code').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  const r = await submit(f, 'code', { code: f.code.value }); f.code.value = '';
  if (r) { $('#secret').textContent = ''; $('#qr').replaceChildren(); $('#otp').removeAttribute('href'); boot(); }
});
$('#again').addEventListener('click', () => { text($('#oops'), ''); showStep({}); });
$('#logout').addEventListener('click', async () => { await api('logout', {}); boot(); });

// ---------- live
function online(on) { const l = $('#live'); l.classList.toggle('off', !on); text(l, on ? 'Live' : 'Reconnecting'); }
function take(p) {
  if (p.state) { state = p.state; drawHome(); if (board) drawList(); } // first: the room uses its names
  if (p.room) { seq = Math.max(seq, p.room.at(-1).seq); drawRoom(p.room); }
  if ('board' in p) { board = p.board; drawList(); }
}
function follow() {
  source = new EventSource(`/hub/api/live?since=${seq}`);
  source.onopen = () => { online(true); clearInterval(poll); poll = null; };
  source.onmessage = (e) => take(JSON.parse(e.data));
  source.addEventListener('bye', boot);
  source.onerror = () => {
    online(false);
    if (source.readyState === EventSource.CLOSED) setTimeout(() => { if (source?.readyState === EventSource.CLOSED) boot(); }, 5000);
    poll ??= setInterval(async () => { const r = await api(`state?since=${seq}`); if (!r.error) { online(true); take(r); } }, 5000);
  };
}

// ---------- home
const STATE = { 'signed-out': 'Signed out', stopped: 'Stopped', idle: 'Free', working: 'Working', limit: 'At its limit', error: 'Problem' };
const QUICK = ['Carry on with the board', 'Fix bugs first', 'Finish up and hand off', 'Status in one line'];
const WAIT = { start: 'Starting', stop: 'Stopping', takeover: 'Taking over a task', prompt: 'Message on its way', shot: 'Taking a screenshot' };
const cards = new Map();
const clock = (t) => { const d = new Date(t), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString('en-GB', { ...(today ? {} : { weekday: 'short' }), hour: '2-digit', minute: '2-digit' }); };
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} days ago`; };
const name = (id) => state?.accounts.find((a) => a.id === id)?.label ?? id;

function sayForm(send, label, pic = 'send', does = 'Send') {
  const t = el('textarea', { rows: 1, maxLength: 4000, placeholder: label, 'aria-label': label });
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) f.requestSubmit(); });
  const f = el('form', { className: 'say', onsubmit: async (e) => { e.preventDefault(); const v = t.value.trim(); if (v && await send(v)) t.value = ''; } }, t, el('button', { className: 'icon main', 'aria-label': does }, icon(pic)));
  return f;
}
function makeCard(id) {
  const c = { name: el('h3'), state: el('span'), task: el('p', { className: 'task' }), said: el('p', { className: 'soft said' }), meta: el('p', { className: 'soft' }), wait: el('p', { className: 'soft' }), shots: el('div', { className: 'shots' }), shotKey: '' };
  const meter = (label) => { const n = el('b'), i = el('i'), bar = el('div', { className: 'bar' }, i); return { n, i, bar, box: el('div', {}, el('span', {}, label, n), bar) }; };
  c.five = meter('5 hours'); c.week = meter('Week'); c.reset = el('p', { className: 'soft' });
  c.root = el('article', { className: 'card' }, el('div', { className: 'top' }, c.name, c.state), c.task, c.said, c.meta, el('div', { className: 'use' }, c.five.box, c.week.box, c.reset), c.shots, c.wait);
  if (me.control) {
    c.start = btn('play', 'Start', () => act('start', { accounts: [id] })); c.stop = btn('stop', 'Stop', () => act('stop', { accounts: [id] }));
    c.hand = btn('swap', 'Hand over', () => act('handover', { account: id })); c.web = btn('camera', 'Screenshot', () => act('shot', { account: id, kind: 'web', page: '/' }, 'Screenshot on its way.'));
    c.root.append(el('div', { className: 'acts' }, c.start, c.stop, c.hand, c.web), sayForm((v) => act('prompt', { accounts: [id], text: v }, 'Sent.'), 'Tell this account'));
  }
  return c;
}
const fill = (m, v) => { text(m.n, v === null ? 'not known' : `${v}%`); m.i.style.width = `${v ?? 0}%`; m.bar.className = `bar ${v >= 95 ? 'bad' : v >= 80 ? 'warn' : ''}`; };
function drawHome() {
  const s = state, total = (s.open ?? 0) + (s.done ?? 0);
  text($('#open'), s.open === null ? 'not known' : String(s.open)); text($('#done'), String(s.done ?? 0));
  $('#pbar i').style.width = total ? `${(100 * s.done) / total}%` : '0'; $('#pbar').setAttribute('aria-label', `${s.done ?? 0} of ${total} done`);
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === s.mode));
  text($('#modehelp'), s.mode === 'together' ? 'Everyone works at once. If one hits its limit, a free one picks up its task.' : 'One works. When it hits its limit, the next one carries on.');
  $('#grabs').hidden = !s.grabs.length;
  $('#grabs ul').replaceChildren(...s.grabs.map((g) => el('li', {}, el('div', {}, el('b', {}, g.item), g.name ? ` ${g.name}` : ''), el('div', { className: 'soft' }, g.to ? `On its way from ${name(g.from)} to ${name(g.to)}` : `From ${name(g.from)}. The next free account takes it.`))));
  $('#noacc').hidden = s.accounts.length > 0;
  for (const [id, c] of cards) if (!s.accounts.some((a) => a.id === id)) { c.root.remove(); cards.delete(id); }
  for (const a of s.accounts) {
    let c = cards.get(a.id);
    if (!c) { c = makeCard(a.id); cards.set(a.id, c); $('#cards').append(c.root); }
    text(c.name, a.label); text(c.state, a.offline ? 'PC offline' : STATE[a.state]); c.state.className = `state ${a.offline ? '' : a.state}`;
    c.task.replaceChildren(...(a.item ? [el('b', {}, a.item), ' '] : []), a.task ?? (a.item ? '' : 'No task yet'));
    text(c.said, a.lastText ?? ''); c.said.hidden = !a.lastText;
    text(c.meta, a.lastActivity ? `Last active ${ago(a.lastActivity)}` : 'Not active yet');
    fill(c.five, a.usage.fiveHour); fill(c.week, a.usage.weekly);
    text(c.reset, a.usage.resetsAt ? `Resets at ${clock(a.usage.resetsAt)}` : ''); c.reset.hidden = !a.usage.resetsAt;
    const w = a.waiting.map((x) => WAIT[x]).filter(Boolean); text(c.wait, w.join('. ')); c.wait.hidden = !w.length;
    if (me.control) {
      const key = JSON.stringify(a.shots);
      if (key !== c.shotKey) {
        c.shotKey = key;
        c.shots.replaceChildren(...Object.entries(a.shots).sort((x, y) => y[1].at - x[1].at).map(([kind, v]) => {
          const src = `/hub/api/shot/${a.id}/${kind}?v=${v.at}`;
          return el('button', { type: 'button', 'aria-label': `Open the ${kind} screenshot`, onclick: () => { $('#big img').src = src; $('#big').showModal(); } }, el('img', { src, alt: `${a.label}: ${kind} screenshot`, loading: 'lazy' }));
        }));
      }
      const up = ['working', 'idle', 'error'].includes(a.state);
      c.start.hidden = up && !(s.mode !== 'together' && s.active !== a.id) || a.state === 'limit' || a.state === 'signed-out'; c.stop.hidden = !up && a.state !== 'limit'; c.hand.hidden = !a.item;
    }
    c.shots.hidden = !c.shots.childElementCount;
  }
  drawWho();
}
function drawWho() {
  if (who && !state.accounts.some((a) => a.id === who)) who = null;
  const key = JSON.stringify([who, state.accounts.map((a) => a.label)]);
  if ($('#who').dataset.key === key) return;
  $('#who').dataset.key = key;
  $('#who').replaceChildren(...[[null, 'Everyone'], ...state.accounts.map((a) => [a.id, a.label])].map(([id, label]) => el('button', { type: 'button', 'aria-pressed': String(who === id), onclick: () => { who = id; drawWho(); } }, label)));
}
const tell = (t) => act('prompt', { ...(who ? { accounts: [who] } : { all: true }), text: t }, 'Sent.');
$('#quick').append(...QUICK.map((q) => btn(null, q, () => tell(`${q}.`))));
$('#ask form').replaceWith(sayForm(tell, 'Write something'));
$('#startall').addEventListener('click', () => act('start', { all: true }, 'Starting.'));
$('#stopall').addEventListener('click', () => act('stop', { all: true }, 'Stopping.'));
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => act('mode', { mode: b.dataset.mode }));
$('#big').addEventListener('click', () => $('#big').close());
setInterval(() => { if (state && !document.hidden) drawHome(); }, 30000);

// ---------- room
function drawRoom(fresh) {
  const feed = $('#feed');
  for (const r of fresh) {
    if (feed.firstChild && Number(feed.firstChild.dataset.seq) >= r.seq) continue;
    const li = el('li', { className: `r-${r.kind}` }, el('time', { dateTime: r.at }, clock(r.at)), r.account && el('b', {}, `${name(r.account)} `), r.text);
    li.dataset.seq = r.seq; li.dataset.account = r.account ?? ''; feed.prepend(li);
  }
  while (feed.childElementCount > 300) feed.lastChild.remove();
}

// ---------- the open list. Changes show at once; they stay marked until the PC has saved them.
const opened = new Map(), tag = (t) => el('span', { className: t === 'Saved' ? 'now' : 'wait' }, t);
function merged() {
  const live = board.edits.filter((e) => e.status === 'pending' || (e.status === 'done' && e.endedAt > board.at)), failed = new Map(board.edits.filter((e) => e.status === 'failed').map((e) => [e.id ?? e.cmd, e]));
  const groups = board.groups.map((g) => ({ name: g.name, items: g.items.map((i) => ({ ...i, fail: failed.get(i.id)?.out })) }));
  const adds = [];
  for (const e of live) {
    if (e.op === 'add') { adds.push({ name: e.text, tag: e.status === 'done' ? 'Saved' : 'Saving' }); continue; }
    const g = groups.find((x) => x.items.some((i) => i.id === e.id)); if (!g) continue;
    const at = g.items.findIndex((i) => i.id === e.id), it = g.items[at];
    it.tag = e.status === 'done' ? 'Saved' : 'Saving'; if (board.edits.indexOf(e) > board.edits.indexOf(failed.get(e.id))) it.fail = undefined;
    if (e.op === 'edit') it.name = e.text;
    if (e.op === 'drop') it.gone = true;
    if (e.op === 'reorder') { g.items.splice(at, 1); const b = e.before === null ? g.items.length : g.items.findIndex((i) => i.id === e.before); g.items.splice(b < 0 ? g.items.length : b, 0, it); }
  }
  for (const e of failed.values()) if (e.op === 'add') adds.push({ name: e.text, fail: e.out });
  return { groups, adds };
}
function drawList() {
  if (hold) return;
  const box = $('#groups');
  if (!board) return box.replaceChildren(el('p', { className: 'soft' }, 'The list shows up when its PC is on.'));
  const { groups, adds } = merged(), busy = new Map((state?.accounts ?? []).filter((a) => a.item && ['working', 'idle'].includes(a.state)).map((a) => [a.item, a.label]));
  box.replaceChildren(
    ...adds.map((a) => el('div', { className: 'item noctl' }, el('div', { className: 'txt' }, el('div', { className: 'words' }, a.name), el('div', { className: 'meta' }, a.fail === undefined ? tag(a.tag) : el('span', { className: 'fail' }, `Not saved. ${a.fail}`))))),
    ...groups.filter((g) => g.items.length).map((g, n) => {
      const items = el('div', {}, ...g.items.map((i, at) => row(i, at, g, busy)));
      const d = el('details', { open: opened.get(g.name) ?? n === 0 }, el('summary', {}, el('span', {}, g.name), el('small', {}, String(g.items.filter((i) => !i.gone).length)), icon('down')), items);
      d.addEventListener('toggle', () => opened.set(g.name, d.open));
      return d;
    }));
}
function row(i, at, g, busy) {
  const move = (before) => act('board', { op: 'reorder', id: i.id, before }), next = g.items;
  const r = el('div', { className: `item ${me.control ? '' : 'noctl'} ${i.gone ? 'gone' : ''}` });
  r.dataset.id = i.id;
  const txt = el('div', { className: 'txt' }, el('div', { className: 'words' }, i.name), el('div', { className: 'meta' }, el('span', {}, i.id), i.when && el('span', {}, i.when),
    busy.has(i.id) ? el('span', { className: 'now' }, `${busy.get(i.id)} is on it`) : i.started && el('span', { className: 'now' }, 'Started'), i.tag && tag(i.tag), i.fail !== undefined && el('span', { className: 'fail' }, `Not saved. ${i.fail}`)));
  if (!me.control) { r.append(txt); return r; }
  const grip = iconBtn('grip', 'Drag to move', () => {}, 'grip');
  grip.addEventListener('pointerdown', (e) => drag(e, r, i.id));
  const up = iconBtn('up', 'Move up', () => move(next[at - 1].id)), down = iconBtn('down', 'Move down', () => move(next[at + 2]?.id ?? null));
  up.disabled = at === 0; down.disabled = at === next.length - 1;
  r.append(grip, txt);
  if (!i.gone) r.append(el('div', { className: 'tools' }, up, down, iconBtn('pencil', 'Change the words', () => edit(i, txt, r)), iconBtn('check', 'Mark as done', () => act('board', { op: 'drop', id: i.id }, 'Marked as done.'))));
  return r;
}
function edit(i, txt, r) {
  hold = true; $('.tools', r).hidden = true;
  const t = el('textarea', { value: i.name, maxLength: 500, 'aria-label': 'Words' }), end = () => { hold = false; drawList(); };
  txt.replaceChildren(el('form', { className: 'edit', onsubmit: async (e) => { e.preventDefault(); if (t.value.trim() === i.name || await act('board', { op: 'edit', id: i.id, text: t.value })) end(); } }, t, el('div', { className: 'row' }, el('button', { className: 'btn main' }, 'Save'), btn(null, 'Cancel', end))));
  t.focus();
}
function drag(e, r, id) {
  if (e.button || hold) return;
  e.preventDefault(); hold = true;
  const all = [...r.parentElement.children], from = all.indexOf(r), rects = all.map((x) => x.getBoundingClientRect()), y0 = e.clientY + scrollY, h = rects[from].height;
  let to = from, y = e.clientY, raf = 0;
  r.classList.add('drag'); for (const x of all) if (x !== r) x.classList.add('shift');
  e.target.setPointerCapture(e.pointerId);
  const place = () => {
    const dy = y + scrollY - y0, mid = rects[from].top + h / 2 + dy; // page positions as they were when the drag began
    r.style.transform = `translateY(${dy}px)`;
    to = rects.filter((q, n) => n !== from && q.top + q.height / 2 < mid).length;
    all.forEach((x, n) => { if (n !== from) x.style.transform = n > from && n <= to ? `translateY(${-h}px)` : n < from && n >= to ? `translateY(${h}px)` : ''; });
  };
  const roll = () => { const v = y < 90 ? -9 : y > innerHeight - 110 ? 9 : 0; if (v) { scrollBy(0, v); place(); } raf = requestAnimationFrame(roll); };
  const go = (ev) => { y = ev.clientY; place(); };
  const end = async (ev) => {
    cancelAnimationFrame(raf); e.target.removeEventListener('pointermove', go); e.target.removeEventListener('pointerup', end); e.target.removeEventListener('pointercancel', end);
    const others = all.filter((x) => x !== r);
    if (ev.type === 'pointerup' && to !== from) await act('board', { op: 'reorder', id, before: others[to]?.dataset.id ?? null });
    setTimeout(() => { hold = false; drawList(); }, to === from ? 0 : 300); // the change comes back over the live feed first, so nothing jumps
  };
  e.target.addEventListener('pointermove', go); e.target.addEventListener('pointerup', end); e.target.addEventListener('pointercancel', end);
  raf = requestAnimationFrame(roll);
}
$('#add').replaceWith(Object.assign(sayForm((v) => act('board', { op: 'add', text: v }, 'Added.'), 'Add something', 'plus', 'Add'), { id: 'add', className: 'say ctl' }));
$('#add textarea').maxLength = 500;

// ---------- pages (phones)
function go(tab) { $('#app').dataset.tab = tab; for (const b of document.querySelectorAll('[data-go]')) b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); scrollTo(0, 0); }
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => go(b.dataset.go));
go('home');
boot();
