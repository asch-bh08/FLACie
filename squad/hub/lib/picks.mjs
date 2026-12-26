// Picks: what the accounts want the owner to choose. The questions come with the board; the answers live only here and go to every PC with each sync, never into the repo.
import { OFFLINE, Refused, line, para } from './squad.mjs';
import { JsonFile, dict } from './store.mjs';
import { newestFiles, newestPicks, round } from '../public/links.js';

const ID = /^[a-z0-9][a-z0-9-]{1,40}$/, KEY = /^[A-Z0-9]{1,3}$/, NOTE = 1000, MIN = 60_000, MOST = 300;
const MOCK = /^((?:design|docs)\/[\w. /-]{1,280}\.html)(#[\w-]{1,40})?$/;
const no = (m) => { throw new Refused(m); };
const when = (v) => { const t = typeof v === 'number' ? v : Date.parse(v ?? ''); return Number.isFinite(t) && t > 0 ? t : null; };

export class Picks {
  constructor({ squad, dataDir, mockups, now = Date.now }) {
    Object.assign(this, { squad, mockups, now });
    this.file = new JsonFile(dataDir, 'picks.json', () => ({ list: [], mine: {}, drafts: {} }));
    this.d = this.file.data; this.d.mine = dict(this.d.mine); this.d.drafts = dict(this.d.drafts);
  }
  #changed() { this.file.touch(); this.squad.onChange(); }

  // The list as the PC sees it. Left out: nothing changes.
  set(list) {
    if (!Array.isArray(list)) return;
    const seen = new Set(), out = [];
    for (const p of list.slice(0, 100)) {
      if (!p || !ID.test(p.id ?? '') || seen.has(p.id) || !Array.isArray(p.options)) continue;
      const keys = new Set(), options = [];
      for (const o of p.options.slice(0, 12)) {
        if (!o || typeof o.key !== 'string' || !KEY.test(o.key) || keys.has(o.key)) continue;
        keys.add(o.key); options.push({ key: o.key, name: line(o.name, 100) || o.key, what: line(o.what, 300), mockup: typeof o.mockup === 'string' && MOCK.test(o.mockup) && !/^docs\/private\//i.test(o.mockup) ? o.mockup : null });
      }
      if (!options.length) continue;
      seen.add(p.id); const built = when(p.built?.at), a = p.answered, told = when(a?.at);
      out.push({ id: p.id, ...(ID.test(p.with ?? '') && p.with !== p.id && { with: p.with }), item: line(p.item, 12) || null, title: line(p.title, 160) || p.id, question: line(p.question, 500), options, recommend: keys.has(p.recommend) ? p.recommend : null,
        built: built && { at: built, commit: /^[0-9a-f]{7,40}$/.test(p.built.commit ?? '') ? p.built.commit : null },
        answered: told && (keys.has(a.choice) || a.choice === 'none' || a.choice === 'mix') ? { choice: a.choice, at: told } : null });
    }
    this.d.list = out;
    this.#changed();
  }
  #pick(id) { return (typeof id === 'string' && this.d.list.find((p) => p.id === id)) || no('That pick is not on the list any more.'); }

  // Notes while they are being written: one for the whole pick (key ''), one per option.
  draft({ id, notes }) {
    const p = this.#pick(id); if (!notes || typeof notes !== 'object' || Array.isArray(notes)) no('Nothing to save.');
    const d = this.d.drafts[id] ??= { notes: {}, at: 0 }, next = { ...d.notes };
    for (const [k, v] of Object.entries(notes).slice(0, 13)) {
      if (k !== '' && !p.options.some((o) => o.key === k)) no('That option is not there any more.');
      if (typeof v !== 'string' || v.length > NOTE) no(`Keep a note under ${NOTE} characters.`);
      if (v) next[k] = v; else delete next[k];
    }
    d.notes = next; d.at = this.now(); if (!Object.keys(next).length) delete this.d.drafts[id];
    this.#changed(); return {};
  }
  // Everything written about a pick, as the one note the accounts read.
  #whole(p) { const n = this.d.drafts[p.id]?.notes ?? {}; return [para(n[''], NOTE), ...p.options.map((o) => { const t = para(n[o.key], NOTE); return t && `On ${o.key}: ${t}`; })].filter(Boolean).join('\n'); }

  answer({ id, choice, notes }) {
    const p = this.#pick(id); if (!newestPicks(this.d.list).includes(p)) no('There is a newer round of this one. Answer that one.');
    if (typeof choice !== 'string' || !(p.options.some((o) => o.key === choice) || choice === 'none' || choice === 'mix')) no('That option is not there any more.');
    if (notes !== undefined) this.draft({ id, notes });
    const note = this.#whole(p);
    if (choice === 'mix' && !note) no('Write what to mix first.');
    if (note.length > NOTE) no(`All notes together are ${note.length} characters. Keep them under ${NOTE}.`);
    this.d.mine[id] = { choice, note, at: Math.max(this.now(), (this.d.mine[id]?.at ?? 0) + 1) };
    const all = Object.entries(this.d.mine).sort((x, y) => x[1].at - y[1].at); while (all.length > MOST) delete this.d.mine[all.shift()[0]];
    const name = p.options.find((o) => o.key === choice)?.name; this.squad.say('you', `You picked ${choice === 'none' ? 'none of these' : choice === 'mix' ? 'a mix' : `${choice}${name !== choice ? ` (${name})` : ''}`} for ${p.title}.`);
    this.#changed(); return {};
  }
  // What every PC gets with each sync.
  answers() { return Object.entries(this.d.mine).map(([id, m]) => ({ id, choice: m.choice, note: m.note, at: new Date(m.at).toISOString() })); }
  // Every PC that is on has asked for news since the answer.
  #sent(m) { const on = Object.values(this.squad.d.hosts).filter((h) => this.now() - h.seen < OFFLINE); return on.length > 0 && on.every((h) => h.seen > m.at); }
  tick() {
    const now = this.now();
    for (const [id, d] of Object.entries(this.d.drafts)) if (now - d.at > 60 * 1440 * MIN && !this.d.list.some((p) => p.id === id)) { delete this.d.drafts[id]; this.file.touch(); }
    this.file.flush();
  }
  /** The mockups worth looking at: those of a question that still waits, and new ones that have no question yet, newest round only (4h0).
   *  One without a question goes after three days: from before the picks, answered in a chat, they stayed for good (25 Dec). */
  shown() {
    // (a second question may use the first one's folder: its own name says the round)
    const of = new Map(this.view().flatMap((p) => p.options.map((o) => [o.mock, round(p.id).n])));
    const live = new Set(this.view().filter((p) => p.state === 'waiting').flatMap((p) => p.options.map((o) => o.mock))), asked = new Set(this.d.list.flatMap((p) => p.options.map((o) => MOCK.exec(o.mockup ?? '')?.[1])));
    const all = this.mockups.d.files, own = new Set(newestFiles(all.filter((f) => !asked.has(f.path) && (!f.made || this.now() - f.made < 3 * 1440 * MIN)))), files = all.filter((f) => live.has(f.id) || own.has(f)).map((f) => ({ ...f, round: Math.max(round(f.path.split('/').at(-2) ?? '').n, of.get(f.id) ?? 1) }));
    return { at: `${this.mockups.d.at} ${files.map((f) => f.id).join(' ')}`, left: this.mockups.d.left, old: all.length - files.length, files };
  }
  view() {
    const mock = new Map(this.mockups.d.files.map((f) => [f.path, f.id]));
    // two picks that ask the same thing: an answer to one, other than none of these, is enough (4e5)
    const said = (p) => this.d.mine[p.id] ?? p.answered, twin = (p) => { const o = p.with && !said(p) && this.d.list.find((x) => x.id === p.with), a = o && said(o); return !!a && a.choice !== 'none'; };
    return newestPicks(this.d.list).filter((p) => !twin(p)).map(({ answered, ...p }) => {
      const m = this.d.mine[p.id] ?? (answered && { ...answered, note: '' }); // said in a chat: picked just the same
      const made = Math.max(0, ...p.options.map((o) => this.mockups.d.files.find((f) => f.path === MOCK.exec(o.mockup ?? '')?.[1])?.made ?? 0));
      return { ...p, round: round(p.id).n, ...(made > 0 && { made }), options: p.options.map(({ mockup, ...o }) => { const [, file, part] = MOCK.exec(mockup ?? '') ?? []; return { ...o, ...(mock.has(file) && { mock: mock.get(file), part: part ?? '' }), ...(mockup && !mock.has(file) && { soon: true }) }; }),
        notes: { ...this.d.drafts[p.id]?.notes }, answer: m ? { choice: m.choice, note: m.note, at: m.at } : null, state: !m ? 'waiting' : p.built && p.built.at >= m.at ? 'built' : 'picked',
        ...(m && { sending: this.#sent(m) ? 'sent' : 'saved', again: !!p.built && p.built.at < m.at }) };
    });
  }
}
