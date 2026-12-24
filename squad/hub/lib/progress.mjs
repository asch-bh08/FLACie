// The Progress room (4h3): the measured numbers per version, as the PC with the list read them from the repo (../board/bench-read.mjs). Checked here, never changed.
import { line } from './squad.mjs';
import { JsonFile } from './store.mjs';

const KINDS = ['start', 'open', 'scroll', 'memory', 'tests', 'size', 'other'], text = (v, n) => line(v, n) || null, list = (v, n) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object').slice(0, n);
export class Progress {
  constructor({ squad, dataDir }) { this.squad = squad; this.file = new JsonFile(dataDir, 'progress.json', () => ({ versions: [], tools: [] })); this.d = this.file.data; }
  // Left out: nothing changes.
  set(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.versions)) return;
    const next = {
      versions: list(p.versions, 40).filter((v) => ['web', 'phone'].includes(v.app) && text(v.name, 40)).map((v) => ({ app: v.app, name: line(v.name, 40), rows: list(v.rows, 120).filter((r) => KINDS.includes(r.kind) && text(r.what, 200)).map((r) => ({
        kind: r.kind, what: line(r.what, 200), before: text(r.before, 200), after: text(r.after, 200), was: text(r.was, 40), on: text(r.on, 80), part: text(r.part, 120), why: text(r.why, 300), how: text(r.how, 600), by: text(r.by, 40), says: ['better', 'worse', 'same'].includes(r.says) ? r.says : null })) })),
      tools: list(p.tools, 60).map((t) => ({ day: text(t.day, 20), waste: text(t.waste, 400), built: text(t.built, 400), before: text(t.before, 300), after: text(t.after, 300) })),
    };
    if (JSON.stringify(next) === JSON.stringify({ versions: this.d.versions, tools: this.d.tools })) return; Object.assign(this.d, next); this.file.touch(); this.squad.onChange();
  }
  view() { return { versions: this.d.versions, tools: this.d.tools }; }
}
