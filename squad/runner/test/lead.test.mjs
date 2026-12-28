import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lead } from '../lead.mjs';

test("the managing chat's helpers: busy ones, finished ones for ten minutes, no secrets (4t0)", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lead-')), dir = path.join(home, '.claude/projects/C--Work'), sub = path.join(dir, 'chat1/subagents'), now = Date.now(); fs.mkdirSync(sub, { recursive: true });
  assert.equal(lead('C:/Work', { home, now }), null);
  fs.writeFileSync(path.join(dir, 'chat1.jsonl'), '{}');
  const add = (id, meta, text, min) => { fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify(meta)); const f = path.join(sub, `agent-${id}.jsonl`); fs.writeFileSync(f, `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })}\n{"type":"user"}\n`); fs.utimesSync(f, new Date(now - min * 6e4), new Date(now - min * 6e4)); };
  add('a', { description: 'Repair the walks' }, 'Two left', 2); add('b', { description: 'Finished now', finished: true }, 'Done', 5); add('c', { description: 'Finished long ago', finished: true }, 'Done', 20); add('d', { description: 'Left behind' }, 'x', 90); add('e', { description: 'Key' }, 'SECRET', 1);
  const l = lead('C:/Work', { home, now, secret: (t) => t.includes('SECRET') });
  assert.deepEqual(l.helpers.map((h) => [h.name, h.last, h.done]), [['Finished now', 'Done', true], ['Repair the walks', 'Two left', false], ['Key', '(hidden)', false]]);
  assert.equal(lead('C:/Work', { home, now: now + 13 * 36e5 }), null); fs.rmSync(home, { recursive: true });
});
