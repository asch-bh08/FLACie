import { test, expect, Page } from '@playwright/test';

// The graph started late on each new song (owner, 12 Nov: "…"): the graphs' own copy of the song only
// began loading when the song began. Now the next song's copy loads while the graph is open, and the moment the song changes it is swapped in.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
// The stand-in's songs last 3 s unless asked for the long ones: on a slow machine the song ended by itself just before Next was pressed, and Next then
// went on to a song nobody had had the time to fetch (31 Dec). So the songs are long, and Next is pressed when the copy is there.
test.beforeAll(async () => { await fetch(`${MOCK}/__tunes?on=1`); });
test.afterAll(async () => { await fetch(`${MOCK}/__tunes?on=0`); });
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

test('the next song\'s graph copy is ready before the song changes', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await page.getByRole('tab', { name: 'Visualisers', exact: true }).click();   // the graphs' own tab since 10 Dec (owner)
  await page.locator('.viz-tile[data-viz="dust"]').click();   // the tab is a wall of the graphs since 17 Dec: a tap on one opens it
  await expect(page.locator('#viz')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window as any).__flacieTwinNext()), { timeout: 30_000, message: 'the next song\'s copy is loaded ahead' }).toBe(true);
  expect(await page.evaluate(() => (window as any).__flacieTwinSwaps || 0), 'the first song still plays').toBe(0);
  await page.locator('.ls-transport').getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__flacieTwinSwaps || 0), { timeout: 10_000 }).toBe(1);
});
