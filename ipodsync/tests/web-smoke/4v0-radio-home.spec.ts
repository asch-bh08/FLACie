import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

// Home with the radio in the half circle (4v0): a third tab, the picked station big in the middle, its stations listed with it; no radio strip at the top.
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const uncut = async (page: Page, q: string) => expect(await page.$$eval(q, els => els.filter((e: any) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e: any) => e.textContent))).toEqual([]);

for (const [width, height] of [[1440, 900], [390, 844], [320, 700]] as const) {
  test(`Home's radio tab ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    // the popular stations are known once the Radio page has looked for them; Home finds them itself too
    await page.goto('/'); await setupDone(page);
    await expect(page.getByTestId('onair-strip')).toHaveCount(0);
    const tri = page.locator('.home-tri');
    await tri.getByRole('tab', { name: 'Radio' }).click();
    await expect(tri.getByRole('tab', { name: 'Radio' })).toHaveAttribute('aria-selected', 'true');
    const rows = tri.locator('.htri-station');
    if (width <= 760) await tri.locator('.htri-all').click({ timeout: 30_000 });   // (a phone shows the first few, the rest with Show all: 4y8)
    await expect(rows.filter({ hasText: 'Lab' }).first()).toBeVisible({ timeout: 30_000 });
    await expect(tri.locator('.odial-item .station-pic, .odial-item svg').first()).toBeAttached();
    await expect(tri.locator('.htri-list-bar .htri-sel-text .htri-title')).not.toBeEmpty();
    // FLACie's own stations come in after the others, before them in the list: until then the last rows still move down (after a press they stay, radioHeld)
    await expect(rows.filter({ hasText: 'Big Room' }).or(rows.filter({ hasText: 'Hands Up' })).first()).toBeAttached({ timeout: 30_000 });
    // a press on a row turns the half circle to it and it goes on air
    const label = await rows.filter({ has: page.locator('b', { hasText: /^Lab / }) }).filter({ visible: true }).last().getAttribute('aria-label') ?? '', second = tri.locator(`.htri-station[aria-label="${label}"]`);   /* (a phone shows the first six) */ const name = (await second.locator('b').textContent())!;
    await second.click();
    await expect(tri.locator('.htri-list-bar .htri-sel-text .htri-title')).toHaveText(name, { timeout: 15_000 });
    await expect(second.locator('.htri-onair')).toContainText('ON AIR', { timeout: 20_000 });
    await noSideways(page);
    await uncut(page, '.htri-station b, .htri-station small, .htri-list-bar .htri-sel-text .htri-title');
    // nothing lies over anything: name, buttons and list are clear of the half circle
    const low = await tri.locator('.odial-stage').evaluate(e => e.getBoundingClientRect().bottom), head = await tri.locator('.htri-list-bar .htri-sel-text').evaluate(e => e.getBoundingClientRect().top);
    if (width <= 760) expect(head).toBeGreaterThanOrEqual(low - 2);   // (wider: the name stands over the stations, beside the half circle, 4y8)
    // name and line start at the same edge, over the stations (4y8)
    const mids = await tri.locator('.htri-list-bar .htri-sel-text > :is(.htri-title, small)').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return r.left; }));
    expect(Math.max(...mids) - Math.min(...mids)).toBeLessThan(3);
    // the buttons are on the screen, on one row under the half circle (4z2, 4y8); no station twice
    await expect(tri.locator('.htri-acts.radio > *')).toHaveCount(4);
    const names = (await rows.locator('b').allTextContents()).map((n) => n.toLowerCase()); expect(new Set(names).size).toBe(names.length);
    const at = await tri.locator('.htri-acts.radio > *').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: Math.round(r.top) }; })), foot = await tri.locator('.odial-stage').evaluate((e) => e.getBoundingClientRect().bottom);
    expect(new Set(at.map((r) => r.t)).size).toBe(1); for (const r of at) { expect(r.l).toBeGreaterThanOrEqual(0); expect(r.r).toBeLessThanOrEqual(width); expect(r.t).toBeGreaterThanOrEqual(foot - 2); }
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `test-results/shots/4v0-home-${width}.png` });
    // and back: the other tabs are as they were
    await tri.getByRole('tab', { name: 'Quick picks' }).click();
    await expect(tri.locator('.htri-radio')).toHaveCount(0);
    await expect(tri.getByRole('tab', { name: 'Playlists' })).toBeVisible();
  });
}
