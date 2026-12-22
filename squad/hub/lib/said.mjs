// What the owner said, wherever it was said: the Hub's own boxes, a chat on a PC, the managing chat. One feed, and every PC gets it with each sync,
// so every account knows it. It lives only here and in each PC's state folder, never in the repo.
import { randomUUID } from 'node:crypto';
import { Refused, line, para } from './squad.mjs';
import { JsonFile } from './store.mjs';

const QID = /^[0-9][a-z][0-9][a-z]?$/, KEEP = 14 * 86400_000, ALL = 150, OUT = 40;

export class Said {
  constructor({ squad, dataDir, now = Date.now }) {
    Object.assign(this, { squad, now }); this.file = new JsonFile(dataDir, 'said.json', () => ({ list: [] })); this.d = this.file.data;
  }
  // where: how it came in. to: the chat that already has it. item: the board item. means: one plain line, when somebody worked it out.
  add({ where, to = null, item = null, text, means = '' }) {
    const words = para(text ?? '', 2000); if (!words) throw new Refused('Nothing was said.');
    const id = QID.test(item ?? '') ? item : null, old = this.d.list.findLast((x) => x.text === words && this.now() - x.at < 3600_000);
    if (old) { old.item ??= id; old.means ||= line(means, 400); } // the same words again: said once, but now sorted
    else this.d.list.push({ id: randomUUID(), at: this.now(), where: line(where, 60), to, item: id, text: words, means: line(means, 400) });
    while (this.d.list.length > ALL) this.d.list.shift();
    // Whoever is on that very item hears it now, not before its next item.
    if (id) for (const a of this.squad.list) if (a.item === id && a.id !== to && !(old && old.item === id && old.told)) try { this.squad.tell(a.id, `The owner said this about ${id}, which you are on:\n\n${words}${means ? `\n\nWhat it means: ${line(means, 400)}` : ''}`, 'flow'); } catch (e) { if (!(e instanceof Refused)) throw e; }
    if (id) (old ?? this.d.list.at(-1)).told = true;
    this.file.touch(); this.file.flush(); this.squad.onChange(); return {};
  }
  // For the PCs: the newest, oldest first.
  out() { return this.d.list.slice(-OUT).map(({ id, at, where, to, item, text, means }) => ({ id, at, where, to, item, text, means })); }
  view() { return this.out().reverse(); }
  tick() { const n = this.d.list.length; this.d.list = this.d.list.filter((x) => this.now() - x.at < KEEP); if (this.d.list.length !== n) this.file.touch(); this.file.flush(); }
}
