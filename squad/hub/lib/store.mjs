// Small JSON files, written to a temp file and renamed so a crash never leaves half a file.
import fs from 'node:fs';
import path from 'node:path';

export function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; // Windows: a scanner may hold it
    }
  }
}

export class JsonFile {
  constructor(dir, name, empty) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = path.join(dir, name);
    // A damaged file must stop the start, not silently reset the lockouts or the second step.
    this.data = fs.existsSync(this.file) ? { ...empty(), ...JSON.parse(fs.readFileSync(this.file, 'utf8')) } : empty();
    this.dirty = false;
  }
  touch() { this.dirty = true; }
  save() { this.dirty = false; writeAtomic(this.file, JSON.stringify(this.data)); }
  flush() { if (this.dirty) this.save(); }
}

// Objects keyed by outside text: no prototype, so "constructor" is never "found".
export const dict = (o) => Object.assign(Object.create(null), o);
