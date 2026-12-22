// Review: the owner goes through the before and after pictures and answers each change: good, change it, or put the old one back.
// An answer goes to the chat that made it, a few at a time, and lives only here, never in the repo.
import { Refused, line, para } from './squad.mjs';
import { JsonFile, dict } from './store.mjs';

const QID = /^[0-9][a-z][0-9][a-z]?$/, SAYS = { good: 'GOOD AS IT IS', change: 'CHANGE IT', old: 'PUT THE OLD ONE BACK' };
export const NOTE = 1000, QUIET = 45_000, LONGEST = 5 * 60_000, SIZE = 3300;
const no = (m) => { throw new Refused(m); };
const HEAD = 'The owner went through the before and after pictures on the Hub and says:';
const TAIL = 'For each one: put it on the board first as an ask of its own, short, in your own words and with nothing private (never copy the owner\'s words into the repo). Then do it on web and phone both, and send a new before (how it looks now) and after: it then shows on the Review page again by itself. If another chat has that page in hand, agree in the room who does it.';

export class Review {
  constructor({ squad, report, dataDir, now = Date.now }) {
    Object.assign(this, { squad, report, now });
    this.file = new JsonFile(dataDir, 'review.json', () => ({ mine: {}, out: [] })); this.d = this.file.data; this.d.mine = dict(this.d.mine);
  }
  #changed() { this.file.touch(); this.squad.onChange(); }
  // Every change with a picture of how it is now, newest first.
  #items() {
    const m = new Map();
    for (const p of this.report.d.pics) {
      const x = m.get(p.item) ?? { id: p.item, at: 0, by: null, pics: new Map() }, k = `${p.kind}|${p.name}`, q = x.pics.get(k) ?? { kind: p.kind, name: p.name, at: 0 };
      q[p.side] = p.id; q.at = Math.max(q.at, p.at); x.pics.set(k, q); if (p.at >= x.at) { x.at = p.at; x.by = p.account; } m.set(p.item, x);
    }
    const out = [...m.values()].map((x) => ({ ...x, pics: [...x.pics.values()].filter((p) => p.after).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || (a.kind < b.kind ? 1 : -1)) }));
    return out.filter((x) => x.pics.length).sort((a, b) => b.at - a.at);
  }
  view() {
    const done = new Map(this.report.finished().map((x) => [x.item, x])), b = this.squad.d.board, names = new Map([...(b?.recent ?? []), ...(b?.groups ?? []).flatMap((g) => g.items)].map((i) => [i.id, i.name]));
    return this.#items().map((x) => {
      const m = this.d.mine[x.id], f = done.get(x.id);
      return { ...x, name: names.get(x.id) ?? f?.name ?? null, where: f?.where ?? null, done: !!f, waiting: !m || x.at > m.seen, answer: m ? { what: m.what, note: m.note, at: m.at, sent: !this.d.out.some((o) => o.item === x.id) } : null };
    });
  }
  // seen: how new the pictures were that the owner had on screen. Newer ones bring the change back.
  answer({ id, what, note, pic, seen }) {
    const x = typeof id === 'string' && QID.test(id) && this.#items().find((i) => i.id === id); if (!x) no('Those pictures are not there any more.');
    if (!Object.hasOwn(SAYS, what ?? '')) no('Choose one of the buttons.');
    if (note !== undefined && (typeof note !== 'string' || note.length > NOTE)) no(`Keep it under ${NOTE} characters.`);
    const words = para(note ?? '', NOTE); if (what === 'change' && !words) no('Write what you would change first.');
    const p = x.pics.find((q) => q.name === pic?.name && q.kind === pic?.kind), now = this.now();
    this.d.mine[id] = { what, note: words, at: now, seen: typeof seen === 'number' && seen > 0 ? Math.min(seen, x.at) : x.at };
    this.d.out = this.d.out.filter((o) => o.item !== id); // changed your mind before it went out
    if (what !== 'good' || words) this.d.out.push({ item: id, to: x.by, at: now, text: `${id}${this.#name(id)}${p ? `, looking at the ${p.kind} picture "${p.name}"` : ''}: ${SAYS[what]}${words ? `. ${words}` : ''}` });
    this.squad.say('you', `You looked at ${id}${this.#name(id)}: ${{ good: 'good', change: 'change it', old: 'the old one back' }[what]}.`); this.#changed(); return {};
  }
  #name(id) { const n = this.view().find((x) => x.id === id)?.name; return n ? ` (${line(n, 100)})` : ''; }
  // The chat that made it; if that one is gone, any that is there.
  #to(id) { const has = this.squad.d.accounts; return Object.hasOwn(has, id ?? '') ? id : this.squad.list.find((a) => this.squad.online(a))?.id ?? null; }
  tick() {
    const now = this.now(), by = new Map(); for (const o of this.d.out) { const to = this.#to(o.to); if (to) by.set(to, [...(by.get(to) ?? []), o]); }
    for (const [to, l] of by) {
      if (now - l.at(-1).at < QUIET && now - l[0].at < LONGEST) continue; // still going through them
      const go = []; let n = 0; for (const o of l) { if (go.length && n + o.text.length > SIZE) break; go.push(o); n += o.text.length + 4; }
      try { this.squad.tell(to, `${HEAD}\n\n${go.map((o) => `- ${o.text}`).join('\n')}\n\n${TAIL}`.slice(0, 4000), 'review'); } catch (e) { if (e instanceof Refused) continue; throw e; } // full for now: tried again
      this.d.out = this.d.out.filter((o) => !go.includes(o)); this.#changed();
    }
    const there = new Set(this.report.d.pics.map((p) => p.item)); for (const id of Object.keys(this.d.mine)) if (!there.has(id) && now - this.d.mine[id].at > 30 * 86400_000) { delete this.d.mine[id]; this.file.touch(); }
    this.file.flush();
  }
}
