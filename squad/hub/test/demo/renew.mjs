// An open Hub tab loads a new version by itself, and not while something is being written (4o3). node test/demo/renew.mjs  (made-up data; needs Playwright from ipodsync/tests/web-smoke)
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAIL, web } from '../helpers.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), { chromium } = createRequire(path.join(here, '../../../../ipodsync/tests/web-smoke/package.json'))('@playwright/test');
const after = [], w = await web({ after: (f) => after.push(f) }), sid = await w.signIn();
// in front of it, a stand-in that can say another version is out, as after an update
let other = false;
const front = http.createServer((q, s) => {
  const r = http.request(w.base + q.url, { method: q.method, headers: { ...q.headers, ...TAIL, cookie: sid } }, (a) => {
    s.writeHead(a.statusCode, a.headers); a.on('data', (b) => s.write(other ? Buffer.from(String(b).replace(/"page":"[0-9a-f]{12}"/, '"page":"ffffffffffff"')) : b)); a.on('end', () => s.end());
  }); r.on('error', () => s.destroy()); q.pipe(r); s.on('close', () => r.destroy());
});
await new Promise((r) => front.listen(0, '127.0.0.1', r));
const b = await chromium.launch(), p = await b.newPage(); let loads = 0; p.on('load', () => loads++);
const said = (ok, words) => { console.log(`${ok ? 'ok' : 'NOT OK'}: ${words}`); if (!ok) process.exitCode = 1; };
try {
  await p.goto(`http://127.0.0.1:${front.address().port}/hub`); await p.waitForTimeout(2500);
  const box = p.locator('textarea:visible, input[type=text]:visible, input:not([type]):visible').first();
  await box.fill('half a sentence');
  const cut = async () => { other = true; front.closeAllConnections(); await p.waitForTimeout(9000); };
  await cut(); await p.waitForTimeout(14_000);
  said(loads === 1 && await box.inputValue() === 'half a sentence', `with words not sent the page stays (${loads} load)`);
  await box.fill(''); other = false; await p.waitForTimeout(21_000);
  said(loads === 2, `emptied, it loads the new version in a quiet moment (${loads} loads)`);
  await p.waitForTimeout(6000); said(loads === 2, 'and only once');
} finally { await b.close(); front.close(); front.closeAllConnections(); for (const f of after) await f(); }
