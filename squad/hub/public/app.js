// The Hub page. Everything from accounts, notes or the list is put in as text, never as HTML.
import { $, EASE, ago, btn, calm, clock, dayTime, el, icon, iconBtn, left, mayReload, resets, ring, svg, text, title, weekOut } from './ui.js';
import { brain } from './brain.js';
import { jarvis } from './jarvis.js';
import { mockups, screens, shoot } from './views.js';
import { chat } from './chat.js';
import { letter, sign, who as split, coded, pcName, tale } from './people.js';
import { machines } from './machines.js';
import { report } from './report.js';
import { review } from './review.js';
import { picks } from './picks.js';
import { tasks } from './tasks.js';
import { progress as measured } from './progress.js';
import { sitrep as sitPage } from './sitrep.js';
import { tools as workshop } from './tools.js';
import { howFar, short } from './links.js';

const TABS = { home: 'Hub', chat: 'Chat', live: 'Live now', list: 'Open list', brain: 'The brain', room: 'The room', picks: 'Picks', review: 'Review', jarvis: 'Jarvis', screens: 'Screens', machines: 'Machines', mockups: 'Mockups', tasks: 'Tasks', progress: 'Progress', tools: 'Tools', sitrep: 'Sit rep' };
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
let toastTimer, same = '';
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
  if (me.signedIn && state && same === `${me.user}|${me.control}`) return follow(); // only the line dropped: stay exactly where you are
  same = `${me.user}|${me.control}`; if (!me.signedIn) state = null;
  $('#signin').hidden = me.signedIn; $('#app').hidden = !me.signedIn;
  if (!me.signedIn) return showStep(me);
  $('#readonly').hidden = me.control;
  for (const e of document.querySelectorAll('.ctl')) e.hidden = !me.control;
  for (const b of document.querySelectorAll('[data-mode]')) b.disabled = !me.control;
  for (const m of [cards, streams]) { for (const c of m.values()) c.root.remove(); m.clear(); }
  state = board = null; seq = 0; drawn = ''; $('#feed').replaceChildren(); $('#sharing').hidden = true; for (const x of [notes, talk, screen, mocks, choices, looks, talkTo, pcs, away, jobs, gains, rep, shop]) x.clear();
  for (const x of document.querySelectorAll('dialog[open]')) x.close();
  scrollTo(0, 0); follow(); route();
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
$('#logout').addEventListener('click', async () => { await api('logout', {}); state = null; boot(); });

// ---------- live
function online(on) { const l = $('#live'); l.classList.toggle('off', !on); text(l, on ? 'Live' : 'Reconnecting'); }
let downAt = null, calmUntil = 0, ran = Date.now(); // away for over a minute: what finished meanwhile is shown, not celebrated
setInterval(() => { if (Date.now() - ran > 60000) calmUntil = Date.now() + 20000; ran = Date.now(); }, 5000);
function take(p) {
  if (Date.now() - ran > 60000) calmUntil = Date.now() + 20000;
  if (p.page) newer(p.page);
  if (p.flow) { flow = p.flow; if (state && !p.state) drawHome(); }
  if (p.state) { const first = !state; state = { ...p.state, accounts: coded(p.state.accounts) }; notes.fresh(state.notesAt); drawHome(); if (first && tab === 'chat') route(); if (board && !('board' in p)) drawList(); } // first: the room uses its names
  if (p.room) { seq = Math.max(seq, p.room.at(-1).seq); drawRoom(p.room); }
  if ('board' in p) { const old = board; board = p.board; const news = finished(old); drawDone(news); if (news.length && tab === 'list' && !hold) tickOff(news); else drawList(); }
  if (p.machines) { pcs.take(p.machines); pcs.strip($('#strip')); talkTo.fresh(); }
  if (p.places) pcs.places(p.places);
  if (p.state || 'board' in p) jobs.fresh();
  if (p.progress) gains.take(p.progress); if (p.sitrep) rep.take(p.sitrep); if (p.tools) shop.take(p.tools);
  if (p.report !== undefined) away.fresh(p.report); if (p.picks) away.again();
  if (p.chats) talkTo.take(p.chats);
  if (p.jarvis) talk.take(p.jarvis); else if (p.state || 'board' in p) talk.fresh();
  if (p.picks) choices.take(p.picks);
  if (p.review) looks.take(p.review);
  if (p.said) drawHeard(p.said);
  if (p.screens) screen.take(p.screens);
  if (p.state) screen.fresh();
  if (p.mockups !== undefined) { mocks.fresh(p.mockups); const none = !String(p.mockups).trim().includes(' '); for (const b of document.querySelectorAll('[data-go="mockups"]')) b.hidden = none; } // nothing waits: no page for it, the picks have their own
}
// ---------- a new version of the Hub (4o3): the open tab loads it by itself, in a quiet moment
let version = null, stale = false, touched = 0;
for (const e of ['pointerdown', 'keydown', 'input', 'paste', 'drop']) addEventListener(e, () => { touched = Date.now(); }, true);
const inUse = () => ({
  typed: [...document.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=search]')].some((e) => e.value.trim() !== e.defaultValue.trim() && !(e.offsetParent === null && e.closest('#review'))) || talkTo.unsent(),   // (Review keeps its words on this device)
  pictures: [...document.querySelectorAll('.rvshots img')].some((e) => e.offsetParent !== null) || [...document.querySelectorAll('input[type=file]')].some((e) => e.files.length > 0),
  busy: !!document.querySelector('dialog[open], [aria-busy="true"], #orb[data-mode]:not([data-mode="idle"])') || [...document.querySelectorAll('audio, video')].some((e) => !e.paused),
  hidden: document.hidden, quiet: Date.now() - touched,
});
function newer(v) { stale = version !== null && v !== version; version ??= v; if (stale) renew(); }
function renew() { if (stale && mayReload(inUse())) { stale = false; location.reload(); } }
setInterval(renew, 5000);
addEventListener('visibilitychange', renew);

function follow() {
  source = new EventSource(`/hub/api/live?since=${seq}`);
  source.onopen = () => { if (downAt && Date.now() - downAt > 60000) calmUntil = Date.now() + 20000; downAt = null; online(true); clearInterval(poll); poll = null; };
  source.onmessage = (e) => take(JSON.parse(e.data));
  source.addEventListener('bye', boot);
  source.onerror = () => {
    online(false); downAt ??= Date.now();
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
const called = (a) => split(a.label)[0], name = (id) => { const a = state?.accounts.find((x) => x.id === id); return a ? called(a) : id; };
const heroRing = ring(), heroPct = el('b'), heroNums = el('small');
heroRing.mid.append(heroPct, heroNums); $('#heroring').append(heroRing.root);

function sayForm(send, label, pic = 'up', does = 'Send') {
  const t = el('textarea', { rows: 1, maxLength: 4000, placeholder: label, 'aria-label': label });
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (!matchMedia('(pointer:coarse)').matches || e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); } }); // PC: Enter sends, Shift+Enter is a new line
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
  const d = $('#big'); delete d.dataset.live; const img = $('img', d); img.alt = alt; img.src = src;
  const grow = () => {
    d.showModal(); if (calm()) return;
    const a = from.getBoundingClientRect(), b = img.getBoundingClientRect(), s = Math.max(a.width / b.width, 0.05);
    img.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${s})` }, { transform: 'none' }], { duration: 420, easing: EASE });
  };
  img.complete && img.naturalWidth ? grow() : img.addEventListener('load', grow, { once: true });
}
// One account, small enough to see them all at once: who, what, the newest step, its limits, and its buttons.
function makeCard(id) {
  const c = { ava: el('span', { className: 'ava' }), dot: el('i'), name: el('h3'), mail: el('small', { className: 'mail' }), state: stateChip(), pics: el('div', { className: 'cpix' }), chip: el('span', { className: 'chip' }), task: el('span'), last: el('p', { className: 'last' }), wait: el('p', { className: 'wait' }), far: progress(), help: el('p', { className: 'soft' }), reset: el('p', { className: 'soft' }), artKey: null, lastKey: null };
  const meter = (label) => { const i = el('i'), v = el('b'), box = el('div', { className: 'mtr' }, el('span', {}, label), v, el('div', { className: 'bar' }, i)); return { i, v, box }; };
  c.five = meter('5 hours'); c.week = meter('This week');
  const words = [el('div', { className: 'chd' }, c.ava, el('div', {}, c.name, c.mail), c.state.root), el('div', { className: 'cjob' }, el('div', {}, el('p', { className: 'task' }, c.chip, c.task), c.far.root, c.last, c.help, c.wait), c.pics), el('div', { className: 'mtrs' }, c.five.box, c.week.box, c.reset)];
  c.root = tint(el('article', { className: 'card' }, ...words), id);
  if (me.control) {
    c.start = btn('play', 'Start', () => act('start', { accounts: [id] })); c.stop = btn('stop', 'Stop', () => act('stop', { accounts: [id] }));
    c.hand = iconBtn('swap', 'Hand its task over', () => act('handover', { account: id }));
    c.web = iconBtn('camera', 'Take a screenshot', () => pickShot(state.accounts.find((a) => a.id === id)));
    c.look = iconBtn('eye', "See its PC's screen live", () => seeScreen(id));
    c.root.append(el('div', { className: 'acts' }, btn('say', 'Chat', () => openChat(id), 'chatb'), c.start, c.stop, c.hand, c.look, c.web));
  }
  return c;
}
function drawArt(c, a) {
  const n = state.accounts.indexOf(a), k = `${n}${called(a)}`; if (c.ava.dataset.k !== k) { c.ava.dataset.k = k; c.ava.replaceChildren(sign(n, letter(called(a)))); }
  const key = JSON.stringify(a.shots ?? null); if (key === c.artKey) return; c.artKey = key;
  c.pics.replaceChildren(...Object.entries(a.shots ?? {}).sort((x, y) => y[1].at - x[1].at).slice(0, 1).map(([kind, v]) => { const src = `/hub/api/shot/${a.id}/${kind}?v=${v.at}`, b = el('button', { type: 'button', className: kind, 'aria-label': `Open the ${kind} screenshot`, onclick: () => zoom(src, b, `${called(a)}: ${kind} screenshot`) }, el('img', { src, alt: '' })); return b; }));
}
function drawLast(c, a) {
  const f = tale(a.feed ?? []).at(-1), key = f ? `${f.at}|${f.text}` : a.lastText ?? ''; if (key === c.lastKey) return; const first = c.lastKey === null; c.lastKey = key; c.last.hidden = !key; if (!key) return;
  c.last.replaceChildren(icon(!f || f.say ? 'say' : f.end ? 'check' : 'run'), el('span', {}, short(f?.text ?? a.lastText, 120))); if (!first && !calm()) c.last.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
}
function meter(m, v) { text(m.v, v === null ? 'Not known' : `${v}%`); m.box.className = `mtr ${v === null ? '' : v >= 95 ? 'bad' : v >= 80 ? 'warn' : ''}`; m.i.style.transform = `scaleX(${Math.min(1, (v ?? 0) / 100)})`; }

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
  const s = state, g = s.goal ?? s, total = (g.open ?? 0) + (g.done ?? 0), p = total ? g.done / total : 0;
  heroRing.set(p); text(heroPct, `${Math.floor(p * 100)}%`); text(heroNums, 'finished'); text($('#askline'), s.open === null ? 'The list has not arrived yet.' : counted(s)); drawParts();
  title($('#sitrep'), sitrep(s));
  const next = s.accounts.filter((a) => a.state === 'limit' && a.usage.resetsAt && !weekOut(a)).sort((a, b) => a.usage.resetsAt.localeCompare(b.usage.resetsAt))[0];
  text($('#sitmore'), [next && `${called(next)} is back in ${left(next.usage.resetsAt)}.`].filter(Boolean).join(' '));
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === s.mode));
  text($('#modehelp'), s.mode === 'together' ? 'Everyone works at once. If one hits its limit, a free one picks up its task.' : 'One works. When it hits its limit, the next one carries on.');
  drawGrabs(s); drawStuck(); drawDone([]);
  $('#sitmore').hidden = !$('#sitmore').textContent; $('#noacc').hidden = s.accounts.length > 0;
  for (const m of [cards, streams]) for (const [id, c] of m) if (!s.accounts.some((a) => a.id === id)) { c.root.remove(); m.delete(id); }
  for (const a of s.accounts) {
    let c = cards.get(a.id);
    if (!c) { c = makeCard(a.id); cards.set(a.id, c); $('#cards').append(c.root); }
    text(c.name, a.short); text(c.mail, [a.place, split(a.label)[1]].filter(Boolean).join(' \u00b7 ')); c.state.set(a); drawArt(c, a);
    c.root.classList.toggle('on', !a.offline && a.state === 'working'); c.root.classList.toggle('off', a.offline || ['stopped', 'signed-out'].includes(a.state)); drawLast(c, a);
    c.chip.hidden = !a.item; text(c.chip, a.item ?? ''); text(c.task, a.task ?? (a.item ? '' : 'No task yet'));
    const busy = (a.helpers ?? []).filter((h) => !h.done); c.help.hidden = !busy.length; text(c.help, busy.map((h) => h.code).join(', ')); c.help.title = busy.map((h) => `${h.code}: ${h.name}`).join('\n');
    drawFar(c.far, a); meter(c.five, a.usage.fiveHour); meter(c.week, a.usage.weekly);
    text(c.reset, weekOut(a) ? `Its week starts again ${dayTime(weekOut(a))}` : resets(a.state, a.usage.resetsAt)); c.reset.hidden = !c.reset.textContent; c.reset.title = a.usage.resetsAt && !weekOut(a) ? clock(a.usage.resetsAt) : '';
    const w = a.waiting.map((x) => WAIT[x]).filter(Boolean); text(c.wait, w.join('. ')); c.wait.hidden = !w.length;
    if (me.control) {
      const up = ['working', 'idle', 'error'].includes(a.state), rests = s.mode !== 'together' && s.active !== a.id;
      c.start.hidden = (up && !rests) || a.state === 'limit' || a.state === 'signed-out'; c.stop.hidden = !up && a.state !== 'limit'; c.hand.hidden = !a.item;
    }
  }
  talkTo.fresh(); mind?.update?.();
  drawWho(); if (tab === 'live') drawLive();
  notes.working(s.accounts.filter((a) => a.state === 'working' && !a.offline).map((a) => [colour(a.id), a.feed ?? []]));
}
// Always say what is counted: the owner's asks, not steps or files.
// A half done ask counts for half: `far` is the open asks' own percentages added up (4e4).
const portion = (g) => `${howFar(g)}%`;
const counted = (s) => s.goal ? `${s.goal.done} of ${s.goal.done + s.goal.open} asks since 21 December. The app ${portion(s.goal.app)}, the Hub and setup ${portion({ done: s.goal.done - s.goal.app.done, open: s.goal.open - s.goal.app.open, far: (s.goal.far ?? 0) - (s.goal.app.far ?? 0) })}` : `${s.done} of your asks finished so far \u00b7 ${s.open} still open`;
let part = null, partKey = '';
function drawParts() {
  const g = (board?.groups ?? []).map((x) => ({ name: x.name, n: x.items.length, at: x.done === undefined ? null : howFar({ done: x.done, open: x.items.length, far: x.far }) })).filter((x) => x.n), key = JSON.stringify([g, part]); if (key === partKey) return; partKey = key;
  if (part && !g.some((x) => x.name === part)) part = null;
  const pick = (name) => { part = name; partKey = drawn = ''; drawParts(); drawList(); };
  $('#parts').replaceChildren(...g.map((x) => { const i = el('i'); i.style.transform = `scaleX(${(x.at ?? 0) / 100})`; return el('button', { type: 'button', onclick: () => { pick(x.name); location.hash = 'list'; } }, el('span', {}, x.name), el('b', {}, x.at === null ? `${x.n} open` : `${x.at}% \u00b7 ${x.n} open`), x.at !== null && el('div', { className: 'bar' }, i)); }));
  $('#lparts').replaceChildren(...(g.length > 1 ? [[null, 'Everything', g.reduce((n, x) => n + x.n, 0)], ...g.map((x) => [x.name, x.name, x.n])] : []).map(([k, w, n]) => el('button', { type: 'button', 'aria-pressed': String(part === k), onclick: () => pick(k) }, w, el('small', {}, String(n)))));
}
function findList() {
  const q = $('#lfind').value.trim().toLowerCase().split(/\s+/).filter(Boolean); $('#groups').classList.toggle('finding', q.length > 0); let any = false;
  for (const d of document.querySelectorAll('#groups details')) { let n = 0; for (const r of d.querySelectorAll('.item')) { const t = r.textContent.toLowerCase(), hit = q.every((w) => t.includes(w)); r.hidden = !hit; if (hit) n++; } d.hidden = !n; any ||= n > 0; if (q.length && n) { d.open = true; } }
  $('#lnone').hidden = any || !q.length;
}
$('#lfind').addEventListener('input', () => { if (!$('#lfind').value) drawn = ''; if ($('#lfind').value) findList(); else drawList(); });
// ---------- finished items. One that leaves the list while you look is ticked off in front of you.
const byWho = (r) => (r.dropped ? 'Dropped' : r.by ? name(r.by) : 'Done');
function finished(old) {
  if (!old || !board || board.late || Date.now() < calmUntil) return [];
  const has = (b, id) => b.groups.some((g) => g.items.some((i) => i.id === id)), was = new Set((old.recent ?? []).map((r) => r.id));
  return board.recent.filter((r) => r.at && !was.has(r.id) && has(old, r.id) && !has(board, r.id));
}
// A tick that draws itself: two strokes growing from their ends, so only transforms move.
const tick = (dropped) => (dropped ? el('span', { className: 'tk x' }, icon('close')) : el('span', { className: 'tk' }, el('i'), el('i')));
let doneKey = '';
function drawDone(news) {
  const day = new Date().setHours(0, 0, 0, 0), list = away.done() ? [] : (board?.recent ?? []).filter((r) => r.at >= day).slice(0, 6), key = JSON.stringify([list, state?.accounts.map((a) => a.label)]);
  if (key === doneKey && !news.length) { for (const t of document.querySelectorAll('#finished time')) text(t, ago(t.dateTime)); return; }
  doneKey = key; $('#finished').hidden = !list.length; const fresh = new Set(news.map((r) => r.id)), ul = $('#finished ul');
  ul.replaceChildren(...list.map((r) => {
    const when = r.at && new Date(r.at).toISOString(), li = el('li', { className: `${r.dropped ? 'dropped' : ''} ${fresh.has(r.id) ? 'fresh' : ''}` }, tick(r.dropped), el('div', {}, el('b', {}, short(r.name, 110)), el('p', { className: 'soft' }, el('span', { className: 'by' }, byWho(r)), !r.dropped && r.where && el('span', {}, r.where), when && el('time', { dateTime: when }, ago(when)))));
    return r.by ? tint(li, r.by) : li;
  }));
  if (!news.length) return;
  const ring = heroRing.root; ring.classList.remove('bump'); void ring.offsetWidth; ring.classList.add('bump');
  if (tab !== 'list') toast(news.length === 1 ? `${news[0].dropped ? 'Dropped' : `${news[0].by ? `${name(news[0].by)} finished` : 'Finished'}`}: ${short(news[0].name, 80)}` : `${news.length} items came off the list`);
}
function tickOff(news) {
  const rows = news.map((r) => [r, document.querySelector(`#groups .item[data-id="${CSS.escape(r.id)}"]`)]).filter(([, e]) => e?.offsetParent);
  if (!rows.length || calm()) return drawList();
  hold = true;
  for (const [r, e] of rows) {
    e.classList.remove('open'); e.classList.add('ticked'); if (r.by) tint(e, r.by); const w = $('.words', e), at = w.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(w);
    e.append(Object.assign(tick(r.dropped), { ariaHidden: 'true' }));
    if (!r.dropped) [...g.getClientRects()].forEach((q, n) => { const s = el('span', { className: 'strike' }); Object.assign(s.style, { left: `${q.left - at.left}px`, top: `${q.top - at.top + q.height / 2 - 1}px`, width: `${q.width}px`, animationDelay: `${0.35 + n * 0.12}s` }); w.append(s); });
    text($('.meta', e), `${byWho(r)}${r.where && !r.dropped ? `, ${r.where}` : ''}`);
  }
  setTimeout(() => { // it glides out and the rest closes the gap
    for (const [, e] of rows) {
      const h = e.offsetHeight; e.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(70px)' }], { duration: 420, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
      for (let x = e.nextElementSibling; x; x = x.nextElementSibling) x.animate([{ transform: 'none' }, { transform: `translateY(${-h}px)` }], { duration: 460, delay: 300, easing: EASE, fill: 'forwards', composite: 'add' });
    }
    setTimeout(() => { hold = false; drawn = ''; drawList(); }, 780);
  }, 1500);
}

let grabKey = null, flown = null;
// ---------- what is not moving, what the Hub did about it, and how far each task is
let flow = null, stuckKey = '';
const lasted = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
function drawStuck() {
  const l = me.control ? flow?.stuck ?? [] : []; $('#stuck').hidden = !l.length; const key = JSON.stringify([l, state?.accounts.map((a) => a.short)]);
  if (key === stuckKey) { for (const t of document.querySelectorAll('#stuck time')) text(t, lasted(+t.dataset.t)); return; } const open = new Set([...document.querySelectorAll('#stuck details[open]')].map((d) => d.dataset.id)); stuckKey = key;
  $('#stuck ul').replaceChildren(...l.map((x) => {
    const when = el('time', {}, lasted(x.since)); when.dataset.t = x.since; const job = x.item && itemName(x.item);
    const more = x.tests?.length ? el('details', { open: open.has(x.id) }, el('summary', {}, x.tests.length === 1 ? 'Which test' : 'Which tests'), el('ul', {}, ...x.tests.map((t) => el('li', {}, t)))) : null; if (more) more.dataset.id = x.id;
    const li = el('li', { className: x.you ? 'you' : '' }, el('div', { className: 'shd' }, el('b', {}, x.pc ? pcName(x.pc) : x.who ? called(state?.accounts.find((a) => a.id === x.who) ?? { label: x.who }) : 'Nobody has it yet'), when), el('p', {}, x.text), job && el('p', { className: 'soft' }, `${x.item}: ${short(job, 110)}`), x.did && el('p', { className: 'soft' }, x.did), more);
    return x.who ? tint(li, x.who) : li;
  }));
}
const progress = () => { const i = el('i'), t = el('small'); return { root: el('div', { className: 'far' }, el('div', { className: 'bar' }, i), t), i, t }; };
function drawFar(c, a) {
  const w = a.item && flow?.acc[a.id]; c.root.hidden = !w; if (!w) return; const p = w.parts, on = p ? (p.web + p.phone) / Math.max(1, 2 * p.of) : 0;
  c.root.classList.toggle('nobar', !p); c.i.style.transform = `scaleX(${on})`;
  text(c.t, [p && `${Math.round(100 * on)}% proven: web ${p.web} of ${p.of}, phone ${p.phone} of ${p.of}`, `On it for ${lasted(w.since)}`, w.saved ? `last saved ${ago(new Date(w.saved).toISOString())}` : 'nothing saved yet'].filter(Boolean).join(' \u00b7 '));
}
function drawGrabs(s) {
  const key = JSON.stringify(s.grabs);
  if (key !== grabKey) {
    grabKey = key; $('#grabs').hidden = !s.grabs.length;
    $('#grabs ul').replaceChildren(...s.grabs.map((g) => tint(el('li', {}, el('span', { className: 'chip' }, g.item), el('div', {}, g.name && el('b', {}, g.name), el('div', { className: 'soft' }, g.to ? `On its way from ${name(g.from)} to ${name(g.to)}` : `From ${name(g.from)}. The next free account takes it.`))), g.from)));
  }
  const now = new Set(s.grabs.filter((g) => g.to).map((g) => `${g.item}|${g.from}|${g.to}`));
  if (flown) for (const k of now) if (!flown.has(k)) { requestAnimationFrame(() => fly(...k.split('|'))); }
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
      c = { name: el('h3'), pc: el('span', { className: 'mail' }), state: stateChip(), chip: el('span', { className: 'chip' }), task: el('span'), ava: el('span', { className: 'ava' }), help: el('ul', { className: 'shelp' }), far: progress(), now: el('p', { className: 'snow' }), when: el('time'), ul: el('ul', { className: 'tale' }) };
      c.box = el('div', { className: 'told2', role: 'log', 'aria-label': `What ${a.label} is doing` }, c.now, c.when, c.ul);
      c.root = tint(el('article', { className: 'stream' }, el('div', { className: 'top' }, c.ava, el('div', {}, c.name, c.pc), c.state.root), el('p', { className: 'task' }, c.chip, c.task), c.far.root, c.box, c.help, btn('say', 'Open the chat', () => openChat(a.id))), a.id);
      streams.set(a.id, c); $('#streams').append(c.root);
    }
    const job = a.item && itemName(a.item); text(c.name, a.short); text(c.pc, a.place); c.state.set(a);
    c.chip.hidden = !a.item; text(c.chip, a.item ?? ''); text(c.task, short(job ?? a.task ?? (a.item ? '' : 'No task yet'), 110));
    drawFar(c.far, a); const n = state.accounts.indexOf(a), hk = JSON.stringify([n, a.short, a.helpers]);
    if (c.hk !== hk) {
      c.hk = hk; c.ava.replaceChildren(sign(n, letter(a.short))); const on = (a.helpers ?? []).filter((h) => !h.done), more = on.length - 2;
      c.help.replaceChildren(...on.slice(0, 2).map((h) => el('li', {}, el('a', { href: `#chat/${a.id}/${h.id}` }, el('i', { className: 'spin' }), el('span', {}, el('b', {}, h.code), el('small', {}, short(h.name, 70)))))), ...(more > 0 ? [el('li', { className: 'soft' }, `and ${more} more ${more === 1 ? 'helper' : 'helpers'}`)] : []));
    }
    const rows = tale(a.feed), last = rows.findLast((r) => r.say), rk = JSON.stringify([rows, a.task]); if (c.rk === rk) continue;
    const moved = c.rk && c.said !== last?.text; c.rk = rk; c.said = last?.text;
    text(c.now, last?.text ?? a.task ?? 'Nothing yet. What it says shows up here as it works.'); c.when.hidden = !last; text(c.when, last ? clock(last.at) : '');
    c.ul.replaceChildren(...rows.filter((r) => r !== last).slice(-7).reverse().map((r) => el('li', { className: r.say ? 'say' : '' }, el('span', {}, r.text), el('time', {}, clock(r.at)))));
    if (moved && !calm()) c.now.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
  }
}
const itemName = (id) => { for (const g of board?.groups ?? []) for (const i of g.items) if (i.id === id) return i.name; return null; };
function drawWho() {
  if (who && !state.accounts.some((a) => a.id === who)) who = null;
  const key = JSON.stringify([who, state.accounts.map((a) => a.label)]);
  if ($('#who').dataset.key === key) return;
  $('#who').dataset.key = key;
  $('#who').replaceChildren(...[[null, 'Everyone'], ...state.accounts.map((a) => [a.id, called(a)])].map(([id, label]) => el('button', { type: 'button', 'aria-pressed': String(who === id), onclick: () => { who = id; drawWho(); } }, label)));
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
const ROOM = { event: 'info', state: 'gauge', you: 'artists', handover: 'swap', watchdog: 'moon', problem: 'warn', pc: 'pc', done: 'check', dropped: 'close' };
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
const FAIL = { edit: 'The new words were not saved:', drop: 'Not dropped:', done: 'Not marked as done:', reorder: 'Not moved:' };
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
    if (e.op === 'drop' || e.op === 'done') it.gone = true;
    if (e.op === 'reorder') { g.items.splice(at, 1); const b = e.before === null ? g.items.length : g.items.findIndex((i) => i.id === e.before); g.items.splice(b < 0 ? g.items.length : b, 0, it); }
  }
  for (const e of failed.values()) if (e.op === 'add') adds.push({ name: e.text, fail: e.out });
  return { groups, adds };
}
function drawList() {
  if (hold) return;
  const box = $('#groups'), key = JSON.stringify([board, me.control, state?.done, state?.open, state?.accounts.map((a) => [a.label, a.item, a.state])]);
  if (key === drawn) return;
  drawn = key;
  text($('#lmore'), board && state ? `${counted(state)}. The top one is done next.` : ''); title($('#lcount'), board && state ? `${state.open} still open` : 'The list'); drawParts();
  if (!board) return box.replaceChildren(el('p', { className: 'empty' }, 'The list shows up when its PC is on.'));
  const { groups, adds } = merged(), busy = new Map((state?.accounts ?? []).filter((a) => a.item && ['working', 'idle'].includes(a.state)).map((a) => [a.item, called(a)]));
  box.replaceChildren(
    ...(adds.length ? [el('div', { className: 'adds' }, ...adds.map((a) => el('div', { className: 'item noctl' }, el('div', { className: 'txt' }, el('div', { className: 'words' }, a.name), el('div', { className: 'meta' }, a.fail === undefined ? tag(a.tag) : el('span', { className: 'fail' }, `Not saved. ${a.fail}`))))))] : []),
    ...groups.filter((g) => g.items.length && (!part || g.name === part)).map((g, n) => {
      const items = el('div', { className: 'items' }, ...g.items.map((i, at) => row(i, at, g, busy)));
      const d = el('details', { open: !!part || (opened.get(g.name) ?? n === 0) }, el('summary', {}, el('span', {}, g.name), el('small', {}, String(g.items.filter((i) => !i.gone).length)), icon('chevron-down')), items);
      d.addEventListener('toggle', () => { if (!part && !$('#lfind').value) opened.set(g.name, d.open); });
      return d;
    }));
  box.classList.toggle('single', !!part); findList();
}
function row(i, at, g, busy) {
  const move = (before) => act('board', { op: 'reorder', id: i.id, before }), next = g.items;
  const r = el('div', { className: `item ${me.control ? '' : 'noctl'} ${i.gone ? 'gone' : ''} ${openItem === i.id ? 'open' : ''}` });
  r.dataset.id = i.id;
  const txt = el('div', { className: 'txt' }, el('div', { className: 'words' }, i.name), el('div', { className: 'meta' }, el('span', {}, i.id), i.when && el('span', {}, i.when), i.parts && el('span', {}, `Web ${i.parts.web} of ${i.parts.of}, phone ${i.parts.phone} of ${i.parts.of}`),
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
  }, 'plain'), el('div', { className: 'tools' }, up, down, iconBtn('pencil', 'Change the words', () => edit(i, txt, r)), btn('check', 'Done', () => act('board', { op: 'done', id: i.id }, 'Marked as done.')), btn('close', 'Drop', () => act('board', { op: 'drop', id: i.id }, 'Dropped.'))));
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
let tab = 'home', mind = null, mounting = 0;
const goTo = (p) => { const h = p ? `brain/${encodeURI(p)}` : 'brain'; if (location.hash.slice(1) !== h) location.hash = h; };
const openChat = (id, sub, quiet) => { const h = id ? `#chat/${id}${sub ? `/${sub}` : ''}` : '#chat'; if (quiet) { history.replaceState(null, '', h); route(); } else location.hash = h; };
const pcs = machines({ accounts: () => state?.accounts ?? [], colour, act: (...x) => act(...x), control: () => !!me.control }), share = pcs.share;
const notes = brain({ api, goTo, can: () => !!me.control, toast, loaded: () => mind?.update?.(), marks: (ids) => mind?.mark?.(ids) });
// The brain is its own part (brain3d.js): it asks for what it shows, and says what was tapped.
async function brainOn(on) {
  const my = ++mounting; if (!on) { try { mind?.unmount?.(); } catch { /* it is going anyway */ } mind = null; return; } if (mind) return;
  try {
    const { mountBrain } = await import('./brain3d.js'); if (my !== mounting) return;
    const m = await mountBrain($('#brain'), { getState: () => state && { ...state, accounts: state.accounts.map((a) => ({ ...a, name: called(a), email: split(a.label)[1], colour: colour(a.id), use: share(a.id) })) }, getNotes: () => notes.now(), openNote: goTo, onShow: (name, ids) => notes.only(name, ids), ...(me.control && { openAccount: (id) => openChat(id), openHelper: (id, helper) => openChat(id, helper), send: (id, text) => act('tell', { account: id, text }, 'Sent. It shows in the chat.') }) });
    if (my !== mounting) return m?.unmount?.(); mind = m ?? {}; notes.flat(false); if (location.hash.startsWith('#brain/')) mind.select?.(decodeURIComponent(location.hash.slice(7)));
  } catch (e) { if (my === mounting) { console.info('The flat map stands in for the 3D brain:', e.message); $('#brain').replaceChildren(); notes.flat(true); } }
}
const talk = jarvis({ api, say: sayForm, toast, name, colour, state: () => state, board: () => board, goChat: openChat, at: () => tab });
const screen = screens({ api, zoom, accounts: () => state?.accounts ?? [], name, colour });
const mocks = mockups({ api, repo: () => (/^https:\/\//.test(me.repo ?? '') ? { url: me.repo.replace(/\/+$/, ''), branch: me.branch ?? 'HEAD' } : null) });
const choices = picks({ api, act, toast, covered: () => away.done() });
// Everything the owner said, wherever it was, newest first.
function drawHeard(l) {
  $('#heard').hidden = !l.length; const u = $('#heard ul');
  const make = (x) => el('li', {}, el('p', {}, x.item && el('span', { className: 'chip' }, x.item), x.text), x.means && el('p', { className: 'soft' }, `Understood as: ${x.means}`), el('p', { className: 'soft' }, `${ago(new Date(x.at).toISOString())}, ${x.where}`));
  const more = l.length > 4 && el('li', { className: 'more' }, btn(null, `Show ${l.length - 4} more`, () => u.replaceChildren(...l.map(make)), 'quiet')); u.replaceChildren(...l.slice(0, 4).map(make), ...(more ? [more] : []));
}
const looks = review({ api, toast, name, colour, accounts: () => state?.accounts ?? [] });
const talkTo = chat({ api, act, toast, state: () => state, colour, go: openChat, can: () => !!me.control, share, shoot: (a) => pickShot(a), screen: (id) => seeScreen(id), said: () => talk.said(), stamp: () => away.stamp() });
const away = report({ api, toast, name, colour, picksLeft: () => choices.waiting(), goList: () => { location.hash = 'list'; }, drawn: () => { doneKey = ''; drawDone([]); choices.badge(); } });
const rep = sitPage(), gains = measured(), shop = workshop({ act, api, repo: () => me.repo });
const jobs = tasks({ state: () => state, board: () => board, counted, called, colour, open: (id) => openChat(id), can: () => !!me.control });
const pickShot = shoot({ act });
function seeScreen(id) { const pc = state?.accounts.find((a) => a.id === id)?.pc; location.hash = pc ? `screens/${encodeURIComponent(pc)}` : 'screens'; }
// Phones show five pages below; the rest are one tap away in here.
$('#tomore').addEventListener('click', () => {
  const d = $('#more'), go = (f) => () => { d.close(); f(); }, far = [...document.querySelectorAll('nav .far')].filter((b) => !b.hidden);
  d.replaceChildren(el('div', { className: 'far4' }, ...far.map((b) => el('button', { type: 'button', onclick: go(() => { location.hash = b.dataset.go; }) }, ...[...b.childNodes].map((x) => x.cloneNode(true))))),
    el('div', { className: 'row' }, me.repo && /^https:\/\//.test(me.repo) && el('a', { className: 'btn', href: me.repo, target: '_blank', rel: 'noopener noreferrer' }, icon('globe'), 'The repo'), btn('logout', 'Sign out', go(() => $('#logout').click()))));
  d.showModal();
});
$('#more').addEventListener('click', (e) => { if (e.target === $('#more')) $('#more').close(); });
function route() {
  let h = location.hash.slice(1); try { h = decodeURI(h); } catch { h = ''; }
  const [t, ...rest] = h.split('/'), was = tab;
  if (t === 'agents') { location.replace(`#${['chat', ...rest].join('/')}`); return; }
  if (t === 'demo') { location.replace('/hub/demo/'); return; } // a page of its own (squad/demo)
  tab = Object.hasOwn(TABS, t) ? t : 'home'; $('#app').dataset.tab = tab; text($('#where'), TABS[tab]);
  for (const b of document.querySelectorAll('[data-go]')) b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (was !== tab) scrollTo(0, 0);
  if (state) { if (tab === 'live') drawLive(); if (tab === 'home') drawHome(); }
  if (tab === 'home') { for (const x of document.querySelectorAll('#finished .fresh')) x.classList.remove('fresh'); }
  if (!me.signedIn) return;
  jobs.show(tab === 'tasks'); gains.show(tab === 'progress'); rep.show(tab === 'sitrep' && !!me.control);
  const on = (t) => tab === t && !!me.control; if (['chat', 'screens', 'mockups', 'picks', 'review', 'machines', 'tools', 'sitrep'].includes(tab) && !me.control) { location.hash = 'home'; return; }
  talk.show(tab === 'jarvis', !!me.control); screen.show(on('screens'), rest[0] ? decodeURIComponent(rest[0]) : null); mocks.show(on('mockups')); choices.show(on('picks')); looks.show(on('review'), rest[0]); pcs.show(on('machines')); shop.show(on('tools')); away.show(on('home'));
  notes.show(tab === 'brain', tab === 'brain' && rest.length ? rest.join('/') : null); brainOn(tab === 'brain'); if (tab === 'brain' && rest.length) mind?.select?.(rest.join('/'));
  talkTo.show(on('chat'), rest[0] || null, rest[1] || null);
}
for (const b of document.querySelectorAll('[data-go]')) b.addEventListener('click', () => { location.hash = b.dataset.go; });
addEventListener('hashchange', route);
boot();
