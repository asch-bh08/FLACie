import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3g7, 26 Dec: on a narrow phone the search box at the top had 4 to 35 px left to type in, and with words in it its buttons lay under the account button
test('the search box at the top has room to type on every narrow phone, empty and with words', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 700 }); await signIn(page); await page.goto('/'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
  const box = page.locator('.topbar .top-search'), input = box.locator('input');
  const look = async (room: number, what: string) => { for (const w of [300, 320, 360, 412, 480]) {
    await page.setViewportSize({ width: w, height: 700 });
    await expect.poll(() => input.evaluate((e) => e.getBoundingClientRect().width), { message: `${what} at ${w}` }).toBeGreaterThanOrEqual(room);
    const over = await box.evaluate((b) => { const r = b.getBoundingClientRect(); return [...b.children].filter((e) => e.getBoundingClientRect().width).map((e) => Math.round(e.getBoundingClientRect().right - r.right)).filter((x) => x > 0); });
    expect(over, `${what} at ${w}: something reaches out of the box`).toEqual([]);
  } };
  await look(40, 'empty'); await expect(box.getByRole('button', { name: 'Talk to the DJ' })).toBeVisible();
  await input.fill('habits stay high'); await expect(box.getByRole('button', { name: 'Clear search' })).toBeVisible(); await look(80, 'with words');
  await box.getByRole('button', { name: 'Clear search' }).click(); await expect(box.getByRole('button', { name: 'Talk to the DJ' })).toBeVisible();
});
