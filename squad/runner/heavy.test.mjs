import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sh = path.join(import.meta.dirname, 'heavy.sh'), skip = process.platform !== 'linux' && 'Linux only';
const run = (lock, ...a) => spawnSync(sh, a, { encoding: 'utf8', timeout: 8000, env: { ...process.env, SQUAD_HEAVY_LOCK: lock }, stdio: ['ignore', 'pipe', 'pipe'] });

test('what a job leaves running does not keep the turn', { skip }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-')), lock = path.join(d, 'l');
  try {
    const left = run(lock, 'bash', '-c', 'sleep 6 >/dev/null 2>&1 & echo done');
    assert.equal(left.stdout.trim(), 'done');
    assert.equal(run(lock, '--who').stdout.trim(), 'free');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('one at a time, says who has it, and passes the answer on', { skip }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-')), lock = path.join(d, 'l');
  try {
    assert.match(run(lock, sh, '--who').stdout, /^since \d\d:\d\d: .+, heavy\.sh/);
    assert.equal(run(lock, 'bash', '-c', 'exit 3').status, 3);
    assert.equal(run(lock).status, 2);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
