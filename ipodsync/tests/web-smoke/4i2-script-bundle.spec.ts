import { test, expect, Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The page opens with less to fetch and fewer questions (4i2, 24 Dec): its scripts come joined and without their comments, Blazor's own script and the web
// fonts are kept by the browser for good, and the live connection asks nothing it already knows.
test.use({ locale: 'en-GB' });
const src = fs.readFileSync(path.join(__dirname, '../../src/FLACie.Server/LookBundles.cs'), 'utf8');
const names = [...src.match(/ Scripts = \[([^;]*)\];/)![1].matchAll(/"([^"]+\.js)"/g)].map((m) => m[1]);

/** What a real parser (the one inside Node) reads in a script: every word of it, and where a line's end stands before one. */
function words(js: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'words-')), file = path.join(dir, 'a.js'); fs.writeFileSync(file, js);
  const read = `const a = require('internal/deps/acorn/acorn/dist/acorn'), s = require('fs').readFileSync(process.argv[1], 'utf8'), out = [], o = { ecmaVersion: 'latest', sourceType: 'script' };
    a.parse(s, { ...o, onToken: (t) => out.push(t.type.label + ' ' + (t.type.label === 'template' ? s.slice(t.start, t.end) : t.value instanceof Object ? t.value.pattern + '/' + t.value.flags : String(t.value))) });
    const shape = (n) => Array.isArray(n) ? n.map(shape) : n && typeof n === 'object' && !(n instanceof RegExp) ? Object.fromEntries(Object.entries(n).filter(([k]) => k !== 'start' && k !== 'end' && k !== 'raw').map(([k, v]) => [k, shape(v)])) : typeof n === 'bigint' || n instanceof RegExp ? String(n) : n;
    const body = a.parse(s, o).body.filter((n) => n.type !== 'EmptyStatement').map(shape);
    process.stdout.write(JSON.stringify({ words: out, tree: require('crypto').createHash('sha256').update(JSON.stringify(body)).digest('hex'), parts: body.length }));`;
  try { return JSON.parse(execFileSync(process.execPath, ['--expose-internals', '-e', read, file], { encoding: 'utf8', maxBuffer: 1 << 28 })) as { words: string[]; tree: string; parts: number }; }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 });
}

test('the joined script is the same program as the separate files', async ({ page, request }) => {
  await page.goto('/login');
  const joined = (await page.locator('script[src]').evaluateAll((l) => l.map((x) => x.getAttribute('src')!))).filter((s) => /^page\./.test(s));
  expect(joined).toHaveLength(1);
  const answer = await request.get('/' + joined[0]);
  expect(answer.headers()['content-type']).toContain('text/javascript'); expect(answer.headers()['cache-control']).toContain('immutable');
  const files: string[] = []; for (const n of names) files.push(await (await request.get('/' + n)).text());
  const one = words(await answer.text()), apart = words(files.map((f) => f + '\n;\n').join(''));
  expect(apart.words.length).toBeGreaterThan(50_000);
  expect(one.words.length).toBe(apart.words.length);
  expect(one.words.filter((w, k) => w !== apart.words[k])).toEqual([]);
  expect(one.parts).toBe(apart.parts); expect(one.tree).toBe(apart.tree);   // (and read as the same statements: a line's end lost or won would show here)
});

test('every font of the joined styles is there under its lasting address, and the first ones come with the styles', async ({ page, request }) => {
  await page.goto('/login');
  const early = await page.locator('link[rel=preload][as=font]').evaluateAll((l) => l.map((x) => x.getAttribute('href')!)); expect(early).toHaveLength(4);
  const css = (await Promise.all((await page.locator('link[rel=stylesheet]').evaluateAll((l) => l.map((x) => (x as HTMLLinkElement).href))).map(async (h) => (await request.get(h)).text()))).join('\n');
  const fonts = [...new Set([...css.matchAll(/url\(["']?([^)"']+\.woff2)/g)].map((m) => m[1]))]; expect(fonts.length).toBeGreaterThan(4);
  for (const f of early) expect(fonts).toContain(f);   // (another address would be fetched twice)
  for (const f of fonts) { const r = await request.get('/' + f); expect(r.status(), f).toBe(200); expect(f).toMatch(/\.[0-9a-f]{12}\.woff2$/); expect((await r.body()).subarray(0, 4).toString()).toBe('wOF2'); expect(r.headers()['cache-control'], f).toContain('immutable'); }
});

test('a second visit asks for no script, style or font again, and connects without asking how', async ({ page }) => {
  await signIn(page);
  await page.goto('/library'); await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 }); await page.waitForLoadState('load');
  const asked: string[] = []; page.on('request', (r) => { if (/_blazor/.test(r.url())) asked.push(new URL(r.url()).pathname); });
  await page.goto('/library'); await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 });
  const fetched = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\.(js|css|woff2)$/.test(e.name) && (e as PerformanceResourceTiming).transferSize > 0).map((e) => e.name));
  expect(fetched).toEqual([]);
  expect(asked).toEqual([]);
});

test('where WebSockets stop getting through, the page is live again by itself', async ({ page }) => {
  await signIn(page);
  expect(await page.evaluate(() => localStorage.getItem('flacie.ws'))).toBe('1');
  await page.addInitScript(() => {   // a proxy that lets none through
    (window as any).tried = 0;
    const W = window.WebSocket; window.WebSocket = class extends W { constructor(u: string | URL, p?: string | string[]) { super(String(u).replace(/^ws(s?):\/\/[^/]+/, 'ws$1://127.0.0.1:9'), p); (window as any).tried++; } };
  });
  await page.goto('/library');
  await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 45_000 });
  expect(await page.evaluate(() => localStorage.getItem('flacie.ws'))).toBeNull();
});
