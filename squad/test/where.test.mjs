import test from 'node:test'; import assert from 'node:assert/strict';
import { parts, rank, words } from '../where.mjs';

test('names and sentences come down to the same words', () => { assert.deepEqual(words('PlayingRow'), words('playing-rows')); });
test('a file falls into its named parts, each with its comment and its lines', () => {
  const p = parts('a/Rows.kt', 'package x\n\n/** The row of the song that plays. */\n@Composable\nfun PlayingRow(a: Int) {\n  draw()\n}\nprivate fun other() = 1\n');
  assert.deepEqual(p.map((x) => x.name), ['Rows', 'PlayingRow', 'other']); assert.equal(p[1].from, 3); assert.match(p[1].says, /song that plays/);
  assert.equal(parts('a.css', '.bar .play {\n color: red;\n}\n')[0].name, '.bar .play');
  assert.ok(parts('A.cs', 'public sealed class A\n{\n    public async Task<int> CountAsync(string s)\n    {\n        return await B(s);\n    }\n}').some((x) => x.name === 'CountAsync'));
});
test('the part named so comes before one that only mentions it', () => {
  const all = [{ file: 'x.kt', name: 'list', says: '', body: 'the playing row is drawn', from: 1, to: 2 }, { file: 'y.kt', name: 'PlayingRow', says: '', body: 'fun PlayingRow', from: 1, to: 2 }, { file: 'z.kt', name: 'none', says: '', body: 'x', from: 1, to: 2 }];
  assert.deepEqual(rank(all, 'playing row').map((x) => x.name), ['PlayingRow', 'list']);
});
