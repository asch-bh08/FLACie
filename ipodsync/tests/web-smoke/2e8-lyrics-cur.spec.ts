import { test, expect, Page } from '@playwright/test';

// 2e8 (owner, 18 Dec): "pretty hard to tell which line is actually playing, highlight it a little more and dim the second closest (only slightly)".
// The sung line glows more; the next line is a step dimmer (.5 -> .4), the one after .3 -> .26. The phone draws the same (LyricLook).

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

for (const [name, w, h] of [['PC', 1440, 900], ['phone', 360, 780]] as const) {
  test(`the sung line stands out, the next a step dimmer (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/artist/Brass%20Monkeys');
    await page.getByRole('link', { name: /Brass Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    await page.locator('.player [aria-label="Full screen player"], .player [aria-label="Open Now Playing"]').first().click();
    await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    const cur = page.locator('.ls-lyrics.synced li.cur').first();
    await expect(cur).toBeVisible({ timeout: 10000 });
    // hold the lines still (the test song moves on every 0.6 s) and read what is drawn
    const got = await cur.evaluate((li: HTMLElement) => {
      const all = [...li.parentElement!.children] as HTMLElement[]; const i = all.indexOf(li);
      for (const e of all) { e.style.transition = 'none'; e.className = ''; }
      all[i].className = 'cur';
      const s = (e: HTMLElement) => getComputedStyle(e);
      return { cur: +s(all[i]).opacity, next: +s(all[i + 1]).opacity, after: +s(all[i + 2]).opacity, glow: s(all[i]).textShadow };
    });
    expect(got.cur).toBe(1);
    expect(got.next).toBeCloseTo(0.4, 2);
    expect(got.after).toBeCloseTo(0.26, 2);
    expect(got.glow).toContain('34px');
    await page.screenshot({ path: `test-results/2e8-lyrics-${name}.png` });
  });
}
