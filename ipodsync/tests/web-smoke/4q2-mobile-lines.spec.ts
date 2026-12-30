import { test, expect, type Page } from '@playwright/test';
import { ownServer } from './own-server';
import { slowLine } from '../../tools/loadtest/slow-line.mjs';

// 4q2: the web player on Wi-Fi, 5G, 4G and a weak signal, through a line that is as slow as they are (slow-line.mjs). The numbers are a model's: guards, not results.
let own: Awaited<ReturnType<typeof ownServer>>;
test.beforeAll(async () => { test.setTimeout(120_000); own = await ownServer(); await fetch(own.mock + '/__tunes?on=1'); await fetch(own.mock + '/__flac?on=1'); });
test.afterAll(async () => { await own?.stop(); });

const clock = (page: Page) => page.evaluate(() => (window as any).flacie.clock() as [number, number, boolean]);
const live = (page: Page) => expect(page.locator('html[data-live]')).toBeAttached({ timeout: 60_000 });
const sounds = async (page: Page, past = 0.05, not = '') => { await page.waitForFunction(([p, n]) => { const c = (window as any).flacie?.clock?.(), t = document.querySelector('.player .bar-text b')?.textContent; return c && c[0] > (p as number) && !c[2] && t !== n; }, [past, not] as const, { timeout: 90_000, polling: 50 }); };
async function signIn(page: Page, base: string) {
  await page.addInitScript(() => localStorage.setItem('flacie.playerTips', '3'));
  await page.goto(base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 }); await live(page);
}

for (const name of ['wifi', '5g', '4g', 'weak'] as const) {
  test(`${name}: open, album, song, Next, half a minute of listening`, async ({ page }) => {
    test.setTimeout(400_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const line = await slowLine(Number(new URL(own.base).port), { name });
    const step = async (what: string, act: () => Promise<unknown>) => {
      line.reset(); const t0 = Date.now(); await act(); const ms = Date.now() - t0; await page.waitForTimeout(1500); const c = line.counted();
      const kinds = Object.entries(c.paths.reduce((a: any, p: string) => { const k = p.split(' ')[1].split('?')[0].split('/').slice(0, 2).join('/'); a[k] = (a[k] ?? 0) + 1; return a; }, {})).sort((a: any, b: any) => b[1] - a[1]).slice(0, 9).map(([k, n]) => `${k} ${n}`).join(', ');
      console.log(`${name} ${what}: ${ms} ms, ${Math.round(c.down / 1024)} KB down, ${Math.round(c.up / 1024)} up, ${c.requests} requests, ${c.connections} new lines [${kinds}]`); return c;
    };
    try {
      await step('first open', () => signIn(page, line.base));
      const again = await step('open again', async () => { await page.goto(line.base + '/'); await live(page); });
      await step('artist', async () => { await page.goto(line.base + '/artist/Hires%20Lab'); await live(page); });
      await step('album', async () => { await page.getByRole('link', { name: /Lab Album/ }).first().click(); await expect(page.locator('.tracks .track-main').first()).toBeVisible({ timeout: 60_000 }); });
      await step('song', async () => { await page.locator('.tracks .track-main').first().click(); await sounds(page); });   // (the first: Next is then an ordinary FLAC. After the second it is the Hi-Res first song since 4z9, half as big again)
      const was = await page.locator('.player .bar-text b').innerText();
      await step('Next', async () => { await page.evaluate(() => (document.querySelector('.player button[aria-label="Next"]') as HTMLElement).click()); await sounds(page, 0.05, was); });
      let heard = 0; const rest = await step('listening', async () => { const [a] = await clock(page); const t = Date.now(); await page.waitForTimeout(30_000); const [b, , p] = await clock(page); heard = b - a; console.log(`${name}: ${(b - a).toFixed(1)} s of sound in ${((Date.now() - t) / 1000).toFixed(1)} s, paused ${p}`); });
      expect(again.down, 'a page opened again fetches what is new, not its style, scripts and covers once more').toBeLessThan(250 * 1024);
      expect(heard, 'the song never stood still').toBeGreaterThan(28);
      expect(rest.requests, 'and nothing keeps asking meanwhile').toBeLessThan(10);
    } finally { await page.close(); await line.close(); }
  });
}

// ('song': only the connection the song came over is dead, every other question is answered: it stood still for 21 s, 28 Dec)
for (const how of ['move', 'song', 'cut', 'gone'] as const) {
  test(`changing line (${how}): the song goes on by itself`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const line = await slowLine(Number(new URL(own.base).port), { name: 'wifi' });
    try {
      await signIn(page, line.base); await page.goto(line.base + '/artist/Hires%20Lab'); await live(page);
      await page.getByRole('link', { name: /Lab Album/ }).first().click(); await expect(page.locator('.tracks .track-main').first()).toBeVisible();
      line.use('4g'); line.reset();
      await page.locator('.tracks .track-main').first().click(); await sounds(page, 1);
      line.reset();
      if (how === 'move') line.move('4g'); else if (how === 'song') expect(line.lose(), 'a connection with the song on it').toBeGreaterThan(0); else if (how === 'cut') line.cut(); else { line.signal(false); setTimeout(() => line.signal(true), 20_000); }
      const asked: { at: number; from: string }[] = [], began = Date.now(); page.on('request', (r) => { if (/\/stream\?/.test(r.url()) && !/pre=1/.test(r.url())) asked.push({ at: Date.now() - began, from: r.headers()['range'] ?? 'all' }); });
      const t0 = Date.now(), log: string[] = []; let [prev] = await clock(page), still = 0, worst = 0, at = Date.now();
      while (Date.now() - t0 < 60_000) { await page.waitForTimeout(500); const c = await clock(page).catch(() => null); if (!c) { log.push(`${Date.now() - t0}: page away`); continue; } const now = Date.now(); if (c[0] <= prev + 0.01) still += now - at; else { worst = Math.max(worst, still); still = 0; } prev = c[0]; at = now; if ((now - t0) % 10_000 < 520) log.push(`${Math.round((now - t0) / 1000)}s:${c[0].toFixed(1)}${c[2] ? 'P' : ''}`); }
      worst = Math.max(worst, still); console.log(`${how}: longest silence ${worst} ms; ${log.join(' ')}`);
      // (no signal for 20 s: what was in hand plays, and the rest of those seconds is silent)
      expect(worst, 'silence').toBeLessThan({ move: 9_000, song: 9_000, cut: 5_000, gone: 20_000 }[how]);
      expect(still, 'and it plays at the end').toBeLessThan(2_000);
      // openings are counted, not requests: opened once in the middle of a FLAC the browser asks for up to nine pieces within two seconds to find the second (28 Dec); two openings are at least 5 s apart
      const openings = asked.filter((a, i) => !i || a.at - asked[i - 1].at > 3_000).length, all = asked.map((a) => `${a.at} ${a.from}`).join(' | '); console.log(`${how}: opened again ${openings}; at (ms, what of it) ${all}`);
      if (how === 'move' || how === 'song') { expect(openings, 'opened again').toBeGreaterThan(0); expect(openings, `opened again, not over and over; at (ms, what of it): ${all}`).toBeLessThan(3); }
    } finally { await page.close(); await line.close(); }
  });
}
