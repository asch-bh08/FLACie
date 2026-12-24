// The Tools room (4h1): jobs the owner starts from the Hub. A fixed list; the PC that keeps the list does them (../runner/tools.mjs). The two release buttons (4h9) go only when that PC says every test passed on this very code, and it looks again itself (../runner/release.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { Refused, line } from './squad.mjs';
import { JsonFile, writeAtomic } from './store.mjs';

export const PAGES = { '/': 'Home', '/library': 'Library', '/songs': 'Songs', '/albums': 'Albums', '/artists': 'Artists', '/playlists': 'Playlists', '/favorites': 'Liked songs', '/search': 'Search', '/radio': 'Radio', '/stations': 'Stations', '/retro': 'Retro', '/settings': 'Settings' };
export const SIZES = { phone: 'Phone', '320x640': 'Smallest phone', '820x1180': 'Tablet', desktop: 'PC', '1920x1080': 'Big screen' };
export const WALKS = { smoke: 'The main things', playlists: 'Playlists', search: 'Search', offline: 'Offline', 'now-playing': 'Now Playing', radio: 'Radio', retro: 'Retro', dj: 'The DJ', page: 'Album and playlist pages' };
const NAMES = { tests: 'All tests', sizes: 'Every page at every size', walk: 'Phone walk', picture: 'Picture', web: 'Release the website', beta: 'Release a beta' }, MIN = 60_000, KEEP = 12, BAD = ['failure', 'timed_out', 'startup_failure'];
const no = (m) => { throw new Refused(m); }, has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
export class Tools {
  constructor({ squad, flow, dataDir, now = Date.now }) {
    Object.assign(this, { squad, flow, now }); this.file = new JsonFile(dataDir, 'tools.json', () => ({ jobs: [] })); this.d = this.file.data;
    this.pics = path.join(dataDir, 'tool-pics'); fs.mkdirSync(this.pics, { recursive: true, mode: 0o700 }); this.ready = null; squad.onTool = (id, ok, out) => this.answered(id, ok, out);
  }
  #host() { return Object.entries(this.squad.d.hosts).find(([, h]) => h.can.includes('board') && this.now() - h.seen < MIN)?.[0] ?? null; }
  #save() { this.file.touch(); this.file.flush(); this.squad.onChange(); }
  start(b) {
    const t = b.tool; if (!has(NAMES, t)) no('Pick one of the tools.');
    if (t === 'walk' && !has(WALKS, b.walk)) no('Pick one of the walks.');
    if (t === 'picture' && !(has(PAGES, b.page) && has(SIZES, b.size))) no('Pick a page and a size.');
    if (this.d.jobs.some((j) => j.tool === t && ['sent', 'going'].includes(j.state))) no(`${NAMES[t]}: one is still going.`);
    const rel = ['web', 'beta'].includes(t), may = rel && this.may()?.[t];
    if (rel) { if (!may?.ok) no(may?.why ?? 'It is not known yet whether the tests passed.'); if (b.key !== may.key) no('The code changed. Look again and confirm once more.'); if (this.d.jobs.some((j) => ['web', 'beta'].includes(j.tool) && j.state === 'sent')) no('Another release is still going.'); }
    const host = this.#host(); if (!host) no('The PC that does this is off.');
    const more = t === 'walk' ? { walk: b.walk } : t === 'picture' ? { page: b.page, size: b.size } : rel ? { key: may.key } : {}, id = this.squad.send(host, null, 'tool', { tool: t, ...more });
    this.d.jobs.unshift({ id, tool: t, name: t === 'walk' ? `${NAMES.walk}: ${WALKS[b.walk]}` : t === 'picture' ? `${PAGES[b.page]}, ${SIZES[b.size]}` : t === 'beta' ? `Beta b149.${may.n}` : t === 'web' ? 'The website' : NAMES[t], host, state: 'sent', at: this.now(), code: null, branch: null, run: null, failed: [], out: null });
    for (const j of this.d.jobs.splice(KEEP)) fs.rmSync(path.join(this.pics, j.id), { force: true });
    this.#save(); return { notes: [] };
  }
  /** The PC's answer: a picture is done with that, the rest goes on at GitHub. */
  answered(id, ok, out) {
    const j = this.d.jobs.find((x) => x.id === id); if (!j) return; const m = /^(started|same|picture|released) ([0-9a-f]{7,40})(?: ([\w./-]{1,80}))?$/.exec(out ?? '');
    if (!ok || !m) Object.assign(j, { state: 'failed', out: line(out, 300) || 'It did not work.', end: this.now() });
    else if (['picture', 'released'].includes(m[1])) Object.assign(j, { state: 'done', code: m[2], end: this.now() });
    else Object.assign(j, { state: 'going', code: m[2], branch: m[3] ?? null, same: m[1] === 'same', from: this.now() });
    this.#save(); this.look();
  }
  /** Follows the runs at GitHub, as the PC with the list reports them every two minutes. */
  look() {
    let moved = false; const set = (j, o) => { if (Object.entries(o).some(([k, v]) => JSON.stringify(j[k]) !== JSON.stringify(v))) { Object.assign(j, o); moved = true; } };
    for (const j of this.d.jobs) {
      if (j.state === 'sent' && this.now() - j.at > (['web', 'beta'].includes(j.tool) ? 270 : 75) * MIN) { set(j, { state: 'failed', out: ['web', 'beta'].includes(j.tool) ? 'The PC never answered. Look whether it went out before trying again.' : 'The PC never answered.', end: this.now() }); continue; }
      if (j.state !== 'going') continue;
      const r = this.flow.d.runs.filter((x) => x.branch === j.branch && (j.same || x.at >= j.from - 3 * MIN)).sort((x, y) => y.at - x.at)[0];
      if (!r) { if (this.now() - j.from > 30 * MIN) set(j, { state: 'failed', out: j.same ? 'This very code was tested more than a day ago; nothing is new since.' : 'GitHub never started it.', end: this.now() }); continue; }
      set(j, { run: r.id, busy: r.state === 'in_progress' }); if (r.state === 'success') set(j, { state: 'done', end: this.now() });
      else if (BAD.includes(r.state)) set(j, { state: 'failed', failed: r.failed, end: this.now() }); else if (r.state === 'cancelled') set(j, { state: 'failed', out: 'It was cancelled.', end: this.now() });
    }
    if (moved) this.#save();
  }
  /** From the PC with the list, at every sync. Old news counts as no. */
  setReady(host, r) {
    if (!r || typeof r !== 'object' || !this.squad.d.hosts[host]?.can.includes('board')) return; const one = (x) => ({ ok: x?.ok === true && typeof x.key === 'string', why: line(x?.why, 200) || null, key: line(x?.key, 60) || null, n: Number.isInteger(x?.n) ? x.n : null });
    this.ready = { at: this.now(), code: line(r.code, 12) || null, web: one(r.web), beta: one(r.beta) };
  }
  may() { return this.ready && this.now() - this.ready.at < MIN ? { web: this.ready.web, beta: this.ready.beta, code: this.ready.code } : null; }
  put(host, id, img) { const j = this.d.jobs.find((x) => x.id === id && x.host === host && x.tool === 'picture' && x.state === 'sent'); if (!j) return false; writeAtomic(path.join(this.pics, j.id), img); j.pic = true; this.#save(); return true; }
  pic(id) { const j = this.d.jobs.find((x) => x.id === id && x.pic); try { return j ? fs.readFileSync(path.join(this.pics, j.id)) : null; } catch { return null; } }
  view() { return { on: !!this.#host(), may: this.may(), pages: PAGES, sizes: SIZES, walks: WALKS, jobs: this.d.jobs.map(({ host, branch, from, same, ...j }) => j) }; }
}
