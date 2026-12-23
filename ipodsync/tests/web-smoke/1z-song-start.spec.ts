import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The owner hears 3-4 s of nothing between songs. A real Jellyfin takes a while to send a big FLAC's first byte; the page reads the start of the next song
// early, but the server threw those bytes away, so Next waited for the first byte all over again. With a slow first byte (1.5 s here) the next song must
// start well before that: its start was kept.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);   // the circle selector waits for the setup guide's Done
}

test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__stream?first=0`); await request.get(`${MOCK}/__tunes?on=0`); });

test('Next starts the next song without waiting for its first byte again', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await request.get(`${MOCK}/__tunes?on=1`);   // songs of 45 s: the usual 3 s one ended by itself about when Next was pressed (23 Dec)
  await request.get(`${MOCK}/__stream?first=1500`);
  await page.goto('/artist/Brass%20Monkeys');
  await page.getByRole('link', { name: /Brass Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePlayingAt || 0), { timeout: 15000 }).toBeGreaterThan(0);
  // the early read of the next song has gone out (started once this one can play) and had time to come back
  await expect.poll(() => page.evaluate(() => (window as any).__flaciePrefetches || 0), { timeout: 10000 }).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  const ms = await page.evaluate(async () => {
    const w = window as any; const before = w.__flaciePlayingAt; const t0 = performance.now();
    (document.querySelector('.player [aria-label="Next"]') as HTMLElement).click();
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 50)); if (w.__flaciePlayingAt > before) return w.__flaciePlayingAt - t0; }
    return 99999;
  });
  console.log(`next song started after ${Math.round(ms)} ms`);
  if (ms > 5000) console.log('no sound: ' + await page.evaluate(() => JSON.stringify({ clock: (window as any).flacie.clock(), ready: (window as any).flacie.ready(), title: document.title, bar: document.querySelector('.player')?.textContent?.replace(/\s+/g, ' ').slice(0, 160) })));
  expect(ms).toBeLessThan(900);
});

// The owner: a song from Listen again took about 3 s. Nothing of it was fetched before it was pressed; pointing at it now starts its start.
test('a Home song pointed at before it is pressed starts without waiting for its first byte', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  for (const n of [0, 1, 2]) { await page.locator('.tracks .track-main').nth(n).click(); await page.waitForTimeout(600); }
  // (Stop playing is in the bar's More since 7 Dec: the ✕ folds the bar into a cover)
  await page.locator('.player [aria-label="More player options"]').click().catch(() => {});
  await page.locator('.player [aria-label="Stop playing and close the player"]').click().catch(() => {});
  await request.get(`${MOCK}/__stream?first=1500`);
  await page.goto('/');
  // a Quick pick on the dial: not one of the songs just played (their starts are kept already). The last one: the ring holds as many as the engine
  // finds (3 here). A click picks it into the middle; the middle plays.
  // (Home's dial since 12 Dec: Playlists first when there are any, Quick picks on the other tab)
  const qTab = page.locator('.htri-tabs [role=tab]', { hasText: 'Quick picks' });
  await qTab.waitFor({ timeout: 30_000 });
  if ((await qTab.getAttribute('aria-selected')) !== 'true') { await qTab.click(); await page.waitForTimeout(1200); }
  const dial = page.locator('.htri-dial .odial').first();
  await dial.locator('.odial-item:not(.pl)').first().waitFor({ state: 'attached', timeout: 30_000 });
  await dial.evaluate((d) => { const all = d.querySelectorAll('.odial-item:not(.pl)'); (all[all.length - 1] as HTMLElement).click(); });
  await dial.locator('.odial-play').hover();   // the pointer resting on the big cover before the click warms the song (data-warm)
  await page.waitForTimeout(2200);
  const ms = await dial.evaluate(async (d) => {
    const w = window as any; const before = w.__flaciePlayingAt || 0; const t0 = performance.now();
    (d.querySelector('.odial-play') as HTMLElement).click();
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 50)); if ((w.__flaciePlayingAt || 0) > before) return w.__flaciePlayingAt - t0; }
    return 99999;
  });
  console.log(`Home song started after ${Math.round(ms)} ms`);
  expect(ms).toBeLessThan(900);
});
