import { test, expect } from '@playwright/test';

// While a list loads, the page shows grey placeholders where the covers and rows will be (the 1.0 plan: skeletons instead of a bare
// "Loading…" line), still and quiet (no endless shimmer), with the words kept for a screen reader; they give way to the real list.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

test('Home shows placeholder covers while the profile loads, then the real page', async ({ page, request }) => {
  test.setTimeout(90_000);
  await request.get(`${MOCK}/__prefs?delay=6000`);
  try {
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    const skel = page.locator('.skel');
    await expect(skel.first()).toBeVisible({ timeout: 5_000 });
    // one set of placeholders, not the library's rows stacked over Home's covers (a first sign-in had both: full suite, 1 Nov)
    await expect(skel).toHaveCount(1);
    await expect(skel).toHaveAttribute('role', 'status');
    await expect(skel).toContainText('Loading your music');
    expect(await skel.locator('.skel-card').count()).toBeGreaterThanOrEqual(4);
    // still: nothing in it animates for ever but the circle of covers that spins while it waits (8F, the owner's pick of 17 Dec) ...
    const endless = (but: string) => skel.evaluate((e, but) => e.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations === Infinity && !(but && ((a.effect as KeyframeEffect).target as Element).matches(but))).length, but);
    expect(await endless('.skel-dial i')).toBe(0);
    // ... and that is still too for someone who asked for less motion
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await endless('')).toBe(0);
    await page.emulateMedia({ reducedMotion: null });
    await page.screenshot({ path: 'test-results/skeleton-home.png' });
    await expect(skel).toBeHidden({ timeout: 20_000 });
    await expect(page.getByRole('group', { name: 'Moods' })).toBeVisible();
  } finally {
    await request.get(`${MOCK}/__prefs?delay=0`);
  }
});
