// The project's notes for the Brain page: kept in their own file, searched here so a phone never downloads them all.
import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from './store.mjs';
import { createHash } from 'node:crypto';
import { Refused, line } from './squad.mjs';
import { linksOf, resolver } from '../public/links.js';

const PATH = /^(?!.*(?:^|\/)\.)[\w. -]{1,100}(?:\/[\w. -]{1,100}){0,6}\.md$/;
export const okPath = (p) => typeof p === 'string' && p.length <= 200 && PATH.test(p) && (!/^docs\/private(\/|$)/i.test(p) || mine(p));

// Notes written here live in one folder that git ignores, and are never on the public side. The same checks run again on the PC, in ../board/note-op.mjs.
const MINE = /^docs\/private\/notes\/(?!(?:con|prn|aux|nul|com\d|lpt\d)\.md$)[A-Za-z0-9](?:[\w -]{0,78}[\w-])?\.md$/i;
export const mine = (p) => typeof p === 'string' && MINE.test(p) && p.startsWith('docs/private/notes/') && p.endsWith('.md');
export const NOTE_MAX = 200 * 1024;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY|sk-ant-[A-Za-z0-9_-]{10}|gh[pousr]_[A-Za-z0-9]{20}|github_pat_[A-Za-z0-9_]{20}|tskey-[A-Za-z0-9-]{10}|AKIA[0-9A-Z]{16}/;
export const hash = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
// The first line that says something, without the marks: what a note is about, in one glance.
export function firstLine(md) {
  let code = false, top = md.startsWith('---\n');
  for (const [i, raw] of md.slice(0, 6000).split('\n').entries()) {
    if (top) { if (i && raw.trim() === '---') top = false; continue; }
    if (/^\s*(```|~~~)/.test(raw)) { code = !code; continue; }
    if (code || /^\s*(#{1,6}\s|\||[-=*_]{3,}\s*$|<!--|<)/.test(raw)) continue;
    const t = line(raw.slice(0, 1000).replace(/^\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?(?:\[[ x~?]\]\s*)?/i, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, a, b) => b || a).replace(/[*`]|__/g, ''), 1000);
    if (/[\p{L}\p{N}]/u.test(t)) return t.length > 160 ? t.slice(0, 160).replace(/\s+\S*$/, '') : t;
  }
  return '';
}
const no = (m) => { throw new Refused(m); };

export class Notes {
  constructor(dataDir, now = Date.now) {
    this.file = path.join(dataDir, 'notes.json'); this.now = now;
    let old = null;
    try { old = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* none yet, or damaged: the PC sends them again */ }
    this.own = path.join(dataDir, 'notes-own.json'); this.wrote = new Map(); // path -> a note written here that the PC's list does not have yet
    try { for (const x of JSON.parse(fs.readFileSync(this.own, 'utf8'))) if (mine(x.path)) this.wrote.set(x.path, x); } catch { /* none */ }
    this.#use(old ?? { at: 0, left: 0, notes: [] });
  }
  #keep() { writeAtomic(this.own, JSON.stringify([...this.wrote.values()])); this.#index(); }

  // Checks a note and hands it to `send`, which gives back the id of the command that carries it to the PC.
  save({ path: p, text, base }, send) {
    if (!mine(p)) no('Use a short name with letters, numbers, spaces and dashes.');
    if (typeof text !== 'string' || !text.trim()) no('The note is empty.');
    const md = `${text.toWellFormed().replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trimEnd()}\n`;
    if (Buffer.byteLength(md) > NOTE_MAX) no('That note is too long. Keep it under 200 KB.');
    if (SECRET.test(md)) no('That looks like a password or key. Keep those out of notes. It was not saved.');
    if (typeof base !== 'string' || !/^([0-9a-f]{64})?$/.test(base)) no('Open the note again first.');
    const twin = [...this.pc.map((n) => n.path), ...this.wrote.keys()].find((x) => x.toLowerCase() === p.toLowerCase());
    const again = this.wrote.get(p)?.status === 'failed' && !this.pc.some((n) => n.path === p); // a new note the PC refused: try it again
    if (twin && (twin !== p || (!base && !again))) no('There is already a note with that name.');
    if (this.pc.find((n) => n.path === p)?.cut) no('That note is too long to change here.');
    if (!this.wrote.has(p) && this.wrote.size >= 200) no('Too many new notes are waiting for the PC.');
    const cmd = send({ op: 'save', path: p, text: md, base });
    this.wrote.set(p, { path: p, md, base, cmd, status: 'pending', out: '', at: new Date(this.now()).toISOString() });
    this.#keep();
    return { path: p };
  }
  // The PC answered. A refused note keeps its text here, so nothing typed is lost.
  answered(cmd, ok, out) {
    const w = [...this.wrote.values()].find((x) => x.cmd === cmd);
    if (!w) return;
    Object.assign(w, { status: ok ? 'done' : 'failed', out: ok ? '' : out ? `${out[0].toUpperCase()}${out.slice(1).replace(/[.\s]+$/, '')}.` : 'The PC could not save it.' });
    this.#keep();
  }
  forget(p) { if (this.wrote.get(p)?.status !== 'failed') no('Only a note that was not saved can be thrown away.'); this.wrote.delete(p); this.#keep(); return {}; }
  #use(d) { this.at = d.at; this.left = d.left; this.pc = d.notes; this.#index(); }
  // Two lists: with Tailscale everything, on the public side none of the private ones.
  #index() {
    const build = (own, open) => {
      const by = new Map(this.pc.filter((n) => !open || !mine(n.path)).map((n) => [n.path, n]));
      for (const w of own) by.set(w.path, { path: w.path, title: (/^#{1,3}\s+(.+)$/m.exec(w.md)?.[1] ?? w.path.split('/').pop().slice(0, -3)).replace(/[*_`]/g, '').trim().slice(0, 200), md: w.md, at: w.at, cut: false, ...(w.status !== 'done' && { saving: w.status }) });
      const notes = [...by.values()].sort((a, b) => (b.saving ? 1 : 0) - (a.saving ? 1 : 0) || (b.at ?? '').localeCompare(a.at ?? '')), find = resolver(notes.map((n) => n.path));
      return { notes, index: { at: this.stamp, left: this.left, notes: notes.map((n) => ({ path: n.path, title: n.title, at: n.at, size: n.md.length, cut: n.cut, first: firstLine(n.md), links: linksOf(n, find), ...(mine(n.path) && { private: true }), ...(n.saving && { saving: n.saving }) })) } };
    };
    this.stamp = Math.max(this.at, (this.stamp ?? 0) + 1, this.now()); // changes with every change, so open pages fetch the list again
    const own = [...this.wrote.values()];
    this.full = build(own); this.open = build([], true);
  }
  side(tailnet) { return tailnet ? this.full : this.open; }
  // Returns how many were kept, or null when it is not a list of notes.
  set(b) {
    if (!Array.isArray(b?.notes)) return null;
    const seen = new Set(), notes = [];
    for (const n of b.notes.slice(0, 1000)) {
      if (!okPath(n?.path) || typeof n.md !== 'string' || seen.has(n.path.toLowerCase())) continue;
      seen.add(n.path.toLowerCase());
      const t = Date.parse(n.at);
      notes.push({ path: n.path, title: line(n.title, 200) || n.path.split('/').pop(), md: n.md.slice(0, NOTE_MAX), cut: n.cut === true || n.md.length > NOTE_MAX, at: Number.isFinite(t) ? new Date(t).toISOString() : null });
    }
    const d = { at: this.now(), left: Number.isInteger(b.left) && b.left > 0 ? b.left : 0, notes };
    writeAtomic(this.file, JSON.stringify(d));
    for (const n of notes) if (this.wrote.get(n.path)?.status === 'done') this.wrote.delete(n.path); // the PC's own copy takes over
    this.#use(d); this.#keep();
    return notes.length;
  }
  get(p, tailnet = true) {
    const n = this.side(tailnet).notes.find((x) => x.path === p);
    if (!n) return null;
    const w = tailnet ? this.wrote.get(p) : null, pc = this.pc.find((x) => x.path === p);
    if (!tailnet || !mine(p) || n.cut) return n;
    // What the next save builds on: normally the text shown; after a refused save, the PC's own text.
    const failed = w?.status === 'failed', base = failed ? (pc ? hash(pc.md) : '') : hash(n.md);
    return { ...n, edit: true, base, ...(failed && { out: w.out, moved: base !== w.base }) };
  }
  search(q, tailnet = true) {
    const words = line(q, 100).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length) return [];
    const hits = [];
    for (const n of this.side(tailnet).notes) {
      const head = `${n.title} ${n.path}`.toLowerCase(), body = n.md.toLowerCase();
      if (!words.every((w) => head.includes(w) || body.includes(w))) continue;
      const at = body.indexOf(words.find((w) => body.includes(w)) ?? ''), from = at < 50 ? 0 : body.indexOf(' ', at - 50) + 1;
      hits.push({ path: n.path, score: words.filter((w) => head.includes(w)).length, bit: line(n.md.slice(from, from + 150), 150).replace(/\s\S*$/, '') });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, 40).map(({ path: p, bit }) => ({ path: p, bit }));
  }
}
