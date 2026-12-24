// The project's mockups. Each is a whole page of someone's code, so the server sends it with a policy that gives it no origin and no network.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from './store.mjs';
import { line } from './squad.mjs';

const PATH = /^(?!.*(?:^|\/)\.)(?:design|docs)\/[\w. -]{1,100}(?:\/[\w. -]{1,100}){0,8}\.html$/;
const ONE = 2 << 20, ALL = 20 << 20;
export const SANDBOX = "sandbox allow-scripts; default-src 'unsafe-inline' data: blob:; connect-src 'none'; form-action 'none'";

export class Mockups {
  constructor(dataDir, now = Date.now) {
    this.dir = path.join(dataDir, 'mockups'); this.now = now;
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.d = { at: 0, left: 0, files: [] };
    try { this.d = JSON.parse(fs.readFileSync(path.join(this.dir, 'index.json'), 'utf8')); } catch { /* none yet */ }
  }
  // Returns how many were kept, or null when it is not a list.
  set(b) {
    if (!Array.isArray(b?.files)) return null;
    const files = [], at = this.now(), seen = new Set(); let room = ALL, left = 0;
    for (const f of b.files.slice(0, 500)) {
      if (!f || typeof f.path !== 'string' || f.path.length > 300 || !PATH.test(f.path) || /^docs\/private(\/|$)/i.test(f.path) || typeof f.html !== 'string' || seen.has(f.path)) continue;
      const size = Buffer.byteLength(f.html);
      if (size > ONE || size > room) { left++; continue; }
      room -= size; seen.add(f.path);
      const id = randomUUID();
      fs.writeFileSync(path.join(this.dir, `${id}.html`), f.html, { mode: 0o600 });
      files.push({ id, path: f.path, title: line(f.title, 160) || f.path.split('/').pop(), made: Number.isInteger(f.at) && f.at > 0 && f.at <= at ? f.at : null });
    }
    this.d = { at, left, files };
    writeAtomic(path.join(this.dir, 'index.json'), JSON.stringify(this.d));
    const keep = new Set(files.map((f) => `${f.id}.html`));
    for (const f of fs.readdirSync(this.dir)) if (f.endsWith('.html') && !keep.has(f)) fs.rmSync(path.join(this.dir, f), { force: true });
    return files.length;
  }
  read(id) { return this.d.files.some((f) => f.id === id) ? fs.readFileSync(path.join(this.dir, `${id}.html`)) : null; }
}
