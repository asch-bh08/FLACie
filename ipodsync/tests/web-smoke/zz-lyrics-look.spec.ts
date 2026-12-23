import { test, expect, Page } from '@playwright/test';

// The lyrics look (owner, 9 Dec, reference: Apple Music): screenshots for checking by eye, PC and phone, and the background visualiser running.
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

// songs of 45 s: with the usual 3 s ones a slow PC was three songs further before a line of the first was drawn (23 Dec)
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
test.beforeAll(async () => { await fetch(`${MOCK}/__tunes?on=1`); });
test.afterAll(async () => { await fetch(`${MOCK}/__tunes?on=0`); });

for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`lyrics look (${name})`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/artist/Brass%20Monkeys');
    await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
    await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    await expect(page.locator('.ls-lyrics li.cur').first()).toBeVisible({ timeout: 10000 });
    // every colour of a cover is found: a drawn cover of four colours gives four different glows
    const pal = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d')!;
      [['#e0303a', 0, 0], ['#f2b705', 12, 0], ['#1f8bd6', 0, 12], ['#2fbf71', 12, 12]].forEach(([col, x, y]) => { g.fillStyle = col as string; g.fillRect(x as number, y as number, 12, 12); });
      return (window as any).flacie.coverPalette(g.getImageData(0, 0, 24, 24).data) as string[];
    });
    expect(pal).toHaveLength(6);
    expect(new Set(pal.slice(0, 4)).size).toBe(4);
    // the test songs' covers are plain squares: a colourful cover's palette stands in, so the page can be judged by eye
    await page.evaluate(() => setInterval(() => {
      const el = document.querySelector('.ls') as HTMLElement | null; if (!el) return;
      ['#7b3fe4', '#e8467c', '#2d6cdf', '#f2a541', '#1fb5a8', '#9b5de5'].forEach((c, k) => el.style.setProperty(`--pal-${k + 1}`, c));
      el.style.setProperty('--np-accent', '#7b3fe4'); el.style.setProperty('--np-accent-2', '#2d6cdf');
    }, 200));
    await page.waitForTimeout(2500);
    const font = await page.locator('.ls-lyrics li.cur').first().evaluate((li) => getComputedStyle(li).fontFamily);
    expect(font).toContain('Archivo');
    expect(await page.locator('.ls-lyrics li.cur').first().evaluate((li) => getComputedStyle(li).fontWeight)).toBe(name === 'PC' ? '700' : '800');   // (the large lines beside the cover are a step lighter, 10 Dec)
    // the background: six glows, one per colour of the cover, drifting (CSS animations)
    const aura = page.locator('.ls-aura:visible').first();
    expect(await aura.locator('i').count()).toBe(6);
    const glows = await aura.locator('i').evaluateAll((es) => es.map((e) => { const s = getComputedStyle(e); return { anim: s.animationName, bg: s.backgroundImage }; }));
    expect(glows.every((g) => g.anim !== 'none' && g.bg.includes('radial-gradient'))).toBe(true);
    expect(new Set(glows.map((g) => g.bg)).size).toBe(6);
    // no box round the lyrics on a PC: the side has no background of its own
    if (name === 'PC') expect(await page.locator('.ls-side').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: `test-results-look/lyrics-${name}.png` });
    // the visualisers: their own tab
    await page.locator(name === 'PC' ? '[aria-label="Visualisers"]:visible' : '.ls-side [aria-label="Visualisers"]:visible').first().click({ timeout: 10_000 });
    await page.locator('.viz-tile[data-viz="curve"]').click({ timeout: 10_000 });   // (the wall of every graph first, 2a5)
    await expect(page.locator('.ls-viz .graph-box').first()).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `test-results-look/viz-${name}.png` });
    // Info: the song's details and its file, no graphs
    await page.locator(name === 'PC' ? '[aria-label="Info"]:visible' : '.ls-side [aria-label="Info"]:visible').first().click({ timeout: 10_000 });
    await expect(page.locator('.info .kv-sec').first()).toBeVisible({ timeout: 10000 });
    expect(await page.locator('.ls-info .graph-box').count()).toBe(0);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results-look/info-look-${name}.png` });
  });
}
