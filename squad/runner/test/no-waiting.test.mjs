import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waiting } from '../../../.claude/hooks/no-waiting.mjs';

test('plain waiting is turned down, anything else runs', () => {
  for (const c of ['sleep 60', 'sleep 45; cat out.txt', 'cd x && sleep 2m', 'sleep 10; ls; sleep 15', 'for i in 1 2 3; do gh run view 5; sleep 10; done', 'until grep -q ok f; do sleep 5; done', 'Start-Sleep -Seconds 90', 'timeout 595 gh run watch 5 -i 60; ls', 'cd x && gh run watch 5']) assert.notEqual(waiting(c), '', c);
  for (const c of ['sleep 3; tail out.txt', 'git commit -m "no more sleep 60 here"', "cat > a.mjs <<'E'\nsleep 60\nE\nnode a.mjs", 'node walk.mjs --sleep 60', 'for f in *; do echo $f; done', 'grep -n "sleep 600" a.sh', 'git commit -m "no gh run watch here"', 'until curl -s x; do sleep 1; done']) assert.equal(waiting(c), '', c);
  assert.equal(waiting('sleep 600', true), ''); assert.equal(waiting('gh run watch 5', true), '');
  assert.equal(waiting(undefined), '');
});
