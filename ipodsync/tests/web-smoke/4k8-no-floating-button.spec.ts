import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4k8 (25 Dec): no DJ button floats over any page; Search held asks it (4d1). Nothing is moved or measured while a page scrolls (that made scrolling Home a third heavier).
test('no DJ button floats over the pages, and scrolling reads no row\'s place', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page); await page.goto('/'); await setupDone(page); await expect(page.locator('main .shelf-play').first()).toBeAttached({ timeout: 20_000 });
  for (const [width, height] of [[390, 844], [320, 568], [1440, 900]] as const) for (const at of ['/', '/songs', '/radio', '/settings', '/library']) {
    await page.setViewportSize({ width, height }); await page.goto(at); await expect(page.locator('html')).toHaveAttribute('data-live', '', { timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Ask the DJ how$/ }), `${at} ${width}`).toHaveCount(0); await expect(page.locator('.djh > *:not(.djh-tip)')).toHaveCount(0);
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await expect(page.locator('main .shelf-play').first()).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(1200);
  const reads = await page.evaluate(async () => {
    let n = 0; const all = document.querySelectorAll('main .shelf-play'), real = Element.prototype.getBoundingClientRect;
    for (const e of all) (e as any).getBoundingClientRect = function () { n++; return real.call(this); };
    for (let i = 0; i < 90; i++) { scrollBy({ top: 12, behavior: 'instant' }); await new Promise((r) => requestAnimationFrame(r)); }
    return n;
  });
  expect(reads).toBe(0);
});

test('Settings opens the same box for who can\'t hold a button, and says how to hold Search', async ({ page }) => {
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height }); if (width === 390) await signIn(page); await page.goto('/settings'); await expect(page.locator('html')).toHaveAttribute('data-live', '', { timeout: 20_000 });
    const row = page.locator('.switch-row', { hasText: 'Ask the DJ how' }); await expect(row).toContainText('Hold Search'); await row.getByRole('button').click();
    const box = page.getByRole('textbox', { name: 'Ask the DJ how to do something' }); await expect(box).toBeFocused(); await page.waitForTimeout(400);
    const c = (await page.locator('.djh-card').boundingBox())!; expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x + c.width).toBeLessThanOrEqual(width); expect(c.y + c.height).toBeLessThanOrEqual(height);
    await page.screenshot({ path: `test-results/shots/4k8-ask-${width}.jpg`, type: 'jpeg', quality: 80 });
    // asked, closed and opened again: an empty box, never the last question
    await box.fill('sleep timer'); await page.getByRole('button', { name: 'Close the DJ helper' }).click(); await expect(box).toHaveCount(0);
    await row.getByRole('button').click(); await expect(box).toHaveValue(''); await page.getByRole('button', { name: 'Close the DJ helper' }).click(); await expect(box).toHaveCount(0);
  }
});
