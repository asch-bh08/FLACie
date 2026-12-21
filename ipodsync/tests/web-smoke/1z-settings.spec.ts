import { test, expect, Page } from '@playwright/test';

// Settings and the server pages: serif page titles with the last word in italics, soft rounded cards, sub-navs as round pills in the sans face
// (like Explore's tabs, design J), and no sideways scroll. The login page gets the same feel.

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

// A page is read once it is live (the first copy shown on load is replaced when the live connection starts).
async function openLive(page: Page, path: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto(path);
  await ws; await page.waitForTimeout(800);
}

const pages: [string, string][] = [
  ['/settings', 'Settings'], ['/account', 'Account'], ['/dashboard', 'Server admin'], ['/downloads', 'Downloads'],
  ['/import', 'Import music'], ['/devices', 'Devices'], ['/jam', 'Jam'],
];

for (const [w, h] of [[390, 844], [1440, 900]]) {
  test.describe(`settings pages at ${w} x ${h}`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: w, height: h }); await signIn(page); });

    for (const [path, name] of pages) {
      test(`${path}: serif title with an italic last word, no sideways scroll`, async ({ page }) => {
        await openLive(page, path);
        const h1 = page.locator('.topbar .frame-title').first();   // the frame's title (ONE APP 1k)
        await expect(h1).toBeVisible({ timeout: 15_000 });
        expect(await h1.evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Instrument Serif');
        await expect(h1.locator('i')).toHaveCount(1);
        // Account's title is the signed-in name, not a fixed word.
        // (Devices reads "Your devices", as "Your library" does: the 25 Nov redo)
        if (path !== '/account') expect((await h1.innerText()).replace(/\s+/g, ' ').trim().toLowerCase().replace(/^your /, '')).toBe(name.toLowerCase());
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
      });
    }

    test('Settings: rounded cards and the sections as one list, each row going to its section', async ({ page }) => {
      await openLive(page, '/settings');
      const card = page.locator('.sp .panel.set').first();
      await expect(card).toBeVisible({ timeout: 15_000 });
      expect(parseFloat(await card.evaluate((e) => getComputedStyle(e).borderTopLeftRadius))).toBeGreaterThanOrEqual(18);
      // the mockup's list (owner, 21 Dec, 3l5): an icon, the name and what it is set to, a full finger tall; a tap goes to that section
      const rows = page.locator('.sp .set-index a');
      expect(await rows.count()).toBeGreaterThanOrEqual(5);
      expect((await rows.first().boundingBox())!.height).toBeGreaterThanOrEqual(48);
      await expect(rows.first().locator('small')).not.toBeEmpty();
      await page.locator('.sp .set-index a[href="/settings#account"]').click();
      await expect(page.locator('#account')).toBeInViewport();
      expect(await page.locator('.sp .set-head h2').first().evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Instrument Serif');
    });

    test('Dashboard: pill sub-nav in the sans face', async ({ page }) => {
      await openLive(page, '/dashboard');
      await expect(page.locator('.topbar .frame-title').first()).toBeVisible({ timeout: 15_000 });
      expect(await page.locator('.sp .subnav a').first().evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Archivo');
    });

    test('Login: serif title, rounded card, no sideways scroll', async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto('/login');
      const card = page.locator('.login-card');
      expect(parseFloat(await card.evaluate((e) => getComputedStyle(e).borderTopLeftRadius))).toBeGreaterThanOrEqual(18);
      // the serif is the title now ("Your music, everywhere", the 30 Nov sign-in look); the line under it is body text
      expect(await page.locator('.login-card .login-title').evaluate((e) => getComputedStyle(e).fontFamily)).toContain('Instrument Serif');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
      await ctx.close();
    });
  });
}
