import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';

// 4r7: from the tap to the sound of a song that comes from a service, on a line of 40 and of 150 ms, against a pretend finder (0.5 to 1.4 s for a new song) and a pretend upload:
// tools/loadtest/service-starts-web.mjs. The figures are printed (they depend on the machine); what is held to here is that a song made ready in view starts without the finder.
test('a service\'s song made ready in view starts well before the finder could answer', async () => {
  test.setTimeout(600_000);
  const taps = process.env.SERVICE_TAPS || '5', p = spawn(process.execPath, ['../../tools/loadtest/service-starts-web.mjs', '--server', process.env.SMOKE_PUB || '.pub-smoke', '--taps', taps, '--say', '1'], { cwd: __dirname, windowsHide: true });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  expect(await new Promise((ok) => p.on('exit', ok)), out.slice(-2000)).toBe(0);
  console.log('\n' + out.trim());
  expect(out).not.toContain('NEVER SOUNDED');
  // the start was read as the finger went down: once the page plays it, no more trip along the line is waited for
  const [, page, sound] = /\| 150 ms \| ready \|.*?page plays (\d+).*?SOUND (\d+)/.exec(out)!.map(Number); expect(sound - page).toBeLessThan(140);
  const ready = [...out.matchAll(/\| ready \|.*?SOUND (\d+)/g)].map((m) => Number(m[1]));
  expect(ready).toHaveLength(2);
  expect(Math.max(...ready)).toBeLessThan(process.env.CI ? 1500 : 900);   // (a busy machine; on a free one 0.2 to 0.5 s)
});
