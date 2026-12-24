import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4d1 (23 Dec): Search, always there, held down opens the DJ's question box; also while the DJ's own button is off. A short press still goes to Search.
for (const [width, height] of [[390, 844], [320, 568], [1280, 900]] as const) {
  test(`Search held asks the DJ at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    await page.goto('/songs');
    const search = page.locator('.rail-main a[data-dj-hold]'), box = page.getByRole('textbox', { name: 'Ask the DJ how to do something' }), dj = page.getByTestId('dj-helper');
    await expect(page.locator('.djh-btn')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('html')).toHaveAttribute('data-live', '');
    const at = async () => { const b = (await search.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
    const hold = async () => { const [x, y] = await at(); await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up(); };
    await hold();
    await expect(box).toBeFocused(); await expect(page).toHaveURL(/\/songs$/);
    const card = (await page.locator('.djh-card').boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0); expect(card.x + card.width).toBeLessThanOrEqual(width); expect(card.y).toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(400); await page.screenshot({ path: `test-results/shots/4d1-hold-${width}.jpg`, type: 'jpeg', quality: 75 });
    await page.getByRole('button', { name: 'Close the DJ helper' }).click(); await expect(box).toHaveCount(0);

    // a finger or mouse that moves off is no hold
    const [x, y] = await at(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 60, { steps: 4 }); await page.waitForTimeout(600); await page.mouse.up();
    await expect(box).toHaveCount(0);

    // the button off: the hold still asks, and closed again nothing is left on the page
    await page.evaluate(() => (window as any).flacie.djBtn.set('off')); await expect(dj).toBeHidden();
    await hold(); await expect(box).toBeFocused();
    await page.keyboard.press('Escape'); await expect(dj).toBeHidden();
    await page.evaluate(() => (window as any).flacie.djBtn.set('on'));

    await search.click(); await expect(page).toHaveURL(/\/search/);
  });
}

// 23 Dec: on wide windows the search box at the top is the bigger target, so held it asks as well; a click still types there, and with words in it a hold is the browser's
test('The search box at the top held asks the DJ too', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs');
  const field = page.locator('.top-search input'), box = page.getByRole('textbox', { name: 'Ask the DJ how to do something' });
  await expect(page.locator('.djh-btn')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('html')).toHaveAttribute('data-live', '');
  const hold = async (sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up(); };
  for (const sel of ['.top-search input', '.top-search > svg']) {
    await hold(sel); await expect(box, sel).toBeFocused(); await expect(page).toHaveURL(/\/songs$/);
    await page.keyboard.type('play'); await expect(box).toHaveValue('play'); await expect(field).toHaveValue(''); await box.fill('');   // the words go to the DJ, not the search (closed, the box keeps them)
    await page.keyboard.press('Escape'); await expect(box).toHaveCount(0);
  }
  await field.click(); await expect(field).toBeFocused(); await expect(box).toHaveCount(0);
  await page.keyboard.type('harbour'); await expect(field).toHaveValue('harbour');
  await hold('.top-search input'); await expect(box).toHaveCount(0);
});

// 23 Dec: Search in the menu on the left. It is a link, and a hand that moved a few pixels while holding dragged the link instead, so nothing opened; and the question
// box came up in the far corner. It opens beside what was held now, and a press elsewhere puts it away
test('Search in the left menu held by a hand that is not quite still: the question box opens beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page); await page.goto('/songs');
  const box = page.getByRole('textbox', { name: 'Ask the DJ how to do something' }), search = page.locator('.rail-main a[data-dj-hold]');
  await expect(page.locator('.djh-btn')).toBeVisible({ timeout: 20_000 }); await expect(page.locator('html')).toHaveAttribute('data-live', '');
  const b = (await search.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  const hold = async () => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 3, y + 2); await page.mouse.move(x + 6, y + 3); await page.waitForTimeout(650); await page.mouse.up(); };
  await hold(); await expect(box).toBeFocused(); await expect(page).toHaveURL(/\/songs$/);
  await page.waitForTimeout(400); const c = (await page.locator('.djh-card').boundingBox())!;
  expect(c.x - (b.x + b.width), 'beside the menu').toBeGreaterThan(0); expect(c.x - (b.x + b.width)).toBeLessThan(40); expect(Math.abs(c.y - b.y), 'level with Search').toBeLessThan(16);
  await page.mouse.click(1100, 20); await expect(box, 'a press elsewhere puts it away').toHaveCount(0);
  const f = (await page.locator('.top-search').boundingBox())!; await page.mouse.move(f.x + 120, f.y + f.height / 2); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.up();
  await expect(box).toBeFocused(); await page.waitForTimeout(400); const u = (await page.locator('.djh-card').boundingBox())!;
  expect(u.y - (f.y + f.height), 'under the search box').toBeGreaterThan(0); expect(u.y - (f.y + f.height)).toBeLessThan(24);
  await page.keyboard.press('Escape'); await page.locator('.djh-btn').click(); await expect(box).toBeFocused(); await page.waitForTimeout(400);
  expect((await page.locator('.djh-card').boundingBox())!.x, 'the DJ button still opens it above itself').toBeGreaterThan(900);
});

// 24 Dec: a touch keyboard lies over the page's foot, where the question box opens (on the phone app it lay over the whole box)
test('The question box stands above a touch keyboard, and goes back when it is away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page); await page.goto('/songs');
  await expect(page.locator('.djh-btn')).toBeVisible({ timeout: 20_000 }); await expect(page.locator('html')).toHaveAttribute('data-live', '');
  await page.locator('.djh-btn').click(); await expect(page.getByRole('textbox', { name: 'Ask the DJ how to do something' })).toBeFocused();
  const foot = async () => { const b = (await page.locator('.djh').boundingBox())!; return b.y + b.height; }, rest = await foot();
  const keys = (up: number) => page.evaluate((h) => { Object.defineProperty(visualViewport!, 'height', { configurable: true, get: () => innerHeight - h }); visualViewport!.dispatchEvent(new Event('resize')); }, up);
  await keys(340); await expect.poll(foot).toBeLessThanOrEqual(844 - 340); expect((await page.locator('.djh-card').boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await keys(0); await expect.poll(foot).toBe(rest);
});
