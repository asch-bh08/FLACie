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
  // The copy is only swapped in when nothing else opens the graph anew as the song changes. So the graphs are opened on the second song and Next goes to the
  // third, both 44.1 kHz (from the first, 96 kHz, the graph is opened again at the next one's rate, and a copy loaded ahead goes with the old one), and
  // evening out the volume is off (turning a quiet song up puts the music itself through Web Audio; the graphs then read that and need no copy). Before,
  // whether the swap came first depended on how fast the new song and its details came.
  await page.evaluate(() => (window as any).flacie.stash('flacie.level', '0'));
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  // (to the second song by Next: pressed in the list, it would be followed by the first)
  await page.locator('.ls-transport').getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.ls-names h2')).toHaveText('Lab 2');
  // its details are read first, so the graph opens at its rate and is not opened a second time later
  await page.getByRole('tab', { name: 'Info', exact: true }).click();
  await expect(page.locator('.ls-info')).toContainText('44.1 kHz', { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Visualisers', exact: true }).click();   // the graphs' own tab since 10 Dec (owner)
  await page.locator('.viz-tile[data-viz="dust"]').click();   // the tab is a wall of the graphs since 17 Dec: a tap on one opens it
  await expect(page.locator('#viz')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window as any).__flacieTwinNext()), { timeout: 30_000, message: 'the next song\'s copy is loaded ahead' }).toBe(true);
  expect(await page.evaluate(() => (window as any).__flacieTwinSwaps || 0), 'the first song still plays').toBe(0);
  await page.locator('.ls-transport').getByRole('button', { name: 'Next', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__flacieTwinSwaps || 0), { timeout: 10_000 }).toBe(1);
  await expect(page.locator('.ls-names h2')).toHaveText('Lab 3');
});
