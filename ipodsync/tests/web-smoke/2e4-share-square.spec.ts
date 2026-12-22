import { test, expect, type Page } from '@playwright/test';

// 2e4 (owner, 18 Dec, phone shot of a playlist: "…"): the page buttons are Play, Shuffle (Radio went into More on 21 Dec, 3m2),
// Share and More, the same on the web and the phone, every one inside the page at desktop, 360 and 320 wide; Share is no longer inside More.
test.use({ locale: 'en-GB' });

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

for (const w of [1280, 360, 320]) {
  test(`page buttons: Play, Shuffle, Share, More at ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await signIn(page);
    await page.goto('/albums');
    const a = page.locator('main a[href^="/album/"]').first();
    await expect(a).toBeVisible({ timeout: 20_000 });
    await page.goto((await a.getAttribute('href'))!);
    const row = page.locator('.page-buttons');
    await expect(row.getByRole('button', { name: 'More' })).toBeVisible({ timeout: 20_000 });
    const names = await row.locator(':scope > button, :scope > .pb-more > button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(names).toEqual(['Play', 'Shuffle', 'Share', 'More']);
    const out = await row.locator('button').evaluateAll((els, vw) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw || r.left < 0); }).map((e) => e.getAttribute('aria-label')), w);
    expect(out).toEqual([]);
    await row.getByRole('button', { name: 'More' }).click();
    await expect(page.locator('.pb-menu')).toBeVisible();
    await expect(page.locator('.pb-menu').getByRole('menuitem', { name: 'Share' })).toHaveCount(0);
    await expect(page.locator('.pb-menu').getByRole('menuitem', { name: /radio/i })).toHaveCount(1);   // Radio is in More, with what it does (3m2)
  });
}
