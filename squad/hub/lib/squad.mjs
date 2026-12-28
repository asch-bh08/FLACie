// The squad: accounts, commands, handovers, watchdog and the room. No model calls, no network: everything here is
// plain synchronous code, so one sync is finished before the next starts and an item can never go to two accounts.
import { randomUUID } from 'node:crypto';
import { JsonFile, dict } from './store.mjs';

const MIN = 60_000;
export const OFFLINE = 60_000, QUIET = 30 * MIN;
const STATES = ['signed-out', 'stopped', 'idle', 'working', 'limit', 'error'];
export const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
const ITEM = /^[0-9A-Za-z][0-9A-Za-z_-]{0,11}$/;
const QID = /^[0-9][a-z][0-9][a-z]?$/;
export const PHONE_PAGES = ['home', 'songs', 'albums', 'album', 'artists', 'artist', 'liked', 'library', 'search', 'settings', 'playing'];
const STEPS = ['say', 'read', 'edit', 'run', 'web', 'done'];
export const NUDGE = 'Carry on with the board. If you are working, reply in 5 words at most.';

export class Refused extends Error {}
const no = (m) => { throw new Refused(m); };

// Outside text: one line, no control or direction characters.
export const line = (s, n = 300) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, ' ').trim().slice(0, n) : '');
export const para = (s, n) => (typeof s === 'string' ? s.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) : '');
const time = (s) => { const t = typeof s === 'string' ? Date.parse(s) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const pct = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null);

const helpersOf = (l) => (Array.isArray(l) ? l : []).filter((h) => h && typeof h.id === 'string' && /^[\w-]{1,80}$/.test(h.id)).slice(-12).map((h) => ({ id: h.id, name: line(h.name, 80) || 'Helper', at: time(h.at), last: line(h.last, 200) || null, done: !!h.done }));
export class Squad {
  constructor({ dataDir, singleFrom = '2027-01-05', now = Date.now }) {
    this.now = now;
    this.singleFrom = Date.parse(singleFrom);
    if (!Number.isFinite(this.singleFrom)) throw new Error('singleFrom is not a date');
    this.file = new JsonFile(dataDir, 'squad.json', () => ({
      accounts: {}, hosts: {}, commands: [], handovers: [], room: [], seq: 0, edits: [], board: null,
      mode: 'together', active: null, on: false, switched: false, sweptAt: now(),
    }));
    this.d = this.file.data;
    for (const k of ['accounts', 'hosts']) this.d[k] = dict(this.d[k]);
    this.d.queue ??= []; // what was said to an account and is not in its chat yet
    this.onChange = () => {};
    this.onAnswer = () => {}; this.onNote = () => {}; this.onSay = () => {}; // results that belong to Jarvis and the notes
  }

  // ---------- small helpers
  get list() { return Object.values(this.d.accounts).sort((a, b) => a.order - b.order); }
  acct(id) { return (typeof id === 'string' && this.d.accounts[id]) || no('That account is not known.'); }
  online(a) { return this.now() - (this.d.hosts[a.host]?.seen ?? 0) < OFFLINE; }
  label(id) { return this.d.accounts[id]?.label ?? id; }
  say(kind, text, account = null, at = null, more = {}) {
    this.onSay(kind, text, account, more);
    this.d.room.push({ seq: ++this.d.seq, at: at ?? new Date(this.now()).toISOString(), kind, account, text });
    if (this.d.room.length > 300) this.d.room.splice(0, this.d.room.length - 300);
    this.changed();
  }
  changed() { this.file.touch(); this.onChange(); }
  send(host, account, type, more = {}, after = null) {
    const c = { id: randomUUID(), host, account, type, ...more };
    this.d.commands.push({ c, sent: false, at: this.now(), after });
    this.changed();
    return c.id;
  }
  // Takes back a command that has not left yet. False when it already did.
  unsend(id) { const i = this.d.commands.findIndex((p) => p.c.id === id && !p.sent); if (i < 0) return false; this.d.commands.splice(i, 1); this.changed(); return true; }
  pending(a, ...types) { return this.d.commands.some(({ c }) => c.account === a.id && c.host === a.host && types.includes(c.type)); }
  dropUnsent(a, ...types) {
    const gone = this.d.commands.filter((p) => !p.sent && p.c.account === a.id && types.includes(p.c.type)).map((p) => p.c.id);
    this.d.commands = this.d.commands.filter((p) => !gone.includes(p.c.id));
  }
  open(item) { return this.d.handovers.find((h) => h.item === item && h.status !== 'taken'); }
  itemOf(a) { return a.item ?? a.took?.item ?? a.lastItem ?? null; }

  // ---------- a runner reports in
  sync(host, body) {
    const now = this.now(), d = this.d;
    const h = d.hosts[host] ??= { seen: 0, can: [], quiet: false };
    if (h.quiet) { h.quiet = false; this.say('pc', 'A PC is back online.'); }
    if (now - h.seen >= OFFLINE) h.back = now;
    h.seen = now; h.pics = body.pics === true; // its runner can fetch the owner's screenshots
    if (body.lead !== undefined) h.lead = body.lead && time(body.lead.at) ? { at: time(body.lead.at), helpers: helpersOf(body.lead.helpers) } : null;   // the managing chat and its helpers (4t0)
    h.can = (Array.isArray(body.can) ? body.can : ['claude']).filter((x) => ['claude', 'phone', 'board', 'screens'].includes(x));
    for (const r of (Array.isArray(body.results) ? body.results : []).slice(0, 200)) this.#result(host, r);
    const rejected = [];
    for (const s of (Array.isArray(body.accounts) ? body.accounts : []).slice(0, 20)) if (!this.#status(host, s)) rejected.push(line(String(s?.id), 40));
    for (const e of (Array.isArray(body.events) ? body.events : []).slice(0, 100)) {
      const at = time(e?.at), text = line(e?.text, 500);
      if (!text || d.accounts[e.account]?.host !== host) continue;
      if (!d.room.some((x) => x.kind === 'event' && x.account === e.account && x.at === at && x.text === text)) this.say('event', text, e.account, at);
    }
    for (const q of (Array.isArray(body.requests) ? body.requests : []).slice(0, 20)) this.#request(host, q);
    this.settle();
    const waiting = new Set(d.commands.map((p) => p.c.id));
    const out = d.commands.filter((p) => p.c.host === host && !(p.after && waiting.has(p.after)));
    for (const p of out) p.sent = true;
    this.file.touch();
    return { commands: out.map(({ c: { host: _, ...c } }) => c), mode: d.mode, live: this.live(host), elsewhere: this.list.filter((a) => a.host !== host && a.homes?.[host]).map((a) => a.id), ...(rejected.length && { rejected }) };
  }

  // Something an account asks of another PC. Only for the accounts of the PC that sends it.
  #request(host, q) {
    const a = typeof q?.account === 'string' ? this.d.accounts[q.account] : null;
    if (!a || a.host !== host) return;
    try {
      if (q.type === 'shot') this.shot(a.id, q.kind, q.page, true);
      else if (q.type === 'done') {
        const where = line(q.where, 200);
        if (!QID.test(q.item ?? '') || !where) no('That is not a finished item.');
        if (this.d.commands.some(({ c }) => c.type === 'board' && ['done', 'drop'].includes(c.op) && c.edit.id === q.item)) return;
        this.#toBoard({ op: 'done', id: q.item, where, by: a.id });
      }
    } catch (e) { if (!(e instanceof Refused)) throw e; this.say('problem', `asked for something that did not work. ${e.message}`, a.id); }
  }

  #status(host, s) {
    if (!s || !ID.test(s.id ?? '') || !STATES.includes(s.state)) return false;
    const d = this.d, now = this.now();
    let a = d.accounts[s.id];
    if (a && a.host !== host) { // set up on a second PC as well: it waits there, and is never at work in two places
      const h = a.homes ??= {}, had = h[host]?.state; h[host] = { state: s.state, at: now };
      if (['working', 'idle'].includes(s.state) && !d.commands.some(({ c }) => c.host === host && c.account === a.id && c.type === 'stop')) this.send(host, a.id, 'stop', { standby: true });
      if (had !== s.state) this.changed();
      return true;
    }
    if (!a) {
      if (Object.keys(d.accounts).length >= 20) return false;
      a = d.accounts[s.id] = { id: s.id, host, order: Object.keys(d.accounts).length, state: null, shots: {}, stopWanted: false, handed: null, took: null, lastItem: null, nudged: null };
    }
    const was = a.state, before = JSON.stringify(a);
    a.label = line(s.label, 40) || s.id;
    a.state = s.state;
    a.task = line(s.task, 300) || null;
    a.item = ITEM.test(s.item ?? '') ? s.item : null;
    a.branch = /^squad\/[\w-]{1,30}$/.test(s.branch ?? '') ? s.branch : `squad/${s.id}`; // runners refuse any other branch
    a.lastActivity = time(s.lastActivity);
    a.lastText = line(s.lastText, 600) || null;
    a.usage = { fiveHour: pct(s.usage?.fiveHour), weekly: pct(s.usage?.weekly), resetsAt: time(s.usage?.resetsAt), weekResetsAt: time(s.usage?.weekResetsAt) };

    a.feed = (Array.isArray(s.feed) ? s.feed : []).slice(-12).filter((f) => STEPS.includes(f?.kind)).map((f) => ({ at: time(f.at), kind: f.kind, text: line(f.text, 200) })).filter((f) => f.text);
    a.model = line(s.model, 40) || null;
    a.helpers = helpersOf(s.helpers);

    const running = a.state === 'working' || a.state === 'idle';
    if (running) {
      a.lastItem = a.item;
      if (a.handed && a.handed !== a.item) a.handed = null; // it has let go of the item it handed over
      if (a.took && (a.item || (a.state === 'idle' && now - a.took.at > 2 * MIN))) a.took = null;
    }
    // In one-at-a-time mode an account that resets says "idle" but nothing runs in it until it is started.
    if (was === 'limit' && a.state === 'idle' && d.mode === 'one-at-a-time') a.reset = true;
    else if (a.state !== 'idle') a.reset = false;
    if (was !== a.state) {
      const on = a.item ? ` on ${a.item}` : '';
      const text = { 'signed-out': 'is signed out. Sign in on its PC.', stopped: 'stopped.', idle: 'is free.', working: `is working${on}.`, limit: 'hit its limit.', error: 'has a problem.' }[a.state];
      this.say('state', was === null ? `joined. It ${text}` : text, a.id);
      // Back from its limit while its old item is with someone else: tell it once, if it still holds on to it.
      if (was === 'limit' && running && a.handed && a.handed === a.item && d.mode === 'together') {
        const h = this.lastHandover(a.handed, a.id);
        if (h?.to) this.prompt(a, this.elsewhere(h));
      }
    }
    if (before !== JSON.stringify(a)) this.changed();
    return true;
  }
  lastHandover(item, from) { return this.d.handovers.findLast((h) => h.item === item && h.from === from); }
  elsewhere(h) { return `${h.item} is with ${h.to} now, so leave it. Carry on with the board and take a new item.`; }
  prompt(a, text, after) { return this.send(a.host, a.id, 'prompt', { text }, after); }

  #result(host, r) {
    const d = this.d, i = d.commands.findIndex((p) => p.sent && p.c.id === r?.id && p.c.host === host);
    if (i < 0) return;
    const { c } = d.commands[i], ok = r.ok === true, a = d.accounts[c.account];
    if (c.type === 'ask') { d.commands.splice(i, 1); this.changed(); return this.onAnswer(c.id, ok, typeof r.out === 'string' ? r.out.slice(0, 4000) : ''); }
    let out = line(typeof r.out === 'string' ? r.out : '', 500);
    try { const j = JSON.parse(out); out = line(j.error ?? '', 300); } catch { /* plain words already */ }
    d.commands.splice(i, 1);
    this.changed();
    if (c.type === 'prompt') { const q = d.queue.find((x) => x.cmd === c.id); if (q) Object.assign(q, ok ? { state: 'queued', got: this.now() } : { state: 'failed', out: out || 'The PC did not take it.' }); }
    if (c.type === 'note') {
      if (!ok) this.say('problem', `A note was not saved. ${out}`.trim());
      return this.onNote(c.id, ok, out);
    }
    if (c.type === 'tool') return this.onTool?.(c.id, ok, out);
    if (c.type === 'board') {
      const e = d.edits.find((x) => x.cmd === c.id);
      if (e) Object.assign(e, { status: ok ? 'done' : 'failed', out: ok ? '' : out || 'It could not be saved.', endedAt: this.now() });
      if (!ok) this.say('problem', `A change to the list was not saved. ${out}`.trim());
      return;
    }
    if (c.type === 'takeover') {
      const h = d.handovers.find((x) => x.cmd === c.id);
      if (h && ok) {
        h.status = 'taken';
        if (a) { a.took = { item: h.item, branch: h.branch, at: this.now() }; if (a.handed === h.item) a.handed = null; }
        this.say('handover', `took over ${h.item} from ${this.label(h.from)}.`, c.account);
      } else if (h) {
        Object.assign(h, { status: 'waiting', to: null, cmd: null }); h.failed.push(c.account);
        this.say('problem', `could not take over ${h.item}. ${out}`.trim(), c.account);
      }
      return;
    }
    if (!ok) this.say('problem', `${{ start: 'Start', stop: 'Stop', prompt: 'A message', nudge: 'A reminder', shot: 'A screenshot' }[c.type] ?? 'Something'} did not go through. ${out}`.trim(), c.account ?? c.forAccount ?? null);
  }

  // ---------- the rules. Safe to run at any time, any number of times.
  settle() {
    const d = this.d, now = this.now(); this.#waiting();
    for (const p of d.commands.filter((x) => !x.sent && !x.after && now - x.at > 60 * MIN)) { // the PC was off all along: too old to surprise anyone with
      d.commands.splice(d.commands.indexOf(p), 1);
      const e = d.edits.find((x) => x.cmd === p.c.id);
      if (e) Object.assign(e, { status: 'failed', out: 'The PC was offline.', endedAt: now });
      const h = d.handovers.find((x) => x.cmd === p.c.id);
      if (h) { Object.assign(h, { status: 'waiting', to: null, cmd: null }); d.commands = d.commands.filter((x) => x.after !== p.c.id); }
      if (p.c.type === 'note') this.onNote(p.c.id, false, 'The PC was offline.');
      if (p.c.type === 'ask') this.onAnswer(p.c.id, false, '');
      if (p.c.type === 'tool') this.onTool?.(p.c.id, false, 'The PC was offline.');
      if (p.c.type === 'stop' && d.accounts[p.c.account]?.host === p.c.host) d.accounts[p.c.account].stopWanted = false;
      this.say('problem', `${{ board: 'A change to the list', note: 'A note', ask: 'A question' }[p.c.type] ?? `"${p.c.type}"`} was dropped: the PC was offline for an hour.`, p.c.account ?? p.c.forAccount ?? null);
    }
    this.#follow();
    this.#moves();
    this.#retract();
    this.#detect();
    if (d.mode === 'one-at-a-time') this.#single();
    this.#assign();
  }

  // An offer nobody has seen yet goes back when its account can no longer take it. One already sent stays put until the PC answers.
  #retract() {
    for (const h of this.d.handovers) {
      if (h.status !== 'offered') continue;
      const a = this.d.accounts[h.to], p = this.d.commands.find((x) => x.c.id === h.cmd);
      if (!p || p.sent) continue;
      if (this.online(a) && !a.stopWanted && !['limit', 'signed-out', 'error'].includes(a.state)) continue;
      this.d.commands = this.d.commands.filter((x) => x !== p && x.after !== h.cmd);
      Object.assign(h, { status: 'waiting', to: null, cmd: null });
      this.changed();
    }
  }

  #detect() {
    const d = this.d;
    for (const a of this.list) {
      if (a.moving) continue; // it takes its item along
      const down = a.state === 'limit' || (a.state === 'stopped' && a.stopWanted) || (a.state === 'signed-out' && a.handOver);
      const item = down && this.itemOf(a);
      if (!item || item === a.handed) continue;
      const branch = a.item ? a.branch : a.took?.branch ?? a.branch;
      a.handed = item; a.took = null; a.lastItem = null;
      const held = this.list.some((b) => b !== a && ['working', 'idle'].includes(b.state) && b.handed !== item && (b.item === item || b.took?.item === item));
      if (held || this.open(item)) { this.changed(); continue; }
      const before = d.handovers.filter((h) => h.item === item).flatMap((h) => h.had);
      d.handovers.push({ item, branch, from: a.id, had: [...new Set([...before, a.id])], failed: [], to: null, cmd: null, status: 'waiting', at: this.now(), listed: this.onBoard(item) });
      this.say('handover', `left ${item} up for grabs.`, a.id);
    }
    // Someone already works on it, or it left the open list: nothing to hand over any more.
    for (const h of [...d.handovers]) {
      if (h.status !== 'waiting') continue;
      const b = this.list.find((x) => x.item === h.item && x.handed !== h.item && ['working', 'idle'].includes(x.state));
      if (b) { Object.assign(h, { status: 'taken', to: b.id }); this.changed(); }
      else if (h.listed && d.board && !this.onBoard(h.item)) { d.handovers.splice(d.handovers.indexOf(h), 1); this.say('handover', `${h.item} is done, so it is no longer up for grabs.`); }
    }
    const old = d.handovers.length;
    d.handovers = d.handovers.filter((h) => h.status !== 'taken' || this.now() - h.at < 7 * 24 * 60 * MIN);
    if (old !== d.handovers.length) this.changed();
  }
  onBoard(id) { return !!this.d.board?.groups.some((g) => g.items.some((i) => i.id === id)); }

  // One at a time: when the running account hits its limit (or its work is handed over), the next one takes its place.
  #single() {
    const d = this.d, act = d.accounts[d.active];
    for (const b of this.list) if (b !== act && b.state === 'working' && !b.stopWanted && this.online(b)) { b.stopWanted = true; this.send(b.host, b.id, 'stop'); }
    if (!d.on) return;
    if (act?.reset && act.state === 'idle' && this.online(act) && !act.stopWanted) return void this.#begin(act); // back from its limit and still its turn
    if (act && act.state !== 'limit' && !(act.handOver && ['stopped', 'signed-out'].includes(act.state))) return;
    const all = this.list, from = act ? all.indexOf(act) : -1;
    const next = [...all.slice(from + 1), ...all.slice(0, Math.max(from, 0))].find((a) => this.online(a) && ['idle', 'stopped'].includes(a.state) && !this.pending(a, 'stop'));
    if (!next) return;
    d.active = next.id;
    this.say('handover', act ? `takes over from ${act.label}.` : 'is up.', next.id);
    this.#begin(next);
  }

  // Start an account, with a waiting item if there is one. The start waits for the item, or the account would pick something else first.
  #begin(a) {
    this.dropUnsent(a, 'stop');
    Object.assign(a, { stopWanted: false, handOver: false, reset: false });
    if (this.pending(a, 'takeover', 'start')) return;
    const h = this.#pick(a);
    let first = null;
    if (h) first = this.#give(h, a);
    else if (a.handed) { const o = this.lastHandover(a.handed, a.id); if (o?.to) first = this.prompt(a, this.elsewhere(o)); }
    this.send(a.host, a.id, 'start', {}, first);
  }

  // New to this account first; its own old item only if nobody else ever took it.
  #pick(a) {
    const w = this.d.handovers.filter((h) => h.status === 'waiting' && !h.failed.includes(a.id));
    return w.find((h) => !h.had.includes(a.id)) ?? w[0];
  }
  #give(h, a) {
    const text = `Take over ${h.item} from ${h.from}: fetch ${h.branch}, see what is done and finish it.`;
    h.cmd = this.send(a.host, a.id, 'takeover', { from: h.from, item: h.item, branch: h.branch, text });
    h.to = a.id; h.status = 'offered';
    this.say('handover', `${h.item} goes from ${this.label(h.from)} to ${a.label}.`);
    return h.cmd;
  }
  free(a) {
    return a.state === 'idle' && !a.stopWanted && !a.took && this.online(a) && this.d.hosts[a.host].can.includes('claude')
      && !this.pending(a, 'takeover', 'start', 'stop', 'prompt', 'nudge') && (this.d.mode === 'together' || (this.d.on && this.d.active === a.id));
  }
  // Never to an account that is still busy with an item of its own: that one would be left half done (22 Dec). And an owner who is
  // back from its limit soon keeps its own work: handing it over costs more than the wait.
  #assign() {
    const order = new Map((this.d.board?.groups ?? []).flatMap((g) => g.items).map((i, n) => [i.id, n])), at = (h) => order.get(h.item) ?? 1e6;
    const soon = (h) => { const o = this.d.accounts[h.from], t = Date.parse(o?.usage?.resetsAt ?? '') - this.now(); return o?.state === 'limit' && t > -5 * MIN && t < 45 * MIN; };
    for (let pass = 0; pass < 2; pass++) {
      for (const h of [...this.d.handovers].sort((x, y) => at(x) - at(y))) {
        if (h.status !== 'waiting' || soon(h)) continue;
        const a = this.list.filter((x) => this.free(x) && !h.failed.includes(x.id) && (pass || !h.had.includes(x.id)) && (!x.item || x.item === h.item || x.item === x.handed))[0];
        if (a) this.#give(h, a);
      }
    }
  }

  // ---------- every few seconds
  tick() {
    const d = this.d, now = this.now();
    for (const h of Object.values(d.hosts)) if (!h.quiet && now - h.seen >= OFFLINE) { h.quiet = true; this.say('pc', 'A PC went offline.'); }
    if (!d.switched && now >= this.singleFrom) { d.switched = true; if (d.mode !== 'one-at-a-time') this.setMode('one-at-a-time', 'The date came: one account at a time from now on.'); this.changed(); }
    this.settle();
    if (now - d.sweptAt >= QUIET) { d.sweptAt = now; this.#watch(now); this.file.touch(); }
    this.#fill(now);
    const n = d.edits.length;
    d.edits = d.edits.filter((e) => e.status === 'pending' || now - e.endedAt < (e.status === 'failed' ? 10 : 2) * MIN);
    if (n !== d.edits.length) this.changed();
    this.file.flush();
  }
  #watch(now) {
    for (const a of this.list) {
      if (!this.online(a) || a.stopWanted || a.took || this.pending(a, 'takeover', 'start', 'stop', 'prompt', 'nudge')) continue;
      if (this.d.mode === 'one-at-a-time' && (!this.d.on || this.d.active !== a.id)) continue;
      const quiet = a.state === 'idle' || (a.state === 'working' && now - Date.parse(a.lastActivity ?? 0) > QUIET);
      const spell = a.lastActivity ?? 'never';
      if (!quiet || a.nudged === spell) continue;
      a.nudged = spell;
      this.send(a.host, a.id, 'nudge', { text: NUDGE });
      this.say('watchdog', 'was quiet, so the Hub sent a reminder.', a.id);
    }
  }

  // ---------- the owner's buttons
  targets(which) {
    if (which === 'all') return this.list;
    if (!Array.isArray(which) || !which.length || which.length > 20) no('Pick an account.');
    return [...new Set(which)].map((id) => this.acct(id));
  }
  start(which) {
    const d = this.d, notes = [];
    let list = this.targets(which);
    if (!list.length) no('No accounts yet. They show up when a PC reports in.');
    if (d.mode === 'one-at-a-time') {
      const able = (a) => a && !['limit', 'signed-out'].includes(a.state);
      const pick = which === 'all' ? [d.accounts[d.active], ...list].find((a) => able(a) && this.online(a)) : list.find(able);
      if (!pick) no(which === 'all' ? 'No account can run right now.' : `${list[0].label} cannot run right now.`);
      const old = d.accounts[d.active];
      if (old && old !== pick && ['working', 'idle', 'error'].includes(old.state)) this.#halt(old);
      d.active = pick.id; list = [pick];
    }
    d.on = true;
    const go = [], resumes = new Set();
    for (const a of list) {
      if (a.state === 'signed-out') { notes.push(`${a.label} is signed out. Sign in on its PC.`); continue; }
      if (a.state === 'limit') {
        this.dropUnsent(a, 'stop');
        if (a.stopWanted) this.send(a.host, a.id, 'start');
        a.stopWanted = false;
        notes.push(`${a.label} is at its limit and starts again by itself after the reset.`);
        continue;
      }
      if (a.state === 'working' && !a.stopWanted) { notes.push(`${a.label} is already working.`); continue; }
      go.push(a);
      const h = a.handed && this.open(a.handed);
      if (h?.status === 'waiting' && h.from === a.id) { // nobody took it: it simply carries on with its own work
        d.handovers.splice(d.handovers.indexOf(h), 1);
        a.lastItem = a.handed; a.handed = null; resumes.add(a);
      }
      if (!this.online(a)) notes.push(`${a.label}'s PC is offline. It starts if the PC is back within an hour.`);
    }
    for (const a of list) a.benched = false;
    for (const a of go) {
      if (resumes.has(a)) {
        this.dropUnsent(a, 'stop');
        Object.assign(a, { stopWanted: false, handOver: false, reset: false });
        if (!this.pending(a, 'start')) this.send(a.host, a.id, 'start');
      } else this.#begin(a);
      this.say('you', 'was started by you.', a.id);
    }
    this.settle();
    return { notes };
  }
  #halt(a) {
    this.dropUnsent(a, 'start', 'prompt', 'nudge');
    a.stopWanted = true;
    if (!this.pending(a, 'stop')) this.send(a.host, a.id, 'stop');
  }
  stop(which) {
    const list = this.targets(which);
    if (which === 'all' || list.some((a) => a.id === this.d.active)) this.d.on = false;
    for (const a of list) {
      if (a.state === 'signed-out' || (a.state === 'stopped' && !this.pending(a, 'start', 'takeover', 'prompt'))) continue;
      this.#halt(a);
      this.say('you', 'was stopped by you.', a.id);
    }
    this.settle();
    return { notes: [] };
  }
  handOver(id) {
    const a = this.acct(id), item = this.itemOf(a);
    if (a.handed && (!item || a.handed === item)) { const h = this.lastHandover(a.handed, a.id); no(h?.to ? `${a.handed} already went to ${this.label(h.to)}.` : `${a.handed} is already up for grabs.`); }
    if (!item) no(`${a.label} has no task to hand over.`);
    if (!this.online(a)) no(`${a.label}'s PC is offline, so its latest work may not be saved. Try again when the PC is back.`);
    a.handOver = true;
    if (a.state === 'stopped') a.stopWanted = true;
    else if (a.state !== 'signed-out') this.#halt(a);
    this.say('you', `was told to hand over ${item}.`, a.id);
    this.settle();
    return { notes: [] };
  }
  // ---------- one account on several PCs
  /** The PCs an account is set up on, the one it runs on first. */
  homes(a) { const on = (h) => this.now() - (this.d.hosts[h]?.seen ?? 0) < OFFLINE; return [{ pc: a.host, state: a.state, on: on(a.host) }, ...Object.entries(a.homes ?? {}).map(([pc, h]) => ({ pc, state: h.state, on: on(pc) }))]; }
  move(id, to, by = 'you') {
    const a = this.acct(id), home = this.homes(a).find((h) => h.pc === to);
    if (a.host === to) no(`${a.label} runs there already.`); if (a.moving) no(`${a.label} is moving already.`);
    if (!home) no(`${a.label} is not set up on that PC yet.`); if (!home.on) no('That PC is off.');
    if (home.state === 'signed-out') no(`${a.label} is not signed in on that PC yet.`); if (this.d.hosts[to].rest) no('You are using that PC yourself right now.');
    const runs = ['working', 'idle', 'error', 'limit'].includes(a.state) && !a.stopWanted;
    a.moving = { to, at: this.now(), go: runs, item: this.itemOf(a) };
    if (this.online(a) && runs) this.#halt(a); // the PC it leaves saves and pushes its work
    this.say(by, by === 'you' ? 'was told to move to another PC.' : 'moves to another PC.', a.id); this.settle();
    return { notes: this.online(a) ? [] : [`Its old PC is off, so work that was not pushed stays there.`] };
  }
  /** What is switched on now, in words for the accounts: they work by it. */
  live(host) {
    const say = (h) => { const m = this.sizes?.(h); return `${m?.name ?? h}${h === host ? ' (the one you are on)' : ''}${m?.cores ? `: ${m.cores} cores` : ''}${m?.gb ? `, ${m.gb} GB` : ''}${this.d.hosts[h].can.includes('phone') ? ', phone emulator' : ''}`; };
    const all = Object.keys(this.d.hosts), on = all.filter((h) => this.now() - this.d.hosts[h].seen < OFFLINE && !this.d.hosts[h].rest), off = all.filter((h) => !on.includes(h));
    return `PCs on now: ${on.map(say).join('; ') || 'none'}.${off.length ? ` Off or in use by the owner: ${off.map((h) => this.sizes?.(h)?.name ?? h).join(', ')}.` : ''}`;
  }
  // A PC that is switched off without a word: its accounts carry on where else they are signed in, and come back when it is on again for 5 minutes.
  #follow() {
    const now = this.now();
    for (const a of this.list) {
      if (a.benched && a.state === 'working' && !a.moving && this.online(a) && !this.pending(a, 'stop')) { this.#halt(a); this.say('watchdog', 'woke up on a PC that was not chosen, so it was stopped again.', a.id); continue; }
      if (a.whenOn && this.online(a)) { a.whenOn = false; if (a.stopWanted || a.state === 'stopped') this.start([a.id]); continue; } // chosen while its PC was off
      if (a.moving || a.stopWanted) continue; const h = this.d.hosts[a.host];
      if (now - h.seen > 3 * MIN && ['working', 'idle', 'limit', 'error'].includes(a.state)) {
        const to = this.homes(a).slice(1).find((x) => x.on && x.state !== 'signed-out' && !this.d.hosts[x.pc].rest); if (!to) continue;
        const from = a.host; this.move(a.id, to.pc, 'pc'); a.away ??= from;
      } else if (a.away && a.away !== a.host && !this.d.hosts[a.away]?.rest && a.homes?.[a.away] && a.homes[a.away].state !== 'signed-out') {
        const b = this.d.hosts[a.away]; if (now - b.seen < OFFLINE && now - (b.back ?? 0) > 5 * MIN) { const to = a.away; a.away = null; this.move(a.id, to, 'pc'); }
      }
    }
  }
  // Every 5-hour limit is used up: an account that is behind is told to put more helpers to work, a few more each time (22 Dec).
  #fill(now) {
    if (this.d.mode !== 'together') return;
    for (const a of this.list) {
      const u = a.usage, left = Date.parse(u?.resetsAt ?? '') - now;
      if (!(left > 25 * MIN && left <= 300 * MIN) || typeof u.fiveHour !== 'number') continue;
      if (a.window !== u.resetsAt) { a.window = u.resetsAt; a.helpersAsked = 0; a.filledAt = now; continue; } // a new 5 hours: a look after half an hour
      if (a.state !== 'working' || !this.#hears(a) || (u.weekly ?? 0) >= 97 || now - (a.filledAt ?? 0) < 30 * MIN || this.pending(a, 'prompt')) continue;
      const gone = 100 * (1 - left / (300 * MIN)); if (u.fiveHour >= gone + 5) continue; // on its way to be empty before the reset
      const most = (this.sizes?.(a.host)?.cores ?? 4) >= 8 ? 10 : 5; a.filledAt = now; a.helpersAsked = Math.min(most, (a.helpersAsked || 2) + 2);
      this.prompt(a, `You are at ${u.fiveHour}% of this 5-hour limit and it resets in ${Math.round(left / MIN)} minutes: the rest would be lost. Keep ${a.helpersAsked} helpers busy from now on, each on its own piece in its own worktree (Sonnet for routine, Opus for design and hard logic), take more items from the top of the board, and do not wait for tests. ${this.live(a.host)}`);
      this.say('watchdog', `has room left in its 5 hours, so it was told to use ${a.helpersAsked} helpers.`, a.id);
    }
  }
  #moves() {
    for (const a of this.list) {
      const m = a.moving; if (!m) continue;
      if (this.online(a) && (this.pending(a, 'stop') || (m.go && ['working', 'idle', 'error'].includes(a.state)))) {
        if (this.now() - m.at > 10 * MIN) { a.moving = null; a.stopWanted = false; this.say('problem', 'could not move: its PC did not stop it within 10 minutes.', a.id); }
        continue;
      }
      const home = a.homes?.[m.to]; a.moving = null; a.stopWanted = false; if (!home) continue;
      a.homes[a.host] = { state: a.state, at: this.now() }; delete a.homes[m.to];
      Object.assign(a, { host: m.to, state: home.state, item: null, lastItem: m.item, took: null, shots: {} });
      this.say('pc', 'runs on another PC now.', a.id);
      if (m.go) this.prompt(a, `You carry on here from another PC; your work is on ${a.branch}. First: git fetch, git status (save anything of yours that is here), then bring your branch to origin/${a.branch}. ${m.item ? `Your item is ${m.item}: read its queue line, docs/tasks/${m.item}.json and your last commits, and finish it. ` : ''}A new file that was never committed stayed on the other PC: if one is missing, write it again. Then carry on with the board.`);
    }
  }
  /** Which PCs work and with how many accounts, in one go (4c7). The accounts with most of their week left come first; each runs once per PC. A PC left out rests until it is chosen again. */
  workOn({ pcs, count }) {
    const all = Object.keys(this.d.hosts).filter((h) => this.d.hosts[h].can.includes('claude')), login = (a) => /account \d+/i.exec(a.label)?.[0].toLowerCase() ?? a.id, on = (h) => this.now() - this.d.hosts[h].seen < OFFLINE;
    if (!Array.isArray(pcs) || !pcs.length || new Set(pcs).size !== pcs.length || pcs.some((h) => !all.includes(h))) no('Choose at least one PC.');
    const by = new Map(); for (const a of this.list) by.set(login(a), [...(by.get(login(a)) ?? []), a]); if (!Number.isInteger(count) || count < 1 || count > by.size) no(`Choose 1 to ${by.size} accounts.`);
    if (this.list.some((a) => a.moving)) no('An account is moving right now. Try again in a minute.');
    // where each account can run: a chat that lives on a chosen PC, else one that can move there
    const plan = new Map(); for (const [k, chats] of by) {
      const run = chats.filter((a) => pcs.includes(a.host) && a.state !== 'signed-out').map((a) => ({ a, to: a.host })), used = new Set(run.map((r) => r.to));
      for (const a of chats) if (!pcs.includes(a.host)) { const h = this.homes(a).slice(1).find((x) => x.on && x.state !== 'signed-out' && pcs.includes(x.pc) && !used.has(x.pc)); if (h) { used.add(h.pc); run.push({ a, to: h.pc }); } }
      plan.set(k, { run, week: Math.max(...chats.map((a) => a.usage?.weekly ?? 0)), awake: run.some((r) => on(r.to)) });
    }
    const chosen = [...plan].filter(([, p]) => p.run.length).sort(([, x], [, y]) => y.awake - x.awake || x.week - y.week).slice(0, count), runs = new Map(chosen.flatMap(([, p]) => p.run).map((r) => [r.a.id, r.to])), notes = [];
    if (!runs.size) no('No account is signed in on those PCs.');
    for (const h of all) this.d.hosts[h].rest = !pcs.includes(h);
    this.say('you', `chose where the accounts work: ${pcs.map((h) => this.sizes?.(h)?.name ?? h).join(', ')}, ${chosen.length} account${chosen.length === 1 ? '' : 's'}.`);
    for (const a of this.list) {
      const to = runs.get(a.id); a.away = null; a.whenOn = false; a.benched = !to;
      if (!to) { if (a.state !== 'signed-out' && !(a.state === 'stopped' && !this.pending(a, 'start', 'takeover', 'prompt'))) this.#halt(a); } else if (to !== a.host) { this.move(a.id, to, 'pc'); a.moving.go = true; } else if (!this.online(a)) a.whenOn = true; else if (a.stopWanted || a.state === 'stopped') this.start([a.id]);
    }
    for (const h of pcs) if (!on(h)) notes.push(`${this.sizes?.(h)?.name ?? h} is off: it starts by itself when it is on.`);
    if (chosen.length < count) notes.push(`Only ${chosen.length} of ${count} accounts are signed in there.`);
    this.settle(); return { notes };
  }
  /** The owner wants a PC for themself: its accounts move to another PC they are signed in on, or stop. Off again: they come back. */
  rest(host, on) {
    const h = this.d.hosts[host] ?? no('That PC is not known.'), notes = []; if (!!h.rest === on) return { notes };
    h.rest = on; this.say('you', on ? 'You use this PC yourself now: its accounts make room.' : 'The PC is free for the accounts again.');
    for (const a of this.list) {
      if (on && a.host === host && !a.moving) {
        const to = this.homes(a).slice(1).find((x) => x.on && x.state !== 'signed-out' && !this.d.hosts[x.pc].rest);
        if (to) { this.move(a.id, to.pc, 'pc'); a.away = host; } else if (['working', 'idle', 'error', 'limit'].includes(a.state) && !a.stopWanted) { this.#halt(a); a.away = host; notes.push(`${a.label} stops. Another account can take its task.`); }
      } else if (!on && a.away === host) {
        a.away = null; if (a.host === host) this.start([a.id]); else if (this.online({ host }) && !a.moving && a.homes?.[host]?.state !== 'signed-out') this.move(a.id, host, 'pc');
      }
    }
    this.settle(); return { notes };
  }
  // One account, from its chat. If it cannot listen now, the Hub keeps the message and sends it when it can.
  tell(id, raw, by = 'you', most = 4000) {
    const a = this.acct(id), text = para(raw, most);
    if (!text) no('Write something first.');
    if (this.d.queue.filter((q) => q.account === id).length >= 20) no('Twenty messages are waiting there already.');
    const ready = this.#hears(a), q = this.#queue(a, text, by, ready ? this.prompt(a, text) : null);
    if (by !== 'flow') this.say('you', `was told: ${line(text, 500)}`, id); this.settle(); // the Hub's own reminders are said in short where they are sent
    return { id: q.id, held: !ready };
  }
  #hears(a) { return this.online(a) && ['idle', 'working', 'error'].includes(a.state) && !a.stopWanted; }
  #queue(a, text, by, cmd) { const q = { id: randomUUID(), account: a.id, text, at: this.now(), by, cmd, state: cmd ? 'sending' : 'held' }; this.d.queue.push(q); this.changed(); return q; }
  // Taken back, as long as the PC does not have it.
  untell(id) {
    const q = this.d.queue.find((x) => x.id === id); if (!q) no('That message is already in the chat.');
    if (q.state === 'queued' || (q.cmd && q.state === 'sending' && !this.unsend(q.cmd))) no('The PC has it already.');
    this.d.queue = this.d.queue.filter((x) => x !== q); this.changed(); return { text: q.text };
  }
  // These are in the account's chat now, so they are not waiting any more.
  heard(id, items) {
    const flat = (t) => t.replace(/\s+/g, ' ').trim().slice(0, 300), n = this.d.queue.length;
    for (const x of items) if (x.who === 'you') { const t = flat(x.text), i = this.d.queue.findIndex((q) => q.account === id && ['sending', 'queued'].includes(q.state) && (!x.at || Date.parse(x.at) > q.at - 60_000) && (flat(q.text) === t || t.startsWith('(hidden'))); if (i >= 0) this.d.queue.splice(i, 1); }
    if (this.d.queue.length !== n) this.changed();
  }
  #waiting() {
    const d = this.d, now = this.now(), n = d.queue.length;
    for (const q of d.queue) { const a = d.accounts[q.account]; if (q.state === 'held' && a && this.#hears(a)) { q.cmd = this.prompt(a, q.text); q.state = 'sending'; this.changed(); } }
    for (const q of d.queue) if (q.state === 'sending' && !d.commands.some((p) => p.c.id === q.cmd)) Object.assign(q, { state: 'held', cmd: null }); // it never left: the PC was off
    d.queue = d.queue.filter((q) => { const a = d.accounts[q.account]; return a && !(q.state === 'queued' && ((a.state === 'idle' && now - q.got > 90_000) || now - q.got > 720 * MIN)) && now - q.at < 7 * 1440 * MIN; });
    if (d.queue.length !== n) this.changed();
  }
  ask(which, raw, by = 'you') {
    const text = para(raw, 4000), d = this.d, notes = [];
    if (!text) no('Write something first.');
    let list = this.targets(which);
    if (d.mode === 'one-at-a-time') {
      if (which === 'all') list = d.accounts[d.active] ? [d.accounts[d.active]] : no('Nobody is running. Press Start first.');
      else if (list.some((a) => a.id !== d.active)) no('One at a time is on. Press Start on that account to switch to it first.');
    }
    let sent = 0;
    for (const a of list) {
      const why = a.state === 'signed-out' ? 'is signed out.' : a.state === 'limit' ? 'is at its limit.' : !this.online(a) ? 'is on a PC that is offline.'
        : a.state === 'stopped' || a.stopWanted ? 'is stopped. Press Start first.' : null;
      if (why) { notes.push(`${a.label} ${why}`); continue; }
      this.#queue(a, text, by, this.prompt(a, text)); sent++;
      this.say('you', `was told: ${line(text, 500)}`, a.id);
    }
    if (!sent) no(notes.join(' ') || 'No accounts yet.');
    this.settle();
    return { notes };
  }
  setMode(mode, why) {
    const d = this.d;
    if (!['together', 'one-at-a-time'].includes(mode)) no('That is not a mode.');
    if (mode === d.mode) return { notes: [] };
    d.mode = mode;
    if (mode === 'one-at-a-time') {
      const order = ['working', 'idle', 'limit'], up = this.list.filter((a) => order.includes(a.state) && !a.stopWanted);
      up.sort((x, y) => order.indexOf(x.state) - order.indexOf(y.state) || (y.lastActivity ?? '').localeCompare(x.lastActivity ?? ''));
      d.active = up[0]?.id ?? null; d.on = up.length > 0;
    } else d.active = null;
    this.say('you', why ?? (mode === 'together' ? 'Accounts now work together.' : 'One account at a time from now on.'));
    this.settle();
    return { notes: [] };
  }
  // The PC that has the phone emulator takes phone pictures for everyone.
  phoneHost(a) {
    const can = (h) => this.d.hosts[h]?.can.includes('phone') && this.now() - this.d.hosts[h].seen < OFFLINE;
    return can(a.host) ? a.host : Object.keys(this.d.hosts).find(can) ?? null;
  }
  shooting(a, kind) { return this.d.commands.some(({ c }) => c.type === 'shot' && (c.forAccount ?? c.account) === a.id && (!kind || c.kind === kind)); }
  shot(id, kind, page, byAccount = false) {
    const a = this.acct(id);
    if (!['web', 'phone'].includes(kind)) no('Pick web or phone.');
    if (kind === 'phone' ? !PHONE_PAGES.includes(page || 'home') : !/^[\w/#?=&.-]{0,120}$/.test(typeof (page ?? '') === 'string' ? page ?? '' : '!')) no('That page name does not work.');
    if (!this.online(a)) no(`${a.label}'s PC is offline.`);
    if (this.shooting(a, kind)) { if (byAccount) return { notes: [] }; no('A screenshot is already on its way.'); }
    const host = kind === 'phone' ? this.phoneHost(a) : a.host;
    if (!host) no('No PC with the phone emulator is on right now.');
    if (host === a.host) this.send(host, a.id, 'shot', { kind, page: page || (kind === 'phone' ? 'home' : '') });
    else this.send(host, null, 'shot', { kind, page: page || 'home', forAccount: a.id });
    return { notes: [] };
  }
  // A PC may send a picture for its own account, or for another one while the Hub is asking it to.
  mayShoot(host, id, kind) {
    const a = this.d.accounts[id];
    if (!a || !['web', 'phone'].includes(kind)) return false;
    return a.host === host || (kind === 'phone' && this.d.commands.some(({ c, sent }) => sent && c.host === host && c.type === 'shot' && c.kind === kind && c.forAccount === id));
  }

  // ---------- the open list
  setBoard(host, b) {
    if (!this.d.hosts[host]?.can.includes('board')) no('This PC does not keep the list.');
    if (!Array.isArray(b?.groups)) no('Not a list.');
    const n = (x) => (Number.isInteger(x) && x >= 0 ? x : 0), old = this.d.board, was = new Map((old?.recent ?? []).map((x) => [x.id, x]));
    const names = new Map((old?.groups ?? []).flatMap((g) => g.items).map((i) => [i.id, i.name])), late = this.now() - (this.d.hosts[host].back ?? 0) < 30_000; // back from a gap: old news
    const recent = (Array.isArray(b.recent) ? b.recent : []).slice(0, 20).filter((i) => ITEM.test(i?.id ?? '')).map((i) => {
      const where = line(i.where, 200) || null, x = { id: i.id, name: names.get(i.id) || line(i.name, 300) || i.id, where, by: ID.test(i.by ?? '') ? i.by : null, dropped: /^dropped by the owner$/i.test(where ?? '') };
      return { ...x, name: was.get(i.id)?.name ?? x.name, at: was.get(i.id)?.at ?? (names.has(i.id) ? this.now() : null) };
    });
    const ticked = recent.filter((i) => names.has(i.id) && !was.has(i.id));
    this.d.board = {
      at: this.now(), open: n(b.open), done: n(b.done), goal: b.goal ? { open: n(b.goal.open), done: n(b.goal.done), far: n(b.goal.far), app: { open: n(b.goal.app?.open), done: n(b.goal.app?.done), far: n(b.goal.app?.far) } } : null, recent, late: late && ticked.length > 0,
      groups: b.groups.slice(0, 60).map((g) => ({
        name: line(g?.name, 120), ...(g?.done !== undefined && { done: n(g.done), far: n(g.far) }),
        items: (Array.isArray(g?.items) ? g.items : []).slice(0, 1000).filter((i) => ITEM.test(i?.id ?? ''))
          .map((i) => ({ id: i.id, name: line(i.name, 600), when: line(i.when, 60), started: i.started === true, ...(i.parts && { parts: { of: n(i.parts.of), web: n(i.parts.web), phone: n(i.parts.phone) } }), ...(i.far !== undefined && { far: Math.min(100, n(i.far)) }),
            ...(Array.isArray(i.list) && { list: i.list.slice(0, 40).filter(Array.isArray).map((p) => [line(p[0], 200), p[1] === 1, p[2] === 1]).filter((p) => p[0]) }) })),
      })),
    };
    for (const i of ticked.reverse()) this.say(i.dropped ? 'dropped' : 'done', i.dropped ? `Dropped: ${i.name}` : `${i.by ? 'finished' : 'Finished:'} ${i.name}`, i.dropped ? null : i.by && this.d.accounts[i.by] ? i.by : null, null, { item: i.id, name: i.name, where: i.where });
    this.settle();
    this.changed();
  }
  edit(b) {
    const d = this.d, op = b.op;
    if (!['add', 'edit', 'drop', 'done', 'reorder'].includes(op)) no('That change does not exist.');
    const e = { op };
    if (op !== 'add') { if (typeof b.id !== 'string' || !this.onBoard(b.id)) no('That item is no longer on the list.'); e.id = b.id; }
    if (op === 'add' || op === 'edit') {
      e.text = line(b.text, 501);
      if (!e.text) no('Write something first.');
      if (e.text.length > 500) no('Keep it under 500 characters.');
    }
    if (op === 'done') e.where = 'marked done on the Hub';
    if (op === 'reorder') {
      const g = d.board.groups.find((x) => x.items.some((i) => i.id === b.id));
      if (b.before !== null && (b.before === b.id || !g.items.some((i) => i.id === b.before))) no('Items can only move inside their own group.');
      e.before = b.before;
    }
    this.#toBoard(e);
    this.say('you', { add: `You added: ${e.text}`, edit: `You reworded ${e.id}.`, drop: `You dropped ${e.id}.`, done: `You marked ${e.id} done.`, reorder: `You moved ${e.id}.` }[op]);
    return { notes: [] };
  }
  boardHost() { return Object.entries(this.d.hosts).filter(([, h]) => h.can.includes('board')).sort((x, y) => y[1].seen - x[1].seen)[0]?.[0] ?? no('No PC keeps the list yet.'); }
  #toBoard(e) {
    if (this.d.edits.filter((x) => x.status === 'pending').length >= 100) no('Too many changes are waiting. Give it a minute.');
    // The item's id travels inside `edit`: at the top level `id` is the command's own.
    const cmd = this.send(this.boardHost(), null, 'board', { op: e.op, edit: e });
    this.d.edits.push({ cmd, ...e, status: 'pending', at: this.now(), endedAt: null, out: '' });
  }
  saveNote(edit) { return this.send(this.boardHost(), null, 'note', { edit }); }

  // ---------- what the page sees. No PC names. The live steps can name files and words from the work, so like screenshots they are for Tailscale only.
  view(tailnet = false) {
    const d = this.d;
    const lead = tailnet && Object.values(d.hosts).filter((h) => h.lead && this.now() - h.seen < OFFLINE).map((h) => h.lead).sort((a, b) => b.at.localeCompare(a.at))[0];
    return {
      ...(lead && { lead }), mode: d.mode, active: d.mode === 'one-at-a-time' ? d.active : null, open: d.board?.open ?? null, done: d.board?.done ?? null, goal: d.board?.goal ?? null,
      accounts: this.list.map((a) => ({
        id: a.id, label: a.label, state: a.state, offline: !this.online(a), task: a.task, item: a.item, branch: a.branch,
        lastActivity: a.lastActivity, lastText: a.lastText, usage: a.usage, ...(tailnet && { shots: a.shots, feed: a.feed ?? [], helpers: a.helpers ?? [], pc: a.host, homes: this.homes(a), moving: a.moving?.to ?? a.leave?.to ?? null, pinned: !!a.pinned, model: a.model ?? null, queue: d.queue.filter((q) => q.account === a.id).map(({ cmd, account, got, ...q }) => q), phone: !!this.phoneHost(a) }),
        waiting: [...new Set(d.commands.filter((p) => (p.c.account ?? p.c.forAccount) === a.id && p.c.type !== 'ask').map((p) => p.c.type))],
      })),
      grabs: d.handovers.filter((h) => h.status !== 'taken').map((h) => ({ item: h.item, name: d.board?.groups.flatMap((g) => g.items).find((i) => i.id === h.item)?.name ?? null, from: h.from, to: h.to, at: h.at })),
    };
  }
  boardView() { return this.d.board && { at: this.d.board.at, groups: this.d.board.groups, recent: this.d.board.recent ?? [], late: this.d.board.late ?? false, edits: this.d.edits }; }
}
