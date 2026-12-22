// Live pictures of each PC's screen and its phone emulator. In memory only: nothing here ever touches the disk.
const WATCH = 12_000, STALE = 30_000;
export const KINDS = ['pc', 'emulator'];

export class Screens {
  constructor(now = Date.now) { this.now = now; this.seen = new Map(); this.pics = new Map(); this.onChange = () => {}; }
  get watched() { return [...this.seen.values()].some((w) => this.now() - w.at < WATCH); }
  // An open, visible Screens tab says so every few seconds; `who` is that sign-in, `host` the one PC it looks at (null: all of them).
  watch(who, on, host = null) {
    const was = JSON.stringify([...this.seen].map(([k, w]) => [k, w.host]));
    if (on) this.seen.set(who, { at: this.now(), host }); else this.seen.delete(who);
    this.tick();
    if (was !== JSON.stringify([...this.seen].map(([k, w]) => [k, w.host]))) this.onChange();
  }
  // Only a PC somebody is looking at sends anything.
  asks(host, able) { return able.includes(host) && [...this.seen.values()].some((w) => this.now() - w.at < WATCH && (w.host === null || w.host === host)) ? KINDS : []; }
  put(host, able, kind, img) {
    if (!this.asks(host, able).includes(kind)) return false;
    if (!this.pics.has(host)) this.pics.set(host, new Map());
    this.pics.get(host).set(kind, { at: this.now(), img }); this.onChange();
    return true;
  }
  get(host, kind) { this.tick(); return this.pics.get(host)?.get(kind) ?? null; }
  // pcs: every PC the Hub knows, as {host, name, on, share, phone}
  view(pcs = []) { return { watched: this.watched, pcs: pcs.map((p) => ({ ...p, ...Object.fromEntries(KINDS.map((k) => [k, this.pics.get(p.host)?.get(k)?.at ?? null])) })) }; }
  tick() {
    const count = () => [...this.pics.values()].reduce((n, m) => n + m.size, 0), n = count(), w = this.seen.size;
    for (const [k, s] of this.seen) if (this.now() - s.at >= WATCH) this.seen.delete(k);
    for (const [h, m] of this.pics) { for (const [k, p] of m) if (!this.asks(h, [h]).length || this.now() - p.at >= STALE) m.delete(k); if (!m.size) this.pics.delete(h); }
    if (n !== count() || w !== this.seen.size) this.onChange();
  }
}
