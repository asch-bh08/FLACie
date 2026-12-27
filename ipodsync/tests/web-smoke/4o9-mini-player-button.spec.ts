import { test, expect } from '@playwright/test';

// 4o9, 4p1: the mini player has a button of its own on a PC's bar; one press opens the real window, which plays, skips and closes and stays while another tab is in front.
test('the mini player: its button on the bar opens it, it pauses, plays and skips, stays open over another tab, and closes', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(1500);
  await page.goto('/artist/Aurora%20Vale'); await page.waitForTimeout(1500);
  await page.locator('.page-c .pb-play').click();
  const bar = page.locator('section.player'); await expect(bar).toBeVisible({ timeout: 20_000 });
  const btn = bar.getByRole('button', { name: 'Mini player', exact: true });
  await expect(btn).toBeVisible();
  // every button of the bar still fits beside it, none over another
  for (const w of [1200, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(300);
    const boxes = await bar.locator('button:visible').evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(); return { n: e.getAttribute('aria-label') ?? '', x: b.x, r: b.right, y: b.y, b: b.bottom }; }).filter((b) => b.r > innerWidth * .6 && b.r - b.x > 8 && b.r - b.x < 80));
    for (const b of boxes) expect(b.r, `${b.n} at ${w}`).toBeLessThanOrEqual(w);
    for (const a of boxes) for (const b of boxes) if (a !== b && a.x <= b.x) expect(Math.min(a.r, b.r) - b.x > 2 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 2 ? `${a.n} / ${b.n} at ${w}` : '').toBe('');
  }
  const has = await page.evaluate(() => 'documentPictureInPicture' in window); test.skip(!has, 'this browser has no such window');
  const inWin = (js: string) => page.evaluate((j) => { const w = (window as any).documentPictureInPicture.window; return w ? new Function('d', `return ${j}`)(w.document) : null; }, js);
  await btn.click();
  await expect.poll(() => inWin("!!d.querySelector('[data-do=play]')"), { timeout: 10_000 }).toBe(true);
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => inWin("d.querySelector('.mp-title').textContent.trim().length > 0")).toBe(true);
  const playing = () => bar.getByRole('button', { name: 'Pause', exact: true }).count();
  await inWin("d.querySelector('[data-do=play]').click()"); await expect.poll(playing).toBe(0);
  const first = await inWin("d.querySelector('.mp-title').textContent");
  await inWin("d.querySelector('[data-do=next]').click()"); await expect.poll(() => inWin("d.querySelector('.mp-title').textContent"), { timeout: 10_000 }).not.toBe(first);
  // another tab in front: the window stays, and the browser asking for it by itself does not close it
  const other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront(); await other.waitForTimeout(800);
  expect(await inWin("!!d.querySelector('[data-do=play]')")).toBe(true); await other.close(); await page.bringToFront();
  await btn.click(); await expect.poll(() => page.evaluate(() => !!(window as any).documentPictureInPicture.window)).toBe(false);
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  // closed at its own ✕: the button knows
  await btn.click(); await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => (window as any).documentPictureInPicture.window.close()); await expect(btn).toHaveAttribute('aria-pressed', 'false');
});
