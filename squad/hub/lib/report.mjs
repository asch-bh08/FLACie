// "While you were away": what was finished, with before and after pictures, since the owner last pressed Seen. Built from what the Hub saw itself; no model.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { JsonFile, writeAtomic } from './store.mjs';
import { Refused, line } from './squad.mjs';
import { short, who } from '../public/links.js';

const DAY = 86400_000, KEEP = 14 * DAY, MOST = 300, BYTES = 150 << 20;
const NOTED = ['done', 'dropped', 'problem', 'handover', 'watchdog', 'state', 'event'];
const RELEASE = /\bb\d{2,4}(?:\.\d{1,4})?\b/gi;

/** What change.mjs wrote into the picture (4h0): when it was taken and of which version, and its size. {} when there is nothing. */
export function stampOf(img, now = Date.now()) {
  const out = {};
  for (let i = 2; i + 9 < img.length && img[0] === 0xff && img[1] === 0xd8 && img[i] === 0xff;) {
    const kind = img[i + 1], n = img.readUInt16BE(i + 2); if (n < 2 || kind === 0xda) break;
    if (kind >= 0xc0 && kind <= 0xc3) { const h = img.readUInt16BE(i + 5), w = img.readUInt16BE(i + 7); out.wide = w >= 1000 ? 'pc' : h > w ? 'phone' : null; }
    if (kind === 0xfe && img.toString('latin1', i + 4, i + 11) === 'flacie:') try { const s = JSON.parse(img.toString('utf8', i + 11, i + 2 + n)); if (Number.isInteger(s.at) && s.at > now - 90 * DAY && s.at <= now + 60_000) out.taken = Math.min(s.at, now); if (typeof s.v === 'string' && /^[\w. ()-]{1,40}$/.test(s.v)) out.v = s.v; } catch { /* not ours */ }
    i += 2 + n;
  }
  return out;
}

export class Report {
  constructor({ squad, dataDir, now = Date.now }) {
    Object.assign(this, { squad, now, dir: path.join(dataDir, 'changes') }); fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.file = new JsonFile(dataDir, 'report.json', () => ({ marks: [{ at: this.now(), use: {} }], log: [], pics: [], n: 0 })); this.d = this.file.data; this.last = null;
    squad.onSay = (kind, text, account, more) => { if (NOTED.includes(kind)) { this.d.log.push({ at: this.now(), kind, text: line(text, 600), account, ...more }); if (this.d.log.length > 4000) this.d.log.shift(); this.#changed(); } };
  }
  #changed() { this.d.n++; this.file.touch(); this.squad.onChange(); }
  put({ account, item, kind, name, side, type, img }) {
    if (!/^[0-9][a-z][0-9][a-z]?$/.test(item ?? '') || !['web', 'phone'].includes(kind) || !/^[a-z0-9-]{1,40}$/.test(name ?? '') || !['before', 'after'].includes(side)) throw new Refused('Not a picture of a change.');
    const id = randomUUID(), same = (p) => p.item === item && p.kind === kind && p.name === name && p.side === side && p.account === account;
    writeAtomic(path.join(this.dir, id), img); const old = this.d.pics.filter(same);
    this.d.pics = this.d.pics.filter((p) => !same(p)); this.d.pics.push({ id, at: this.now(), account, item, kind, name, side, type, size: img.length, ...stampOf(img, this.now()) });
    for (let all = this.d.pics.reduce((s, p) => s + p.size, 0); this.d.pics.length > MOST || all > BYTES;) { const p = this.d.pics.shift(); all -= p.size; old.push(p); }
    for (const p of old) this.#rm(p); this.#changed();
  }
  #rm(p) { fs.rmSync(path.join(this.dir, p.id), { force: true }); }
  pic(id) { const p = this.d.pics.find((x) => x.id === id); try { return p && { type: p.type, img: fs.readFileSync(path.join(this.dir, p.id)) }; } catch { return null; } }
  // Work time and how much of each limit went, added up while nobody is looking.
  tick() {
    const now = this.now(), gap = this.last && now - this.last < 60_000 ? now - this.last : 0, use = this.d.marks.at(-1).use; this.last = now; let touched = false;
    for (const a of this.squad.list) {
      const u = Object.hasOwn(use, a.id) ? use[a.id] : (use[a.id] = { ms: 0, week: 0, five: 0, w: a.usage.weekly, f: a.usage.fiveHour }); if (a.state === 'working' && this.squad.online(a) && gap) { u.ms += gap; touched = true; }
      for (const [sum, was, v] of [['week', 'w', a.usage.weekly], ['five', 'f', a.usage.fiveHour]]) if (v !== null && v !== u[was]) { if (u[was] !== null) u[sum] += v > u[was] ? v - u[was] : v; u[was] = v; touched = true; } // it went down: that limit was reset
    }
    if (touched) this.file.touch();
    const old = this.d.pics.filter((p) => now - p.at > KEEP); if (old.length) { this.d.pics = this.d.pics.filter((p) => !old.includes(p)); old.forEach((p) => this.#rm(p)); this.#changed(); }
    while (this.d.log.length && now - this.d.log[0].at > KEEP) { this.d.log.shift(); this.file.touch(); } while (this.d.marks.length > 1 && now - this.d.marks[1].at > KEEP) { this.d.marks.shift(); this.file.touch(); }
    this.file.flush();
  }
  // Up to the moment the owner's page was made, so nothing that came in after it is lost.
  seen({ at }) {
    const last = this.d.marks.at(-1), now = this.now(); if (typeof at !== 'number' || !(at >= last.at) || at > now + 1000) throw new Refused('That report is already closed.');
    this.d.marks.push({ at, use: Object.fromEntries(Object.entries(last.use).map(([k, u]) => [k, { ...u, ms: 0, week: 0, five: 0 }])) }); if (this.d.marks.length > 60) this.d.marks.shift(); this.#changed(); return {};
  }
  // back: 0 is since the last Seen, 1 the one before it, and so on.
  view(back = 0) {
    const m = this.d.marks, i = m.length - 1 - (Number.isInteger(back) && back > 0 ? back : 0); if (i < 0) return null;
    const from = m[i].at, to = m[i + 1]?.at ?? this.now(), log = this.d.log.filter((x) => x.at >= from && x.at < to + (i === m.length - 1 ? 1 : 0)), label = (id) => (id ? this.squad.label(id) : null);
    const pairs = new Map(); for (const p of this.d.pics) { const k = `${p.item}|${p.kind}|${p.name}`, q = pairs.get(k) ?? { item: p.item, kind: p.kind, name: p.name, at: 0 }; q[p.side] = p.id; q.at = Math.max(q.at, p.at); q.account = p.account; pairs.set(k, q); }
    const pics = [...pairs.values()], done = log.filter((x) => x.kind === 'done').map((x) => ({ id: x.item, name: x.name, where: x.where, by: x.account, at: x.at, pics: pics.filter((p) => p.item === x.item) })), ids = new Set(done.map((x) => x.id)), says = (re) => log.filter((x) => x.kind === 'event').flatMap((x) => re.exec(x.text)?.[0] ?? []);
    const betas = [...new Set([...done.flatMap((x) => (/beta|b\d+\.\d/i.test(x.where ?? '') ? x.where.match(RELEASE) ?? [] : [])), ...log.filter((x) => x.kind === 'event' && /\bRELEASED\b/.test(x.text)).flatMap((x) => x.text.match(RELEASE) ?? [])].map((x) => x.toLowerCase()))];
    return {
      from, to, now: i === m.length - 1, older: i > 0, done, betas, deploys: [...new Set(says(/\bLIVE \d{1,2}:\d\d(?: [0-9a-f]{7,12})?/))], live: done.filter((x) => /\blive\b/i.test(x.where ?? '')).length,
      dropped: log.filter((x) => x.kind === 'dropped').map((x) => x.text.replace(/^Dropped: /, '')), more: pics.filter((p) => !ids.has(p.item) && p.at >= from && p.at <= to),
      problems: log.filter((x) => x.kind === 'problem' || x.kind === 'watchdog').slice(-30).map((x) => ({ at: x.at, by: x.account, text: x.text })), limits: log.filter((x) => x.kind === 'state' && /limit/i.test(x.text)).slice(-20).map((x) => ({ at: x.at, by: x.account, text: x.text })),
      use: Object.entries(m[i].use).filter(([id]) => Object.hasOwn(this.squad.d.accounts, id)).map(([id, u]) => ({ id, label: label(id), minutes: Math.round(u.ms / 60000), week: u.week, five: u.five })),
    };
  }
  // Every picture pair of one account, for its chat, or of one item.
  pairs(account, item) { const m = new Map(); for (const p of this.d.pics) if (item ? p.item === item : p.account === account) { const k = `${p.item}|${p.kind}|${p.name}`, q = m.get(k) ?? { item: p.item, kind: p.kind, name: p.name, at: 0 }; q[p.side] = p.id; q.at = Math.max(q.at, p.at); m.set(k, q); } return { pics: [...m.values()].sort((a, b) => a.at - b.at) }; }
  // The same, as sentences for Jarvis. Choices and what is being done now he adds himself.
  words() {
    const v = this.view(), out = [], cut = (t) => short(t, 90).replace(/[.\s]+$/, ''), and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);
    if (v.done.length) {
      const by = new Map(); for (const x of v.done) by.set(x.by, [...(by.get(x.by) ?? []), x]);
      out.push(`Since you last looked, ${v.done.length === 1 ? 'one thing was' : `${v.done.length} things were`} finished.`);
      for (const [id, l] of by) out.push(`${id ? who(this.squad.label(id))[0] : 'Somebody'} finished ${l.length > 3 ? `${l.length} things, the newest ` : ''}${and(l.slice(-3).reverse().map((x) => `"${cut(x.name)}"`))}.`);
    }
    const x = [v.betas.length && `${v.betas.length === 1 ? 'beta' : 'betas'} ${and(v.betas)} came out`, v.deploys.length && `the web app was updated ${v.deploys.length === 1 ? 'once' : `${v.deploys.length} times`}`].filter(Boolean); if (x.length) out.push(`${and(x).replace(/^./, (c) => c.toUpperCase())}.`);
    if (v.problems.length) out.push(`${v.problems.length === 1 ? 'One problem' : `${v.problems.length} problems`} came up, the last one: ${cut(v.problems.at(-1).by ? `${this.squad.label(v.problems.at(-1).by)} ${v.problems.at(-1).text}` : v.problems.at(-1).text)}.`);
    return out.join(' ');
  }
  // Finished items of the last two weeks, and what came out since a moment: for Jarvis.
  finished() { return this.d.log.filter((x) => x.kind === 'done'); }
  outs(from) {
    const log = this.d.log.filter((x) => x.at >= from), said = log.filter((x) => x.kind === 'event').map((x) => x.text);
    return { betas: [...new Set([...log.filter((x) => x.kind === 'done' && /beta/i.test(x.where ?? '')).flatMap((x) => x.where.match(RELEASE) ?? []), ...said.filter((t) => /\bRELEASED\b/.test(t)).flatMap((t) => t.match(RELEASE) ?? [])].map((x) => x.toLowerCase()))].filter((b) => !this.d.log.some((x) => x.at < from && `${x.where ?? ''} ${x.text}`.toLowerCase().includes(b))), deploys: [...said.flatMap((t) => /\bLIVE \d{1,2}:\d\d/.exec(t)?.[0] ?? []), ...log.filter((x) => x.kind === 'done' && /\blive\b/i.test(x.where ?? '')).map(() => 'live')] };
  }
}
