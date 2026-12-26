// The Sit rep page (4l6): one file of facts and its pictures, sent by an account with squad/shots/sitrep.mjs. Both live only here, never in the repo.
// They come the way every picture comes (PUT /agent/change), named "sitrep-...": the facts are the comment of an empty JPEG, so no PC needs anything new.
import fs from 'node:fs';
import path from 'node:path';
import { Refused, line } from './squad.mjs';
import { JsonFile, writeAtomic } from './store.mjs';

export const FACTS = 'sitrep-facts', isSitrep = (name) => /^sitrep-[a-z0-9-]{1,33}$/.test(name ?? '');
const STATES = ['yours', 'waiting', 'part', 'no'], WHERE = ['web', 'phone'], SAYS = ['better', 'worse', 'same'], KEEP = 2 * 86400_000, PIC = /^(web|phone)-[a-z0-9-]{1,33}-(before|after)$/;
const list = (v, n) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object').slice(0, n), text = (v, n) => line(v, n) || null;
/** The comment inside a JPEG that has nothing else in it. Null when it is not one of ours. */
export function factsOf(img) {
  if (img.length < 8 || img[2] !== 0xff || img[3] !== 0xfe) return null;
  const t = img.subarray(6, 4 + img.readUInt16BE(4)).toString('utf8'); if (!t.startsWith('sitrep:')) return null;
  try { return clean(JSON.parse(t.slice(7))); } catch { return null; }
}
const thing = (x) => text(x.name, 120) && { name: line(x.name, 120), text: text(x.text, 700), where: WHERE.filter((w) => Array.isArray(x.where) && x.where.includes(w)), state: STATES.includes(x.state) ? x.state : null,
  pics: list(x.pics, 4).filter((p) => WHERE.includes(p.kind) && /^[a-z0-9-]{1,33}$/.test(p.name ?? '')).map((p) => ({ kind: p.kind, name: p.name, say: text(p.say, 160) })) };
/** Only what the page knows, cut to size. Null without a title: nothing of the old one is thrown away for a broken file. */
export function clean(f) {
  if (!f || typeof f !== 'object' || !text(f.title, 80)) return null;
  const things = (l, n = 40) => list(l, n).map(thing).filter(Boolean);
  return { title: line(f.title, 80), about: text(f.about, 600), shot: text(f.shot, 300), big: things(f.big, 12),
    numbers: list(f.numbers, 12).filter((g) => text(g.name, 80)).map((g) => ({ name: line(g.name, 80), on: text(g.on, 400), rows: list(g.rows, 30).filter((r) => text(r.what, 160)).map((r) => ({ what: line(r.what, 160), before: text(r.before, 80), after: text(r.after, 80), says: SAYS.includes(r.says) ? r.says : null })) })),
    features: things(f.features), looks: things(f.looks), repaired: things(f.repaired), left: things(f.left) };
}
export class Sitrep {
  constructor({ squad, dataDir, now = Date.now }) {
    Object.assign(this, { squad, now }); this.file = new JsonFile(dataDir, 'sitrep.json', () => ({ at: 0, facts: null, pics: {} })); this.d = this.file.data; this.d.pics ??= {};
    this.dir = path.join(dataDir, 'sitrep'); fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }
  put({ kind, name, side, type, img }) {
    const now = this.now();
    if (name === FACTS) { const f = factsOf(img); if (!f) throw new Refused('Not a sit rep.'); this.d.facts = f; this.d.at = now; }
    else { const id = `${kind}-${name.slice(7)}-${side}`; if (!PIC.test(id)) throw new Refused('Not a picture of a sit rep.'); writeAtomic(path.join(this.dir, id), img); this.d.pics[id] = { at: now, type }; }
    const used = new Set(['features', 'looks', 'repaired', 'left', 'big'].flatMap((k) => (this.d.facts?.[k] ?? []).flatMap((x) => x.pics.flatMap((p) => ['before', 'after'].map((s) => `${p.kind}-${p.name}-${s}`)))));
    for (const [id, p] of Object.entries(this.d.pics)) if (!used.has(id) && now - p.at > KEEP) { fs.rmSync(path.join(this.dir, id), { force: true }); delete this.d.pics[id]; } // the pictures of an earlier one
    this.file.touch(); this.file.flush(); this.squad.onChange();
  }
  /** The facts with the pictures that are really here. A "before" alone is never shown. */
  view() {
    const at = (p, s) => this.d.pics[`${p.kind}-${p.name}-${s}`]?.at ?? null, f = this.d.facts; if (!f) return { at: 0, facts: null };
    const some = (l) => l.map((x) => ({ ...x, pics: x.pics.map((p) => ({ ...p, before: at(p, 'before'), after: at(p, 'after') })).filter((p) => p.after) }));
    return { at: this.d.at, facts: { ...f, big: some(f.big), features: some(f.features), looks: some(f.looks), repaired: some(f.repaired), left: some(f.left) } };
  }
  pic(id) { const p = PIC.test(id) && Object.hasOwn(this.d.pics, id) && this.d.pics[id]; try { return p ? { type: p.type, img: fs.readFileSync(path.join(this.dir, id)) } : null; } catch { return null; } }
}
