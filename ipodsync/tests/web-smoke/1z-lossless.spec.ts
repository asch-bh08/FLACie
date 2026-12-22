import { test, expect, Page } from '@playwright/test';

// 3w4 (owner, 21 Dec: as many songs lossless as is reasonable, not downloading 24/7): Server admin > Lossless says how much of the library is lossless
// and sets how many songs are looked for each day, and whether only at night. Both are kept, and the block fits a small phone.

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

test('the daily number and "only at night" are kept, and Off says off', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin');
  const block = page.getByTestId('lossless');
  const day = block.getByLabel('Songs to look for each day');
  const now = block.getByTestId('lossless-now');
  await expect(day).toHaveValue('60');
  await page.waitForTimeout(1200);
  await day.selectOption('0');
  await expect(now).toContainText('Off. Today: 0 looked for, 0 swapped');
  await day.selectOption('30');
  await expect(now).not.toContainText('Off');
  await block.locator('.switch-row').click();
  await expect(now).not.toContainText('Waiting for midnight');
  await page.reload();
  await expect(day).toHaveValue('30');
  await expect(block.getByRole('switch')).not.toBeChecked();
  // as it was, for the next run
  await page.waitForTimeout(1200);
  await day.selectOption('60'); await block.locator('.switch-row').click();
  await expect(block.getByRole('switch')).toBeChecked();
});

for (const width of [320, 390, 1366])
  test(`the block fits at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page);
    await page.goto('/admin');
    const block = page.getByTestId('lossless');
    await expect(block).toBeVisible();
    await page.waitForTimeout(1500);   // the page is drawn once by the server and again when it goes live
    await block.scrollIntoViewIfNeeded();
    const over = await block.evaluate((b) => [...b.querySelectorAll<HTMLElement>('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName));
    expect(over).toEqual([]);
    const h = (await block.locator('select').boundingBox())!.height;
    expect(h, 'big enough to tap').toBeGreaterThanOrEqual(40);
    if (process.env.SQUAD_SHOT_DIR) await block.screenshot({ path: `${process.env.SQUAD_SHOT_DIR}/lossless-${width}.jpg`, type: 'jpeg', quality: 85 });
  });
