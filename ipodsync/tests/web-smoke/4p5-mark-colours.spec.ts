import { test, expect, Page } from '@playwright/test';

// 4p4/4p5, one label since 4u6: the mark's part has the label's colour; the theme's, FLAC too (4s6), but for Hi-Res's gold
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

/** Each label on the page: what kind it is, and whether its mark is drawn in the very colour its word is written in (no box behind them since 5a8 and 5b0). */
const labels = (page: Page, where: string) => page.locator(`${where} .s-lb:visible`).evaluateAll((els) => els.map((e) => ({
  kind: ['hires', 'lossless', 'lossy'].find((k) => e.classList.contains(k)), ink: getComputedStyle(e).color, mark: getComputedStyle(e.querySelector('.s-lb-i')!, '::before').backgroundColor })));

test('song rows: the mark stands on the colour of the quality beside it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // a Hi-Res file is known as one only once it has been read: play the Lab's first song, then look
  await page.goto('/artist/Hires%20Lab');
  await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-chips > .fmt.hires')).toBeVisible({ timeout: 20_000 });
  await page.goto('/songs');
  await expect(page.locator('.track .s-lb').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  const all = await labels(page, '.track');
  for (const l of all) expect(l.mark).toBe(l.ink);
  expect(all.find((l) => l.kind === 'hires'), 'a Hi-Res row').toBeTruthy();
  expect(all.find((l) => l.kind === 'lossless')!.ink, 'FLAC is no longer green').not.toMatch(/184, 240, 168|78, 224, 161|29, 42, 28/);
});

// a playlist, Liked and Recent draw their labels themselves: the mark stood there in the page's colour beside a green FLAC (27 Dec)
test('a page of songs with its own labels: the mark is as the label beside it there too', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs');
  const heart = page.locator('.track button[aria-label="Add to liked songs"]:visible').first();
  await heart.click(); await page.waitForTimeout(800);
  await page.goto('/favorites');
  await expect(page.locator('.pl-page .track .s-lb').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(700);
  for (const l of await labels(page, '.pl-page .track')) expect(l.mark).toBe(l.ink);
  await page.goto('/songs'); await page.locator('.track button[aria-label=\"Remove from liked songs\"]:visible').first().click({ timeout: 15_000 }); await page.waitForTimeout(800);   // as it was, for the specs after this one
});

test('Now Playing: one chip, the mark on the colour its quality is written in', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.waitForTimeout(1500);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const chip = page.locator('.ls-chips > .fmt');
  await expect(chip.locator('.ls-from')).toBeVisible({ timeout: 20_000 });
  await expect(chip).toHaveClass(/hires|lossless/);
  await page.waitForTimeout(700);
  const r = await chip.evaluate((e) => { const m = e.querySelector('.ls-from')!; return { ink: getComputedStyle(e).color, mark: getComputedStyle(m, '::before').backgroundColor, off: (() => { const a = m.getBoundingClientRect(), b = e.getBoundingClientRect(); return Math.abs(a.top + a.height / 2 - b.top - b.height / 2); })() }; });   // (level in the one box round both, 5c6)
  expect(r.mark).toBe(r.ink); expect(r.off).toBeLessThanOrEqual(2);
});
