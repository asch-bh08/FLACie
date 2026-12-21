// The squad: accounts, commands, handovers, watchdog and the room. No model calls, no network: everything here is
// plain synchronous code, so one sync is finished before the next starts and an item can never go to two accounts.
import { randomUUID } from 'node:crypto';
import { JsonFile, dict } from './store.mjs';

const MIN = 60_000;
export const OFFLINE = 60_000, QUIET = 30 * MIN;
const STATES = ['signed-out', 'stopped', 'idle', 'working', 'limit', 'error'];
export const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
const ITEM = /^[0-9A-Za-z][0-9A-Za-z_-]{0,11}$/;
const STEPS = ['say', 'read', 'edit', 'run', 'web', 'done'];
export const NUDGE = 'Carry on with the board. If you are working, reply in 5 words at most.';

export class Refused extends Error {}
const no = (m) => { throw new Refused(m); };

// Outside text: one line, no control or direction characters.
export const line = (s, n = 300) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]+/g, ' ').trim().slice(0, n) : '');
const para = (s, n) => (typeof s === 'string' ? s.replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n) : '');
const time = (s) => { const t = typeof s === 'string' ? Date.parse(s) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const pct = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null);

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
    this.onChange = () => {};
  }

  // ---------- small helpers
  get list() { return Object.values(this.d.accounts).sort((a, b) => a.order - b.order); }
  acct(id) { return (typeof id === 'string' && this.d.accounts[id]) || no('That account is not known.'); }
  online(a) { return this.now() - (this.d.hosts[a.host]?.seen ?? 0) < OFFLINE; }
  label(id) { return this.d.accounts[id]?.label ?? id; }
  say(kind, text, account = null, at = null) {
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
  pending(a, ...types) { return this.d.commands.some(({ c }) => c.account === a.id && types.includes(c.type)); }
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
    h.seen = now;
    h.can = (Array.isArray(body.can) ? body.can : ['claude']).filter((x) => ['claude', 'phone', 'board'].includes(x));
    for (const r of (Array.isArray(body.results) ? body.results : []).slice(0, 200)) this.#result(host, r);
    const rejected = [];
    for (const s of (Array.isArray(body.accounts) ? body.accounts : []).slice(0, 20)) if (!this.#status(host, s)) rejected.push(line(String(s?.id), 40));
    for (const e of (Array.isArray(body.events) ? body.events : []).slice(0, 100)) {
      const at = time(e?.at), text = line(e?.text, 500);
      if (!text || d.accounts[e.account]?.host !== host) continue;
      if (!d.room.some((x) => x.kind === 'event' && x.account === e.account && x.at === at && x.text === text)) this.say('event', text, e.account, at);
    }
    this.settle();
    const waiting = new Set(d.commands.map((p) => p.c.id));
    const out = d.commands.filter((p) => p.c.host === host && !(p.after && waiting.has(p.after)));
    for (const p of out) p.sent = true;
    this.file.touch();
    return { commands: out.map(({ c: { host: _, ...c } }) => c), mode: d.mode, ...(rejected.length && { rejected }) };
  }

  #status(host, s) {
    if (!s || !ID.test(s.id ?? '') || !STATES.includes(s.state)) return false;
    const d = this.d, now = this.now();
    let a = d.accounts[s.id];
    if (a && a.host !== host) return false; // an account belongs to the first PC that reported it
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
    a.usage = { fiveHour: pct(s.usage?.fiveHour), weekly: pct(s.usage?.weekly), resetsAt: time(s.usage?.resetsAt) };

    a.feed = (Array.isArray(s.feed) ? s.feed : []).slice(-12).filter((f) => STEPS.includes(f?.kind)).map((f) => ({ at: time(f.at), kind: f.kind, text: line(f.text, 200) })).filter((f) => f.text);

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
    let out = line(typeof r.out === 'string' ? r.out : '', 500);
    try { const j = JSON.parse(out); out = line(j.error ?? '', 300); } catch { /* plain words already */ }
    d.commands.splice(i, 1);
    this.changed();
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
    if (!ok) this.say('problem', `${{ start: 'Start', stop: 'Stop', prompt: 'A message', nudge: 'A reminder', shot: 'A screenshot' }[c.type] ?? 'Something'} did not go through. ${out}`.trim(), c.account);
  }

  // ---------- the rules. Safe to run at any time, any number of times.
  settle() {
    const d = this.d, now = this.now();
    for (const p of d.commands.filter((x) => !x.sent && !x.after && now - x.at > 60 * MIN)) { // the PC was off all along: too old to surprise anyone with
      d.commands.splice(d.commands.indexOf(p), 1);
      const e = d.edits.find((x) => x.cmd === p.c.id);
      if (e) Object.assign(e, { status: 'failed', out: 'The PC was offline.', endedAt: now });
      const h = d.handovers.find((x) => x.cmd === p.c.id);
      if (h) { Object.assign(h, { status: 'waiting', to: null, cmd: null }); d.commands = d.commands.filter((x) => x.after !== p.c.id); }
      if (p.c.type === 'stop' && d.accounts[p.c.account]) d.accounts[p.c.account].stopWanted = false;
      this.say('problem', `${p.c.type === 'board' ? 'A change to the list' : `"${p.c.type}"`} was dropped: the PC was offline for an hour.`, p.c.account);
    }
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
  #assign() {
    for (let pass = 0; pass < 2; pass++) {
      for (const h of this.d.handovers) {
        if (h.status !== 'waiting') continue;
        const a = this.list.filter((x) => this.free(x) && !h.failed.includes(x.id) && (pass || !h.had.includes(x.id))).sort((x, y) => !!x.item - !!y.item)[0];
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
  ask(which, raw) {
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
      this.prompt(a, text); sent++;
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
  shot(id, kind, page) {
    const a = this.acct(id);
    if (!['web', 'phone'].includes(kind)) no('Pick web or phone.');
    if (!/^[\w/#?=&.-]{0,120}$/.test(typeof (page ?? '') === 'string' ? page ?? '' : '!')) no('That page name does not work.');
    if (!this.online(a)) no(`${a.label}'s PC is offline.`);
    if (kind === 'phone' && !this.d.hosts[a.host].can.includes('phone')) no(`${a.label}'s PC cannot take phone screenshots.`);
    if (this.pending(a, 'shot')) no('A screenshot is already on its way.');
    this.send(a.host, a.id, 'shot', { kind, page: page ?? '' });
    return { notes: [] };
  }

  // ---------- the open list
  setBoard(host, b) {
    if (!this.d.hosts[host]?.can.includes('board')) no('This PC does not keep the list.');
    if (!Array.isArray(b?.groups)) no('Not a list.');
    const n = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
    this.d.board = {
      at: this.now(), open: n(b.open), done: n(b.done),
      groups: b.groups.slice(0, 60).map((g) => ({
        name: line(g?.name, 120),
        items: (Array.isArray(g?.items) ? g.items : []).slice(0, 1000).filter((i) => ITEM.test(i?.id ?? ''))
          .map((i) => ({ id: i.id, name: line(i.name, 600), when: line(i.when, 60), started: i.started === true })),
      })),
    };
    this.settle();
    this.changed();
  }
  edit(b) {
    const d = this.d, op = b.op;
    if (!['add', 'edit', 'drop', 'reorder'].includes(op)) no('That change does not exist.');
    const e = { op };
    if (op !== 'add') { if (typeof b.id !== 'string' || !this.onBoard(b.id)) no('That item is no longer on the list.'); e.id = b.id; }
    if (op === 'add' || op === 'edit') {
      e.text = line(b.text, 501);
      if (!e.text) no('Write something first.');
      if (e.text.length > 500) no('Keep it under 500 characters.');
    }
    if (op === 'reorder') {
      const g = d.board.groups.find((x) => x.items.some((i) => i.id === b.id));
      if (b.before !== null && (b.before === b.id || !g.items.some((i) => i.id === b.before))) no('Items can only move inside their own group.');
      e.before = b.before;
    }
    const hosts = Object.entries(d.hosts).filter(([, h]) => h.can.includes('board')).sort((x, y) => y[1].seen - x[1].seen);
    if (!hosts.length) no('No PC keeps the list yet.');
    if (d.edits.filter((x) => x.status === 'pending').length >= 100) no('Too many changes are waiting. Give it a minute.');
    // The item's id travels inside `edit`: at the top level `id` is the command's own.
    const cmd = this.send(hosts[0][0], null, 'board', { op, edit: e });
    d.edits.push({ cmd, ...e, status: 'pending', at: this.now(), endedAt: null, out: '' });
    this.say('you', { add: `You added: ${e.text}`, edit: `You reworded ${e.id}.`, drop: `You marked ${e.id} done.`, reorder: `You moved ${e.id}.` }[op]);
    return { notes: [] };
  }

  // ---------- what the page sees. No PC names. The live steps can name files and words from the work, so like screenshots they are for Tailscale only.
  view(tailnet = false) {
    const d = this.d;
    return {
      mode: d.mode, active: d.mode === 'one-at-a-time' ? d.active : null, open: d.board?.open ?? null, done: d.board?.done ?? null,
      accounts: this.list.map((a) => ({
        id: a.id, label: a.label, state: a.state, offline: !this.online(a), task: a.task, item: a.item, branch: a.branch,
        lastActivity: a.lastActivity, lastText: a.lastText, usage: a.usage, ...(tailnet && { shots: a.shots, feed: a.feed ?? [] }),
        waiting: [...new Set(d.commands.filter((p) => p.c.account === a.id).map((p) => p.c.type))],
      })),
      grabs: d.handovers.filter((h) => h.status !== 'taken').map((h) => ({ item: h.item, name: d.board?.groups.flatMap((g) => g.items).find((i) => i.id === h.item)?.name ?? null, from: h.from, to: h.to, at: h.at })),
    };
  }
  boardView() { return this.d.board && { at: this.d.board.at, groups: this.d.board.groups, edits: this.d.edits }; }
}
