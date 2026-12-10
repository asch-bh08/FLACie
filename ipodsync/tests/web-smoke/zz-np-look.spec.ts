import { test, expect, Page } from '@playwright/test';

// Pictures of Now Playing for a look (owner, 10 Dec 17:24: graphs without a box, lyrics written left to right on the right, refined buttons, a
// darker background that moves with the music). Each tab at a PC and a phone size, saved in test-results-look. Not a check: it only fails when
// the page can't be reached.
const shots: [string, number, number][] = [['pc', 1920, 1080], ['laptop', 1366, 768], ['phone', 390, 844]];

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

for (const [name, w, h] of shots) {
  test(`Now Playing look at ${name} ${w}x${h}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/artist/Brass%20Monkeys');
    await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect(page.locator('.ls-names h2')).toBeVisible();
    await page.waitForTimeout(1200);
    const dir = `test-results-look/${process.env.LOOK_TAG ?? 'now'}`;
    for (const tab of ['Up next', 'Lyrics', 'Visualisers', 'Info']) {
      const t = page.locator('.ls-seg [role=tab]', { hasText: tab });
      if (await t.count()) { await t.first().click(); await page.waitForTimeout(1500); }
      await page.screenshot({ path: `${dir}/${name}-${tab.replace(' ', '-').toLowerCase()}.png` });
    }
  });
}
