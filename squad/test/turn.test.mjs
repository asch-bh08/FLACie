// One heavy check at a time on a small PC (squad/board/lib.mjs takeTurn, 4b9).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { sleep, takeTurn } from '../board/lib.mjs';

const both = async (cores) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-')), file = path.join(dir, 'l'), said = []; let now = 0, most = 0;
  const one = () => takeTurn(async () => { most = Math.max(most, ++now); await sleep(1900); now--; return 'done'; }, { cores, file, say: (x) => said.push(x) });
  const r = await Promise.all([one(), one()]); fs.rmSync(dir, { recursive: true, force: true }); return { r, most, said };
};
test('on 4 cores the second check starts after the first, and says so once', async () => {
  const { r, most, said } = await both(4); assert.deepEqual(r, ['done', 'done']); assert.equal(most, 1); assert.equal(said.length, 1); assert.match(said[0], /--no-wait/);
});
test('a PC with cores to spare runs them side by side', async () => { const { most, said } = await both(16); assert.equal(most, 2); assert.equal(said.length, 0); });
test('a check that fails gives its turn away', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'turn-')), 'l');
  await assert.rejects(takeTurn(async () => { throw new Error('red'); }, { cores: 4, file })); assert.equal(await takeTurn(async () => 1, { cores: 4, file }), 1);
});
