import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3y8 (22 Dec): a song list of hundreds of rows is drawn as far as it is scrolled, not whole: the page opens with 60 rows, its height is that of the whole
// list from the start, and every row is there when it is scrolled to.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test.describe.serial('A long song list', () => {
  test.beforeAll(async ({ request }) => { await request.post(`${MOCK}/__theirs?public=1&name=Eight%20hundred&ids=s1,s2,s3,s4,s5,s6,s7,s8&times=100`); });
  test.afterAll(async ({ request }) => { await request.post(`${MOCK}/__theirs?off=1`); });

  for (const [w, h] of [[1440, 900], [390, 844]] as const) test(`is drawn as far as it is scrolled (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/playlists');
    await page.getByRole('link', { name: /Eight hundred/ }).first().click({ timeout: 30_000 });
    const rows = page.locator('main .tracks > .track');
    await expect(rows.nth(50)).toBeAttached({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    const first = await rows.count(); expect(first).toBeLessThan(200);
    // the whole height at once: 800 rows
    const row = (await rows.nth(20).boundingBox())!.height, tall = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await tall(); expect(before).toBeGreaterThan(800 * (row - 1));
    // a little scrolling brings a few more, and nothing jumps
    await page.mouse.move(w / 2, h / 2); await page.evaluate(() => scrollTo(0, 3000));
    await expect.poll(() => rows.count()).toBeGreaterThan(first);
    expect(await rows.count()).toBeLessThan(400); expect(Math.abs(await tall() - before)).toBeLessThan(before * 0.02);
    // straight to the end: the last song is there, and it is the 800th
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(rows).toHaveCount(800, { timeout: 15_000 });
    await expect(page.locator('.t-rest')).toHaveCount(0);
    await rows.last().scrollIntoViewIfNeeded(); await expect(rows.last()).toBeInViewport();
  });

  test('plays on from a song far down', async ({ page }) => {
    await signIn(page);
    await page.goto('/playlists');
    await page.getByRole('link', { name: /Eight hundred/ }).first().click({ timeout: 30_000 });
    const rows = page.locator('main .tracks > .track');
    await expect(rows.nth(50)).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(1000);
    await page.evaluate(() => scrollTo(0, 9000));
    await expect.poll(() => rows.count()).toBeGreaterThan(120);
    const seen = rows.nth(110), name = (await seen.locator('.track-title').textContent())!.trim();
    await seen.locator('.track-main').click();
    await expect(page.locator('.player .bar-text b')).toHaveText(name, { timeout: 15_000 });
  });
});
