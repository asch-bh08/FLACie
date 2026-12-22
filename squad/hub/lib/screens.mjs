// Live pictures of the PC's screen and the phone emulator. In memory only: nothing here ever touches the disk.
const WATCH = 12_000, STALE = 30_000;
export const KINDS = ['pc', 'emulator'];

export class Screens {
  constructor(now = Date.now) { this.now = now; this.seen = new Map(); this.pics = new Map(); this.onChange = () => {}; }
  get watched() { return [...this.seen.values()].some((t) => this.now() - t < WATCH); }
  // An open, visible Screens tab says so every few seconds; `who` is that sign-in.
  watch(who, on) {
    const was = this.watched;
    if (on) this.seen.set(who, this.now()); else this.seen.delete(who);
    this.tick();
    if (was !== this.watched) this.onChange();
  }
  // Only one PC shares at a time: the one that already does, else the first that can.
  asks(host, able) { return this.watched && able[0] === host ? KINDS : []; }
  put(host, able, kind, img) {
    if (!this.asks(host, able).includes(kind)) return false;
    this.pics.set(kind, { at: this.now(), img }); this.onChange();
    return true;
  }
  get(kind) { this.tick(); return this.pics.get(kind) ?? null; }
  view() { return { watched: this.watched, ...Object.fromEntries(KINDS.map((k) => [k, this.pics.get(k)?.at ?? null])) }; }
  tick() {
    const n = this.pics.size, w = this.seen.size;
    for (const [k, t] of this.seen) if (this.now() - t >= WATCH) this.seen.delete(k);
    for (const [k, p] of this.pics) if (!this.watched || this.now() - p.at >= STALE) this.pics.delete(k);
    if (n !== this.pics.size || w !== this.seen.size) this.onChange();
  }
}
