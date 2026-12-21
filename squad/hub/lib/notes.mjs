// The project's notes for the Brain page: kept in their own file, searched here so a phone never downloads them all.
import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from './store.mjs';
import { line } from './squad.mjs';
import { linksOf, resolver } from '../public/links.js';

const PATH = /^(?!.*(?:^|\/)\.)[\w. -]{1,100}(?:\/[\w. -]{1,100}){0,6}\.md$/;
export const okPath = (p) => typeof p === 'string' && p.length <= 200 && PATH.test(p) && !/^docs\/private(\/|$)/i.test(p);

export class Notes {
  constructor(dataDir, now = Date.now) {
    this.file = path.join(dataDir, 'notes.json'); this.now = now;
    let old = null;
    try { old = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* none yet, or damaged: the PC sends them again */ }
    this.#use(old ?? { at: 0, left: 0, notes: [] });
  }
  #use(d) {
    this.at = d.at; this.left = d.left; this.notes = d.notes;
    const find = resolver(d.notes.map((n) => n.path));
    this.index = { at: d.at, left: d.left, notes: d.notes.map((n) => ({ path: n.path, title: n.title, at: n.at, size: n.md.length, cut: n.cut, links: linksOf(n, find) })) };
  }
  // Returns how many were kept, or null when it is not a list of notes.
  set(b) {
    if (!Array.isArray(b?.notes)) return null;
    const seen = new Set(), notes = [];
    for (const n of b.notes.slice(0, 1000)) {
      if (!okPath(n?.path) || typeof n.md !== 'string' || seen.has(n.path.toLowerCase())) continue;
      seen.add(n.path.toLowerCase());
      const t = Date.parse(n.at);
      notes.push({ path: n.path, title: line(n.title, 200) || n.path.split('/').pop(), md: n.md.slice(0, 200 * 1024), cut: n.cut === true || n.md.length > 200 * 1024, at: Number.isFinite(t) ? new Date(t).toISOString() : null });
    }
    const d = { at: this.now(), left: Number.isInteger(b.left) && b.left > 0 ? b.left : 0, notes };
    writeAtomic(this.file, JSON.stringify(d));
    this.#use(d);
    return notes.length;
  }
  get(p) { return this.notes.find((n) => n.path === p) ?? null; }
  search(q) {
    const words = line(q, 100).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length) return [];
    const hits = [];
    for (const n of this.notes) {
      const head = `${n.title} ${n.path}`.toLowerCase(), body = n.md.toLowerCase();
      if (!words.every((w) => head.includes(w) || body.includes(w))) continue;
      const at = body.indexOf(words.find((w) => body.includes(w)) ?? ''), from = at < 50 ? 0 : body.indexOf(' ', at - 50) + 1;
      hits.push({ path: n.path, score: words.filter((w) => head.includes(w)).length, bit: line(n.md.slice(from, from + 150), 150).replace(/\s\S*$/, '') });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, 40).map(({ path: p, bit }) => ({ path: p, bit }));
  }
}
