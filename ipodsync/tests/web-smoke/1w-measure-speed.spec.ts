import { test, Page } from '@playwright/test';
import * as fs from 'fs';

// Prep for 1q4 (owner, 16 Dec: "measure first and only fix what's actually slow"): times each everyday action on the test server and writes
// test-results/speed.json. Not a pass/fail test: numbers to compare, slowest first. (named 1w- to run before 2-login's lock-out)
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

test('time the everyday actions', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const out: Record<string, number> = {};
  const time = async (name: string, act: () => Promise<unknown>) => { const t = Date.now(); try { await act(); out[name] = Date.now() - t; } catch { out[name] = -1; } };
  await time('sign in to Home shown', async () => { await signIn(page); await page.locator('main').first().waitFor(); });
  await time('open Songs (list drawn)', async () => { await page.goto('/songs'); await page.getByRole('button', { name: /^More for / }).first().waitFor(); });
  await time('open a song menu', async () => { await page.getByRole('button', { name: /^More for / }).first().click(); await page.locator('.menu.nps').waitFor(); });
  await page.keyboard.press('Escape');
  await time('search "lab" to results', async () => { await page.goto('/search'); await page.locator('input[type=search], input[placeholder*="Search"]').first().fill('lab'); await page.locator('text=Lab').first().waitFor(); });
  await time('open an artist', async () => { await page.goto('/artist/Hires%20Lab'); await page.getByRole('link', { name: /Lab Album/ }).first().waitFor(); });
  await time('open an album', async () => { await page.getByRole('link', { name: /Lab Album/ }).first().click(); await page.locator('.tracks .track-main').first().waitFor(); });
  await time('play a song (playing)', async () => { await page.locator('.tracks .track-main').first().click(); await page.waitForFunction(() => { const a = document.querySelector('audio'); return !!a && !a.paused && a.currentTime > 0; }, null, { timeout: 30_000 }); });
  await time('skip to next (playing)', async () => { await page.getByRole('button', { name: /^Next/ }).first().click(); await page.waitForFunction(() => { const a = document.querySelector('audio'); return !!a && !a.paused && a.currentTime > 0.2; }, null, { timeout: 30_000 }); });
  await time('open Now Playing', async () => { await page.getByRole('button', { name: 'Open Now Playing' }).click(); await page.locator('.ls-names h2').waitFor(); });
  await page.keyboard.press('Escape');
  await time('open Favourites', async () => { await page.goto('/favorites'); await page.locator('main').first().waitFor(); await page.waitForLoadState('networkidle'); });
  await time('open Library', async () => { await page.goto('/library'); await page.waitForLoadState('networkidle'); });
  await time('open Radio', async () => { await page.goto('/radio'); await page.waitForLoadState('networkidle'); });
  await time('open Settings', async () => { await page.goto('/settings'); await page.waitForLoadState('networkidle'); });
  fs.writeFileSync('test-results/speed.json', JSON.stringify(Object.entries(out).sort((a, b) => b[1] - a[1]), null, 1));
});
