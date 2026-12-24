import { test, expect } from '@playwright/test';

// While a list loads, the page shows grey placeholders where the covers and rows will be (the 1.0 plan: skeletons instead of a bare
// "Loading…" line), still and quiet (no endless shimmer), with the words kept for a screen reader; they give way to the real list.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;

// the second time the songs of the first are known already: the half circle is there and the words stand above it, not under a phone's edge
for (const songs of ['', ', with the songs known from last time']) test(`Home shows placeholder covers while the profile loads, says so when that takes long, then the real page${songs}`, async ({ page, request }) => {
  test.setTimeout(90_000);
  await request.get(`${MOCK}/__prefs?delay=20000`);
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
    // still: nothing in it animates for ever but the circle of covers that spins while it waits (8F, the owner's pick of 17 Dec) and the waiting dots ...
    const endless = (but: string) => skel.evaluate((e, but) => e.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations === Infinity && !(but && ((a.effect as KeyframeEffect).target as Element).matches(but))).length, but);
    expect(await endless('.skel-dial i, .busy-dots i')).toBe(0);
    // ... and that is still too for someone who asked for less motion
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await endless('')).toBe(0);
    await page.emulateMedia({ reducedMotion: null });
    await page.screenshot({ path: 'test-results/skeleton-home.png' });
    // 3w6: Jellyfin slow to answer kept Home on these cards for minutes. After ten seconds it shows what there is and says what it waits for
    const slow = page.getByText('taking a long time to answer');
    await expect(slow).toBeVisible({ timeout: 14_000 });
    await expect(skel).toBeHidden();
    await page.screenshot({ path: 'test-results/skeleton-slow.png' });
    // whole on the smallest phone with big text, on a phone on its side and in a wide window: nothing cut, nothing to scroll sideways
    const was = page.viewportSize()!;
    for (const [w, h, text] of [[320, 568, 130], [844, 390, 100], [1920, 1080, 100]] as const) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate((t) => { document.documentElement.style.fontSize = t === 100 ? '' : t + '%'; }, text);
      // songs kept from before (another test had signed this account in) come first and the words stand under them: then they only have to come clear of the tabs
      if (await page.locator('main .track, main .dial').count()) await slow.evaluate((e) => e.scrollIntoView({ block: 'center' }));
      const fit = await slow.evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, cut: e.scrollWidth - e.clientWidth, sideways: document.documentElement.scrollWidth - innerWidth, h: r.height }; });
      expect(fit.left, `${w}`).toBeGreaterThanOrEqual(0); expect(fit.right, `${w}`).toBeLessThanOrEqual(w); expect(fit.top, `${w}`).toBeGreaterThanOrEqual(0); expect(fit.top + fit.h, `${w}: above the player and the tabs`).toBeLessThan(h);
      expect(fit.cut, `${w}`).toBeLessThanOrEqual(1); expect(fit.sideways, `${w}`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/skeleton-slow-${w}.png` });
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); await page.setViewportSize(was);
    await expect(slow).toBeHidden({ timeout: 20_000 });
    await expect(page.getByRole('group', { name: 'Moods' })).toBeVisible();
  } finally {
    await request.get(`${MOCK}/__prefs?delay=0`);
  }
});
