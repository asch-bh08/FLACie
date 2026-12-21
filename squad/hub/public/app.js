// The Hub page. Everything from accounts, notes or the list is put in as text, never as HTML.
import { $, EASE, ago, btn, calm, clock, cover, el, icon, iconBtn, left, ring, svg, text, title } from './ui.js';
import { brain } from './brain.js';

const TABS = { home: 'Hub', live: 'Live now', list: 'Open list', brain: 'The brain', room: 'The room' };
const COLOURS = ['#e8774f', '#4fc3b8', '#b48cf2', '#ffc857', '#6db3ff', '#ff7fa3', '#9bd36a'];
let me = {}, state = null, board = null, seq = 0, source = null, poll = null, who = null, hold = false, drawn = '';
const colour = (id) => COLOURS[Math.max(0, state?.accounts.findIndex((a) => a.id === id) ?? 0) % COLOURS.length];
const tint = (e, id) => { e.style.setProperty('--c', colour(id)); return e; };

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
  for (const m of [cards, streams]) { for (const c of m.values()) c.root.remove(); m.clear(); }
  state = board = null; seq = 0; drawn = ''; $('#feed').replaceChildren(); notes.clear();
  follow(); route();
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
  return svg('svg', { viewBox: `0 0 ${rows.length} ${rows.length}`, 'shape-rendering': 'crispEdges', role: 'img', 'aria-label': 'Code to scan' },
    svg('path', { d: rows.flatMap((r, y) => [...r].map((c, x) => (c === '1' ? `M${x} ${y}h1v1h-1z` : ''))).join('') }));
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
  if (p.state) { state = p.state; notes.fresh(state.notesAt); drawHome(); if (board) drawList(); } // first: the room uses its names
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
const STEP = { say: 'say', read: 'eye', edit: 'pencil', run: 'run', web: 'globe', done: 'check' };
const cards = new Map(), streams = new Map();
const name = (id) => state?.accounts.find((a) => a.id === id)?.label ?? id;
const heroRing = ring(), heroPct = el('b'), heroNums = el('small');
heroRing.mid.append(heroPct, heroNums); $('#heroring').append(heroRing.root);

function sayForm(send, label, pic = 'up', does = 'Send') {
  const t = el('textarea', { rows: 1, maxLength: 4000, placeholder: label, 'aria-label': label });
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) f.requestSubmit(); });
  const f = el('form', { className: 'say', onsubmit: async (e) => { e.preventDefault(); const v = t.value.trim(); if (v && await send(v)) t.value = ''; } }, t, el('button', { className: 'icon main', 'aria-label': does }, icon(pic)));
  return f;
}
const stateChip = () => { const words = el('span'), root = el('span', {}, el('span', { className: 'eq', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')), words); return { root, set(a) { text(words, a.offline ? 'PC offline' : STATE[a.state]); root.className = `state ${a.offline ? '' : a.state}`; } }; };

// New steps slide in at the bottom; on a card they push the others up.
function steps(ul, feed, first, push = true) {
  const have = new Set([...ul.children].map((x) => x.dataset.k)), keys = feed.map((f) => `${f.at}|${f.kind}|${f.text}`), add = feed.filter((f, i) => !have.has(keys[i]));
  for (const li of [...ul.children]) if (!keys.includes(li.dataset.k)) li.remove();
  if (!add.length) return false;
  let h = 0;
  for (const f of add) {
    const li = el('li', {}, el('span', { className: 'k' }, icon(STEP[f.kind])), el('span', {}, f.text), f.at && el('time', { dateTime: f.at }, clock(f.at)));
    li.dataset.k = `${f.at}|${f.kind}|${f.text}`; ul.append(li); h += li.offsetHeight;
    if (!first && !calm()) li.animate([{ opacity: 0, transform: push ? 'none' : 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE });
  }
  if (push && !first && !calm() && h) ul.animate([{ transform: `translateY(${Math.min(h, 160)}px)` }, { transform: 'none' }], { duration: 460, easing: EASE });
  return true;
}
function zoom(src, from, alt) {
  const d = $('#big'), img = $('img', d); img.alt = alt; img.src = src;
  const grow = () => {
    d.showModal(); if (calm()) return;
    const a = from.getBoundingClientRect(), b = img.getBoundingClientRect(), s = Math.max(a.width / b.width, 0.05);
    img.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${s})` }, { transform: 'none' }], { duration: 420, easing: EASE });
  };
  img.complete && img.naturalWidth ? grow() : img.addEventListener('load', grow, { once: true });
}
function makeCard(id) {
  const c = { name: el('h3'), state: stateChip(), art: el('div', { className: 'art' }), chip: el('span', { className: 'chip' }), task: el('span'), said: el('p', { className: 'soft' }), ul: el('ul'), meta: el('p', { className: 'cap' }), wait: el('p', { className: 'wait' }), artKey: null, first: true };
  c.box = el('div', { className: 'steps' }, c.ul);
  const meter = (label) => { const r = ring(); return { r, box: el('div', {}, r.root, label) }; };
  c.five = meter('5 hours'); c.week = meter('Week'); c.reset = el('p');
  c.body = el('div', { className: 'body' }, el('p', { className: 'task' }, c.chip, c.task), c.box, c.said, c.meta, el('div', { className: 'use' }, c.five.box, c.week.box, c.reset), c.wait);
  c.root = tint(el('article', { className: 'card' }, c.art, c.body), id);
  c.over = el('div', { className: 'who' }, c.name, c.state.root);
  if (me.control) {
    c.start = btn('play', 'Start', () => act('start', { accounts: [id] })); c.stop = btn('stop', 'Stop', () => act('stop', { accounts: [id] }));
    c.hand = btn('swap', 'Hand over', () => act('handover', { account: id }));
    c.web = iconBtn('camera', 'Take a screenshot', () => act('shot', { account: id, kind: 'web', page: '/' }, 'Screenshot on its way.'));
    c.body.append(el('div', { className: 'acts' }, c.start, c.stop, c.hand, c.web), sayForm((v) => act('prompt', { accounts: [id], text: v }, 'Sent.'), 'Tell this account'));
  }
  return c;
}
function drawArt(c, a) {
  const key = JSON.stringify(a.shots ?? null); if (key === c.artKey) return; c.artKey = key;
  const shots = Object.entries(a.shots ?? {}).sort((x, y) => y[1].at - x[1].at), pic = ([kind, v], cls) => {
    const src = `/hub/api/shot/${a.id}/${kind}?v=${v.at}`, b = el('button', { type: 'button', className: cls, 'aria-label': `Open the ${kind} screenshot`, onclick: () => zoom(src, b, `${a.label}: ${kind} screenshot`) }, el('img', { src, alt: '' }));
    return b;
  };
  c.art.replaceChildren(shots[0] ? pic(shots[0], 'pic') : cover(a.id), ...(shots[1] ? [pic(shots[1], 'small')] : []), c.over);
}
function meter(m, v) { text(m.r.mid, v === null ? '?' : `${v}%`); m.r.root.className = `ring ${v === null ? 'none' : v >= 95 ? 'bad' : v >= 80 ? 'warn' : ''}`; m.r.set((v ?? 0) / 100); m.box.title = v === null ? 'Not known yet' : ''; }

const NUM = ['No one', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], num = (n) => NUM[n] ?? String(n);
function sitrep(s) {
  const n = (f) => s.accounts.filter(f).length, all = s.accounts.length, off = n((a) => a.offline), at = (x) => n((a) => !a.offline && a.state === x), work = at('working'), lim = at('limit');
  if (!all) return 'Waiting for a PC';
  if (off === all) return all === 1 ? 'The PC is offline' : 'Every PC is offline';
  if (work && lim) return `${num(work)} working, ${num(lim).toLowerCase()} resting`;
  if (work) return work === all && all > 1 ? `All ${num(all).toLowerCase()} are working` : `${num(work)} working`;
  if (lim) return `${lim === all && all > 1 ? 'Everyone is' : `${num(lim)}`} resting`;
  return at('idle') ? `${num(at('idle'))} free to start` : 'Everyone is stopped';
}
function drawHome() {
  const s = state, total = (s.open ?? 0) + (s.done ?? 0), p = total ? s.done / total : 0;
  heroRing.set(p); text(heroPct, `${Math.floor(p * 100)}%`); text(heroNums, 'done');
  title($('#sitrep'), sitrep(s));
  const next = s.accounts.filter((a) => a.state === 'limit' && a.usage.resetsAt).sort((a, b) => a.usage.resetsAt.localeCompare(b.usage.resetsAt))[0];
  text($('#sitmore'), [s.open === null ? 'The list has not arrived yet.' : `${s.done} done, ${s.open} to go.`, next && `${next.label} is back in ${left(next.usage.resetsAt)}.`].filter(Boolean).join(' '));
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === s.mode));
  text($('#modehelp'), s.mode === 'together' ? 'Everyone works at once. If one hits its limit, a free one picks up its task.' : 'One works. When it hits its limit, the next one carries on.');
  drawGrabs(s);
  $('#noacc').hidden = s.accounts.length > 0;
  for (const m of [cards, streams]) for (const [id, c] of m) if (!s.accounts.some((a) => a.id === id)) { c.root.remove(); m.delete(id); }
  for (const a of s.accounts) {
    let c = cards.get(a.id);
    if (!c) { c = makeCard(a.id); cards.set(a.id, c); $('#cards').append(c.root); }
    text(c.name, a.label); c.state.set(a); drawArt(c, a);
    c.root.classList.toggle('on', !a.offline && a.state === 'working'); c.root.classList.toggle('off', a.offline || ['stopped', 'signed-out'].includes(a.state));
    c.chip.hidden = !a.item; text(c.chip, a.item ?? ''); text(c.task, a.task ?? (a.item ? '' : 'No task yet'));
    const feed = a.feed ?? []; c.box.hidden = !feed.length; if (feed.length) { steps(c.ul, feed.slice(-6), c.first); c.first = false; }
    c.said.hidden = feed.length > 0 || !a.lastText; text(c.said, a.lastText ?? '');
    text(c.meta, a.lastActivity ? `Last active ${ago(a.lastActivity)}` : 'Not active yet');
    meter(c.five, a.usage.fiveHour); meter(c.week, a.usage.weekly);
    text(c.reset, a.usage.resetsAt ? (a.state === 'limit' ? `Back in ${left(a.usage.resetsAt)}` : `Resets in ${left(a.usage.resetsAt)}`) : ''); c.reset.hidden = !a.usage.resetsAt; c.reset.title = a.usage.resetsAt ? clock(a.usage.resetsAt) : '';
    const w = a.waiting.map((x) => WAIT[x]).filter(Boolean); text(c.wait, w.join('. ')); c.wait.hidden = !w.length;
    if (me.control) {
      const up = ['working', 'idle', 'error'].includes(a.state), rests = s.mode !== 'together' && s.active !== a.id;
      c.start.hidden = (up && !rests) || a.state === 'limit' || a.state === 'signed-out'; c.stop.hidden = !up && a.state !== 'limit'; c.hand.hidden = !a.item;
    }
  }
  drawWho(); if (tab === 'live') drawLive();
  notes.working(s.accounts.filter((a) => a.state === 'working' && !a.offline).map((a) => [colour(a.id), a.feed ?? []]));
}
let grabKey = null, flown = null;
function drawGrabs(s) {
  const key = JSON.stringify(s.grabs);
  if (key !== grabKey) {
    grabKey = key; $('#grabs').hidden = !s.grabs.length;
    $('#grabs ul').replaceChildren(...s.grabs.map((g) => tint(el('li', {}, el('span', { className: 'chip' }, g.item), el('div', {}, g.name && el('b', {}, g.name), el('div', { className: 'soft' }, g.to ? `On its way from ${name(g.from)} to ${name(g.to)}` : `From ${name(g.from)}. The next free account takes it.`))), g.from)));
  }
  const now = new Set(s.grabs.filter((g) => g.to).map((g) => `${g.item}|${g.from}|${g.to}`));
  if (flown) for (const k of now) if (!flown.has(k)) requestAnimationFrame(() => fly(...k.split('|')));
  flown = now;
}
// A task changing hands: it travels from one card to the other.
function fly(item, from, to) {
  const set = tab === 'live' ? streams : cards, a = set.get(from)?.root, b = set.get(to)?.root;
  if (!a?.offsetParent || !b || document.hidden) return;
  const land = () => { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); };
  if (calm()) return land();
  const f = tint(el('div', { className: 'fly', 'aria-hidden': 'true' }, icon('swap'), item), from); document.body.append(f);
  const spot = (r) => [Math.max(8, Math.min(innerWidth - f.offsetWidth - 8, r.left + r.width / 2 - f.offsetWidth / 2)), Math.max(70, Math.min(innerHeight - 150, r.top + 90))];
  const [x, y] = spot(a.getBoundingClientRect()), [u, v] = spot(b.getBoundingClientRect()), lift = Math.min(y, v) - 46;
  f.animate([{ opacity: 0, transform: `translate(${x}px,${y}px) scale(.6)` }, { opacity: 1, transform: `translate(${x}px,${y - 14}px) scale(1.1)`, offset: 0.22, easing: 'cubic-bezier(.5,0,.3,1)' }, { opacity: 1, transform: `translate(${(x + u) / 2}px,${Math.max(66, lift)}px) scale(1.1)`, offset: 0.58, easing: 'cubic-bezier(.4,0,.2,1)' }, { opacity: 1, transform: `translate(${u}px,${v}px) scale(1)`, offset: 0.88 }, { opacity: 0, transform: `translate(${u}px,${v + 10}px) scale(.7)` }], { duration: 1500 }).finished.then(() => { f.remove(); land(); }, () => f.remove());
}

// ---------- live: every account side by side
function drawLive() {
  const e = $('#lives .empty'); e.hidden = me.control && state.accounts.length > 0;
  text(e, me.control ? 'No accounts yet. They show up when their PC is on.' : 'Turn on Tailscale to see what each account is doing, step by step.');
  if (!me.control) return;
  for (const a of state.accounts) {
    let c = streams.get(a.id);
    if (!c) {
      c = { name: el('h3'), state: stateChip(), chip: el('span', { className: 'chip' }), task: el('span'), ul: el('ul'), none: el('p', { className: 'none' }, 'Nothing yet. Each step shows up here as it works.'), first: true };
      c.box = el('div', { className: 'steps', tabIndex: 0, role: 'log', 'aria-label': `What ${a.label} is doing` }, c.none, c.ul);
      c.root = tint(el('article', { className: 'stream' }, el('div', { className: 'top' }, c.name, c.state.root), el('p', { className: 'task' }, c.chip, c.task), c.box), a.id);
      streams.set(a.id, c); $('#streams').append(c.root);
    }
    text(c.name, a.label); c.state.set(a); c.chip.hidden = !a.item; text(c.chip, a.item ?? ''); text(c.task, a.task ?? (a.item ? '' : 'No task yet'));
    c.none.hidden = a.feed.length > 0;
    const low = c.first || c.box.scrollHeight - c.box.scrollTop - c.box.clientHeight < 60;
    if (steps(c.ul, a.feed, c.first, false) && low) c.box.scrollTop = c.box.scrollHeight;
    c.first = false;
  }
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
const ROOM = { event: 'info', state: 'gauge', you: 'artists', handover: 'swap', watchdog: 'moon', problem: 'warn', pc: 'pc' };
function drawRoom(fresh) {
  const feed = $('#feed');
  for (const r of fresh) {
    if (feed.firstChild && Number(feed.firstChild.dataset.seq) >= r.seq) continue;
    const li = el('li', { className: `r-${r.kind}` }, el('span', { className: 'k' }, icon(ROOM[r.kind] ?? 'info')), el('p', {}, el('time', { dateTime: r.at }, clock(r.at)), r.account && el('b', {}, `${name(r.account)} `), r.text));
    if (r.account && !['watchdog', 'problem'].includes(r.kind)) tint(li, r.account);
    li.dataset.seq = r.seq; feed.prepend(li);
    if (fresh.length < 6 && !calm()) li.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  }
  while (feed.childElementCount > 300) feed.lastChild.remove();
}

// ---------- the open list. Changes show at once; they stay marked until the PC has saved them.
const FAIL = { edit: 'The new words were not saved:', drop: 'Not marked as done:', reorder: 'Not moved:' };
let openItem = null;
const opened = new Map(), tag = (t) => el('span', { className: t === 'Saved' ? 'now' : 'wait' }, t);
function merged() {
  const live = board.edits.filter((e) => e.status === 'pending' || (e.status === 'done' && e.endedAt > board.at)), failed = new Map(board.edits.filter((e) => e.status === 'failed').map((e) => [e.id ?? e.cmd, e]));
  const groups = board.groups.map((g) => ({ name: g.name, items: g.items.map((i) => ({ ...i, fail: failed.has(i.id) ? `${FAIL[failed.get(i.id).op]} ${failed.get(i.id).out}` : undefined })) }));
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
  const box = $('#groups'), key = JSON.stringify([board, me.control, state?.accounts.map((a) => [a.label, a.item, a.state])]);
  if (key === drawn) return;
  drawn = key;
  if (!board) return box.replaceChildren(el('p', { className: 'empty' }, 'The list shows up when its PC is on.'));
  const { groups, adds } = merged(), busy = new Map((state?.accounts ?? []).filter((a) => a.item && ['working', 'idle'].includes(a.state)).map((a) => [a.item, a.label]));
  box.replaceChildren(
    ...(adds.length ? [el('div', { className: 'adds' }, ...adds.map((a) => el('div', { className: 'item noctl' }, el('div', { className: 'txt' }, el('div', { className: 'words' }, a.name), el('div', { className: 'meta' }, a.fail === undefined ? tag(a.tag) : el('span', { className: 'fail' }, `Not saved. ${a.fail}`))))))] : []),
    ...groups.filter((g) => g.items.length).map((g, n) => {
      const items = el('div', { className: 'items' }, ...g.items.map((i, at) => row(i, at, g, busy)));
      const d = el('details', { open: opened.get(g.name) ?? n === 0 }, el('summary', {}, el('span', {}, g.name), el('small', {}, String(g.items.filter((i) => !i.gone).length)), icon('chevron-down')), items);
      d.addEventListener('toggle', () => opened.set(g.name, d.open));
      return d;
    }));
}
function row(i, at, g, busy) {
  const move = (before) => act('board', { op: 'reorder', id: i.id, before }), next = g.items;
  const r = el('div', { className: `item ${me.control ? '' : 'noctl'} ${i.gone ? 'gone' : ''} ${openItem === i.id ? 'open' : ''}` });
  r.dataset.id = i.id;
  const txt = el('div', { className: 'txt' }, el('div', { className: 'words' }, i.name), el('div', { className: 'meta' }, el('span', {}, i.id), i.when && el('span', {}, i.when),
    busy.has(i.id) ? el('span', { className: 'now' }, `${busy.get(i.id)} is on it`) : i.started && el('span', { className: 'now' }, 'Started'), i.tag && tag(i.tag), i.fail !== undefined && el('span', { className: 'fail' }, i.fail)));
  if (!me.control) { r.append(txt); return r; }
  const grip = iconBtn('grip', 'Drag to move', () => {}, 'plain grip');
  grip.addEventListener('pointerdown', (e) => drag(e, r, i.id));
  const up = iconBtn('chevron-up', 'Move up', () => move(next[at - 1].id)), down = iconBtn('chevron-down', 'Move down', () => move(next[at + 2]?.id ?? null));
  up.disabled = at === 0; down.disabled = at === next.length - 1;
  r.append(grip, txt);
  if (!i.gone) r.append(iconBtn('more', 'Change this', (e) => {
    const on = !r.classList.contains('open'); for (const x of document.querySelectorAll('.item.open')) x.classList.remove('open');
    r.classList.toggle('open', on); openItem = on ? i.id : null; e.currentTarget.setAttribute('aria-expanded', String(on));
  }, 'plain'), el('div', { className: 'tools' }, up, down, iconBtn('pencil', 'Change the words', () => edit(i, txt, r)), iconBtn('check', 'Mark as done', () => act('board', { op: 'drop', id: i.id }, 'Marked as done.'))));
  return r;
}
function edit(i, txt, r) {
  hold = true; $('.tools', r).hidden = true;
  const t = el('textarea', { value: i.name, maxLength: 500, 'aria-label': 'Words' }), end = () => { hold = false; drawn = ''; drawList(); };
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
    setTimeout(() => { hold = false; drawn = ''; drawList(); }, to === from ? 0 : 300); // the change comes back over the live feed first, so nothing jumps
  };
  e.target.addEventListener('pointermove', go); e.target.addEventListener('pointerup', end); e.target.addEventListener('pointercancel', end);
  raf = requestAnimationFrame(roll);
}
$('#add').replaceWith(Object.assign(sayForm((v) => act('board', { op: 'add', text: v }, 'Added.'), 'Add something', 'add', 'Add'), { id: 'add', className: 'say ctl' }));
$('#add textarea').maxLength = 500;

// ---------- pages. The address remembers which one, so Back works: #live, #brain/docs/NAME.md
let tab = 'home';
const notes = brain({ api, goTo: (p) => { location.hash = p ? `brain/${encodeURI(p)}` : 'brain'; } });
function route() {
  let h = location.hash.slice(1); try { h = decodeURI(h); } catch { h = ''; }
  const [t, ...rest] = h.split('/'), was = tab;
  tab = Object.hasOwn(TABS, t) ? t : 'home'; $('#app').dataset.tab = tab; text($('#where'), TABS[tab]);
  for (const b of document.querySelectorAll('[data-go]')) b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (was !== tab) scrollTo(0, 0);
  if (state) { if (tab === 'live') drawLive(); if (tab === 'home') drawHome(); }
  if (me.signedIn) notes.show(tab === 'brain', tab === 'brain' && rest.length ? rest.join('/') : null);
}
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { location.hash = b.dataset.go; });
addEventListener('hashchange', route);
boot();
