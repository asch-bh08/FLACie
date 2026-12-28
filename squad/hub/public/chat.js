// Chats with the accounts and their helpers: a list on the left, the whole conversation on the right, and a box to answer in.
import { $, EASE, ago, atLimit, btn, calm, dayTime, el, icon, iconBtn, left, text, weekOut } from './ui.js';
import { render } from './md.js';
import { code, copyBtn } from './code.js';
import { short } from './links.js';
import { WORD, letter, sign, who } from './people.js';
import { compare } from './report.js';

const NUDGE = /^Carry on with the board\. If you are working/, FAR = 10 * 60_000, touch = matchMedia('(pointer:coarse)');
const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayOf = (t) => new Date(t).toDateString(), day = (t) => { const d = new Date(t), n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400_000); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); };
const lasts = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 3600 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`; };
// What kind of step it was: from the tool's name when the PC sends it, else from its words.
const KIND = { run: ['run', 'Ran', 'command', 'commands'], edit: ['pencil', 'Changed', 'file', 'files'], read: ['eye', 'Read', 'file', 'files'], find: ['search', 'Searched', 'time', 'times'], web: ['globe', 'Looked up', 'page', 'pages'], agent: ['artists', 'Started', 'helper', 'helpers'], list: ['lines', 'Updated', 'plan', 'plans'], other: ['gauge', 'Used', 'tool', 'tools'] };
function kindOf(x) {
  const t = x.tool ?? /^(Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Glob|WebFetch|WebSearch|Task|Agent|TodoWrite|Bash|PowerShell)\b/.exec(x.more || x.text)?.[1] ?? '';
  if (/^(?:Edit|Write|MultiEdit|NotebookEdit)$/.test(t)) return 'edit'; if (t === 'Read') return 'read'; if (/^(?:Grep|Glob|ToolSearch)$/.test(t)) return 'find'; if (/^Web/.test(t)) return 'web'; if (/^(?:Task|Agent)$/.test(t)) return 'agent'; if (/^Todo|^Task/.test(t)) return 'list';
  if (/^(?:Bash|PowerShell)$/.test(t) || x.more) return 'run'; return x.tool || /^mcp__/.test(x.text) ? 'other' : 'agent';
}

export function chat({ api, act, toast, state, colour, go, can, share, shoot, screen, said, stamp: pics0 }) {
  const root = $('#chat'), box = $('#clog'), roll = $('#cscroller'), older = $('#colder'), jump = $('#cnew'), find = $('#cfind'), live = $('#cbusy'), form = $('#cform'), words = $('#cform textarea');
  let shown = false, id = null, sub = null, gen = null, items = [], total = null, full = false, stamp = '', busy = false, again = false, timer = null, wantOld = false, olding = false, hits = [], hit = 0, unread = 0, headKey = '', queueKey = '', subs = new Map(), pics = [], picsOf = null, lastTurn = null; const drafts = new Map(), openRows = new Set();
  const all = () => state()?.accounts ?? [], acc = () => all().find((a) => a.id === id), at = (x) => all().findIndex((a) => a.id === x), helper = () => acc()?.helpers?.find((h) => h.id === sub);
  const low = () => roll.scrollHeight - roll.scrollTop - roll.clientHeight < 90, down = (soft) => roll.scrollTo({ top: roll.scrollHeight, behavior: soft && !calm() ? 'smooth' : 'instant' });
  const badge = (a, cls = '') => { const s = sign(at(a.id), letter(who(a.label)[0])); s.classList.add('av'); if (cls) s.classList.add(cls); s.style.setProperty('--c', colour(a.id)); return s; };
  const working = (a) => a.state === 'working' && !a.offline, dot = (a) => el('i', { className: `dot ${a.offline ? '' : a.state}` });

  // ---------- the list of chats
  const rows = new Map();
  function threads() {
    if (!shown) return; const ul = $('#cthreads'), list = all(); $('#cnone').hidden = list.length > 0;
    for (const [k, r] of rows) if (!list.some((a) => a.id === k)) { r.li.remove(); rows.delete(k); }
    for (const a of list) {
      let r = rows.get(a.id); if (!r) { r = { li: el('li', {}) }; r.li.style.setProperty('--c', colour(a.id)); rows.set(a.id, r); ul.append(r.li); }
      const hs = (a.helpers ?? []).slice().reverse(), few = hs.filter((h, i) => !h.done || i < 2 || (a.id === id && h.id === sub)), show = openRows.has(a.id) ? hs : few, f = (a.feed ?? []).at(-1), wait = (a.queue ?? []).length;
      const key = JSON.stringify([a.label, a.state, a.offline, a.task, a.item, f?.text, a.lastText, wait, show, hs.length, id === a.id && (sub ?? true), a.lastActivity && ago(a.lastActivity)]); if (key === r.key) continue; r.key = key;
      const [n] = who(a.label), row = el('a', { href: `#chat/${a.id}`, className: 'cth', 'aria-current': id === a.id && !sub ? 'page' : 'false' }, el('span', { className: 'ava' }, badge(a), dot(a)), el('span', { className: 'ctx' }, el('span', { className: 'l1' }, el('b', {}, n), el('time', {}, a.lastActivity ? ago(a.lastActivity) : '')), el('span', { className: 'l2' }, working(a) && f && f.kind !== 'say' ? el('em', {}, short(f.text, 74)) : short(a.lastText ?? f?.text ?? a.task ?? 'Nothing said yet', 74)), el('span', { className: 'l3' }, a.offline ? 'PC offline' : WORD[a.state], a.item && el('span', { className: 'tagm' }, a.item), wait > 0 && el('span', { className: 'tagm' }, `${wait} waiting`))));
      r.li.replaceChildren(row, ...(show.length ? [el('div', { className: 'csubs' }, ...show.map((h) => el('a', { href: `#chat/${a.id}/${h.id}`, className: h.done ? 'done' : '', 'aria-current': id === a.id && sub === h.id ? 'page' : 'false' }, h.done ? icon('check') : el('i', { className: 'spin' }), el('span', {}, el('b', {}, h.code ?? h.name), el('small', {}, h.code && `${h.name}. `, h.done ? `Finished${h.at ? ` ${ago(h.at)}` : ''}` : short(h.last ?? 'Working', 60))))), hs.length > few.length && el('button', { type: 'button', onclick: () => { openRows.has(a.id) ? openRows.delete(a.id) : openRows.add(a.id); r.key = ''; threads(); } }, openRows.has(a.id) ? 'Show fewer' : `${hs.length - few.length} more helper${hs.length - few.length === 1 ? '' : 's'}`))] : []));
    }
  }

  // ---------- one message, or a run of steps
  const md = (t) => el('div', { className: 'md' }, ...render(t, { find: () => null, open: () => {}, code }));
  function step(x) {
    const k = kindOf(x), h = k === 'agent' && acc()?.helpers?.find((y) => y.name === x.text.slice(0, 60)), more = x.more && x.more !== x.text ? x.more : '', d = el(more ? 'details' : 'div', { className: `tool ${k}` }), head = el(more ? 'summary' : 'div', { className: 'thead' }, el('span', { className: 'ti' }, icon(KIND[k][0])), el('span', { className: 'tt' }, x.text || KIND[k][1]), x.at && el('time', { dateTime: x.at }, hm(x.at)), more && icon('chevron-down'));
    d.append(head); if (more) { let made = false; d.addEventListener('toggle', () => { if (!made) { made = true; d.append(code(more, k === 'run' ? 'bash' : 'text')); } }); }
    if (h) d.append(el('a', { className: 'tlink', href: `#chat/${id}/${h.id}` }, 'See its chat', icon('back'))); return d;
  }
  function sum(g) {
    const n = new Map(); for (const x of g.list) n.set(kindOf(x), (n.get(kindOf(x)) ?? 0) + 1);
    const t = [...n].map(([k, c]) => (k === 'find' ? `searched ${c === 1 ? 'once' : `${c} times`}` : `${KIND[k][1].toLowerCase()} ${c} ${KIND[k][c === 1 ? 2 : 3]}`)).join(', '); text(g.sum, t.charAt(0).toUpperCase() + t.slice(1)); const many = g.list.length > 1; g.root.classList.toggle('many', many); if (!many) g.root.open = true;
  }
  function run(x) {
    const g = { list: [x], sum: el('span'), ul: el('div', { className: 'tools2' }, step(x)) }; g.root = el('details', { className: 'crun' }, el('summary', {}, el('span', { className: 'ti' }, icon('run')), g.sum, icon('chevron-down')), g.ul); g.root.group = g; sum(g); return g;
  }
  const join = (g, x) => { if (g.list.length === 1) g.root.open = false; g.list.push(x); g.ul.append(step(x)); sum(g); };
  function subCard(x) { // a helper's own steps do not fill the main chat: one card for each, which opens its chat
    let c = subs.get(x.sub); const fresh = !c;
    if (!c) { const h = acc()?.helpers?.find((y) => y.id === x.sub), known = typeof x.sub === 'string'; c = { n: 0, name: el('b', {}, h ? `${h.code ?? 'Helper'}: ${h.name}` : 'A helper'), last: el('small'), num: el('span', { className: 'tagm' }) }; c.root = el(known ? 'a' : 'div', { className: 'csub', ...(known && { href: `#chat/${id}/${x.sub}` }) }, el('span', { className: 'ti' }, icon('artists')), el('span', {}, c.name, c.last), c.num, known && icon('back')); subs.set(x.sub, c); }
    c.n++; if (!(c.at > x.n)) { c.at = x.n; text(c.last, short(x.text, 90)); } text(c.num, `${c.n} step${c.n === 1 ? '' : 's'}`); return fresh ? c.root : null;
  }
  function mine(x) {
    if (NUDGE.test(x.text)) return el('p', { className: 'cnote' }, `The Hub reminded it to carry on${x.at ? `, ${hm(x.at)}` : ''}`);
    const long = x.text.length > 900, b = el('div', { className: `bub ${long ? 'long' : ''}` }, x.text), via = said().some((t) => t === x.text.trim());
    return el('div', { className: 'cmsg you' }, b, long && btn(null, 'Show all of it', (e) => { b.classList.remove('long'); e.currentTarget.remove(); }, 'quiet'), el('small', {}, [via && 'Through Jarvis', x.at && hm(x.at)].filter(Boolean).join(' \u00b7 ')));
  }
  // prev: { at, who, g } of what stands above, so a day line or a name comes only where it is needed
  function make(list, prev) {
    const out = [], put = (e, x) => { if (x.at) e.dataset.at = Date.parse(x.at); e.dataset.n = x.n; out.push(e); };
    for (const x of list) {
      const side = x.sub && !sub ? 'sub' : x.who; if (side === 'sub') { const c = subCard(x); if (c) { prev.g = null; put(c, x); } continue; }
      if (x.at && (!prev.at || dayOf(prev.at) !== dayOf(x.at))) { out.push(el('p', { className: 'cday' }, day(x.at))); prev.g = null; prev.who = null; }
      const gap = x.at && prev.at && Date.parse(x.at) - Date.parse(prev.at) > FAR; if (x.at) prev.at = x.at;
      if (side === 'you') { prev.g = null; prev.who = 'you'; put(mine(x), x); continue; }
      if (prev.who !== 'claude' || gap) { const a = acc(), h = helper(); if (a) out.push(el('p', { className: 'cby' }, badge(a), el('b', {}, h ? h.code ?? h.name : who(a.label)[0]), x.at && el('time', { dateTime: x.at }, hm(x.at)))); prev.who = 'claude'; prev.g = null; }
      if (side === 'claude') { prev.g = null; put(el('div', { className: 'cmsg claude' }, md(x.text), copyBtn(x.text, '')), x); continue; }
      if (prev.g) { join(prev.g, x); continue; } prev.g = run(x); put(prev.g.root, x);
    }
    return out;
  }
  const own = (x) => !sub || x.sub === sub;
  function redraw() { subs = new Map(); lastTurn = {}; box.replaceChildren(...make(items.filter(own), lastTurn)); placePics(); }

  // Before and after pictures stand where they were sent.
  async function getPics() { if (!id || !can()) return; const k = `${id}|${pics0()}`; if (picsOf === k) return; picsOf = k; const r = await api(`changes?account=${encodeURIComponent(id)}`); if (r.error || !k.startsWith(`${id}|`)) return; pics = r.pics; const stick = low(); placePics(); if (stick) down(); }
  function placePics() {
    for (const e of box.querySelectorAll('.cpics')) e.remove(); if (sub) return; const first = Date.parse(items.find((x) => x.at)?.at ?? ''); if (!first) return;
    for (const p of pics) { if (p.at < first) continue; const next = [...box.children].find((e) => Number(e.dataset.at) > p.at), e = el('figure', { className: 'cpics' }, compare(p), el('figcaption', {}, `${p.before && p.after ? 'Before and after' : p.after ? 'How it looks now' : 'How it looked'}: ${p.name.replace(/-/g, ' ')}, ${p.kind}, ${p.item}`)); e.dataset.at = p.at; if (next) next.before(e); else { box.append(e); if (lastTurn) { lastTurn.g = null; } } }
  }

  // ---------- what waits, and what it does right now
  const HELD = (a) => (a.offline ? 'Waits until its PC is on' : a.state === 'limit' ? weekOut(a) ? `Waits until its week starts again, ${dayTime(weekOut(a))}` : `Waits until it is back${a.usage.resetsAt ? `, in ${left(a.usage.resetsAt)}` : ''}` : a.state === 'signed-out' ? 'Waits until it is signed in' : 'Waits until you start it');
  function queue() {
    const a = acc(), list = sub ? [] : a?.queue ?? [], key = JSON.stringify([id, list, a?.state, a?.offline, a?.usage.resetsAt && left(a.usage.resetsAt)]); if (key === queueKey) return; queueKey = key; const stick = low();
    $('#csent').replaceChildren(...list.map((q) => el('div', { className: `cmsg you wait ${q.state}` }, el('div', { className: 'bub' }, q.text), el('small', {}, icon(q.state === 'failed' ? 'warn' : 'moon'), [q.by === 'jarvis' && 'Through Jarvis', q.state === 'failed' ? `Not sent. ${q.out}` : q.state === 'held' ? HELD(a) : q.state === 'queued' ? 'On its way: it reads this at its next step' : 'On its way'].filter(Boolean).join(' \u00b7 '), q.state !== 'queued' && el('button', { type: 'button', onclick: async () => { const r = await api('untell', { id: q.id }); if (r.error) return toast(r.error, true); if (!words.value.trim()) { words.value = r.text; grow(); words.focus(); } } }, q.state === 'failed' ? 'Take it back' : 'Undo'))))); if (stick) down();
  }
  function now() {
    const a = acc(), h = helper(), on = a && (sub ? h && !h.done && !a.offline : working(a)); const was = live.hidden, stick = low(); live.hidden = !on || total === null; if (live.hidden) return; if (was && stick) down();
    const last = items.findLast((x) => (sub ? x.sub === sub : !x.sub)), tool = last?.who === 'tool', from = Date.parse(last?.at ?? a.lastActivity ?? ''), t = Number.isFinite(from) ? lasts(Date.now() - from) : ''; live.className = tool ? 'tooling' : '';
    text($('b', live), tool ? short(last.text, 90) : last?.who === 'you' ? 'Reading your message' : 'Thinking'); text($('time', live), t);
  }
  function heads() {
    const first = items[0]?.n, some = box.childElementCount > 0, a = acc();
    text(older, total === null ? (a?.offline ? 'Its PC is off, so the chat cannot load now.' : 'Loading the chat') : !some && !first ? (sub ? 'Nothing from this helper here. Its older steps may be gone.' : 'Nothing said yet. Write below to begin.') : !first ? 'This is where the chat begins.' : full ? 'Older messages stay on the PC.' : wantOld ? 'Loading older messages' : ''); older.hidden = !older.textContent; root.classList.toggle('loading', total === null && !a?.offline);
  }

  // ---------- fetching
  async function pull() {
    if (!id || !shown || !can() || document.hidden) return; if (busy) { again = true; return; } busy = true; again = false; const me = id, last = items.at(-1)?.n, r = await api('chat', { account: id, ...(last !== undefined && { after: last }) }); busy = false;
    if (me !== id) return pull(); if (r.error) { older.hidden = false; return text(older, r.error); }
    if (gen !== null && gen !== r.gen) { gen = null; items = []; total = null; subs = new Map(); lastTurn = {}; box.replaceChildren(); return pull(); } // it began a new chat
    gen = r.gen; total = r.total; full = r.full; const list = r.items.filter((x) => x.n > (items.at(-1)?.n ?? -1)), first = !items.length;
    if (list.length) {
      const stick = first || low(); items.push(...list); if (items.length > 3000) items.splice(0, items.length - 2000);
      const mineNow = list.filter(own), made = make(mineNow, lastTurn ??= {}); box.append(...made); if (first) placePics();
      if (stick) down(!first); else if (mineNow.length) { unread += mineNow.length; jump.hidden = false; text(jump.lastChild, unread === 1 ? 'One new message' : `${unread} new messages`); }
      if (!first && !calm()) for (const e of made.slice(-8)) e.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE });
      if (list.length >= 200) again = true;
    }
    heads(); now(); queue(); if (wantOld || roll.scrollHeight <= roll.clientHeight + 40) old(); if (again) pull();
  }
  async function old() {
    const first = items[0]?.n; if (!first || full || olding) { if (!first || full) { wantOld = false; heads(); } return; } olding = true; wantOld = true; heads(); const me = id, r = await api('chat', { account: id, before: first }); olding = false; if (me !== id || r.error || r.gen !== gen) { wantOld = false; return; }
    full = r.full; if (!r.items.length) return heads(); // asked for: the PC sends them, and the next round has them
    wantOld = false; const h = roll.scrollHeight, y = roll.scrollTop, top = box.querySelector('.cday'); items.unshift(...r.items); const p = {}, made = make(r.items.filter(own), p); if (top && p.at && top.textContent === day(p.at)) top.remove(); box.prepend(...made); placePics(); heads(); roll.scrollTo({ top: y + roll.scrollHeight - h, behavior: 'instant' }); if (roll.scrollHeight <= roll.clientHeight + 40) old(); // nothing jumps
  }
  roll.addEventListener('scroll', () => { if (roll.scrollTop < 300 && !wantOld && items.length) old(); if (low()) { unread = 0; jump.hidden = true; } }, { passive: true });
  jump.addEventListener('click', () => { unread = 0; jump.hidden = true; down(true); });

  // ---------- search in what is loaded
  function look(d) {
    const q = find.value.trim().toLowerCase(); for (const e of box.querySelectorAll('.hit')) e.classList.remove('hit', 'now'); hits = q ? [...box.children].filter((e) => !e.matches('.cby,.cday') && e.textContent.toLowerCase().includes(q)) : [];
    hit = d ? (hit + d + hits.length) % (hits.length || 1) : Math.max(0, hits.length - 1); for (const e of hits) e.classList.add('hit'); text($('#chits'), !q ? '' : hits.length ? `${hit + 1} of ${hits.length}` : 'Not in what is loaded');
    const e = hits[hit]; if (e) { e.classList.add('now'); if (e.group) e.open = true; roll.scrollTo({ top: e.offsetTop - roll.clientHeight / 3, behavior: 'instant' }); }
  }
  function bar(on) { $('#cseek').hidden = !on; if (on) find.focus(); else { find.value = ''; look(0); } }
  find.addEventListener('input', () => look(0)); find.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); look(e.shiftKey ? 1 : -1); } if (e.key === 'Escape') { e.stopPropagation(); bar(false); } });
  $('#cloupe').addEventListener('click', () => bar($('#cseek').hidden)); $('#cup').addEventListener('click', () => look(-1)); $('#cdown').addEventListener('click', () => look(1)); $('#cshut').addEventListener('click', () => go(null));
  document.addEventListener('visibilitychange', () => pull());

  // ---------- the message box
  const grow = () => { words.style.height = 'auto'; words.style.height = `${Math.min(words.scrollHeight + 2, innerHeight * 0.4)}px`; $('button', form).disabled = !words.value.trim(); };
  words.addEventListener('input', () => { drafts.set(`${id}/${sub ?? ''}`, words.value); grow(); });
  words.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (!touch.matches || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); const v = words.value.trim(), h = helper(), me = `${id}/${sub ?? ''}`; if (!v || form.classList.contains('going')) return;
    form.classList.add('going'); const r = await api('tell', { account: id, text: h ? `About your helper "${h.name}": ${v}` : v }); form.classList.remove('going'); if (r.error) return toast(r.error, true);
    drafts.delete(me); if (me === `${id}/${sub ?? ''}`) { words.value = ''; grow(); if (h) toast(`Sent to ${who(acc().label)[0]}, who runs this helper.`); down(true); } pull();
  });

  // ---------- the top: who, on what, how much is left
  const meter = (label, v) => { const i = el('i'), e = el('div', { className: `mt ${v >= 95 ? 'bad' : v >= 80 ? 'warn' : ''}` }, el('span', {}, label), el('b', {}, v === null ? 'Not known' : `${v}% used`), el('div', { className: 'bar' }, i)); i.style.transform = `scaleX(${(v ?? 0) / 100})`; return e; };
  function head() {
    const a = acc(), key = JSON.stringify([id, sub, a && { ...a, feed: 0, shots: 0, lastText: 0, queue: 0, lastActivity: 0 }, a && share(id), a?.usage.resetsAt && left(a.usage.resetsAt)]); if (key === headKey) return; headKey = key; if (!a) return;
    const [n, mail] = who(a.label), h = helper(), up = ['working', 'idle', 'error'].includes(a.state); root.style.setProperty('--c', colour(id)); $('#cava').replaceChildren(badge(a), dot(h ? { state: h.done ? 'idle' : 'working', offline: a.offline } : a));
    text($('#cname'), h ? h.code ?? h.name : n); const st = a.offline ? 'PC offline' : a.state === 'limit' && a.usage.resetsAt ? atLimit(a) : WORD[a.state];
    $('#cline').replaceChildren(...(h ? [el('span', {}, h.name), el('span', {}, `Helper of ${n}`), el('span', {}, h.done ? 'Finished' : 'Working')] : [el('span', { className: `st ${a.offline ? '' : a.state}` }, st), a.item && el('span', { className: 'tagm' }, a.item), a.usage.fiveHour !== null && el('span', { className: 'wide' }, `5 hours ${a.usage.fiveHour}%`), a.usage.weekly !== null && el('span', { className: 'wide' }, `Week ${a.usage.weekly}%`)]).filter(Boolean));
    const power = $('#cpower'); power.hidden = !!h || a.state === 'signed-out'; const stops = up || a.state === 'limit'; power.replaceChildren(icon(stops ? 'stop' : 'play'), el('span', {}, stops ? 'Stop' : 'Start')); power.onclick = () => act(stops ? 'stop' : 'start', { accounts: [id] }, stops ? 'Stopping.' : 'Starting.');
    const facts = [['Email', mail], ['PC', a.pc], ['Model', a.model], ['Uses now', share(id)], ['Branch', a.branch]].filter(([, v]) => v);
    $('#cinfo').replaceChildren(el('div', {}, a.item && el('span', { className: 'tagm' }, a.item), ' ', a.task ?? 'No task yet'), el('div', { className: 'mts' }, meter('5 hours', a.usage.fiveHour), meter('This week', a.usage.weekly)), a.usage.resetsAt && el('p', {}, weekOut(a) ? `Its week starts again ${dayTime(weekOut(a))}` : `${a.state === 'limit' ? 'Back' : 'The 5 hours start again'} in ${left(a.usage.resetsAt)}`), el('dl', {}, ...facts.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
      el('div', { className: 'row' }, btn('camera', 'Take a picture', () => shoot(a)), btn('eye', 'See its screen', () => screen(id)), a.item && btn('swap', 'Hand over', () => act('handover', { account: id }))));
    words.placeholder = h ? `Ask ${n} about this helper` : `Message ${n}`; words.setAttribute('aria-label', words.placeholder);
    const stick = low(); text($('#chint'), a.offline ? 'Its PC is off. Your message is kept and goes in when it is back.' : a.state === 'limit' ? 'It is resting. Your message is kept and goes in when it is back.' : a.state === 'stopped' ? 'It is stopped. Your message is kept until you start it.' : a.state === 'signed-out' ? 'It is signed out on its PC.' : a.state === 'working' ? 'It is busy: it reads your message at its next step.' : ''); $('#chint').hidden = !$('#chint').textContent; if (stick) down();
  }
  $('#cabout').addEventListener('click', () => { const i = $('#cinfo'); i.hidden = !i.hidden; $('#cabout').setAttribute('aria-expanded', String(!i.hidden)); });

  function open(nid, nsub = null) {
    if (nid === id && nsub === sub) return; const same = nid === id; if (id && !same && can()) api('chat', { account: id, on: false });
    id = nid; sub = nsub; unread = 0; jump.hidden = true; root.classList.toggle('open', !!id); if (!$('#cseek').hidden) bar(false); $('#cinfo').hidden = true; $('#cabout').setAttribute('aria-expanded', 'false'); clearInterval(timer);
    if (!same) { gen = null; items = []; total = null; full = wantOld = false; stamp = ''; pics = []; picsOf = null; subs = new Map(); lastTurn = {}; box.replaceChildren(); $('#csent').replaceChildren(); queueKey = ''; } threads(); if (!id) return;
    words.value = drafts.get(`${id}/${sub ?? ''}`) ?? ''; head(); grow(); if (same) { redraw(); down(); if (sub) old(); } heads(); now(); queue(); pull(); getPics(); timer = setInterval(pull, 5000); if (!touch.matches) words.focus({ preventScroll: true });
  }
  setInterval(() => { if (shown && id && !document.hidden) now(); }, 1000);
  // The box stays above a phone's keyboard.
  visualViewport?.addEventListener('resize', () => { root.style.setProperty('--vh', `${visualViewport.height}px`); });
  return {
    show(on, nid, nsub) {
      const was = shown; shown = on; if (!on) { if (was && id && can()) api('chat', { account: id, on: false }); clearInterval(timer); if (was) { id = null; sub = null; headKey = ''; root.classList.remove('open'); } return; }
      if (nid && state() && !all().some((a) => a.id === nid)) nid = null;
      if (!nid && innerWidth >= 1000 && all().length) { const a = all().find(working) ?? all()[0]; return go(a.id, null, true); } // a wide screen always has one open
      threads(); open(nid ?? null, nsub ?? null);
    },
    fresh() { if (!shown) return; threads(); if (id) { head(); queue(); now(); getPics(); } }, take(v) { const s = v[id] ?? ''; if (id && s !== stamp) { stamp = s; pull(); } },
    /** Words written to anyone here and not sent yet: they live in this page only. */
    unsent: () => [...drafts.values()].some((v) => v.trim()),
    clear() { clearInterval(timer); id = sub = null; shown = false; items = []; drafts.clear(); for (const r of rows.values()) r.li.remove(); rows.clear(); box.replaceChildren(); $('#csent').replaceChildren(); $('#cinfo').replaceChildren(); headKey = queueKey = ''; root.classList.remove('open'); },
  };
}
