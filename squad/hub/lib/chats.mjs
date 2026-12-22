// The chats of the accounts, while somebody reads them. In memory only: never on disk, never in a log.
import { Refused, line, para } from './squad.mjs';

const WATCH = 15_000, KEEP = 10 * 60_000;
export const MOST = 2000, PAGE = 100;
const BYTES = 6 * 1024 * 1024, SUB = /^[\w-]{1,80}$/;
const num = (v) => Number.isInteger(v) && v >= 0;
const size = (l) => l.reduce((s, x) => s + x.text.length + (x.more?.length ?? 0) + 120, 0);

export class Chats {
  constructor(squad, now = Date.now) { Object.assign(this, { squad, now, gen: 0 }); this.open = new Map(); this.eyes = new Map(); }
  #new() { return { items: [], total: null, bytes: 0, before: null, gen: ++this.gen, stamp: 0, seen: this.now() }; }
  #watched(id) { return [...this.eyes].some(([k, t]) => k.endsWith(`|${id}`) && this.now() - t < WATCH); }

  // An open chat says so every few seconds; the answer is what that page does not have yet.
  look(who, { account, on, after, before }) {
    if (typeof account !== 'string' || !Object.hasOwn(this.squad.d.accounts, account)) throw new Refused('That account is not here.');
    if (on === false) { this.eyes.delete(`${who}|${account}`); return {}; }
    this.eyes.set(`${who}|${account}`, this.now());
    let c = this.open.get(account); if (!c) this.open.set(account, c = this.#new());
    c.seen = this.now();
    const first = c.items[0]?.n ?? null, full = c.items.length >= MOST || c.bytes >= BYTES;
    let items;
    if (num(before)) { items = c.items.filter((x) => x.n < before).slice(-PAGE); if (!items.length && first && !full && before <= first) c.before = first; } // the PC has the older ones
    else items = num(after) ? c.items.filter((x) => x.n > after).slice(0, 200) : c.items.slice(-PAGE);
    return { gen: c.gen, items, total: c.total, first, full, last: c.items.at(-1)?.n ?? null };
  }
  leave(who) { for (const k of this.eyes.keys()) if (k.startsWith(`${who}|`)) this.eyes.delete(k); }

  // What this PC should send: what is new in every open chat, and one older page when somebody scrolled up.
  asks(host) {
    const out = [];
    for (const [id, c] of this.open) {
      if (this.squad.d.accounts[id]?.host !== host || !this.#watched(id)) continue;
      const last = c.items.at(-1)?.n;
      out.push({ account: id, ...(last !== undefined && { after: last }) });
      if (c.before !== null) out.push({ account: id, before: c.before });
    }
    return out.slice(0, 5);
  }
  put(id, body) {
    let c = this.open.get(id);
    if (!c) throw new Refused('Nobody is reading that chat.');
    if (!num(body?.total) || !Array.isArray(body.items)) return null;
    if (c.items.length && body.total <= c.items.at(-1).n) { const seen = c.seen; this.open.set(id, c = { ...this.#new(), seen }); } // a new chat began
    let list = body.items.slice(0, 200).filter((x) => x && num(x.n) && ['you', 'claude', 'tool'].includes(x.who)).map((x) => {
      const t = Date.parse(x.at ?? ''), more = para(x.more, 1500);
      return { n: x.n, at: Number.isFinite(t) ? new Date(t).toISOString() : null, who: x.who, text: x.who === 'tool' ? line(x.text, 300) : para(x.text, 8000), ...(more && { more }), ...(x.who === 'tool' && /^\w{1,40}$/.test(x.tool ?? '') && { tool: x.tool }), ...(x.sub === true || (typeof x.sub === 'string' && SUB.test(x.sub)) ? { sub: x.sub } : {}) };
    }).sort((a, b) => a.n - b.n).filter((x, i, l) => !i || x.n !== l[i - 1].n);
    this.squad.heard(id, list);
    const first = c.items[0]?.n, last = c.items.at(-1)?.n;
    if (first !== undefined && list.length && list.at(-1).n < first) { // an older page: only when it joins up
      const room = MOST - c.items.length; c.before = null; list = room > 0 ? list.slice(-room) : [];
      if (list.at(-1)?.n === first - 1) { c.items.unshift(...list); c.bytes += size(list); } else list = [];
    } else {
      if (last !== undefined) list = list.filter((x) => x.n > last);
      if (list.length && last !== undefined && list[0].n > last + 1) { c.items = []; c.bytes = 0; c.gen = ++this.gen; } // a hole: start from here
      c.items.push(...list); c.bytes += size(list);
      while (c.items.length > MOST || c.bytes > BYTES) c.bytes -= size([c.items.shift()]);
    }
    c.total = body.total; c.stamp++; this.squad.onChange();
    return list.length;
  }
  view() { return Object.fromEntries([...this.open].map(([id, c]) => [id, `${c.gen}.${c.stamp}`])); }
  tick() {
    for (const [k, t] of this.eyes) if (this.now() - t >= WATCH) this.eyes.delete(k);
    for (const [id, c] of this.open) if (!this.squad.d.accounts[id] || (!this.#watched(id) && this.now() - c.seen >= KEEP)) this.open.delete(id);
  }
}
