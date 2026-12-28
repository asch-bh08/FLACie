// Review: the owner goes through the before and after pictures and answers each change: good, change it, or put the old one back.
// An answer goes to the chat that made it, a few at a time, and lives only here, never in the repo.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Refused, line, para } from './squad.mjs';
import { JsonFile, dict, writeAtomic } from './store.mjs';

const QID = /^[0-9][a-z][0-9][a-z]?$/, SAYS = { good: 'GOOD AS IT IS', change: 'CHANGE IT', old: 'PUT THE OLD ONE BACK', say: 'SAYS', gone: 'TAKEN OUT OF REVIEW, nothing to build or repair for it' };
// Good is for good, and what was taken out stays out until its ask is built: new pictures alone bring neither back (4o2, 4o4).
const again = (x, m, done) => !m || (m.what === 'good' ? !!m.late : m.what === 'gone' ? !!m.open && done && x.at > m.seen : x.at > m.seen);
export const NOTE = 4000, QUIET = 45_000, LONGEST = 5 * 60_000, SIZE = 7000, PICS = 6;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, KEEP = 30 * 86400_000, ALL = 200;
const no = (m) => { throw new Refused(m); };
const HEAD = 'The owner went through the before and after pictures on the Hub and says:';
const TAIL = 'For each one: put it on the board first as an ask of its own, short, in your own words and with nothing private (never copy the owner\'s words into the repo). Then do it on web and phone both, and send a new before (how it looks now) and after: it then shows on the Review page again by itself. If another chat has that page in hand, agree in the room who does it.';
const AGAIN = 'These pages were changed after their picture on the Hub was taken, so the Review page would show an old one. Merge the shared code, look at each page as it is now and send a new after with squad/shots/change.mjs: same item, kind and name, the before can stay. Is the thing itself gone from the app by now? Then repair nothing, take no picture and say so in one line.';
const SHOTS = 'The owner\'s own screenshots, look at every one:';

const AWAY = 10 * 60_000; // a PC that has been quiet for longer is off
/** "home-1440", "home-top-pc" and "home-computer" are one page at one size. Null when the name says no page. */
export function samePage({ kind, name, wide }) {
  const w = name.toLowerCase().split(/[-_ ]+/).filter((x) => x !== 'top'); let size = '';
  const at = w.findIndex((x) => /^(\d{3,4}(x\d{3,4})?|phone|mobile|narrow|pc|desktop|computer|wide|tablet)$/.test(x));
  if (at >= 0) { const [s] = w.splice(at, 1), n = parseInt(s, 10); size = n ? (n < 600 ? 'phone' : n < 1000 ? 'tablet' : 'pc') : /phone|mobile|narrow/.test(s) ? 'phone' : s === 'tablet' ? 'tablet' : 'pc'; }
  if (kind === 'phone' && size === 'phone') size = ''; if (kind === 'web' && !size) size = wide ?? ''; // no size in its name: the picture's own
  return w.length ? `${kind}|${w.join('-')}|${size}` : null;
}
// The file table and the pictures name some pages differently.
const ALSO = { np: ['now-playing', 'playing'], favorites: ['liked', 'favorites'], playlists: ['playlists'] };
export class Review {
  constructor({ squad, report, dataDir, now = Date.now }) {
    Object.assign(this, { squad, report, now });
    this.file = new JsonFile(dataDir, 'review.json', () => ({ mine: {}, out: [], pics: [] })); this.d = this.file.data; this.d.mine = dict(this.d.mine); this.d.pics ??= [];
    this.dir = path.join(dataDir, 'owner-pics'); fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }
  #changed() { this.file.touch(); this.squad.onChange(); }
  // Every change with a picture of how it is now, newest first.
  #items() {
    const m = new Map();
    for (const p of this.report.d.pics) {
      const x = m.get(p.item) ?? { id: p.item, at: 0, by: null, pics: new Map() }, k = `${p.kind}|${p.name}`, q = x.pics.get(k) ?? { kind: p.kind, name: p.name, at: 0 };
      q[p.side] = p.id; (q.info ??= {})[p.side] = { taken: p.taken ?? null, got: p.at, v: p.v ?? null }; if (p.side === 'after' && p.wide) q.wide = p.wide; q.at = Math.max(q.at, p.at); x.pics.set(k, q); if (p.at >= x.at) { x.at = p.at; x.by = p.account; } m.set(p.item, x);
    }
    const out = [...m.values()].map((x) => ({ ...x, pics: [...x.pics.values()].filter((p) => p.after).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || (a.kind < b.kind ? 1 : -1)) }));
    return out.filter((x) => x.pics.length).sort((a, b) => b.at - a.at);
  }
  // A page that a later change drew again: only its newest picture is still true (4c5). A change with none left has nothing to look at.
  #fresh() {
    const all = this.#items(), last = new Map(); for (const x of all) for (const p of x.pics) { const k = samePage(p); if (k && !(last.get(k)?.at >= p.at)) last.set(k, p); }
    const held = (p, id) => (this.d.hold ?? []).some((h) => h.at > p.at && h.but !== id && (!h.kind || h.kind === p.kind) && `${samePage(p)?.split('|')[1]}-`.startsWith(`${h.page}-`));
    return all.map((x) => ({ ...x, pics: x.pics.filter((p) => !held(p, x.id) && (!samePage(p) || last.get(samePage(p)).at === p.at)) })).filter((x) => x.pics.length);
  }
  /** From the PC that keeps the list: which pages changed lately, and by which asks (4h0). [{kind, page, at, ids}] */
  setPages(l) {
    if (!Array.isArray(l)) return;
    const ok = l.slice(0, 400).filter((p) => ['web', 'phone'].includes(p?.kind) && /^[a-z][a-z-]{0,39}$/.test(p.page ?? '') && Number.isInteger(p.at) && p.at > 0).map((p) => ({ kind: p.kind, page: p.page, at: p.at, ids: (Array.isArray(p.ids) ? p.ids : []).filter((i) => typeof i === 'string' && QID.test(i)).slice(0, 8) }));
    if (JSON.stringify(ok) !== JSON.stringify(this.d.pages)) { this.d.pages = ok; this.#changed(); }
  }
  /** What the finished asks were about, from the PC that keeps the list; only those with a picture here are kept. */
  setNames(n) {
    if (!n || typeof n !== 'object' || Array.isArray(n)) return; const next = {};
    for (const id of new Set(this.report.d.pics.map((p) => p.item))) { const t = Object.hasOwn(n, id) ? n[id] : this.d.names?.[id]; if (typeof t === 'string' && t) next[id] = line(t, 300); }
    if (JSON.stringify(next) !== JSON.stringify(this.d.names ?? {})) { this.d.names = next; this.#changed(); }
  }
  // A change that came without its own before: the same page at the same size as it was last shown for a finished or approved change (28 Dec).
  #earlier(p, id, ok) {
    const k = samePage(p), ks = [k, k?.replace(/\|home-[^|]+\|/, '|home|')]; if (p.before || !k) return p; const mine = p.info.after, t = (i) => i.taken ?? i.at;
    const q = this.report.d.pics.filter((o) => o.side === 'after' && o.item !== id && ok(o.item) && ks.includes(samePage(o)) && t(o) < (mine.taken ?? mine.got) && !(o.v && o.v === mine.v)).sort((a, b) => (samePage(b) === k) - (samePage(a) === k) || t(b) - t(a))[0];
    return q ? { ...p, before: q.id, info: { ...p.info, before: { taken: q.taken ?? null, got: q.at, v: q.v ?? null } } } : p;
  }
  // The page was changed after its picture was taken, by something else than this ask. A change that names no ask gets half an hour: it can be this one's own.
  #stale(p, id) {
    const page = `${samePage(p)?.split('|')[1]}-`, at = p.info.after.taken ?? p.info.after.got;
    return (this.d.pages ?? []).filter((c) => c.kind === p.kind && !c.ids.includes(id) && c.at > at + (c.ids.length ? 0 : 30 * 60_000) && (ALSO[c.page] ?? [c.page]).some((n) => page.startsWith(`${n}-`))).sort((a, b) => b.at - a.at)[0] ?? null;
  }
  // Asked once per picture, when the page has been left alone for a while: a new picture of a page somebody still works on is old again at once.
  #askAgain(now) {
    const by = new Map(); this.d.asked = dict(this.d.asked);
    for (const x of this.view()) if (x.waiting) for (const p of x.pics) if (p.changed && !this.d.asked[p.after] && now - p.changed > 20 * 60_000) { const to = this.#to(x.by, x.id); if (to) by.set(to, [...(by.get(to) ?? []), { x, p }]); }
    for (const [to, l] of by) {
      const go = l.slice(0, 12); try { this.squad.tell(to, `${AGAIN}\n${go.map(({ x, p }) => `- ${x.id} ${p.kind} ${p.name}`).join('\n')}`, 'flow'); } catch (e) { if (e instanceof Refused) continue; throw e; }
      for (const { p } of go) this.d.asked[p.after] = now; this.squad.say('watchdog', `was asked for ${go.length === 1 ? 'a new picture of a page' : `new pictures of ${go.length} pages`} that changed.`, to); this.#changed();
    }
    const there = new Set(this.report.d.pics.map((p) => p.id)); for (const id of Object.keys(this.d.asked)) if (!there.has(id)) { delete this.d.asked[id]; this.file.touch(); }
  }
  view() {
    const done = new Map(this.report.finished().map((x) => [x.item, x])), b = this.squad.d.board, names = new Map([...(b?.recent ?? []), ...(b?.groups ?? []).flatMap((g) => g.items)].map((i) => [i.id, i.name]));
    const ticked = new Map((b?.recent ?? []).filter((r) => !r.dropped).map((r) => [r.id, r])); // the list's own ticks, also ones the report never saw
    return this.#fresh().map((x) => {
      const m = this.d.mine[x.id], f = done.get(x.id) ?? ticked.get(x.id);
      return { ...x, pics: x.pics.map((p) => ({ ...this.#earlier(p, x.id, (o) => done.has(o) || ticked.has(o) || this.d.mine[o]?.what === 'good'), changed: this.#stale(p, x.id)?.at ?? null, asked: !!this.d.asked?.[p.after] })), name: names.get(x.id) ?? this.d.names?.[x.id] ?? f?.name ?? null, where: f?.where ?? null, done: !!f, waiting: again(x, m, !!f), answer: m ? { what: m.what, why: m.why ?? null, note: m.note, shots: m.shots?.length ?? 0, at: m.at, sent: !this.d.out.some((o) => o.item === x.id) } : null };
    });
  }
  /** The owner asked for a change to these pages (4d1): pictures from before that wait until newer ones come. "album", "phone:home", "web:home". */
  hold(pages, at = this.now(), but = null) {
    const l = [...new Set(pages)].slice(0, 20).map((p) => /^(?:(web|phone):)?([a-z][a-z-]{1,39})$/.exec(p)).filter(Boolean).map(([, kind = null, page]) => ({ kind, page, at: Math.min(at, this.now()), but })); if (!l.length) return;
    this.d.hold = [...(this.d.hold ?? []).filter((h) => !l.some((n) => n.page === h.page && n.kind === h.kind && n.at >= h.at && (!n.but || n.but === h.but))), ...l].slice(-200); this.#changed();
  }
  // A screenshot of the owner's own. It waits here until the answer it belongs to is sent.
  add(img, type) {
    const id = randomUUID(); writeAtomic(path.join(this.dir, id), img); this.d.pics.push({ id, at: this.now(), type, for: null });
    while (this.d.pics.length > ALL) this.#rm(this.d.pics.shift()); this.file.touch(); return { id };
  }
  #rm(p) { fs.rmSync(path.join(this.dir, p.id), { force: true }); }
  pic(id) { const p = this.d.pics.find((x) => x.id === id); try { return p && { type: p.type, img: fs.readFileSync(path.join(this.dir, p.id)) }; } catch { return null; } }
  // Only the PC of the chat it was sent to gets it.
  picFor(host, id) { const p = this.d.pics.find((x) => x.id === id), a = p?.for && this.squad.d.accounts[p.for]; return a && (a.host === host || Object.hasOwn(a.homes ?? {}, host)) ? this.pic(id) : null; }

  // seen: how new the pictures were that the owner had on screen. Newer ones bring the change back.
  // id null: not about one of the changes, just something to say. to: the chat, helper: one of its helpers.
  answer({ id, what, note, pic, seen, to, helper, shots = [] }) {
    if (what === 'back' && typeof id === 'string' && Object.hasOwn(this.d.mine, id)) { delete this.d.mine[id]; this.d.out = this.d.out.filter((o) => o.item !== id); this.#changed(); return {}; }
    const free = id === null && what === 'say', x = !free && typeof id === 'string' && QID.test(id) && this.#items().find((i) => i.id === id); if (!x && !free) no('Those pictures are not there any more.');
    if (!Object.hasOwn(SAYS, what ?? '') || (x && what === 'say')) no('Choose one of the buttons.');
    if (note !== undefined && (typeof note !== 'string' || note.length > NOTE)) no(`Keep it under ${NOTE} characters.`);
    if (!Array.isArray(shots) || shots.length > PICS || shots.some((s) => typeof s !== 'string' || !UUID.test(s) || !this.d.pics.some((p) => p.id === s))) no(`Up to ${PICS} screenshots. Add them again if one is gone.`);
    const words = para(note ?? '', NOTE); if ((what === 'change' || free) && !words && !shots.length) no(free ? 'Write something first.' : 'Write what you would change first.');
    const who = to === undefined || to === null ? x?.by : to; if (to && !Object.hasOwn(this.squad.d.accounts, to)) no('That chat is not there any more.'); if (free && !who) no('Choose who it goes to.');
    const h = helper && this.squad.d.accounts[who]?.helpers?.find((y) => y.id === helper), p = x && x.pics.find((q) => q.name === pic?.name && q.kind === pic?.kind), now = this.now(), key = x ? id : randomUUID();
    if (x) {
      if (what === 'change' && p) this.hold([`${p.kind}:${samePage(p)?.split('|')[1]}`], Math.min(typeof seen === 'number' && seen > 0 ? seen : now, now) + 1, id); // older pictures of that page in other changes go too
      this.d.mine[id] = { what, note: words, shots, at: now, seen: typeof seen === 'number' && seen > 0 ? Math.min(seen, x.at) : x.at, ...(what === 'good' && seen > 0 && seen < x.at && { late: true }), ...(what === 'gone' && { open: !this.view().find((i) => i.id === id)?.done }) };
      this.d.out = this.d.out.filter((o) => o.item !== id); // changed your mind before it went out
    }
    if (!['good', 'gone'].includes(what) || words || shots.length) this.d.out.push({ item: key, to: who, at: now, shots, text: `${x ? `${id}${this.#name(id)}${p ? `, looking at the ${p.kind} picture "${p.name}"` : ''}: ` : ''}${free ? '' : SAYS[what]}${words ? `${free ? '' : '. '}${words}` : ''}${h ? ` (meant for your helper "${line(h.name, 80)}": pass it on, or do it yourself if that one is finished)` : ''}` });
    this.squad.say('you', x ? `You looked at ${id}${this.#name(id)}: ${{ good: 'good', change: 'change it', old: 'the old one back', gone: 'taken out' }[what]}.` : 'You wrote from the Review page.'); this.#changed(); return {};
  }
  #name(id) { const n = this.view().find((x) => x.id === id)?.name; return n ? ` (${line(n, 100)})` : ''; }
  // The chat that made it. If that one is gone, not chosen to work or its PC is off: who has that item now, the same account on another PC, or any that works.
  #to(id, item) {
    const s = this.squad, a = Object.hasOwn(s.d.accounts, id ?? '') ? s.d.accounts[id] : null, up = (x) => !x.benched && this.now() - (s.d.hosts[x.host]?.seen ?? 0) < AWAY; if (a && up(a)) return id;
    const l = s.list.filter(up), login = (x) => /account \d+/i.exec(x.label ?? '')?.[0].toLowerCase(); return (l.find((x) => s.itemOf(x) === item) ?? (a && login(a) && l.find((x) => login(x) === login(a))) ?? l[0])?.id ?? a?.id ?? null;
  }
  tick() {
    const now = this.now(), by = new Map(); for (const o of this.d.out) { const to = this.#to(o.to, o.item); if (to) by.set(to, [...(by.get(to) ?? []), o]); }
    for (const [to, all] of by) {
      // Pictures need a PC whose runner can fetch them; until then only those answers wait.
      const l = all.filter((o) => !o.shots?.length || this.squad.d.hosts[this.squad.d.accounts[to].host]?.pics); if (!l.length) continue;
      if (now - l.at(-1).at < QUIET && now - l[0].at < LONGEST) continue; // still going through them
      const go = []; let n = 0; for (const o of l) { if (go.length && n + o.text.length > SIZE) break; go.push(o); n += o.text.length + 4; }
      const shots = go.flatMap((o, i) => (o.shots ?? []).map((s) => `- for ${QID.test(o.item) ? o.item : `point ${i + 1}`}: {owner-pic:${s}}`));
      try { this.squad.tell(to, `${HEAD}\n\n${go.map((o) => `- ${o.text}`).join('\n')}\n\n${TAIL}${shots.length ? `\n\n${SHOTS}\n${shots.join('\n')}` : ''}`, 'review', 16000); } catch (e) { if (e instanceof Refused) continue; throw e; } // full for now: tried again
      for (const o of go) for (const s of o.shots ?? []) { const p = this.d.pics.find((q) => q.id === s); if (p) p.for = to; }
      this.d.out = this.d.out.filter((o) => !go.includes(o)); this.#changed();
    }
    this.#askAgain(now);
    const old = this.d.pics.filter((p) => now - p.at > KEEP); if (old.length) { old.forEach((p) => this.#rm(p)); this.d.pics = this.d.pics.filter((p) => !old.includes(p)); this.file.touch(); }
    const there = new Set(this.report.d.pics.map((p) => p.item)); for (const id of Object.keys(this.d.mine)) if (!there.has(id) && now - this.d.mine[id].at > 30 * 86400_000) { delete this.d.mine[id]; this.file.touch(); }
    this.file.flush();
  }
}
