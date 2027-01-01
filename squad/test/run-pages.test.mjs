import test from 'node:test'; import assert from 'node:assert'; import { parts, runsIn, saidIn, printed } from './run-pages.mjs';
const one = (id, sha, state, branch, took) => `{"name":"Phone walk","runNumber":1,"id":"${id}","workflowFilePath":".github/workflows/phone-walk.yml","runUrl":"https://github.com/a/b/actions/runs/${id}","title":"WALK","state":{${state}},"createdAt":{"timestamp":"2026-12-26T04:26:53Z"},"branch":{"name":"refs/heads/${branch}"},"timing":{"kind":"X","text":"${took}"},"description":{"linkText":"${sha.slice(0, 7)}","linkUrl":"/a/b/commit/${sha}"}}`;
test('the list page becomes runs, a running one without an end', () => {
  const a = 'a'.repeat(40), b = 'b'.repeat(40), r = runsIn(`<x>[${one(11, a, '"status":"WORKFLOW_RUN_STATUS_IN_PROGRESS"', 'walk/a3', 'In progress')},${one(10, b, '"status":"WORKFLOW_RUN_STATUS_COMPLETED","conclusion":"WORKFLOW_RUN_CONCLUSION_FAILURE"', 'walk/a2', '8m 55s')}]`);
  assert.deepEqual(r.map((x) => [x.id, x.head_sha, x.head_branch, x.status, x.conclusion, x.file]), [[11, a, 'walk/a3', 'in_progress', null, 'phone-walk.yml'], [10, b, 'walk/a2', 'completed', 'failure', 'phone-walk.yml']]);
  assert.deepEqual(runsIn('<html>nothing</html>'), []);
});
test('a run\'s page: its red lines and its counts once, no script and no other words', () => {
  assert.deepEqual(saidIn(`<script>FAIL x</script><p>FAIL the song isn&#39;t there</p><p>FAIL the song isn&#39;t there</p><b>12 passed</b><i>Sign in</i><p>radio.mjs: 3 passed, exit 1</p>`), ["FAIL the song isn't there", '12 passed', 'radio.mjs: 3 passed, exit 1']);
});
test('what the tests printed, out of the report, nested describes too, long lines cut', () => {
  const spec = (text) => ({ tests: [{ results: [{ stdout: [{ text }] }] }] });
  assert.deepEqual(printed({ suites: [{ specs: [spec('journal 1 2\n\n')], suites: [{ specs: [spec('x'.repeat(300))] }] }] }), ['journal 1 2', 'x'.repeat(240)]); assert.deepEqual(printed({}), []);
});

test('a run with all its parts comes from one question, and an answer that is not whole is not used', () => {
  let asked = 0; const node = { databaseId: 7, name: 'run / browser 6', status: 'COMPLETED', conclusion: 'FAILURE', annotations: { nodes: [{ title: 'all failures', message: 'a.spec.ts ¦ why', annotationLevel: 'FAILURE' }] }, steps: { nodes: [{ name: 'test', conclusion: 'FAILURE' }, { name: 'later', conclusion: null }] } };
  const gh = (more, nodes = [node]) => () => { asked++; return { status: 0, stdout: JSON.stringify({ data: { node: { checkRuns: { pageInfo: { hasNextPage: more }, nodes } } } }) }; };
  const a = parts('CS_1', gh(false)); assert.equal(asked, 1);
  assert.deepEqual(a.jobs, [{ id: 7, name: 'run / browser 6', status: 'completed', conclusion: 'failure', steps: [{ name: 'test', conclusion: 'failure' }, { name: 'later', conclusion: null }] }]);
  assert.deepEqual(a.words, [[{ title: 'all failures', message: 'a.spec.ts ¦ why', annotation_level: 'failure' }]]);
  assert.equal(parts('CS_1', gh(true)), null); assert.equal(parts('CS_1', gh(false, [])), null); assert.equal(parts('CS_1', () => ({ status: 1, stdout: '' })), null); assert.equal(parts(null), null);
});
