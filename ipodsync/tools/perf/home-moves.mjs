// Which animations a page plays, beside another build (5b7): opened from another page, scrolled down and up, and its buttons pressed.
//   node ipodsync/tools/perf/home-moves.mjs --old <published dir> --new <published dir> [--size 1900x950] [--page /]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const { chromium } = createRequire(path.join(here, '../../tests/web-smoke/package.json'))('@playwright/test');
const [W, H] = arg('size', '1900x950').split('x').map(Number), SMALL = W < 760, P = +arg('port', 8640), kids = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const up = async (u) => { for (let i = 0; i < 600; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sleep(100); } throw new Error('not up ' + u); };
const watch = () => { window.__mv = { on: false, all: new Map(), start() { this.all = new Map(); const seen = new WeakSet(); this.on = true; const tick = () => { if (!this.on) return;
  for (const a of document.getAnimations()) { if (seen.has(a)) continue; seen.add(a); const e = a.effect?.target; if (!e) continue; const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth || !r.width) continue;
    const t = a.effect.getTiming(), prop = a.transitionProperty, k = (prop ? '~' + prop : a.animationName ?? 'js:' + [...new Set(a.effect.getKeyframes().flatMap((f) => Object.keys(f).filter((x) => !/offset|easing|composite|computed/i.test(x))))]) + ' ' + (a.effect.pseudoElement ?? '') + ' ' + ([...e.classList].filter((c) => !/^(on|off|s\d|in|out)$/.test(c)).slice(0, 2).join('.') || e.tagName.toLowerCase() + '<' + (e.parentElement?.classList[0] ?? '')) + ' ' + (typeof t.duration === 'number' ? Math.round(t.duration) + 'ms' : t.duration) + (a.timeline?.constructor.name === 'DocumentTimeline' ? '' : ' scroll');
    this.all.set(k, (this.all.get(k) ?? 0) + 1); } requestAnimationFrame(tick); }; tick(); }, stop() { this.on = false; return [...this.all]; } }; };
async function run(dir, i) {
  const MP = P + i * 10, WP = MP + 1, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-moves-')), MOCK = `http://127.0.0.1:${MP}`, web = `http://127.0.0.1:${WP}`, out = {};
  kids.push(spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', MP, '--host', '127.0.0.1', '--items', '3000', '--latency', '15', '--played', '60', '--wavsec', '180'].map(String), { stdio: 'ignore', windowsHide: true })); await up(`${MOCK}/System/Info/Public`);
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: dir, stdio: 'ignore', windowsHide: true, env: { ...process.env, ASPNETCORE_URLS: web, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_RADIO_DIRECTORY: MOCK + '/__radio', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:8197', FLACIE_WHISPER_URL: 'http://127.0.0.1:8198', FLACIE_DOWNLOADS: 'off', FLACIE_RATE_SCALE: '50', FLACIE_CACHE_MIN_FREE_MB: '1', FLACIE_CACHE_MIN_FREE_PERCENT: '0' } }));
  await up(web + '/healthz'); const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] }), page = await (await browser.newContext({ viewport: { width: W, height: H }, ...(SMALL && { isMobile: true, hasTouch: true }) })).newPage(); page.setDefaultTimeout(15000); await page.addInitScript(watch);
  const live = async () => { await page.locator('html[data-live]').waitFor({ state: 'attached' }); await sleep(1500); for (const w of ['Done', 'Got it']) await page.getByRole('button', { name: w, exact: true }).first().click({ timeout: 250 }).catch(() => { }); };
  await page.goto(web + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await live(); await sleep(1500);
  for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w, exact: true }).first(); if (await b.count()) { await b.click().catch(() => { }); await b.waitFor({ state: 'detached', timeout: 5000 }).catch(() => { }); } } await sleep(1500);
  const part = async (name, act, ms = 1800) => { await page.evaluate(() => __mv.start()); try { await act(); } catch (e) { out[name + ' !'] = [[String(e.message).split('\n')[0], 1]]; } await sleep(ms); out[name] = await page.evaluate(() => __mv.stop()); };
  await page.goto(web + '/'); await page.evaluate(() => __mv.start()); await live(); out['loaded'] = await page.evaluate(() => __mv.stop());
  await page.goto(web + '/songs'); await live();
  await part('opened', () => page.locator('a[href="/"]:visible, a[href=""]:visible').first().click()); if (arg('shots')) await page.screenshot({ path: path.join(arg('shots'), `home-${i}.png`) });
  const tabs = page.locator('.htri-tabs [role=tab]'); if (await tabs.count() > 1) await part('tab', () => tabs.nth(1).click());
  const tile = page.locator('.htri-tile'); if (await tile.count() > 2) await part('tile', () => tile.nth(2).click()); await part('new picks', () => page.getByRole('button', { name: /New.picks/ }).click({ timeout: 2000 }));
  const wheel = async (d) => { for (let y = 0; y < 30; y++) { await page.evaluate((d) => scrollBy(0, d), d); await sleep(40); } };
  await part('scroll down', () => wheel(80)); await part('scroll up', () => wheel(-80)); await browser.close(); return out;
}
const [a, b] = await Promise.all([run(arg('old'), 0), run(arg('new'), 1)]);
for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = new Map(a[k] ?? []), y = new Map(b[k] ?? []); console.log('== ' + k); for (const n of new Set([...x.keys(), ...y.keys()])) if (!x.has(n) || !y.has(n) || Math.abs(x.get(n) - y.get(n)) > 3) console.log(`  ${x.get(n) ?? '-'} -> ${y.get(n) ?? '-'}  ${n}`); console.log(`  same: ${[...x.keys()].filter((n) => y.has(n)).length}`); }
process.exit(0);
