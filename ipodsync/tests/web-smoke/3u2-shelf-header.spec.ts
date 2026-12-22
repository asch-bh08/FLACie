import { test, expect, Page } from '@playwright/test';

// 3u2, 22 Dec: the line above a shelf. The title opens the whole list, one round Play at the end, no "See all" button; on a computer the
// scroll arrows lie on the covers and show only while the mouse is over the shelf; on a phone there are none.

async function home(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/');
  await expect(page.locator('section.shelf .see-all').first()).toBeAttached({ timeout: 20_000 });
  await page.waitForTimeout(1500);   // (Home's rows settle)
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`a shelf's title opens it and there is one Play (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await home(page);
    const bad = await page.locator('section.shelf .shelf-head').evaluateAll((hs) => hs.flatMap((h) => {
      const out: string[] = [], name = h.querySelector('h2')!.textContent!.trim(), a = h.querySelector('a.see-all'), b = h.querySelectorAll('button');
      if (/see all/i.test(h.textContent!)) out.push(`${name}: still says See all`);
      if (b.length > 1) out.push(`${name}: ${b.length} buttons`);
      if (a && a.getBoundingClientRect().height < 44) out.push(`${name}: the title is ${a.getBoundingClientRect().height} px to tap`);
      if (a && b.length !== 1) out.push(`${name}: no Play`);
      if (b.length && a && b[0].getBoundingClientRect().left < a.getBoundingClientRect().right - 1) out.push(`${name}: Play lies on the title`);
      return out;
    }));
    expect(bad).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    await page.locator('section.mix-shelf .see-all').click();
    await expect(page).toHaveURL(/\/all\/mixes$/);
    await expect(page.locator('.see-all-grid')).toBeVisible();
  });
}

test('the arrows lie on the covers, only under the mouse, and only where there is more', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'a mouse');
  await page.setViewportSize({ width: 900, height: 900 });
  await home(page);
  const shelf = page.locator('section.radio-shelf'), row = shelf.locator('.row-scroll'), left = shelf.locator('.ar-l'), right = shelf.locator('.ar-r');
  await shelf.scrollIntoViewIfNeeded(); await page.mouse.move(2, 2);
  await expect(right).toHaveCSS('opacity', '0');
  await shelf.locator('h2').hover();
  await expect(right).toHaveCSS('opacity', '1');
  await expect(left).toHaveCSS('opacity', '0');
  const on = await shelf.evaluate((s) => { const c = s.querySelector('.radio-cover')!.getBoundingClientRect(), a = s.querySelector('.ar-r')!.getBoundingClientRect(); return Math.abs(c.top + c.height / 2 - a.top - a.height / 2); });
  expect(on, 'px off the covers\' middle').toBeLessThan(6);
  await right.click();
  await expect.poll(() => row.evaluate((r) => r.scrollLeft)).toBeGreaterThan(40);
  await expect(left).toHaveCSS('opacity', '1');
});

test('Play on a shelf plays it and turns into Pause', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await home(page);
  await page.locator('section.mix-shelf .shelf-play').click();
  await expect(page.locator('section.mix-shelf .shelf-play')).toHaveAttribute('aria-label', 'Pause Mixes for you', { timeout: 15_000 });
});
