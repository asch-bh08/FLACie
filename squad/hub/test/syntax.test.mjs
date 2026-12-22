// Every script of the page must load: one clashing name leaves the whole Hub blank.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const dir = new URL('../public/', import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
  test(`${f} loads`, () => {
    const r = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: readFileSync(new URL(f, dir)), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  });
}
