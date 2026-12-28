// Jarvis: sit reps and plain orders come from the Hub's own state. Anything else goes to one account's PC, which may only suggest orders.
import { Refused, line, para } from './squad.mjs';
import { JsonFile } from './store.mjs';
import { account, order } from './orders.mjs';
import { halves, short, who } from '../public/links.js';
import { ask as knows, match, whereWords } from './know.mjs';

const MIN = 60_000, HOUR = 60 * MIN, PER_HOUR = 30, WAIT = 2 * MIN, WATCHES = 20;
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const count = (n) => NUM[n] ?? String(n);
/** When a resting account is back: the new week when its week is used up, not its runner's next look (4t0). */
const backAt = (a) => (a.usage.weekly === 100 && a.usage.weekResetsAt) || a.usage.resetsAt;
const span = (ms) => { const m = Math.max(1, Math.round(ms / MIN)); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : m < 90 ? 'about an hour' : m < 1440 ? `about ${Math.round(m / 60)} hours` : `about ${Math.round(m / 1440)} day${m < 2160 ? '' : 's'}`; };
const cap = (s) => s.replace(/[a-z]/i, (c) => c.toUpperCase());
const join = (l, w = 'and') => (l.length > 1 ? `${l.slice(0, -1).join(', ')} ${w} ${l.at(-1)}` : l[0] ?? '');
const brief = (t) => short(t, 90).replace(/[.?!\s]+$/, ''); // names are read out loud: never a whole paragraph
const no = (m) => { throw new Refused(m); };

const called = (label) => who(label)[0]; // an email is no fun to listen to
export class Jarvis {
  constructor({ squad, dataDir, whisperUrl, kokoroUrl, voice, now = Date.now, log = () => {} }) {
    this.bad = new Map(); Object.assign(this, { squad, now, log, voice: typeof voice === 'string' && voice ? voice : 'am_liam' });
    for (const [k, u] of Object.entries({ whisperUrl, kokoroUrl })) {
      if (u && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname)) throw new Error(`${k} must be on this computer`);
      this[k] = u ? u.replace(/\/+$/, '') : null;
    }
    this.file = new JsonFile(dataDir, 'jarvis.json', () => ({ seq: 0, talk: [], asked: [], cmd: null, watches: [], topic: null }));
    this.d = this.file.data; this.listening = false; this.speaking = 0; this.heard = [];
    squad.onAnswer = (id, ok, out) => this.#answer(id, ok, out);
  }
  view() { return { talk: this.d.talk.map(({ tried, ...e }) => e), busy: !!this.d.cmd, listen: !!this.whisperUrl, speak: !!this.kokoroUrl, watches: this.d.watches.map(({ id, words, at }) => ({ id, words, at })) }; }
  #add(who, text, more = {}) {
    const e = { id: ++this.d.seq, at: new Date(this.now()).toISOString(), who, text, ...more };
    this.d.talk.push(e); while (this.d.talk.length > 60) this.d.talk.splice(Math.max(0, this.d.talk.findIndex((x) => x.news !== 'new')), 1);
    this.#changed(); return e;
  }
  #changed() { this.file.touch(); this.squad.onChange(); }
  clear() { if (this.d.cmd) no('Wait for the answer first.'); this.d.talk = []; this.#changed(); return {}; }

  // ---------- something was typed or said
  ask(raw) {
    const text = para(raw, 2000);
    if (!text) no('Say or write something first.');
    const list = this.squad.list, about = this.#about(), named = about && text.replace(/\b(tell|ask|message|stop|start|check on)( )(?:it|that one|them|him|her)\b/i, (_, a, b) => `${a}${b}${about}`); // "tell it to ..." means the account we just talked about
    const it = (w) => (/^it$/i.test(w) ? about : account(w, list)), k = knows(text, it), o = k ? null : order(named || text, list), can = k && this.#knows(k);
    if (!o && !can) this.#allowed();
    this.#add('you', text);
    if (can) { const { text: t, ...more } = can; return { id: this.#add('jarvis', t, more).id }; }
    if (o) { if (o.to && o.to !== 'all') this.#topic({ account: o.to }); return { id: this.#order(o).id }; }
    return this.#think(text);
  }
  #order(o) {
    const s = this.squad, name = (to) => (to === 'all' ? 'everyone' : called(s.label(to)));
    if (o.kind === 'sitrep') return this.#add('jarvis', this.sitrep(), { show: 'sitrep' });
    if (o.kind === 'doing') return this.#add('jarvis', this.doing(o.to), { about: o.to });
    if (o.kind === 'who') return this.#add('jarvis', `I do not know ${o.words}. ${s.list.length ? `There ${s.list.length === 1 ? 'is' : 'are'} ${s.list.map((a) => a.label).join(', ')}.` : 'No account has reported in yet.'}`);
    if (o.kind === 'which') return this.#add('jarvis', `Who? Say "${o.what} all", or "${o.what}" and the account's name.`);
    const which = o.to === 'all' ? 'all' : [o.to];
    try {
      const r = o.kind === 'start' ? s.start(which) : o.kind === 'stop' ? s.stop(which) : o.kind === 'handover' ? s.handOver(o.to) : o.to === 'all' ? s.ask('all', o.text, 'jarvis') : s.tell(o.to, o.text, 'jarvis');
      const done = { start: `Starting ${name(o.to)}.`, stop: `Stopping ${name(o.to)}.`, handover: `${name(o.to)} is handing over its work.`, tell: `Sent to ${name(o.to)}.` }[o.kind];
      if (r.held) { const a = s.acct(o.to); return this.#add('jarvis', `${called(a.label)} ${s.online(a) ? { limit: 'is at its limit', 'signed-out': 'is signed out' }[a.state] ?? 'is stopped' : 'is on a PC that is off'}, so I kept your message. It goes in as soon as it is back.`, { did: { kind: 'tell', to: o.to, text: line(o.text, 500) } }); }
      return this.#add('jarvis', [done[0].toUpperCase() + done.slice(1), ...(r.notes ?? [])].join(' '), { did: { kind: o.kind, to: o.to, ...(o.text && { text: line(o.text, 500) }) } });
    } catch (e) { if (!(e instanceof Refused)) throw e; return this.#add('jarvis', e.message); }
  }

  // ---------- things and people we talked about
  #topic(t) { this.d.topic = { ...t, at: this.now() }; this.file.touch(); }
  #about() { const t = this.d.topic; if (!t || this.now() - t.at > 2 * HOUR) return null; const id = t.account ?? (t.item && this.squad.list.find((a) => a.item === t.item)?.id); return id && this.squad.d.accounts[id] ? id : null; }
  // Everything that has a name: open, being done, finished in the last two weeks, and what waits for a pick.
  #things() {
    const b = this.squad.d.board, m = new Map();
    for (const x of this.finished?.() ?? []) m.set(x.item, { id: x.item, name: x.name, at: x.at, by: x.account, where: x.where, state: 'done' });
    for (const x of b?.recent ?? []) if (!m.has(x.id)) m.set(x.id, { id: x.id, name: x.name, at: x.at, by: x.by, where: x.where, state: x.dropped ? 'dropped' : 'done' });
    for (const g of b?.groups ?? []) for (const i of g.items) m.set(i.id, { id: i.id, name: i.name, state: 'open', started: i.started });
    for (const p of this.picks?.() ?? []) { const i = m.get(p.item); if (i) { i.more = p.title; if (p.state === 'waiting') i.pick = p; } else m.set(`pick ${p.id}`, { id: `pick ${p.id}`, name: p.title, state: p.state === 'waiting' ? 'open' : p.state === 'built' ? 'done' : 'open', at: p.built?.at ?? null, pick: p }); }
    return [...m.values()];
  }
  #thing(said) {
    const all = this.#things(); if (said) return match(said, all);
    const t = this.d.topic, x = t?.item && this.now() - t.at < 2 * HOUR && all.find((i) => i.id === t.item); return x ? [x] : [];
  }
  #status(x) {
    const s = this.squad, now = this.now(), a = s.list.find((y) => y.item === x.id), n = `"${brief(x.name)}"`, watched = this.d.watches.some((w) => w.item === x.id);
    if (x.state === 'dropped') return { text: `You dropped ${n}, so nobody is doing it.`, item: x.id };
    if (x.state === 'done') return { text: [`Yes, ${n} is finished.`, x.by && `${called(s.label(x.by))} did it${x.at ? ` ${span(now - x.at)} ago` : ''}.`, !x.by && x.at && `That was ${span(now - x.at)} ago.`, whereWords(x.where)].filter(Boolean).join(' '), item: x.id };
    const out = [`Not yet.`];
    if (x.pick?.state === 'waiting') out.push(`${cap(n)} waits for you: there is a choice to make on the Picks page.`);
    else if (a) { const step = (a.feed ?? []).findLast((f) => f.kind !== 'say'), back = backAt(a) && Date.parse(backAt(a)) - now; out.push(!s.online(a) ? `${called(a.label)} has ${n}, but its PC is off.` : a.state === 'working' ? `${called(a.label)} is working on ${n} now.${step ? ` Its last step: ${brief(step.text)}.` : ''}` : a.state === 'limit' ? `${called(a.label)} has ${n}, but it is resting at its limit${back > 0 ? ` and is back in ${span(back)}` : ''}.` : `${called(a.label)} has ${n}, but it is not working right now.`); }
    else out.push(x.started ? `${cap(n)} was started, but nobody is on it right now.` : `Nobody has started ${n} yet.`);
    if (watched) out.push('I will tell you when it is done.'); else out.push('Shall I tell you when it is done?');
    return { text: out.join(' '), item: x.id, ...(!watched && { offer: { item: x.id } }) };
  }
  // Answers from live data. Null: not something we know about, so a model may think about it.
  #knows(k) {
    if (k.kind === 'yes') { const last = this.d.talk.findLast((e) => e.who === 'jarvis'); return last?.offer && this.now() - Date.parse(last.at) < HOUR ? this.#watch(last.offer) : null; }
    if (k.kind === 'watches') { const l = this.d.watches; return { text: l.length ? `I will tell you when ${join(l.map((w) => w.words))}.` : 'I am not watching anything. Say "tell me when", and what.', watches: true }; }
    if (k.kind === 'unwatch') {
      const l = this.d.watches; if (!l.length) return k.what ? null : { text: 'I am not watching anything.' };
      const it = k.all ? l : k.what ? match(k.what, l.map((w) => ({ id: w.id, name: w.words }))).map((x) => l.find((w) => w.id === x.id)) : l.slice(-1); if (!it.length) return { text: `I was not watching that. I will tell you when ${join(l.map((w) => w.words))}.` };
      this.d.watches = l.filter((w) => !it.includes(w)); this.#changed(); return { text: `All right, I will not tell you when ${join(it.map((w) => w.words))}.` };
    }
    if (k.kind === 'watch' && (k.account || k.event)) { if (k.account) this.#topic({ account: k.account }); return this.#watch(k); }
    if (k.kind === 'isout') {
      const v = this.outs?.(this.now() - 14 * 24 * HOUR) ?? {}, n = k.event === 'beta' ? v.betas?.at(-1) : v.deploys?.length, w = this.d.watches.some((x) => x.event === k.event);
      return { text: `${k.event === 'beta' ? (n ? `The newest beta is ${n}.` : 'I have not seen a beta come out in the last two weeks.') : n ? `The web app was updated ${n === 1 ? 'once' : `${n} times`} in the last two weeks.` : 'I have not seen a web update in the last two weeks.'} ${w ? 'I will tell you when the next one is out.' : 'Shall I tell you when the next one is out?'}`, ...(!w && { offer: { event: k.event } }) };
    }
    const said = k.what, l = this.#thing(said); if (!l.length) return said ? null : { text: 'Which one do you mean? Say a word or two of its name.' };
    if (l.length > 1) return { text: `Which one? ${join(l.slice(0, 3).map((x) => `"${brief(x.name)}"`), 'or')}${l.length > 3 ? ', or another one' : ''}.`, which: l.slice(0, 3).map((x) => ({ id: x.id, name: brief(x.name) })), then: k.kind };
    this.#topic({ item: l[0].id, ...(l[0].by && { account: l[0].by }) });
    return k.kind === 'watch' && l[0].state === 'open' ? this.#watch({ item: l[0].id }) : this.#status(l[0]);
  }
  #watch({ item, account: id, event }) {
    const s = this.squad, l = this.d.watches; let words, now = null;
    if (item) { const x = this.#things().find((i) => i.id === item); if (!x || x.state !== 'open') return x ? this.#status(x) : { text: 'That is not on the list any more.' }; words = `"${brief(x.name)}" is done`; }
    else if (id) { const a = s.acct(id); words = `${called(a.label)} ${{ free: 'is free', limit: 'hits its limit', back: 'is back', stops: 'stops' }[event]}`; if (this.#is(a, event)) now = `${called(a.label)} ${{ free: 'is free now', limit: 'is at its limit now', back: 'is on already', stops: 'is stopped now' }[event]}.`; }
    else words = event === 'beta' ? 'the next beta is out' : 'the web app is updated';
    if (now) return { text: now, about: id };
    if (l.some((w) => w.words === words)) return { text: `I am on it already: I will tell you when ${words}.` };
    if (l.length >= WATCHES) return { text: `I am watching ${WATCHES} things already. Say "stop watching" and which one.` };
    for (const e of this.d.talk) if (e.offer && e.offer.item === item && e.offer.event === event) delete e.offer; // the button has done its job
    l.push({ id: ++this.d.seq, item, account: id, event, words, at: this.now() }); this.#changed(); return { text: `All right. I will tell you when ${words}.`, ...(item && { item }) };
  }
  #is(a, e) { const on = this.squad.online(a); return e === 'free' ? on && a.state === 'idle' : e === 'limit' ? on && a.state === 'limit' : e === 'back' ? on && ['idle', 'working'].includes(a.state) : ['stopped', 'signed-out', 'error'].includes(a.state); }
  unwatch({ id }) { const l = this.d.watches, n = l.length; this.d.watches = l.filter((w) => w.id !== id); if (this.d.watches.length === n) no('I was not watching that.'); this.#changed(); return {}; }
  // The buttons under an answer do the same as saying it.
  tap({ id, item }) {
    const e = this.d.talk.find((x) => x.id === id), o = e?.offer ?? (typeof item === 'string' && e?.which?.some((w) => w.id === item) ? { item } : null); if (!o) no('That is gone. Ask again.');
    this.#topic({ item: o.item }); const x = this.#things().find((i) => i.id === o.item), r = e.offer || e.then === 'watch' ? this.#watch(o) : x ? this.#status(x) : { text: 'That is not on the list any more.' }, { text, ...more } = r;
    delete e.offer; delete e.which; return { id: this.#add('jarvis', text, more).id };
  }
  // What came true: said once, and kept as news until the owner has heard it.
  #look() {
    const s = this.squad, out = [], b = s.d.board, things = new Map(this.d.watches.length ? this.#things().map((x) => [x.id, x]) : []);
    this.d.watches = this.d.watches.filter((w) => {
      const a = w.account && s.d.accounts[w.account]; let text = null, more = {};
      if (w.item) {
        const x = things.get(w.item); if (!b || x?.state === 'open') return true;
        text = !x ? `${cap(w.words.replace(/ is done$/, ''))} is not on the list any more.` : x.state === 'dropped' ? `"${brief(x.name)}" was dropped.` : [`${x.by ? `${called(s.label(x.by))} finished` : 'Finished:'} "${brief(x.name)}".`, whereWords(x.where)].filter(Boolean).join(' '); more = { item: w.item, ...(x?.by && { about: x.by }) };
      } else if (w.account) { if (!a) return false; if (!this.#is(a, w.event)) return true; const back = backAt(a) && Date.parse(backAt(a)) - this.now(); text = { free: `${called(a.label)} is free now.`, limit: `${called(a.label)} is at its limit${back > 0 ? `. It is back in ${span(back)}` : ''}.`, back: `${called(a.label)} is back.`, stops: `${called(a.label)} has stopped.` }[w.event]; more = { about: w.account }; }
      else { const v = this.outs?.(w.at) ?? {}, l = w.event === 'beta' ? v.betas : v.deploys; if (!l?.length) return true; text = w.event === 'beta' ? `Beta ${l.at(-1)} is out.` : `The web app is updated${/\d{1,2}:\d\d/.exec(l.at(-1)) ? `, at ${/\d{1,2}:\d\d/.exec(l.at(-1))[0]}` : ''}. Reload it to see what is new.`; }
      out.push([text, more]); return false;
    });
    for (const [text, more] of out) { this.#add('jarvis', text, { ...more, news: 'new' }); if (more.item) this.#topic({ item: more.item, account: more.about }); }
  }
  gotIt({ id }) { for (const e of this.d.talk) if (e.news === 'new' && (e.id === id || id === undefined)) e.news = 'heard'; this.#changed(); return {}; }

  // What one account is doing, from what the Hub already knows: no model, and the account is not disturbed.
  doing(id) {
    const s = this.squad, a = s.acct(id), now = this.now(), on = s.online(a), names = new Map((s.d.board?.groups ?? []).flatMap((g) => g.items).map((i) => [i.id, i.name])), end = (t) => short(t).replace(/[.\s]+$/, ''), job = names.get(a.item) ?? a.task, out = [];
    const back = backAt(a) && Date.parse(backAt(a)) - now;
    out.push(!on ? `${called(a.label)}'s PC is offline.` : a.state === 'working' ? (job ? `${called(a.label)} is working on "${end(job)}".` : `${called(a.label)} is working.`) : a.state === 'limit' ? `${called(a.label)} is resting at its limit${back > 0 ? ` and is back in ${span(back)}` : ''}.` : { idle: `${called(a.label)} is free.`, stopped: `${called(a.label)} is stopped.`, 'signed-out': `${called(a.label)} is signed out.`, error: `${called(a.label)} has a problem.` }[a.state]);
    if (job && a.state !== 'working') out.push(`Its item is "${end(job)}".`);
    const busy = (a.helpers ?? []).filter((h) => !h.done), step = (a.feed ?? []).findLast((f) => f.kind !== 'say'); if (on && busy.length) out.push(`${count(busy.length)} helper${busy.length === 1 ? ' is' : 's are'} busy: ${busy.slice(0, 3).map((h) => end(h.name)).join(', ')}.`);
    if (on && a.state === 'working' && step) out.push(`Its last step${step.at ? `, ${span(now - Date.parse(step.at))} ago` : ''}: ${end(step.text)}.`);
    const last = this.newest?.(id) ?? a.lastText; if (last) out.push(`It last said: "${end(last)}".`);
    const mine = s.d.queue.filter((q) => q.account === id && q.state !== 'failed').length; if (mine) out.push(`${count(mine)} message${mine === 1 ? ' of yours is' : 's of yours are'} waiting for it.`);
    return out.join(' ');
  }
  // Whole sentences, made to be listened to: finished, being done and by whom, waiting for you, problems, how much is left.
  sitrep() {
    const s = this.squad, d = s.d, all = s.list, now = this.now(), out = [];
    if (!all.length) return 'No account has reported in yet. They show up when their PC is on.';
    const on = all.filter((a) => s.online(a)), at = (x) => on.filter((a) => a.state === x), names = new Map((d.board?.groups ?? []).flatMap((g) => g.items).map((i) => [i.id, i.name])), L = (l) => join(l.map((a) => called(a.label))), are = (l) => (l.length === 1 ? 'is' : 'are');
    const away = this.away?.() ?? ''; if (away) out.push(away);
    else { const last = d.board?.recent?.find((r) => !r.dropped && r.at && now - r.at < 12 * HOUR); if (last) out.push(`The last thing finished was "${brief(last.name)}"${last.by ? `, by ${called(s.label(last.by))}` : ''}.`); }
    const work = at('working'); if (!on.length) out.push(all.length === 1 ? 'The PC is offline.' : 'Every PC is offline.');
    else if (work.length) out.push(`Right now ${join(work.map((a) => { const w = names.get(a.item) ?? a.task; return `${called(a.label)} is working${w ? ` on "${brief(w)}"` : ''}`; }))}.`); else out.push('Nobody is working right now.');
    for (const a of at('limit')) { const ms = backAt(a) ? Date.parse(backAt(a)) - now : null; out.push(`${called(a.label)} is resting at its limit${ms === null ? '' : ms > 0 ? ` and is back in ${span(ms)}` : ' and is back any minute'}.`); }
    const rest = [[at('idle'), 'free'], [at('stopped'), 'stopped'], [at('signed-out'), 'signed out'], [on.length ? all.filter((a) => !s.online(a)) : [], 'offline']].filter(([l]) => l.length).map(([l, w]) => `${L(l)} ${are(l)} ${w}`); if (rest.length) out.push(`${join(rest)}.`);
    const picks = (this.picks?.() ?? []).filter((p) => p.state === 'waiting'); if (picks.length) out.push(`${picks.length === 1 ? 'One choice is' : `${count(picks.length)} choices are`} waiting for you: ${join(picks.slice(0, 3).map((p) => brief(p.title)))}${picks.length > 3 ? ', and more' : ''}.`);
    for (const a of at('error')) out.push(`${called(a.label)} has a problem.`); for (const m of this.busy?.() ?? []) out.push(m);
    const g = d.board?.goal; if (g && g.open + g.done) out.push(`Of the new list, since 21 December, ${Math.floor((g.done * 100 + (g.far ?? 0)) / (g.open + g.done))} percent is done, half done ones counted for half: ${g.done} of ${g.open + g.done} are finished.`);
    else if (d.board) out.push(`In all, ${d.board.done} of your asks ${d.board.done === 1 ? 'is' : 'are'} finished so far, and ${d.board.open} ${d.board.open === 1 ? 'is' : 'are'} still open.`);
    return out.join(' ');
  }

  // ---------- questions for a model, on an account's PC
  #allowed() {
    const now = this.now();
    if (this.d.cmd) no('Still thinking about the last one.');
    this.d.asked = this.d.asked.filter((t) => now - t < HOUR);
    if (this.d.asked.length >= PER_HOUR) no(`That is ${PER_HOUR} questions this hour. Sit reps and plain orders still work.`);
  }
  #who(tried = []) {
    const s = this.squad, rank = { stopped: 0, idle: 0, working: 1 };
    return s.list.filter((a) => s.online(a) && a.state in rank && !tried.includes(a.id) && s.d.hosts[a.host].can.includes('claude')).sort((a, b) => rank[a.state] - rank[b.state])[0] ?? null;
  }
  #nobody() {
    const next = this.squad.list.filter((a) => a.state === 'limit' && Date.parse(backAt(a)) > this.now()).sort((x, y) => backAt(x).localeCompare(backAt(y)))[0];
    return `No account can answer right now.${next ? ` ${next.label} is back in ${span(Date.parse(backAt(next)) - this.now())}.` : ''} Sit reps and plain orders still work.`;
  }
  #think(text) {
    const a = this.#who();
    if (!a) return { id: this.#add('jarvis', this.#nobody()).id };
    this.d.asked.push(this.now());
    const e = this.#add('jarvis', '', { thinking: true, tried: [] });
    this.#send(e, text, a);
    return { id: e.id };
  }
  #send(e, text, a) {
    const talk = this.d.talk.filter((x) => x.id < e.id && x.text), history = talk.slice(0, -1).slice(-12).map((x) => ({ who: x.who, text: x.text.slice(0, 300) }));
    e.tried.push(a.id);
    this.d.cmd = { id: this.squad.send(a.host, a.id, 'ask', { text, context: this.context(), history }), entry: e.id, text, at: this.now() };
    this.#changed();
  }
  // Short, and only what the page itself shows: accounts and the list. The PC passes it on as data, never as instructions.
  context() {
    const s = this.squad, d = s.d, groups = d.board?.groups ?? [], now2 = this.now();
    return {
      now: new Date(this.now()).toISOString(), mode: d.mode,
      accounts: s.list.map((a) => ({ id: a.id, name: a.label, state: s.online(a) ? a.state : 'PC offline', item: a.item, task: a.task?.slice(0, 160) ?? null, last: a.lastText?.slice(0, 200) ?? null, fiveHour: a.usage.fiveHour, weekly: a.usage.weekly, resetsAt: a.usage.resetsAt })),
      list: { open: d.board?.open ?? null, done: d.board?.done ?? null, newListSince21Dec: d.board?.goal ?? null, started: groups.flatMap((g) => g.items).filter((i) => i.started).slice(0, 12).map((i) => ({ id: i.id, name: i.name.slice(0, 120) })), next: groups.flatMap((g) => g.items).filter((i) => !i.started).slice(0, 15).map((i) => ({ id: i.id, name: i.name.slice(0, 120) })), finished: (d.board?.recent ?? []).slice(0, 6).map((r) => ({ name: r.name.slice(0, 120), by: r.by, dropped: r.dropped })) },
      talkingAbout: this.d.topic && now2 - this.d.topic.at < 2 * HOUR ? { item: this.d.topic.item ?? null, name: this.#things().find((x) => x.id === this.d.topic.item)?.name.slice(0, 160) ?? null, account: this.d.topic.account ?? null } : null, watching: this.d.watches.map((w) => w.words.slice(0, 120)),
      waiting: d.handovers.filter((h) => h.status !== 'taken').slice(0, 5).map((h) => ({ item: h.item, from: h.from, to: h.to })),
    };
  }
  #answer(id, ok, out) {
    const c = this.d.cmd; if (!c || c.id !== id) return;
    const e = this.d.talk.find((x) => x.id === c.entry); this.d.cmd = null;
    if (!e) return this.#changed();
    let v = null; if (ok) try { v = JSON.parse(out); } catch { /* cut short or not an answer */ }
    const say = para(v?.say, 1500);
    if (!say) {
      const a = e.tried.length < 2 && this.now() - c.at < WAIT ? this.#who(e.tried) : null;
      if (a) return this.#send(e, c.text, a);
      Object.assign(e, { thinking: undefined, text: this.#who() ? 'That did not work. Try again in a moment.' : this.#nobody() });
      return this.#changed();
    }
    const known = (o) => typeof o?.to === 'string' && (o.to === 'all' || this.squad.d.accounts[o.to]) && para(o.text, 500);
    const orders = (Array.isArray(v.orders) ? v.orders : []).filter(known).slice(0, 3).map((o) => ({ to: o.to, text: para(o.text, 500), sent: false }));
    Object.assign(e, { thinking: undefined, text: say, ...(orders.length && { orders }) });
    this.#changed();
  }
  // The Send button: sends the order that is stored here, so what was shown is what goes out.
  sendOrder(id, n) {
    const o = this.d.talk.find((x) => x.id === id)?.orders?.[Number.isInteger(n) ? n : -1];
    if (!o) no('That order is gone.');
    if (o.sent) no('Already sent.');
    const r = o.to === 'all' ? this.squad.ask('all', o.text, 'jarvis') : this.squad.tell(o.to, o.text, 'jarvis');
    o.sent = true; this.#changed(); return r;
  }
  tick() {
    this.#look();
    const c = this.d.cmd;
    if (c && this.now() - c.at >= WAIT) { // too late to be useful: take it back if it has not left yet
      this.squad.d.commands = this.squad.d.commands.filter((p) => p.c.id !== c.id || p.sent);
      const e = this.d.talk.find((x) => x.id === c.entry); this.d.cmd = null;
      if (e) Object.assign(e, { thinking: undefined, text: 'No answer came. The PC may be busy. Try again in a moment.' });
      this.#changed();
    }
    this.file.flush();
  }

  // ---------- ears and voice, both on this computer. Recordings are passed on and forgotten.
  async hear(audio, type) {
    if (!this.whisperUrl) no('Listening is not set up here. Type it instead.');
    if (this.listening) no('Still listening to the last one.');
    this.heard = this.heard.filter((t) => this.now() - t < HOUR);
    if (this.heard.length >= 120) no('That is a lot of talking for one hour. Type it instead.');
    this.heard.push(this.now()); this.listening = true;
    try {
      const f = new FormData(); f.append('audio_file', new Blob([audio], { type }), `say.${type.split('/')[1].replace('mpeg', 'mp3')}`);
      const r = await fetch(`${this.whisperUrl}/asr?task=transcribe&language=en&output=json&encode=true`, { method: 'POST', body: f, redirect: 'error', signal: AbortSignal.timeout(100_000) });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const text = para((await r.json()).text, 2000); this.bad.delete('listening'); return { text };
    } catch (e) { this.#trouble('listening', e); no('I could not hear that: the listening service did not answer. Try again, or type it.'); } finally { this.listening = false; }
  }
  // Logged once with the real reason, and again only when the reason changes or it broke anew.
  #trouble(what, e) {
    const c = e.cause, why = [e.name === 'TypeError' ? '' : e.name, e.message, c?.code ?? c?.message].filter(Boolean).join(', ').replace(/https?:\/\/\S+/g, 'its address').slice(0, 200);
    if (this.bad.get(what) === why) return; this.bad.set(what, why); this.log(`${what} does not work: ${why}`);
  }
  // part 0 is the first sentence, part 1 the rest: he can start on the first while the rest is made. Without a part it is all of it.
  async say(id, part) {
    const e = this.d.talk.find((x) => x.id === id && x.who === 'jarvis' && x.text);
    if (!e) no('There is nothing to say.');
    const text = part === undefined ? e.text : halves(e.text)[part]; if (!text) no('There is nothing to say.');
    if (!this.kokoroUrl) no('The voice is not set up here.');
    if (this.speaking >= 2) no('Still speaking.');
    this.speaking++;
    try {
      const r = await fetch(`${this.kokoroUrl}/tts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice: this.voice, speed: 1 }), redirect: 'error', signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (!b.length || b.length > 8 << 20) throw new Error('odd size');
      this.bad.delete('the voice'); return b;
    } catch (x) { this.#trouble('the voice', x); no('The voice did not answer, so here it is in writing.'); } finally { this.speaking--; }
  }
}
