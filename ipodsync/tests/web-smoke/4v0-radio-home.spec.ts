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
    await expect(rows.filter({ hasText: 'Lab' }).first()).toBeVisible({ timeout: 30_000 });
    await expect(tri.locator('.odial-item .station-pic, .odial-item svg').first()).toBeAttached();
    await expect(tri.locator('.htri-sel-text.radio .htri-title')).not.toBeEmpty();
    // a press on a row turns the half circle to it and it goes on air
    const label = await rows.filter({ hasText: 'Lab' }).filter({ visible: true }).last().getAttribute('aria-label') ?? '', second = tri.locator(`.htri-station[aria-label="${label}"]`);   /* (a phone shows the first six) */ const name = (await second.locator('b').textContent())!;
    await second.click();
    await expect(tri.locator('.htri-sel-text.radio .htri-title')).toHaveText(name, { timeout: 15_000 });
    await expect(second.locator('.htri-onair')).toContainText('ON AIR', { timeout: 20_000 });
    await noSideways(page);
    await uncut(page, '.htri-station b, .htri-station small, .htri-sel-text.radio .htri-title');
    // nothing lies over anything: name, buttons and list are clear of the half circle
    const low = await tri.locator('.odial-stage').evaluate(e => e.getBoundingClientRect().bottom), head = await tri.locator('.htri-sel-text.radio').evaluate(e => e.getBoundingClientRect().top);
    expect(head).toBeGreaterThanOrEqual(low - 2);
    // name, line and buttons stand centred under one another
    const mids = await tri.locator('.htri-sel-text.radio > *').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }));
    expect(Math.max(...mids) - Math.min(...mids)).toBeLessThan(3);
    // the buttons are on the screen, under the name
    const title = (await tri.locator('.htri-sel-text.radio .htri-title').boundingBox())!;
    for (const b of await tri.locator('.htri-radio-acts > *').all()) { const r = (await b.boundingBox())!; expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(width); expect(r.y).toBeGreaterThanOrEqual(title.y + title.height - 1); }
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `test-results/shots/4v0-home-${width}.png` });
    // and back: the other tabs are as they were
    await tri.getByRole('tab', { name: 'Quick picks' }).click();
    await expect(tri.locator('.htri-radio')).toHaveCount(0);
    await expect(tri.getByRole('tab', { name: 'Playlists' })).toBeVisible();
  });
}
