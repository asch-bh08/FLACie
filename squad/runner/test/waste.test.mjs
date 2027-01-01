import test from 'node:test'; import assert from 'node:assert'; import { job, report, sum } from '../waste.mjs';
const T = (m) => new Date(Date.UTC(2026, 0, 1, 0, m)).toISOString();
const ask = (id, command, m) => ({ type: 'assistant', timestamp: T(m), message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
const got = (id, content, m, is_error) => ({ type: 'user', timestamp: T(m), message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
test('the same job has one name, whatever the folder', () => {
  assert.equal(job('Bash', { command: 'cd /c/wt/x && node squad/test/check.mjs --here 1b' }), 'check.mjs'); assert.equal(job('Bash', { command: 'sleep 300; echo hi' }), 'sleep');
  assert.equal(job('Bash', { command: 'cd /c/x; dotnet build src' }), 'dotnet build'); assert.equal(job('Read', {}), 'Read');
});
test('waiting, text and failures are summed; older ones are left out', () => {
  const r = sum([ask('0', 'sleep 9', 1), got('0', '', 9), ask('1', 'sleep 600', 20), got('1', 'x'.repeat(40000), 40), ask('2', 'sleep 5', 41), got('2', 'no', 42, true), ask('3', 'sleep 5', 43)], Date.parse(T(15)));
  assert.deepEqual(r.jobs.map((j) => [j.name, j.times, j.minutes, Math.round(j.tokens), j.failed]), [['sleep', 2, 21, 10001, 1]]);
  assert.match(report(r.jobs, r.read), /21 min in 2 {2}sleep/);
});
test('calls sent side by side share the one wait', () => {
  const two = (id, command) => { const e = ask(id, command, 1); e.message.id = 'm1'; return e; };
  const r = sum([two('0', 'node check.mjs'), two('1', 'sed -n 1p x'), got('0', '', 11), got('1', '', 11)]);
  assert.deepEqual(r.jobs.map((j) => [j.name, j.minutes]), [['check.mjs', 5], ['sed', 5]]);
});
