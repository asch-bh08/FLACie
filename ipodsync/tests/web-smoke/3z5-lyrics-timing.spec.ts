import { test, expect, Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// 3z5: "Lyrics early" and "Lyrics late" stay in reach while the words scroll by, move them a tenth of a second at a time, and keep going while held.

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

for (const [name, w, h] of [['pc', 1440, 900], ['phone', 390, 844], ['small-phone', 320, 568]] as const) {
  test(`the lyric timing buttons stay in reach (${name})`, async ({ page, request }) => {
    const mock = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
    await request.get(`${mock}/__tunes?on=1`);
    try {
      page.setDefaultTimeout(10_000);
      await page.setViewportSize({ width: w, height: h });
      await signIn(page);
      await page.goto('/artist/Aurora%20Vale');
      await page.getByRole('link', { name: /Aurora Album 2/ }).first().click();
      await page.locator('.track-main', { hasText: 'Static 6' }).first().click();
      await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
      await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
      await expect(page.locator('.ls-lyrics.synced li').nth(3)).toBeVisible();
      const early = page.getByTestId('lyrics-early'), late = page.getByTestId('lyrics-late'), now = page.locator('.ls-sync-now');
      const reset = page.locator('.ls-sync').getByRole('button', { name: 'Reset' });
      if (await reset.isVisible()) await reset.click();
      await page.waitForTimeout(700);

      // on the top of everything where it is drawn, before and after the words are scrolled either way
      const reach = async () => {
        for (const b of [early, late]) {
          await expect(b).toBeInViewport({ ratio: 1 });
          expect(await b.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
        }
        return (await early.boundingBox())!.y;
      };
      const y = await reach();
      for (const top of [100_000, 0, 300]) { await page.locator('.ls-panel').evaluate((e, t) => { e.scrollTop = t; }, top); expect(Math.abs(await reach() - y)).toBeLessThan(1); }

      await early.click(); await expect(now).toHaveText('Shown 0.1 s later');
      await early.click(); await expect(now).toHaveText('Shown 0.2 s later');
      await late.focus(); await page.keyboard.press('Enter'); await expect(now).toHaveText('Shown 0.1 s later');
      const b = (await late.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
      await expect(now).toHaveText(/Shown (0\.[5-9]|1\.\d) s earlier/); await page.mouse.up();
      await page.waitForTimeout(400); const held = await now.textContent(); await page.waitForTimeout(500); expect(await now.textContent()).toBe(held);
      mkdirSync('test-results/shots', { recursive: true });
      await page.screenshot({ path: `test-results/shots/3z5-timing-${name}.jpg`, type: 'jpeg', quality: 75 });
      await reset.click(); await expect(now).toHaveCount(0);
    } finally { await request.get(`${mock}/__tunes?on=0`); }
  });
}
